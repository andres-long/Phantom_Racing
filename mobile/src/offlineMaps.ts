// Offline maps: the roads of an area, saved on the phone so the map still
// shows where you can drive with no signal.
//
// Google's map pictures can't be saved ahead of time (Google's terms don't
// allow it -- the map only keeps what it showed recently, by itself). So
// the saved roads come from OpenStreetMap instead (free map data you're
// allowed to keep, credited "(c) OpenStreetMap contributors"), fetched
// once per area from the Overpass API, simplified, and drawn as lines on
// the map whenever the app is offline (see components/OfflineRoads).
import * as FileSystem from "expo-file-system/legacy";
import { haversine } from "./utils/geo";
import type { LatLng } from "./types";

const DIR = `${FileSystem.documentDirectory ?? ""}offline/maps/`;
const INDEX_FILE = `${DIR}index.json`;
// Public Overpass servers, tried in turn (one may be busy or down).
const OVERPASS_URLS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];
// Overpass asks apps to say who they are.
const USER_AGENT = "PhantomRacing/1.0 (offline road maps)";
export const MAX_AREAS = 12;

// Road classes kept, from biggest to smallest.
export type RoadClass = "major" | "minor" | "local";
const MAJOR = ["motorway", "motorway_link", "trunk", "trunk_link", "primary", "primary_link"];
const MINOR = ["secondary", "secondary_link", "tertiary", "tertiary_link"];
const LOCAL = ["unclassified", "residential", "living_street", "track"];

// Small areas get every street; big ones just the main roads (a whole city
// of side streets would be too much to download and draw).
export const AREA_SIZES = [
  { km: 3, label: "3 KM", local: true },
  { km: 8, label: "8 KM", local: false },
  { km: 20, label: "20 KM", local: false },
];

export type SavedArea = {
  id: string;
  name: string;
  center: LatLng;
  radiusKm: number;
  roads: number;
  savedAt: number;
};

// One road: its class, bounding box (for quick "is it near me"), and points
// as [lat, lng, lat, lng, ...] rounded to ~1 m.
export type Road = { c: RoadClass; b: [number, number, number, number]; p: number[] };

let index: SavedArea[] | null = null;
const areaCache = new Map<string, Road[]>();

async function ensureDir() {
  try {
    await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  } catch {}
}

export async function listAreas(): Promise<SavedArea[]> {
  if (index) return index;
  try {
    index = JSON.parse(await FileSystem.readAsStringAsync(INDEX_FILE)) as SavedArea[];
  } catch {
    index = [];
  }
  return index;
}

async function saveIndex() {
  await ensureDir();
  await FileSystem.writeAsStringAsync(INDEX_FILE, JSON.stringify(index ?? []));
}

