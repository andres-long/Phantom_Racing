// Which way you're going, for your car icon and the heading-up map / minimap.
//
// Phones are bad at this on their own: many Android phones report a GPS
// heading of exactly 0 (north) whenever they don't really know, the heading
// is junk at low speed, and the direction between two consecutive fixes
// swings about with a few metres of GPS wobble. So the course here comes
// from the road you've actually covered -- the bearing from where you were
// ~20 m of driving ago to where you are now -- and the GPS heading only
// sharpens it when you're moving properly and the two agree. Then it's
// smoothed a little so the icon turns instead of twitching.
import { haversine } from "./geo";
import type { LatLng } from "./geo";

// How far back along your path the movement bearing looks.
const LOOKBACK_M = 20;
// Ignore fixes closer than this to the last kept one (wobble while slow).
const MIN_STEP_M = 3;
// The path kept, in metres.
const TRAIL_M = 80;
// Moving at least this fast (km/h) before anything changes.
const MIN_MOVING_KMH = 3;
// GPS heading is trusted from this speed up, if it agrees with movement.
const GPS_MIN_KMH = 12;
const GPS_AGREE_DEG = 45;
// After a long gap (tunnel, phone locked without background GPS) the old
// path says nothing about now.
const STALE_MS = 30000;

export function bearingDeg(a: LatLng, b: LatLng) {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(toRad(b.lng - a.lng)) * Math.cos(toRad(b.lat));
  const x =
    Math.cos(toRad(a.lat)) * Math.sin(toRad(b.lat)) -
    Math.sin(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.cos(toRad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

// Smallest angle between two bearings, 0-180.
export function angleDiff(a: number, b: number) {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

// Signed turn from a to b, -180..180 (positive = clockwise / right).
export function signedTurn(a: number, b: number) {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

// Part of the way from a to b, the short way round.
function lerpAngle(a: number, b: number, f: number) {
  return (a + signedTurn(a, b) * f + 360) % 360;
}

type TrailPoint = LatLng & { t: number; d: number };

export class CourseTracker {
  private trail: TrailPoint[] = [];
  private course: number | null = null;

  get value() {
    return this.course;
  }

  reset() {
    this.trail = [];
    this.course = null;
  }

  // One fix. `speedKmh` null = unknown (worked out from the path instead).
  // Returns the course (degrees from north), or null until there is one.
  update(pos: LatLng, gpsHeading?: number | null, speedKmh?: number | null, t: number = Date.now()): number | null {
    const last = this.trail[this.trail.length - 1];
    if (last && t - last.t > STALE_MS) this.trail = [];
    const prev = this.trail[this.trail.length - 1];
    if (!prev) {
      this.trail.push({ ...pos, t, d: 0 });
    } else {
      const step = haversine(prev, pos);
      if (step >= MIN_STEP_M) {
        this.trail.push({ lat: pos.lat, lng: pos.lng, t, d: prev.d + step });
        const total = prev.d + step;
        while (this.trail.length > 2 && total - this.trail[1].d > TRAIL_M) this.trail.shift();
      }
    }

    const head = this.trail[this.trail.length - 1];
    // Speed: as reported, or from the path over the last few seconds.
    let speed = speedKmh ?? null;
    if (speed == null && this.trail.length >= 2) {
      const from = this.trail[Math.max(0, this.trail.length - 4)];
      const dt = (head.t - from.t) / 1000;
      speed = dt > 0 ? ((head.d - from.d) / dt) * 3.6 : 0;
    }

    // Movement bearing: from ~20 m back along the path. Only if that point
    // is really behind you (not a cloud of wobble around a parked car).
    let move: number | null = null;
    if (this.trail.length >= 2 && head.d >= LOOKBACK_M * 0.75) {
      let back = this.trail[0];
      for (let i = this.trail.length - 2; i >= 0; i--) {
        back = this.trail[i];
        if (head.d - back.d >= LOOKBACK_M) break;
      }
      const pathM = head.d - back.d;
      const straightM = haversine(back, head);
      if (pathM >= LOOKBACK_M * 0.75 && straightM >= pathM * 0.6) move = bearingDeg(back, head);
    }

    const moving = speed == null ? move != null : speed >= MIN_MOVING_KMH;
    if (!moving) return this.course;

    let gps = gpsHeading != null && gpsHeading >= 0 && speed != null && speed >= GPS_MIN_KMH ? gpsHeading % 360 : null;
    // A heading of exactly 0 is usually "don't know" -- only believe it
    // when the movement says north too; and any heading the movement
    // disagrees with loses.
    if (gps === 0 && (move == null || angleDiff(move, 0) > GPS_AGREE_DEG)) gps = null;
    if (gps != null && move != null && angleDiff(gps, move) > GPS_AGREE_DEG) gps = null;

    let target: number | null = null;
    if (gps != null && move != null) target = lerpAngle(move, gps, 0.5);
    else if (move != null) target = move;
    else if (gps != null && this.course != null && angleDiff(gps, this.course) <= 60) target = gps;
    if (target == null) return this.course;

    // Turn towards it rather than snapping (faster when the change is big,
    // so a real turn isn't left behind).
    if (this.course == null) this.course = target;
    else {
      const diff = angleDiff(this.course, target);
      this.course = lerpAngle(this.course, target, diff > 60 ? 0.85 : 0.6);
    }
    return this.course;
  }
}
