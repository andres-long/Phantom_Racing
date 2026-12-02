import type { LatLng } from "./types";
import { haversine } from "./utils/geo";

// Within this of a flag counts as reaching it (GPS out on open ground can
// wander a bit, and there's no road to snap to).
export const FLAG_RADIUS_M = 25;

// Off-road solo runs: no roads to follow, just flags. "To the flag" is a
// straight line to a flag the distance away; "flag & back" goes out to a
// flag halfway and back to where you started. Progress is how much closer
// you are to the flag you're heading for (never goes backwards), so any
// line across the ground is fine -- you're racing the clock to the flag.
// Same shape of answer as CourseFollower, so the solo screen can use either.
export class OffroadCourse {
  private readonly start: LatLng;
  private readonly turn: LatLng | null;
  private readonly finish: LatLng;
  private leg = 0; // 0: heading out (to the turn flag or the finish), 1: heading back
  private covered = 0;
  readonly targetM: number;
  readonly isLoop: boolean;
  reroutes = 0;

  // `course` from the server: [start, flag] or [start, turn flag, start].
  constructor(course: LatLng[], targetM: number) {
    this.start = course[0];
    this.isLoop = course.length >= 3;
    this.turn = this.isLoop ? course[1] : null;
    this.finish = course[course.length - 1];
    this.targetM = targetM;
  }

  get points() {
    return this.isLoop ? [this.start, this.turn as LatLng, this.finish] : [this.start, this.finish];
  }

  // The flag you're heading for now, and how far off it is.
  nextFlag(p: LatLng) {
    const flag = this.isLoop && this.leg === 0 ? (this.turn as LatLng) : this.finish;
    return { flag, distanceM: haversine(p, flag), isTurn: this.isLoop && this.leg === 0 };
  }

  update(p: LatLng, _t?: number) {
    let finished = false;
    if (this.isLoop) {
      const half = this.targetM / 2;
      if (this.leg === 0) {
        const d = haversine(p, this.turn as LatLng);
        this.covered = Math.max(this.covered, Math.min(half, half - d));
        if (d <= FLAG_RADIUS_M) {
          this.leg = 1;
          this.covered = Math.max(this.covered, half);
        }
      } else {
        const d = haversine(p, this.finish);
        this.covered = Math.max(this.covered, Math.min(this.targetM, this.targetM - d));
        if (d <= FLAG_RADIUS_M) finished = true;
      }
    } else {
      const d = haversine(p, this.finish);
      this.covered = Math.max(this.covered, Math.min(this.targetM, this.targetM - d));
      if (d <= FLAG_RADIUS_M) finished = true;
    }
    if (finished) this.covered = this.targetM;
    return { coveredM: Math.max(0, this.covered), finished, rerouted: false, needsReroute: false };
  }

  // Nothing to re-route: any way across the ground is fine.
  async reroute(_from: LatLng): Promise<boolean> {
    return false;
  }
}