// Keep only the points that matter (Douglas-Peucker, ~4 m).
export function simplify(points: LatLng[], toleranceM = 4): LatLng[] {
  if (points.length <= 2) return points;
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  const lat0 = points[0].lat;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ax = points[a].lng * kx;
    const ay = points[a].lat * ky;
    const bx = points[b].lng * kx;
    const by = points[b].lat * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy || 1;
    let worst = -1;
    let worstD = 0;
    for (let i = a + 1; i < b; i++) {
      const px = points[i].lng * kx;
      const py = points[i].lat * ky;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > worstD) {
        worstD = d;
        worst = i;
      }
    }
    if (worst > 0 && worstD > toleranceM) {
      keep[worst] = true;
      stack.push([a, worst], [worst, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

// Turn an Overpass "out geom" answer into compact roads.
export function parseOverpass(json: any): Road[] {
  const roads: Road[] = [];
  for (const el of json?.elements ?? []) {
    if (el.type !== "way" || !Array.isArray(el.geometry) || el.geometry.length < 2) continue;
    const hw: string = el.tags?.highway ?? "";
    const c: RoadClass | null = MAJOR.includes(hw) ? "major" : MINOR.includes(hw) ? "minor" : LOCAL.includes(hw) ? "local" : null;
    if (!c) continue;
    const pts = simplify(el.geometry.map((g: any) => ({ lat: g.lat, lng: g.lon })));
    let s = 90;
    let w = 180;
    let n = -90;
    let e = -180;
    const p: number[] = [];
    for (const q of pts) {
      p.push(Math.round(q.lat * 1e5) / 1e5, Math.round(q.lng * 1e5) / 1e5);
      s = Math.min(s, q.lat);
      n = Math.max(n, q.lat);
      w = Math.min(w, q.lng);
      e = Math.max(e, q.lng);
    }
    roads.push({ c, b: [s, w, n, e], p });
  }
  return roads;
}

// Download and keep the roads within `radiusKm` of `center`.
// `dirt`: also keep dirt tracks (always included in the small size).
export async function saveArea(name: string, center: LatLng, radiusKm: number, dirt = false): Promise<SavedArea> {
  const size = AREA_SIZES.find((a) => a.km === radiusKm) ?? AREA_SIZES[0];
  const classes = [...MAJOR, ...MINOR, ...(size.local ? LOCAL : dirt ? ["track"] : [])].join("|");
  const query = `[out:json][timeout:90];way["highway"~"^(${classes})$"](around:${Math.round(
    radiusKm * 1000
  )},${center.lat.toFixed(5)},${center.lng.toFixed(5)});out geom;`;
  let json: any = null;
  let lastError = "Couldn't download the map -- check your connection.";
  for (const url of OVERPASS_URLS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": USER_AGENT,
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) {
        lastError = res.status === 429 ? "The map servers are busy -- try again in a minute." : `Map download failed (${res.status}).`;
        continue;
      }
      json = await res.json();
      break;
    } catch {
      lastError = controller.signal.aborted
        ? "The map download took too long -- try a smaller area."
        : "Couldn't download the map -- check your connection.";
    } finally {
      clearTimeout(timer);
    }
  }
  if (!json) throw new Error(lastError);
  const roads = parseOverpass(json);
  if (roads.length === 0) throw new Error("No roads found there.");
  const area: SavedArea = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || "Saved area",
    center,
    radiusKm,
    roads: roads.length,
    savedAt: Date.now(),
  };
  await ensureDir();
  await FileSystem.writeAsStringAsync(`${DIR}${area.id}.json`, JSON.stringify(roads));
  areaCache.set(area.id, roads);
  const list = await listAreas();
  index = [area, ...list].slice(0, MAX_AREAS);
  // Anything pushed off the end is deleted.
  for (const old of list.slice(MAX_AREAS - 1)) {
    FileSystem.deleteAsync(`${DIR}${old.id}.json`, { idempotent: true }).catch(() => {});
    areaCache.delete(old.id);
  }
  await saveIndex();
  return area;
}

export async function deleteArea(id: string) {
  const list = await listAreas();
  index = list.filter((a) => a.id !== id);
  areaCache.delete(id);
  await FileSystem.deleteAsync(`${DIR}${id}.json`, { idempotent: true }).catch(() => {});
  await saveIndex();
}

async function roadsOf(area: SavedArea): Promise<Road[]> {
  const hit = areaCache.get(area.id);
  if (hit) return hit;
  try {
    const roads = JSON.parse(await FileSystem.readAsStringAsync(`${DIR}${area.id}.json`)) as Road[];
    areaCache.set(area.id, roads);
    return roads;
  } catch {
    return [];
  }
}

// The saved roads near a point (from every area that covers it), biggest
// roads first, at most `max` of them -- for drawing.
export async function roadsNear(p: LatLng, radiusM: number, max = 900): Promise<Road[]> {
  const areas = (await listAreas()).filter((a) => haversine(a.center, p) < a.radiusKm * 1000 + radiusM);
  if (areas.length === 0) return [];
  const dLat = radiusM / 110540;
  const dLng = radiusM / (111320 * Math.cos((p.lat * Math.PI) / 180));
  const s = p.lat - dLat;
  const n = p.lat + dLat;
  const w = p.lng - dLng;
  const e = p.lng + dLng;
  const out: Road[] = [];
  for (const a of areas) {
    for (const r of await roadsOf(a)) {
      if (r.b[2] < s || r.b[0] > n || r.b[3] < w || r.b[1] > e) continue;
      out.push(r);
    }
  }
  const rank = { major: 0, minor: 1, local: 2 } as const;
  out.sort((x, y) => rank[x.c] - rank[y.c]);
  return out.slice(0, max);
}
