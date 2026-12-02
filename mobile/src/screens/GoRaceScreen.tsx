import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Alert } from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList, LatLng, PresenceUser } from "../types";
import { api } from "../api/client";
import { queueOffline, isNetworkError } from "../offline";
import { useUser } from "../context/UserContext";
import { cumulativeDistances, projectOntoPolyline, haversine, formatDuration, resamplePolyline, thinForDisplay } from "../utils/geo";
import { displaySpeedKmh, speedUnit, formatDistanceShort } from "../utils/units";
import { colors, fonts, panelStyle } from "../theme";
import { tronMapStyle } from "../mapStyle";
import NeonButton from "../components/NeonButton";
import VehicleMarker from "../components/VehicleMarker";
import {
  BackgroundLocationPoint,
  requestBackgroundLocationPermission,
  setBackgroundLocationListener,
  startBackgroundTracking,
  stopBackgroundTracking,
} from "../backgroundLocation";
import { usePresenceHeartbeat, PresencePositionRef } from "../hooks/usePresenceHeartbeat";
import { useNearbyRacers } from "../hooks/useNearbyRacers";
import { useIncomingRace } from "../hooks/useIncomingRace";
import { RacerMarkers, IncomingRaceCard } from "../components/RacersOnTheRoad";
import { useStaleSpeedReset } from "../utils/speed";
import { feedTrackTimer } from "../trackTimer";
import { useFollowCamera } from "../hooks/useFollowCamera";
import MapCameraControls from "../components/MapCameraButtons";
import MinimapFrame from "../components/MinimapFrame";
import TurnArrow from "../components/TurnArrow";
import Svg, { Path } from "react-native-svg";
import { bearingDeg } from "../utils/course";
import { nextTurn, turnLabel, NextTurn } from "../utils/turns";
import { useMinimapMode, setMinimapRoute } from "../minimap";
import { recordSpeed, flushTopSpeed } from "../topSpeed";
import OfflineRoads from "../components/OfflineRoads";

type Props = NativeStackScreenProps<RootStackParamList, "GoRace">;
type TracePoint = LatLng & { t: number };

// How far off the planned route (meters) counts as "you took a different
// turn" rather than GPS jitter. Two consecutive samples past this before a
// reroute fires, so a single noisy reading near an overpass/underpass can't
// trigger one on its own.
const DEVIATION_THRESHOLD_M = 70;
const DEVIATION_STREAK_TO_REROUTE = 2;
const REROUTE_COOLDOWN_MS = 20000;

// How close to the destination coordinate counts as "arrived" -- tighter
// than a segment's start/end tolerance since this is a single point (a
// business, an address), not the end of a hand-recorded polyline.
const ARRIVAL_RADIUS_M = 40;

