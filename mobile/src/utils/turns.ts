// The next turn on a route, worked out from the route's own shape (the
// directions we get back are just a line, no turn list): walk ahead from
// where you are, and the first place the road bends sharply is the turn.
import type { LatLng } from "./geo";
import { bearingDeg, signedTurn } from "./course";

export type TurnKind = "left" | "right" | "slight-left" | "slight-right" | "sharp-left" | "sharp-right" | "u-turn";
export type NextTurn = { kind: TurnKind; distanceM: number } | null;

// The bend is measured between the road this far before and after a point.
const ARM_M = 25;
// Less than this isn't a turn, just the road curving.
const MIN_TURN_DEG = 35;
// Look this far ahead at most.
const LOOKAHEAD_M = 3000;

// Point at a distance along the line (cum = cumulative distances).
function at(points: LatLng[], cum: number[], d: number): LatLng {
  if (d <= 0) return points[0];
  const end = cum[cum.length - 1];
  if (d >= end) return points[points.length - 1];
  let lo = 0;
  let hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= d) lo = mid;
    else hi = mid;
  }
  const seg = cum[hi] - cum[lo] || 1;
  const f = (d - cum[lo]) / seg;
  return {
    lat: points[lo].lat + (points[hi].lat - points[lo].lat) * f,
    lng: points[lo].lng + (points[hi].lng - points[lo].lng) * f,
  };
}

function kindOf(turn: number): TurnKind {
  const a = Math.abs(turn);
  const side = turn > 0 ? "right" : "left";
  if (a >= 150) return "u-turn";
  if (a >= 110) return side === "right" ? "sharp-right" : "sharp-left";
  if (a < 55) return side === "right" ? "slight-right" : "slight-left";
  return side;
}

// `alongM`: how far along the route you are now.
export function nextTurn(points: LatLng[], cum: number[], alongM: number): NextTurn {
  if (points.length < 3 || cum.length !== points.length) return null;
  const end = cum[cum.length - 1];
  const limit = Math.min(end - ARM_M, alongM + LOOKAHEAD_M);
  // Check every route point ahead (where the line can bend), plus regular
  // steps on long straight stretches.
  let best: { turn: number; d: number } | null = null;
  for (let i = 1; i < points.length - 1; i++) {
    const d = cum[i];
    if (d < alongM + 5 || d < ARM_M) continue;
    if (d > limit) break;
    const before = at(points, cum, d - ARM_M);
    const after = at(points, cum, d + ARM_M);
    const turn = signedTurn(bearingDeg(before, points[i]), bearingDeg(points[i], after));
    if (Math.abs(turn) >= MIN_TURN_DEG) {
      // Several route points can sit on one corner: keep going while the
      // bend is still building, take the sharpest point of it.
      if (!best || (d - best.d < ARM_M * 1.5 && Math.abs(turn) > Math.abs(best.turn))) {
        best = { turn, d };
        continue;
      }
      if (d - best.d >= ARM_M * 1.5) break;
    } else if (best && d - best.d >= ARM_M * 1.5) break;
  }
  if (!best) return null;
  return { kind: kindOf(best.turn), distanceM: Math.max(0, best.d - alongM) };
}

export function turnLabel(kind: TurnKind) {
  switch (kind) {
    case "left":
      return "TURN LEFT";
    case "right":
      return "TURN RIGHT";
    case "slight-left":
      return "KEEP LEFT";
    case "slight-right":
      return "KEEP RIGHT";
    case "sharp-left":
      return "SHARP LEFT";
    case "sharp-right":
      return "SHARP RIGHT";
    case "u-turn":
      return "U-TURN";
  }
}
