import React, { useMemo } from "react";
import { View, StyleSheet, Dimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors, getThemeName } from "../theme";

const { width, height } = Dimensions.get("window");
const SPACING = 32;

// The backdrop behind a screen's content, in the look in use:
//  - tron: a glowing grid floor;
//  - agent: nothing at all, plain black;
//  - offroad: contour lines, like a topo map of rough country.
// Not used on the map screens, where the live map fills that role.
export default function GridBackground() {
  const theme = getThemeName();
  // Agent: plain black. Less is more.
  if (theme === "agent") return null;
  if (theme === "offroad") return <Contours />;
  return <TronGrid />;
}

function TronGrid() {
  const verticals = useMemo(() => Math.ceil(width / SPACING) + 1, []);
  const horizontals = useMemo(() => Math.ceil(height / SPACING) + 1, []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: verticals }).map((_, i) => (
        <View key={`v${i}`} style={[styles.vLine, { left: i * SPACING }]} />
      ))}
      {Array.from({ length: horizontals }).map((_, i) => (
        <View key={`h${i}`} style={[styles.hLine, { top: i * SPACING }]} />
      ))}
    </View>
  );
}

// Wobbly closed-ish lines, generated once from a fixed seed so every
// screen gets the same terrain.
function Contours() {
  const paths = useMemo(() => {
    let seed = 11;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const out: string[] = [];
    const rows = Math.ceil(height / 46) + 2;
    for (let r = 0; r < rows; r++) {
      const baseY = r * 46 + rnd() * 10;
      let d = `M-10,${baseY.toFixed(1)}`;
      const amp = 8 + rnd() * 14;
      const phase = rnd() * Math.PI * 2;
      const freq = 0.012 + rnd() * 0.01;
      for (let x = 0; x <= width + 20; x += 20) {
        const y = baseY + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase * 1.3) * amp * 0.35;
        d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
      }
      out.push(d);
    }
    return out;
  }, []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        {paths.map((d, i) => (
          <Path key={i} d={d} stroke={colors.grid} strokeWidth={i % 5 === 0 ? 2 : 1.2} fill="none" />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  vLine: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: colors.grid },
  hLine: { position: "absolute", left: 0, right: 0, height: 1, backgroundColor: colors.grid },
});
