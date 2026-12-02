import React, { useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput, Alert, ActivityIndicator } from "react-native";
import { useUser } from "../context/UserContext";
import { Car, CarType } from "../types";
import { CAR_TYPES, carLabel, carTypeLabel } from "../utils/car";
import { colors, fonts, panelStyle } from "../theme";
import NeonButton from "./NeonButton";

const MAX_VEHICLES = 10;

type Draft = { id?: string; make: string; model: string; year: string; hp: string; type: CarType };
const EMPTY: Draft = { make: "", model: "", year: "", hp: "", type: "car" };

// Your garage: every vehicle you drive (make, model, year, horsepower,
// type), and which one you're in right now. The one you're in is what
// HP-matched racing uses and what shows next to your name.
export default function GarageEditor() {
  const { user, setGarage } = useUser();
  const garage: Car[] = user?.garage?.length ? user.garage : user?.car ? [user.car] : [];
  const activeId = user?.car?.id ?? garage[0]?.id ?? null;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async (cars: Car[], active: string | null) => {
    setBusy(true);
    try {
      await setGarage(cars, active);
      return true;
    } catch (e: any) {
      Alert.alert("Couldn't save your garage", e.message || "Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onSaveDraft = async () => {
    if (!draft) return;
    const hp = Math.round(Number(draft.hp));
    if (!Number.isFinite(hp) || hp < 1 || hp > 2000) {
      Alert.alert("Horsepower", "Enter the horsepower as a number, like 300.");
      return;
    }
    const maxYear = new Date().getFullYear() + 1;
    const year = draft.year ? Math.round(Number(draft.year)) : undefined;
    if (year != null && (!Number.isFinite(year) || year < 1900 || year > maxYear)) {
      Alert.alert("Year", `Enter a year from 1900 to ${maxYear}, or leave it empty.`);
      return;
    }
    const car: Car = {
      ...(draft.id ? { id: draft.id } : {}),
      make: draft.make.trim(),
      model: draft.model.trim(),
      hp,
      ...(year ? { year } : {}),
      type: draft.type,
    };
    const next = draft.id ? garage.map((c) => (c.id === draft.id ? car : c)) : [...garage, car];
    // A brand-new first vehicle is the one you're driving.
    const ok = await save(next, activeId);
    if (ok) setDraft(null);
  };

  const remove = (car: Car) => {
    Alert.alert("Remove vehicle?", carLabel(car), [
      { text: "Keep", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => {
          const next = garage.filter((c) => c !== car);
          save(next, car.id === activeId ? next[0]?.id ?? null : activeId);
        },
      },
    ]);
  };

  const edit = (car: Car) =>
    setDraft({
      id: car.id,
      make: car.make,
      model: car.model,
      year: car.year ? String(car.year) : "",
      hp: String(car.hp),
      type: car.type ?? "car",
    });

  return (
    <View>
      {garage.length === 0 && !draft && (
        <Text style={styles.empty}>No vehicles yet -- add the one you drive.</Text>
      )}
      {garage.map((car, i) => {
        const active = car.id ? car.id === activeId : i === 0;
        return (
          <View key={car.id ?? i} style={[styles.row, active && styles.rowActive]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {carLabel(car)}
              </Text>
              <Text style={styles.meta}>
                {[carTypeLabel(car.type), active ? "DRIVING NOW" : ""].filter(Boolean).join("  ·  ")}
              </Text>
            </View>
            {!active && car.id && (
              <Pressable style={styles.drive} onPress={() => save(garage, car.id!)} disabled={busy} hitSlop={6}>
                <Text style={styles.driveText}>DRIVE</Text>
              </Pressable>
            )}
            <Pressable onPress={() => edit(car)} disabled={busy} hitSlop={8}>
              <Text style={styles.link}>EDIT</Text>
            </Pressable>
            <Pressable onPress={() => remove(car)} disabled={busy} hitSlop={8}>
              <Text style={styles.remove}>x</Text>
            </Pressable>
          </View>
        );
      })}

      {draft ? (
        <View style={styles.form}>
          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Make (Ford)"
              placeholderTextColor={colors.textMuted}
              value={draft.make}
              onChangeText={(t) => setDraft({ ...draft, make: t })}
              maxLength={30}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Model (Mustang GT)"
              placeholderTextColor={colors.textMuted}
              value={draft.model}
              onChangeText={(t) => setDraft({ ...draft, model: t })}
              maxLength={40}
            />
          </View>
          <View style={styles.formRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Year (2020)"
              placeholderTextColor={colors.textMuted}
              value={draft.year}
              onChangeText={(t) => setDraft({ ...draft, year: t.replace(/[^0-9]/g, "") })}
              keyboardType="number-pad"
              maxLength={4}
            />
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="Horsepower (450)"
              placeholderTextColor={colors.textMuted}
              value={draft.hp}
              onChangeText={(t) => setDraft({ ...draft, hp: t.replace(/[^0-9]/g, "") })}
              keyboardType="number-pad"
              maxLength={4}
            />
          </View>
          <View style={styles.types}>
            {CAR_TYPES.map((t) => (
              <Pressable
                key={t.key}
                style={[styles.typeChip, draft.type === t.key && styles.typeChipOn]}
                onPress={() => setDraft({ ...draft, type: t.key })}
              >
                <Text style={[styles.typeText, draft.type === t.key && styles.typeTextOn]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.formRow}>
            <Pressable style={styles.cancel} onPress={() => setDraft(null)} disabled={busy}>
              <Text style={styles.cancelText}>CANCEL</Text>
            </Pressable>
            <Pressable style={styles.saveBtn} onPress={onSaveDraft} disabled={busy}>
              {busy ? (
                <ActivityIndicator color={colors.bg} />
              ) : (
                <Text style={styles.saveText}>{draft.id ? "SAVE VEHICLE" : "ADD VEHICLE"}</Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : (
        garage.length < MAX_VEHICLES && (
          <NeonButton label="+ ADD A VEHICLE" variant="outline" onPress={() => setDraft({ ...EMPTY })} style={{ marginTop: 10 }} />
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { color: colors.textMuted, fontSize: 13, marginTop: 6 },
  row: {
    ...panelStyle,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 8,
  },
  rowActive: { borderColor: colors.gold },
  name: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  meta: { color: colors.textMuted, fontSize: 10, fontWeight: "700", letterSpacing: 1, marginTop: 3 },
  drive: { borderWidth: 1, borderColor: colors.cyan, borderRadius: 4, paddingVertical: 5, paddingHorizontal: 8 },
  driveText: { color: colors.cyan, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
  link: { color: colors.textSecondary, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  remove: { color: colors.danger, fontSize: 15, fontWeight: "900" },
  form: { ...panelStyle, padding: 12, marginTop: 10, gap: 8 },
  formRow: { flexDirection: "row", gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: 4,
    color: colors.textPrimary,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
  },
  types: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  typeChip: { borderWidth: 1, borderColor: colors.panelBorder, borderRadius: 14, paddingVertical: 5, paddingHorizontal: 10 },
  typeChipOn: { borderColor: colors.gold, backgroundColor: colors.goldDim },
  typeText: { color: colors.textSecondary, fontSize: 10, fontWeight: "800", letterSpacing: 1 },
  typeTextOn: { color: colors.gold },
  cancel: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.panelBorder,
    borderRadius: 4,
    paddingVertical: 11,
    alignItems: "center",
  },
  cancelText: { color: colors.textSecondary, fontSize: 12, fontWeight: "800", letterSpacing: 1 },
  saveBtn: { flex: 1, backgroundColor: colors.gold, borderRadius: 4, paddingVertical: 11, alignItems: "center" },
  saveText: { color: colors.bg, fontSize: 12, fontWeight: "900", letterSpacing: 1, fontFamily: fonts.heading },
});
