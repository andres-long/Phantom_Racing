import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator, Alert, TextInput } from "react-native";
import * as Location from "expo-location";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { RootStackParamList, SegmentSummary } from "../types";
import { api } from "../api/client";
import { useUser } from "../context/UserContext";
import { colors, fonts, panelStyle } from "../theme";
import GridBackground from "../components/GridBackground";
import NeonButton from "../components/NeonButton";
import { AREA_SIZES, SavedArea, listAreas, saveArea, deleteArea, MAX_AREAS } from "../offlineMaps";
import { useOfflineState } from "../offline";
import { haversine } from "../utils/geo";

type Props = NativeStackScreenProps<RootStackParamList, "OfflineMaps">;

// Save the roads of an area for when there's no signal, and see / delete
// what's saved. Also explains what works offline.
export default function OfflineMapsScreen({}: Props) {
  const { user } = useUser();
  const { offline, waiting } = useOfflineState();
  const [areas, setAreas] = useState<SavedArea[]>([]);
  const [sizeKm, setSizeKm] = useState(AREA_SIZES[0].km);
  // Also keep dirt tracks (for off-road), on the bigger sizes.
  const [dirt, setDirt] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(() => {
    listAreas().then((a) => setAreas([...a]));
  }, []);
  useEffect(refresh, [refresh]);

  const saveAroundMe = async () => {
    setBusy("Downloading roads around you...");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") throw new Error("Location access is needed to know where you are.");
      const loc =
        (await Location.getLastKnownPositionAsync({})) ??
        (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
      const center = { lat: loc.coords.latitude, lng: loc.coords.longitude };
      const area = await saveArea(name || "Around me", center, sizeKm, dirt);
      setName("");
      Alert.alert("Saved for offline", `${area.roads.toLocaleString()} roads saved.`);
    } catch (e: any) {
      Alert.alert("Couldn't save the map", e.message || "Try again.");
    } finally {
      setBusy(null);
      refresh();
    }
  };

  // One area per track you made (merging tracks close to each other).
  const saveMyTracks = async () => {
    if (!user) return;
    setBusy("Finding your tracks...");
    try {
      const all: SegmentSummary[] = await api.listSegments(user.deviceId);
      const mine = all.filter((s) => s.creatorId === user.id && s.points?.length >= 2);
      if (mine.length === 0) throw new Error("You haven't made any tracks yet.");
      const centers: { lat: number; lng: number; name: string }[] = [];
      for (const t of mine) {
        const mid = t.points[Math.floor(t.points.length / 2)];
        if (centers.some((c) => haversine(c, mid) < 5000)) continue;
        centers.push({ ...mid, name: t.name });
      }
      const picked = centers.slice(0, 4);
      let done = 0;
      for (const c of picked) {
        setBusy(`Downloading roads around ${c.name} (${done + 1} of ${picked.length})...`);
        await saveArea(c.name, c, 3);
        done++;
      }
      Alert.alert("Saved for offline", `Roads around ${done} of your track${done === 1 ? "" : "s"} saved.`);
    } catch (e: any) {
      Alert.alert("Couldn't save the maps", e.message || "Try again.");
    } finally {
      setBusy(null);
      refresh();
    }
  };

  const remove = (a: SavedArea) =>
    Alert.alert("Delete saved map?", a.name, [
      { text: "Keep", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          await deleteArea(a.id);
          refresh();
        },
      },
    ]);

  return (
    <View style={styles.container}>
      <GridBackground />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.status, offline && styles.statusOffline]}>
          <Text style={styles.statusTitle}>{offline ? "YOU'RE OFFLINE" : "YOU'RE ONLINE"}</Text>
          <Text style={styles.statusText}>
            {waiting > 0
              ? `${waiting} drive${waiting === 1 ? "" : "s"} saved on your phone, uploading when you're back online.`
              : "Nothing waiting to upload."}
          </Text>
        </View>

        <Text style={styles.section}>WHAT WORKS WITH NO SIGNAL</Text>
        <Text style={styles.body}>
          Recording tracks, racing tracks (with the ghost, if you've opened the track before), Go To drives you've
          already started, and solo runs you've already started all keep going. Times and drives are saved on your
          phone and posted automatically when you're back online. Tracks and boards you've looked at stay viewable.
          Live races, finding new places and new routes need a connection.
        </Text>

        <Text style={styles.section}>SAVE MAPS FOR OFFLINE</Text>
        <Text style={styles.body}>
          With no signal the map can go blank. Save the roads of an area now, and they're drawn on the map whenever
          you're offline.
        </Text>
        <TextInput
          style={styles.input}
          placeholder="Name it (optional)"
          placeholderTextColor={colors.textMuted}
          value={name}
          onChangeText={setName}
          maxLength={40}
        />
        <View style={styles.sizes}>
          {AREA_SIZES.map((s) => (
            <Pressable key={s.km} style={[styles.size, sizeKm === s.km && styles.sizeOn]} onPress={() => setSizeKm(s.km)}>
              <Text style={[styles.sizeText, sizeKm === s.km && styles.sizeTextOn]}>{s.label}</Text>
              <Text style={styles.sizeSub}>{s.local ? "every street" : "main roads"}</Text>
            </Pressable>
          ))}
        </View>
        <Pressable style={[styles.dirtToggle, dirt && styles.dirtToggleOn]} onPress={() => setDirt((d) => !d)}>
          <Text style={[styles.dirtText, dirt && styles.dirtTextOn]}>
            {dirt ? "[x]" : "[ ]"} INCLUDE DIRT TRACKS (OFF-ROAD)
          </Text>
          <Text style={styles.sizeSub}>The 3 km size always includes them.</Text>
        </Pressable>
        {busy ? (
          <View style={styles.busy}>
            <ActivityIndicator color={colors.cyan} />
            <Text style={styles.busyText}>{busy}</Text>
          </View>
        ) : (
          <>
            <NeonButton label="SAVE THE AREA AROUND ME" onPress={saveAroundMe} disabled={offline} />
            <NeonButton
              label="SAVE AROUND MY TRACKS"
              variant="outline"
              onPress={saveMyTracks}
              disabled={offline}
              style={{ marginTop: 10 }}
            />
          </>
        )}

        <Text style={styles.section}>
          SAVED ({areas.length}/{MAX_AREAS})
        </Text>
        {areas.length === 0 ? (
          <Text style={styles.body}>No maps saved yet.</Text>
        ) : (
          areas.map((a) => (
            <View key={a.id} style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName} numberOfLines={1}>
                  {a.name}
                </Text>
                <Text style={styles.rowMeta}>
                  {a.radiusKm} km around -- {a.roads.toLocaleString()} roads -- {new Date(a.savedAt).toLocaleDateString()}
                </Text>
              </View>
              <Pressable onPress={() => remove(a)} hitSlop={10}>
                <Text style={styles.remove}>x</Text>
              </Pressable>
            </View>
          ))
        )}
        <Text style={styles.credit}>Offline road data (c) OpenStreetMap contributors (ODbL).</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingBottom: 48 },
  status: { ...panelStyle, padding: 14, borderColor: colors.cyan },
  statusOffline: { borderColor: colors.danger },
  statusTitle: { color: colors.textPrimary, fontFamily: fonts.heading, fontSize: 14, letterSpacing: 1.5 },
  statusText: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
  section: { color: colors.textMuted, fontFamily: fonts.heading, fontSize: 11, letterSpacing: 1.5, marginTop: 24, marginBottom: 8 },
  body: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: 4,
    color: colors.textPrimary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 10,
  },
  sizes: { flexDirection: "row", gap: 8, marginBottom: 12 },
  size: { flex: 1, ...panelStyle, paddingVertical: 10, alignItems: "center" },
  sizeOn: { borderColor: colors.cyan, backgroundColor: colors.cyanDim },
  sizeText: { color: colors.textSecondary, fontFamily: fonts.heading, fontSize: 13 },
  sizeTextOn: { color: colors.cyan },
  sizeSub: { color: colors.textMuted, fontSize: 10, marginTop: 3 },
  dirtToggle: { ...panelStyle, padding: 10, marginBottom: 12 },
  dirtToggleOn: { borderColor: "#c8894a" },
  dirtText: { color: colors.textSecondary, fontSize: 12, fontWeight: "800", letterSpacing: 1 },
  dirtTextOn: { color: "#e3ac5f" },
  busy: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14 },
  busyText: { color: colors.textSecondary, fontSize: 13, flex: 1 },
  row: { ...panelStyle, flexDirection: "row", alignItems: "center", padding: 12, marginBottom: 8, gap: 10 },
  rowName: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  rowMeta: { color: colors.textMuted, fontSize: 11, marginTop: 3 },
  remove: { color: colors.danger, fontSize: 16, fontWeight: "900" },
  credit: { color: colors.textMuted, fontSize: 10, marginTop: 20, textAlign: "center" },
});
