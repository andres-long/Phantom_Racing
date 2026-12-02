import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, Switch, Alert, ActivityIndicator } from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, MapPressEvent } from "react-native-maps";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList, LatLng } from "../types";
import { api } from "../api/client";
import { useUser } from "../context/UserContext";
import { colors, fonts, panelStyle } from "../theme";
import { tronMapStyle } from "../mapStyle";
import NeonButton from "../components/NeonButton";
import { polylineLength, thinForDisplay } from "../utils/geo";
import { formatDistanceLong } from "../utils/units";
import { refreshTrackTimerTracks } from "../trackTimer";
import { queueOffline, isNetworkError } from "../offline";

type Props = NativeStackScreenProps<RootStackParamList, "BuildTrack">;

type Mode = "roads" | "offroad";
// One stretch between two of your points: the road between them (or a
// straight line off-road), and whether it's still being looked up.
type Leg = { points: LatLng[]; loading: boolean; failed: boolean; mode: Mode };

const MAX_WAYPOINTS = 40;
const MIN_TRACK_M = 100;
const MAX_TRACK_M = 50000;

// Build a track on the map instead of driving it: tap the map to drop
// points. On ROADS the track follows the roads between them (like a route);
// OFF-ROAD it goes straight from point to point. Close it into a loop if
// you like, name it, save -- it's on the map for everyone (or just you) to
// race, with an empty board waiting for the first time.
export default function BuildTrackScreen({ navigation }: Props) {
  const { user, units } = useUser();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<MapView | null>(null);
  const [mode, setMode] = useState<Mode>("roads");
  const [loop, setLoop] = useState(false);
  const [waypoints, setWaypoints] = useState<LatLng[]>([]);
  // legs[i] joins waypoint i to i+1; with a loop, one more back to the start.
  const [legs, setLegs] = useState<Leg[]>([]);
  const legsRef = useRef<Leg[]>([]);
  legsRef.current = legs;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [start, setStart] = useState<LatLng | null>(null);
  // Bumped on every change, so a slow road lookup can't land on a newer layout.
  const versionRef = useRef(0);

  useEffect(() => {
    (async () => {
      try {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== "granted") return;
        const loc = await Location.getLastKnownPositionAsync({});
        if (loc) {
          const p = { lat: loc.coords.latitude, lng: loc.coords.longitude };
          setStart(p);
          mapRef.current?.animateToRegion(
            { latitude: p.lat, longitude: p.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 },
            400
          );
        }
      } catch {}
    })();
  }, []);

  // Work out every leg for the current points (roads looked up, or straight).
  const layout = (wps: LatLng[], m: Mode, closed: boolean) => {
    const version = ++versionRef.current;
    const pairs: [LatLng, LatLng][] = [];
    for (let i = 0; i + 1 < wps.length; i++) pairs.push([wps[i], wps[i + 1]]);
    if (closed && wps.length >= 3) pairs.push([wps[wps.length - 1], wps[0]]);
    // Keep legs we already know (same ends, same mode) instead of re-asking.
    const old = legsRef.current;
    const next: Leg[] = pairs.map(([a, b], i) => {
      const prev = old[i];
      const same =
        prev &&
        !prev.loading &&
        prev.mode === m &&
        prev.points[0].lat === a.lat &&
        prev.points[0].lng === a.lng &&
        prev.points[prev.points.length - 1].lat === b.lat &&
        prev.points[prev.points.length - 1].lng === b.lng;
      if (same) return prev;
      return m === "offroad"
        ? { points: [a, b], loading: false, failed: false, mode: m }
        : { points: [a, b], loading: true, failed: false, mode: m };
    });
    legsRef.current = next;
    setLegs(next);
    // Look up the roads for the legs that need it.
    next.forEach((leg, i) => {
      if (!leg.loading) return;
      const [a, b] = pairs[i];
      api
        .getDirections(a, b)
        .then((dir) => {
          if (versionRef.current !== version) return;
          const pts = dir.points.length >= 2 ? [a, ...dir.points, b] : [a, b];
          setLegs((cur) =>
            cur.map((l, j) => (j === i ? { points: pts, loading: false, failed: dir.points.length < 2, mode: "roads" } : l))
          );
        })
        .catch(() => {
          if (versionRef.current !== version) return;
          setLegs((cur) => cur.map((l, j) => (j === i ? { points: [a, b], loading: false, failed: true, mode: "roads" } : l)));
        });
    });
  };

  const update = (wps: LatLng[], m = mode, closed = loop) => {
    setWaypoints(wps);
    layout(wps, m, closed);
  };

  const onMapPress = (e: MapPressEvent) => {
    if (naming) return;
    if (waypoints.length >= MAX_WAYPOINTS) {
      Alert.alert("That's plenty", `A track can have up to ${MAX_WAYPOINTS} points.`);
      return;
    }
    const { latitude, longitude } = e.nativeEvent.coordinate;
    update([...waypoints, { lat: latitude, lng: longitude }]);
  };

  const undo = () => update(waypoints.slice(0, -1));
  const clear = () => update([]);
  const switchMode = (m: Mode) => {
    setMode(m);
    layout(waypoints, m, loop);
  };
  const toggleLoop = () => {
    const closed = !loop;
    setLoop(closed);
    layout(waypoints, mode, closed);
  };

  // The whole track, joined up.
  const path = useMemo(() => {
    const out: LatLng[] = [];
    for (const leg of legs) {
      for (const p of leg.points) {
        const last = out[out.length - 1];
        if (!last || last.lat !== p.lat || last.lng !== p.lng) out.push(p);
      }
    }
    return out;
  }, [legs]);
  const lengthM = useMemo(() => (path.length >= 2 ? polylineLength(path) : 0), [path]);
  const busy = legs.some((l) => l.loading);
  const anyFailed = mode === "roads" && legs.some((l) => l.failed);
  const ready = path.length >= 2 && !busy && lengthM >= MIN_TRACK_M && lengthM <= MAX_TRACK_M;

  const save = async () => {
    if (!user || !ready) return;
    const trackName = name.trim();
    if (!trackName) {
      Alert.alert("Name it", 'Give the track a name (e.g. "Ridge Road westbound").');
      return;
    }
    const points = thinForDisplay(path, 4000);
    setSaving(true);
    try {
      const seg = await api.createDrawnSegment(trackName, points, user.deviceId, isPrivate, mode === "offroad");
      refreshTrackTimerTracks();
      Alert.alert("Track built", `"${seg.name}" is on the map. Its board is empty -- go set the first time.`, [
        { text: "Done", onPress: () => navigation.goBack() },
        { text: "Race it", onPress: () => navigation.replace("RecordRun", { segmentId: seg.id }) },
      ]);
    } catch (e: any) {
      if (isNetworkError(e)) {
        await queueOffline("drawn", `New track "${trackName}"`, [trackName, points, user.deviceId, isPrivate, mode === "offroad"]);
        Alert.alert("Saved offline", `"${trackName}" is saved on your phone and goes up as soon as you're back online.`);
        navigation.goBack();
        return;
      }
      Alert.alert("Couldn't save the track", e.message || "Try again.");
    } finally {
      setSaving(false);
    }
  };

  const toCoords = (pts: LatLng[]) => pts.map((p) => ({ latitude: p.lat, longitude: p.lng }));

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        provider={PROVIDER_GOOGLE}
        customMapStyle={tronMapStyle}
        showsUserLocation
        onPress={onMapPress}
        initialRegion={
          start ? { latitude: start.lat, longitude: start.lng, latitudeDelta: 0.03, longitudeDelta: 0.03 } : undefined
        }
      >
        {path.length >= 2 && (
          <Polyline
            coordinates={toCoords(path)}
            strokeColor={colors.gold}
            strokeWidth={mode === "offroad" ? 4 : 6}
            lineDashPattern={mode === "offroad" ? [12, 8] : undefined}
          />
        )}
        {waypoints.map((w, i) => (
          <Marker key={`${i}-${w.lat}-${w.lng}`} coordinate={{ latitude: w.lat, longitude: w.lng }} anchor={{ x: 0.5, y: 0.5 }}>
            <View style={[styles.pin, i === 0 && styles.pinStart, i === waypoints.length - 1 && i > 0 && !loop && styles.pinEnd]}>
              <Text style={styles.pinText}>{i === 0 ? "S" : !loop && i === waypoints.length - 1 ? "F" : i + 1}</Text>
            </View>
          </Marker>
        ))}
      </MapView>

      <View style={[styles.top, { top: insets.top + 10 }]}>
        <Pressable style={styles.close} onPress={() => navigation.goBack()} hitSlop={10}>
          <Text style={styles.closeText}>x</Text>
        </Pressable>
        <View style={styles.modeRow}>
          {(["roads", "offroad"] as Mode[]).map((m) => (
            <Pressable key={m} style={[styles.chip, mode === m && styles.chipOn]} onPress={() => switchMode(m)}>
              <Text style={[styles.chipText, mode === m && styles.chipTextOn]}>{m === "roads" ? "ROADS" : "OFF-ROAD"}</Text>
            </Pressable>
          ))}
          <Pressable style={[styles.chip, loop && styles.chipOn]} onPress={toggleLoop}>
            <Text style={[styles.chipText, loop && styles.chipTextOn]}>LOOP</Text>
          </Pressable>
        </View>
      </View>

      {!naming ? (
        <View style={[styles.panel, { bottom: insets.bottom + 16 }]}>
          <Text style={styles.hint}>
            {waypoints.length === 0
              ? "Tap the map where the track starts."
              : waypoints.length === 1
              ? mode === "roads"
                ? "Now tap where it goes -- it follows the roads between your points."
                : "Now tap where it goes -- straight across the ground between your points."
              : "Keep tapping to add turns. UNDO takes the last point back."}
          </Text>
          <View style={styles.statsRow}>
            <Text style={styles.length}>{formatDistanceLong(lengthM, units)}</Text>
            {busy && <ActivityIndicator color={colors.cyan} size="small" />}
            <Text style={styles.count}>
              {waypoints.length} point{waypoints.length === 1 ? "" : "s"}
              {loop ? " -- loop" : ""}
            </Text>
          </View>
          {anyFailed && (
            <Text style={styles.warn}>Couldn't find a road for part of it -- that bit is a straight line.</Text>
          )}
          {lengthM > MAX_TRACK_M && <Text style={styles.warn}>Too long -- a track can be up to 50 km.</Text>}
          <View style={styles.buttons}>
            <Pressable style={styles.small} onPress={undo} disabled={waypoints.length === 0}>
              <Text style={styles.smallText}>UNDO</Text>
            </Pressable>
            <Pressable style={styles.small} onPress={clear} disabled={waypoints.length === 0}>
              <Text style={styles.smallText}>CLEAR</Text>
            </Pressable>
            <NeonButton label="NEXT" onPress={() => setNaming(true)} disabled={!ready} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={[styles.panel, { bottom: insets.bottom + 16 }]}>
          <Text style={styles.title}>NAME YOUR TRACK</Text>
          <TextInput
            style={styles.input}
            placeholder="Track name"
            placeholderTextColor={colors.textMuted}
            value={name}
            onChangeText={setName}
            maxLength={60}
            autoFocus
          />
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Private (only you can see and race it)</Text>
            <Switch
              value={isPrivate}
              onValueChange={setIsPrivate}
              trackColor={{ false: colors.panelBorder, true: colors.racePrimaryDim }}
              thumbColor={isPrivate ? colors.racePrimary : colors.textMuted}
            />
          </View>
          <View style={styles.buttons}>
            <Pressable style={styles.small} onPress={() => setNaming(false)} disabled={saving}>
              <Text style={styles.smallText}>BACK</Text>
            </Pressable>
            <NeonButton label={saving ? "SAVING..." : "SAVE TRACK"} onPress={save} disabled={saving} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  top: { position: "absolute", left: 16, right: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  close: { ...panelStyle, width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  closeText: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  modeRow: { flexDirection: "row", gap: 6, flex: 1, justifyContent: "flex-end" },
  chip: { ...panelStyle, paddingVertical: 8, paddingHorizontal: 10 },
  chipOn: { borderColor: colors.gold, backgroundColor: colors.goldDim },
  chipText: { color: colors.textSecondary, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  chipTextOn: { color: colors.gold },
  panel: { position: "absolute", left: 16, right: 16, ...panelStyle, padding: 14 },
  hint: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 },
  statsRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 8 },
  length: { color: colors.textPrimary, fontFamily: fonts.heading, fontSize: 20 },
  count: { color: colors.textMuted, fontSize: 11, marginLeft: "auto" },
  warn: { color: colors.gold, fontSize: 11, marginTop: 6 },
  buttons: { flexDirection: "row", gap: 8, marginTop: 12, alignItems: "center" },
  small: { ...panelStyle, paddingVertical: 14, paddingHorizontal: 12 },
  smallText: { color: colors.textSecondary, fontSize: 11, fontWeight: "900", letterSpacing: 1 },
  title: { color: colors.textPrimary, fontFamily: fonts.heading, fontSize: 13, letterSpacing: 1.5 },
  input: {
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: 4,
    color: colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginTop: 10,
  },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  switchLabel: { flex: 1, color: colors.textSecondary, fontSize: 12 },
  pin: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  pinStart: { borderColor: colors.cyan },
  pinEnd: { borderColor: colors.racePrimary },
  pinText: { color: colors.textPrimary, fontSize: 10, fontWeight: "900" },
});