// The live, tracked drive to a searched destination: draws the planned
// route, follows you with the same vehicle marker as everywhere else, and
// re-fetches the route the moment you stray from it (a wrong turn, a
// closed road, whatever) so the line on screen always matches where you're
// actually headed. Recording starts the moment this screen mounts -- by the
// time you're here you already tapped START on GoToScreen's preview.
export default function GoRaceScreen({ route, navigation }: Props) {
  const {
    destinationName,
    destination,
    route: initialRoute,
    distanceM: initialDistanceM,
    durationS,
    trackId,
    trackName,
    offroad,
  } = route.params;
  const { user, vehicleStyle, units } = useUser();
  const insets = useSafeAreaInsets();

  const [plannedRoute, setPlannedRoute] = useState<LatLng[]>(initialRoute);
  const plannedCoords = useMemo(
    () => thinForDisplay(plannedRoute).map((p) => ({ latitude: p.lat, longitude: p.lng })),
    [plannedRoute]
  );
  const [rerouting, setRerouting] = useState(false);
  const [trace, setTrace] = useState<TracePoint[]>([]);
  const [myPos, setMyPos] = useState<LatLng | null>(null);
  const [heading, setHeading] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [maxSpeedKmh, setMaxSpeedKmh] = useState(0);
  const [distanceRemainingM, setDistanceRemainingM] = useState(initialDistanceM);
  const [progress, setProgress] = useState(0);
  // The next left/right on the route ahead (see utils/turns.ts).
  const [upcomingTurn, setUpcomingTurn] = useState<NextTurn>(null);
  // Off-road: compass bearing from you to the destination.
  const [targetBearing, setTargetBearing] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const mapRef = useRef<MapView | null>(null);
  const camera = useFollowCamera(mapRef);
  const [minimap] = useMinimapMode();
  // The line you're following, for the minimap bubble over other apps.
  useEffect(() => {
    setMinimapRoute("goto", plannedRoute);
  }, [plannedRoute]);
  useEffect(() => () => setMinimapRoute("goto", null), []);
  // The background-location listener is registered once (empty-deps mount
  // effect below) so its closure would otherwise keep seeing the route from
  // that first render forever, even after a reroute swaps `plannedRoute` --
  // it reads this ref instead, which the effect below keeps current.
  const plannedRouteRef = useRef<LatLng[]>(initialRoute);
  const cumDistRef = useRef<number[]>(cumulativeDistances(initialRoute));
  const startTimeRef = useRef<number>(Date.now());
  const finishedRef = useRef(false);
  const maxSpeedRef = useRef(0);
  const deviationStreakRef = useRef(0);
  const lastRerouteAtRef = useRef(0);
  const reroutingRef = useRef(false);
  // Keeps this device visible on other users' maps while driving -- see
  // usePresenceHeartbeat.
  const presencePosRef: PresencePositionRef = useRef(null);
  usePresenceHeartbeat(presencePosRef);

  // Other racers stay on the map while you drive, and you can race them --
  // either direction. A race started from here runs on top of this screen;
  // this recording keeps going underneath (see backgroundLocation.ts).
  // Only while this screen is the one on show -- a race or the map pushed
  // on top has its own.
  const isFocused = useIsFocused();
  const nearbyRacers = useNearbyRacers(presencePosRef, !submitting && isFocused);
  const { incoming, responding, respond } = useIncomingRace(!submitting && isFocused);
  // Speed readout back to 0 once fixes stop arriving -- they only come when
  // you've moved a few metres, so stopping used to freeze the last speed.
  const markFix = useStaleSpeedReset(() => setSpeedKmh(0));

  const challengeRacer = (racer: PresenceUser) => {
    Alert.alert(`Race ${racer.displayName}?`, "Your recording keeps going while you race.", [
      { text: "Not now", style: "cancel" },
      {
        text: "Race",
        onPress: () => navigation.push("Home", { busy: { kind: "trip" as const, label: `Driving to ${destinationName}` }, challenge: racer.deviceId }),
      },
    ]);
  };

  const acceptIncoming = async () => {
    const race = await respond(true, presencePosRef.current?.coords ?? null);
    if (race) navigation.push("RaceLive", { raceId: race.id });
  };

  useEffect(() => {
    plannedRouteRef.current = plannedRoute;
    cumDistRef.current = cumulativeDistances(plannedRoute);
  }, [plannedRoute]);

  // `arrived`: reached the destination (not ended by hand). On a drive to a
  // track's start line that means you're there -- straight into racing it.
  const finishTrip = async (finalTrace: TracePoint[], arrived = false) => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    await stopBackgroundTracking("trip");

    if (!user) {
      Alert.alert("Not connected", "Lost connection to the server -- your trip wasn't saved.", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
      return;
    }
    setSubmitting(true);
    try {
      const result = await api.submitTrip(
        user.deviceId,
        destinationName,
        destination,
        finalTrace,
        maxSpeedRef.current,
        durationS
      );
      if (trackId && arrived) {
        navigation.replace("RecordRun", { segmentId: trackId });
        return;
      }
      navigation.replace("GoSummary", {
        result,
        route: resamplePolyline(
          finalTrace.map((p) => ({ lat: p.lat, lng: p.lng })),
          300
        ),
        trackId,
        trackName,
      });
    } catch (e: any) {
      // No signal: keep the trip for later.
      if (isNetworkError(e)) {
        await queueOffline("trip", `Drive to ${destinationName}`, [
          user.deviceId,
          destinationName,
          destination,
          finalTrace,
          maxSpeedRef.current,
          durationS,
        ]);
        if (trackId && arrived) {
          navigation.replace("RecordRun", { segmentId: trackId });
          return;
        }
        Alert.alert("Saved offline", "No connection right now -- your drive is saved on your phone and will upload when you're back online.", [
          { text: "OK", onPress: () => navigation.goBack() },
        ]);
        return;
      }
      // The drive there didn't save -- no matter, you're at the track.
      if (trackId && arrived) {
        navigation.replace("RecordRun", { segmentId: trackId });
        return;
      }
      Alert.alert("Trip not saved", e.message || "Unknown error", [
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    } finally {
      setSubmitting(false);
    }
  };

  const reroute = async (from: LatLng) => {
    if (reroutingRef.current) return;
    reroutingRef.current = true;
    setRerouting(true);
    try {
      const fresh = await api.getDirections(from, destination);
      setPlannedRoute(fresh.points);
      setDistanceRemainingM(fresh.distanceM);
      deviationStreakRef.current = 0;
    } catch {
      // Transient network hiccup -- keep driving the old planned route
      // rather than interrupting the trip over it. The next deviation
      // check will just try again.
    } finally {
      reroutingRef.current = false;
      setRerouting(false);
    }
  };

  const handleLocationPoints = (points: BackgroundLocationPoint[]) => {
    if (points.length === 0) return;
    const newPoints: TracePoint[] = points.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t }));
    const last = points[points.length - 1];

    setMyPos({ lat: last.lat, lng: last.lng });
    // Which way you're going -- the car icon points along it (and, heading-up,
    // so does the map).
    const course = camera.trackCourse({ lat: last.lat, lng: last.lng }, last.heading, last.speedKmh);
    if (course != null) setHeading(course);
    presencePosRef.current = { coords: { lat: last.lat, lng: last.lng }, heading: last.heading ?? null };
    // Street-level follow, at whatever zoom you've set (+/- or pinch).
    camera.follow({ lat: last.lat, lng: last.lng });
    setSpeedKmh(last.speedKmh);
    markFix();
    recordSpeed(last.speedKmh);
    feedTrackTimer(last);
    if (last.speedKmh > maxSpeedRef.current) {
      maxSpeedRef.current = last.speedKmh;
      setMaxSpeedKmh(last.speedKmh);
    }

    const lastPoint = newPoints[newPoints.length - 1];
    // Off-road: no route to follow -- just how far it is, as the crow
    // flies, and which way (the arrow at the top points at it).
    if (offroad) {
      const left = haversine({ lat: last.lat, lng: last.lng }, destination);
      setDistanceRemainingM(left);
      setProgress(initialDistanceM > 0 ? Math.max(0, Math.min(1, 1 - left / initialDistanceM)) : 0);
      setTargetBearing(bearingDeg({ lat: last.lat, lng: last.lng }, destination));
    }
    const cumDist = cumDistRef.current;
    const totalLength = cumDist[cumDist.length - 1] ?? 0;
    const { distanceAlongM, lateralDistanceM } = offroad
      ? { distanceAlongM: 0, lateralDistanceM: 0 }
      : projectOntoPolyline(plannedRouteRef.current, cumDist, lastPoint);
    if (!offroad) {
      setDistanceRemainingM(Math.max(0, totalLength - distanceAlongM));
      setProgress(totalLength > 0 ? Math.min(1, distanceAlongM / totalLength) : 0);
      setUpcomingTurn(nextTurn(plannedRouteRef.current, cumDist, distanceAlongM));
    }

    if (lateralDistanceM > DEVIATION_THRESHOLD_M) {
      deviationStreakRef.current += 1;
    } else {
      deviationStreakRef.current = 0;
    }
    const now = Date.now();
    if (
      deviationStreakRef.current >= DEVIATION_STREAK_TO_REROUTE &&
      now - lastRerouteAtRef.current > REROUTE_COOLDOWN_MS
    ) {
      lastRerouteAtRef.current = now;
      reroute({ lat: last.lat, lng: last.lng });
    }

    setTrace((prev) => {
      const next = [...prev, ...newPoints];
      const elapsed = lastPoint.t - startTimeRef.current;
      setElapsedMs(elapsed);

      const distToDestM = haversine({ lat: last.lat, lng: last.lng }, destination);
      if (distToDestM <= ARRIVAL_RADIUS_M && elapsed >= 5000 && next.length >= 3) {
        finishTrip(next, true);
      }
      return next;
    });
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted" || cancelled) {
        Alert.alert("Location permission needed", "Can't track a drive without location access.", [
          { text: "OK", onPress: () => navigation.goBack() },
        ]);
        return;
      }
      const bgGranted = await requestBackgroundLocationPermission();
      if (!bgGranted) {
        Alert.alert(
          "Background location not granted",
          'Tracking will pause if you lock your phone or leave the app mid-drive. For uninterrupted tracking, allow location access "All the time" in Settings.'
        );
      }
      if (cancelled) return;
      startTimeRef.current = Date.now();
      setBackgroundLocationListener(handleLocationPoints, "trip");
      await startBackgroundTracking(`Driving to ${destinationName}. Tap to return to Phantom Racing.`, "trip");
    })();
    return () => {
      cancelled = true;
      stopBackgroundTracking("trip");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Manual completion, for when the destination coordinate itself isn't
  // reachable (a gated driveway, a parking lot GPS can't quite resolve, a
  // spot indoors) so the automatic within-40m arrival check in
  // handleLocationPoints never fires on its own.
  const onFinishManually = () => {
    if (trace.length < 2) {
      Alert.alert("Not enough of a drive yet", "Drive a bit more before finishing.");
      return;
    }
    finishTrip(trace);
  };

  // Opens the map/menu on top of this screen instead of replacing it, so
  // the drive keeps being tracked while you look around -- Home shows a
  // banner, and going back drops you straight back into the drive.
  const openMenu = () => {
    flushTopSpeed();
    navigation.push("Home", { busy: { kind: "trip", label: `Driving to ${destinationName}` } });
  };

  const onCancel = () => {
    Alert.alert("Leave this trip?", "You can take a look at the map without ending it.", [
      { text: "Keep driving", style: "cancel" },
      { text: "Map (keep driving)", onPress: openMenu },
      {
        text: "Cancel trip",
        style: "destructive",
        onPress: () => {
          finishedRef.current = true;
          stopBackgroundTracking("trip");
          navigation.goBack();
        },
      },
    ]);
  };

  const formatEta = (durationSeconds: number) => {
    const totalMin = Math.round(durationSeconds / 60);
    if (totalMin < 60) return `${totalMin} min`;
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    return `${h}h ${m}m`;
  };
  const formatDistance = (m: number) => formatDistanceShort(m, units);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        customMapStyle={tronMapStyle}
        {...camera.mapProps}
        initialRegion={{
          latitude: initialRoute[0]?.lat ?? destination.lat,
          longitude: initialRoute[0]?.lng ?? destination.lng,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
      >
        <Polyline
          coordinates={plannedCoords}
          strokeColor={offroad ? colors.gold : colors.cyan}
          strokeWidth={offroad ? 3 : 4}
          lineDashPattern={offroad ? [10, 10] : undefined}
        />
        <Marker coordinate={{ latitude: destination.lat, longitude: destination.lng }} title={destinationName} pinColor={colors.gold} />
        {myPos && (
          <Marker
            coordinate={{ latitude: myPos.lat, longitude: myPos.lng }}
            anchor={{ x: 0.5, y: 0.5 }}
            rotation={heading}
            flat
            tracksViewChanges={false}
          >
            <VehicleMarker vehicleStyle={vehicleStyle} />
          </Marker>
        )}
        <RacerMarkers racers={nearbyRacers} onSelect={challengeRacer} />
        {/* No signal: the roads saved for offline. */}
        <OfflineRoads center={myPos} />
      </MapView>
      {minimap && <MinimapFrame headingDeg={camera.mode === "heading" ? heading : 0} />}

      <MapCameraControls
        viewLabel={camera.viewLabel}
        following={camera.following}
        onCycleView={camera.cycleView}
        onRecenter={() => camera.recenter(myPos)}
        mode={camera.mode}
        onToggleMode={camera.toggleMode}
      />

      <Pressable style={[styles.cancelButton, { top: insets.top + 10 }]} onPress={onCancel} hitSlop={10}>
        <Text style={styles.cancelText}>x</Text>
      </Pressable>

      <Pressable style={[styles.menuButton, { top: insets.top + 10 }]} onPress={openMenu} hitSlop={10}>
        <Text style={styles.menuButtonText}>MAP</Text>
      </Pressable>

      {/* Off-road: an arrow pointing straight at the destination. */}
      {offroad && targetBearing != null && (
        <View style={[styles.turnCard, { top: insets.top + 56 }]} pointerEvents="none">
          <View style={{ transform: [{ rotate: `${(targetBearing - (camera.mode === "heading" ? heading : 0) + 360) % 360}deg` }] }}>
            <Svg width={34} height={34} viewBox="0 0 24 24">
              <Path d="M12 2 L19 20 L12 16 L5 20 Z" fill={colors.gold} />
            </Svg>
          </View>
          <View>
            <Text style={styles.turnDistance}>{formatDistance(distanceRemainingM)}</Text>
            <Text style={styles.turnLabel}>OFF-ROAD -- STRAIGHT THERE</Text>
          </View>
        </View>
      )}
      {/* The next turn: small, at the top, so the road ahead stays clear. */}
      {!offroad && upcomingTurn && (
        <View style={[styles.turnCard, { top: insets.top + 56 }]} pointerEvents="none">
          <TurnArrow kind={upcomingTurn.kind} />
          <View>
            <Text style={styles.turnDistance}>{formatDistance(upcomingTurn.distanceM)}</Text>
            <Text style={styles.turnLabel}>{turnLabel(upcomingTurn.kind)}</Text>
          </View>
        </View>
      )}
      {rerouting && (
        <Text style={[styles.rerouteBadge, { top: insets.top + (upcomingTurn ? 122 : 60) }]}>REROUTING...</Text>
      )}

      {/* Trip numbers in one slim strip at the bottom, out of your way. */}
      <View style={styles.hud}>
        <View style={styles.hudRow}>
          <View style={styles.hudCell}>
            <Text style={styles.time}>{formatDuration(elapsedMs)}</Text>
            <Text style={styles.hudLabel}>TIME</Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudValue}>{formatDistance(distanceRemainingM)}</Text>
            <Text style={styles.hudLabel}>LEFT</Text>
          </View>
          <View style={styles.hudCell}>
            <Text style={styles.hudValue}>
              {displaySpeedKmh(speedKmh, units)}
              <Text style={styles.hudUnit}> {speedUnit(units)}</Text>
            </Text>
            <Text style={styles.hudLabel}>TOP {displaySpeedKmh(maxSpeedKmh, units)}</Text>
          </View>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
        </View>
        <Text style={styles.destName} numberOfLines={1}>
          {destinationName} -- ETA {formatEta(durationS)}
        </Text>
      </View>

      <NeonButton
        label={submitting ? "SAVING TRIP..." : "FINISH DRIVE"}
        onPress={onFinishManually}
        disabled={submitting}
        variant="outline"
        style={styles.finishButton}
      />

      {incoming && (
        <IncomingRaceCard
          race={incoming}
          busy={responding}
          onAccept={acceptIncoming}
          onDecline={() => respond(false, null)}
          style={{ bottom: 190 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  cancelButton: {
    position: "absolute",
    left: 16,
    width: 36,
    height: 36,
    borderRadius: 4,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelText: { color: colors.cyan, fontSize: 16, fontWeight: "800" },
  // Beside the x: the map/menu, without ending the drive.
  menuButton: {
    position: "absolute",
    left: 60,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 4,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  menuButtonText: { color: colors.cyan, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  hud: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 92,
    ...panelStyle,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  hudRow: { flexDirection: "row" },
  hudCell: { flex: 1, alignItems: "center" },
  hudValue: { color: colors.textPrimary, fontFamily: fonts.heading, fontSize: 16 },
  hudUnit: { color: colors.textSecondary, fontSize: 10 },
  hudLabel: { color: colors.textMuted, fontSize: 9, fontWeight: "700", letterSpacing: 1, marginTop: 2 },
  destName: { color: colors.textMuted, fontSize: 10, textAlign: "center", marginTop: 6 },
  rerouteBadge: {
    position: "absolute",
    alignSelf: "center",
    color: colors.gold,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  time: { color: colors.textPrimary, fontFamily: fonts.display, fontSize: 18 },
  turnCard: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...panelStyle,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 16,
  },
  turnDistance: { color: colors.textPrimary, fontFamily: fonts.heading, fontSize: 18 },
  turnLabel: { color: colors.cyan, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  progressTrack: { height: 4, backgroundColor: colors.bgElevated, borderRadius: 2, marginTop: 8, overflow: "hidden" },
  progressFill: { height: 4, backgroundColor: colors.cyan },
  finishButton: {
    position: "absolute",
    bottom: 30,
    left: 20,
    right: 20,
  },
});
