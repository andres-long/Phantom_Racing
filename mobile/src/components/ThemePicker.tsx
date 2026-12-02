import React from "react";
import { View, Text, StyleSheet, Pressable, Alert } from "react-native";
import { THEMES, themePreview, getThemeName, ThemeName } from "../theme";
import { chooseTheme } from "../themeChoice";

// Pick the app's look: each card is drawn in that look's own colours and
// type, so you see what you're getting. Choosing one restarts the app.
export default function ThemePicker() {
  const current = getThemeName();
  const pick = (name: ThemeName) => {
    if (name === current) return;
    Alert.alert("Switch look?", "The app restarts to apply it. Anything you're recording keeps going.", [
      { text: "Cancel", style: "cancel" },
      { text: "Switch", onPress: () => chooseTheme(name) },
    ]);
  };
  return (
    <View style={styles.row}>
      {THEMES.map((t) => {
        const p = themePreview(t.key);
        const active = t.key === current;
        return (
          <Pressable
            key={t.key}
            onPress={() => pick(t.key)}
            style={[
              styles.card,
              { backgroundColor: p.bg, borderColor: active ? p.cyan : p.panelBorder },
              active && styles.cardActive,
            ]}
          >
            <View style={styles.swatches}>
              <View style={[styles.swatch, { backgroundColor: p.cyan }]} />
              <View style={[styles.swatch, { backgroundColor: p.racePrimary }]} />
              <View style={[styles.swatch, { backgroundColor: p.gold }]} />
            </View>
            <Text style={[styles.name, { color: p.textPrimary, fontFamily: p.font }]}>{t.label}</Text>
            <Text style={[styles.blurb, { color: p.textSecondary }]} numberOfLines={3}>
              {t.blurb}
            </Text>
            {active && <Text style={[styles.inUse, { color: p.cyan }]}>IN USE</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 8, marginTop: 8 },
  card: { flex: 1, borderWidth: 1, borderRadius: 4, padding: 10, minHeight: 128 },
  cardActive: { borderWidth: 2 },
  swatches: { flexDirection: "row", gap: 4, marginBottom: 8 },
  swatch: { width: 14, height: 14, borderRadius: 7 },
  name: { fontSize: 13, letterSpacing: 1 },
  blurb: { fontSize: 10, marginTop: 4, lineHeight: 14 },
  inUse: { fontSize: 9, fontWeight: "900", letterSpacing: 1, marginTop: "auto", paddingTop: 6 },
});
