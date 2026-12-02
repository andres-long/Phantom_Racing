import React from "react";
import Svg, { Path } from "react-native-svg";
import { colors } from "../theme";
import type { TurnKind } from "../utils/turns";

// A sat-nav style turn arrow: a stem coming up from the bottom and bending
// off the way you need to go.
const PATHS: Record<TurnKind, string> = {
  left: "M17 22 V13 Q17 9 13 9 H7 M10 5 L6 9 L10 13",
  right: "M7 22 V13 Q7 9 11 9 H17 M14 5 L18 9 L14 13",
  "slight-left": "M15 22 V14 L8 6 M8 11 V6 H13",
  "slight-right": "M9 22 V14 L16 6 M16 11 V6 H11",
  "sharp-left": "M17 22 V8 L8 17 M8 11 V17 H14",
  "sharp-right": "M7 22 V8 L16 17 M16 11 V17 H10",
  "u-turn": "M16 22 V9 Q16 4 11.5 4 Q7 4 7 9 V14 M4 11 L7 14.5 L10 11",
};

export default function TurnArrow({ kind, size = 34, color = colors.cyan }: { kind: TurnKind; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d={PATHS[kind]} stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}
