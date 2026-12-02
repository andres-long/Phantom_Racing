import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useOfflineState } from "../offline";
import { colors } from "../theme";

// A thin strip at the very top while there's no connection (and drives are
// waiting to upload), and a short "uploaded" note when they've gone up.
export default function OfflineBanner() {
  const insets = useSafeAreaInsets();
  const { offline, waiting, flushing, lastFlush } = useOfflineState();
  const [shownFlushAt, setShownFlushAt] = useState(0);
  const recent = lastFlush.at > 0 && Date.now() - lastFlush.at < 8000 && lastFlush.at !== shownFlushAt;

  // The "uploaded" note goes away on its own.
  useEffect(() => {
    if (!recent) return;
    const t = setTimeout(() => setShownFlushAt(lastFlush.at), 8000 - (Date.now() - lastFlush.at));
    return () => clearTimeout(t);
  }, [recent, lastFlush.at]);

  let text: string | null = null;
  let tone = styles.offline;
  if (offline) {
    text =
      waiting > 0
        ? `OFFLINE -- ${waiting} drive${waiting === 1 ? "" : "s"} saved on your phone`
        : "OFFLINE -- drives save on your phone and upload later";
  } else if (flushing || (waiting > 0 && !offline)) {
    text = `UPLOADING ${waiting} DRIVE${waiting === 1 ? "" : "S"} SAVED OFFLINE...`;
    tone = styles.uploading;
  } else if (recent) {
    const n = lastFlush.sent;
    const bad = lastFlush.refused.length;
    text =
      n > 0
        ? `${n} DRIVE${n === 1 ? "" : "S"} SAVED OFFLINE UPLOADED${bad ? ` -- ${bad} NOT COUNTED` : ""}`
        : `${bad} DRIVE${bad === 1 ? "" : "S"} SAVED OFFLINE COULDN'T BE COUNTED`;
    tone = styles.uploading;
  }
  if (!text) return null;
  return (
    <View pointerEvents="none" style={[styles.strip, tone, { top: insets.top }]}>
      <Text style={styles.text} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    position: "absolute",
    alignSelf: "center",
    paddingVertical: 2,
    paddingHorizontal: 10,
    borderRadius: 3,
    maxWidth: "70%",
  },
  offline: { backgroundColor: colors.danger },
  uploading: { backgroundColor: colors.cyan },
  text: { color: colors.bg, fontSize: 9, fontWeight: "900", letterSpacing: 0.8 },
});
