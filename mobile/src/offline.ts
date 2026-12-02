// Offline mode: the app keeps working with no signal (tunnels, mountains,
// no data plan abroad).
//  - Knowing when we're offline: any request that can't reach the server
//    flips us offline; while offline the server is pinged every 15 s, and
//    the first answer flips us back.
//  - Remembering what you've seen: answers to the read-only requests that
//    matter on the road (tracks, leaderboards, ghosts, your stats) are kept
//    on the phone, and served from there when the server can't be reached.
//  - Never losing a drive: runs, Go To trips, new tracks and solo results
//    finished with no signal go into an outbox on the phone, and are sent in
//    order once we're back online. The server dates them by when they were
//    driven, not when they arrived.
import { useEffect, useState } from "react";
import * as FileSystem from "expo-file-system/legacy";

const DIR = `${FileSystem.documentDirectory ?? ""}offline/`;
const CACHE_DIR = `${DIR}cache/`;
const OUTBOX_FILE = `${DIR}outbox.json`;
const PING_MS = 15000;

// ---- Online / offline ---------------------------------------------------

let offline = false;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let pingFn: (() => Promise<boolean>) | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

// The api client tells us how to check the server (avoids an import cycle).
export function setPing(fn: () => Promise<boolean>) {
  pingFn = fn;
}

export function isOffline() {
  return offline;
}

export function markOffline() {
  if (offline) return;
  offline = true;
  emit();
  if (!pingTimer) {
    pingTimer = setInterval(async () => {
      if (!pingFn) return;
      try {
        if (await pingFn()) markOnline();
      } catch {}
    }, PING_MS);
  }
}

export function markOnline() {
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  if (!offline) return;
  offline = false;
  emit();
  flushOutbox();
}

// ---- Cached answers --------------------------------------------------------

let dirsReady: Promise<void> | null = null;
function ensureDirs() {
  if (!dirsReady) {
    dirsReady = (async () => {
      try {
        await FileSystem.makeDirectoryAsync(CACHE_DIR, { intermediates: true });
      } catch {}
    })();
  }
  return dirsReady;
}

// A short, file-name-safe key for a request path.
export function cacheKey(path: string) {
  let h1 = 0x811c9dc5;
  let h2 = 0;
  for (let i = 0; i < path.length; i++) {
    const c = path.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 31) + c) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
}

// Worth keeping for the road: tracks, their boards and ghosts, your stats.
const CACHEABLE = [
  /^\/api\/segments(\?|$)/,
  /^\/api\/segments\/[^/?]+(\?|$)/,
  /^\/api\/segments\/[^/]+\/(leaderboard|checkpoints|ghost)/,
  /^\/api\/users\/[^/]+\/(runs|trips|races|solo|top-speed)(\?|$)/,
  /^\/api\/stats\/global/,
];

export function isCacheable(path: string) {
  return CACHEABLE.some((r) => r.test(path));
}

export async function saveCached(path: string, data: unknown) {
  try {
    await ensureDirs();
    await FileSystem.writeAsStringAsync(`${CACHE_DIR}${cacheKey(path)}.json`, JSON.stringify(data));
  } catch {}
}

export async function readCached<T>(path: string): Promise<T | undefined> {
  try {
    const raw = await FileSystem.readAsStringAsync(`${CACHE_DIR}${cacheKey(path)}.json`);
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

// ---- The outbox -----------------------------------------------------------

export type OutboxKind = "run" | "trip" | "segment" | "solo" | "drawn";
export type OutboxItem = {
  id: string;
  kind: OutboxKind;
  // What it was, for the banner / notices ("Run on Main St").
  label: string;
  // The arguments for the api call, in order.
  args: unknown[];
  savedAt: number;
};

let outbox: OutboxItem[] = [];
let loaded: Promise<void> | null = null;
let flushing = false;
// Sent since the last time anyone asked, and any the server refused.
let lastFlush = { sent: 0, refused: [] as { label: string; error: string }[], at: 0 };
let sender: ((item: OutboxItem) => Promise<unknown>) | null = null;

function loadOutbox() {
  if (!loaded) {
    loaded = (async () => {
      try {
        const raw = await FileSystem.readAsStringAsync(OUTBOX_FILE);
        const list = JSON.parse(raw);
        if (Array.isArray(list)) outbox = list;
      } catch {}
    })();
  }
  return loaded;
}

async function saveOutbox() {
  try {
    await ensureDirs();
    await FileSystem.writeAsStringAsync(OUTBOX_FILE, JSON.stringify(outbox));
  } catch {}
}

// The api client tells us how to send each kind (avoids an import cycle).
export function setOutboxSender(fn: (item: OutboxItem) => Promise<unknown>) {
  sender = fn;
}

export async function queueOffline(kind: OutboxKind, label: string, args: unknown[]) {
  await loadOutbox();
  outbox.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, kind, label, args, savedAt: Date.now() });
  await saveOutbox();
  emit();
}

export function getOutbox() {
  return outbox;
}

export function getLastFlush() {
  return lastFlush;
}

// Is this error "couldn't reach the server" (so: keep it for later) rather
// than the server saying no?
export function isNetworkError(e: unknown) {
  return !!(e && typeof e === "object" && (e as { network?: boolean }).network);
}

// Send everything waiting, oldest first. Stops at the first sign we're
// offline again; anything the server refuses is dropped (and reported).
export async function flushOutbox() {
  if (flushing || !sender) return;
  await loadOutbox();
  if (outbox.length === 0) return;
  flushing = true;
  emit();
  let sent = 0;
  const refused: { label: string; error: string }[] = [];
  try {
    while (outbox.length > 0) {
      const item = outbox[0];
      try {
        await sender(item);
        sent += 1;
      } catch (e) {
        if (isNetworkError(e)) break;
        refused.push({ label: item.label, error: e instanceof Error ? e.message : String(e) });
      }
      outbox.shift();
      await saveOutbox();
      emit();
    }
  } finally {
    flushing = false;
    if (sent > 0 || refused.length > 0) lastFlush = { sent, refused, at: Date.now() };
    emit();
  }
}

export function isFlushing() {
  return flushing;
}

// For screens: re-render when any of this changes.
export function useOfflineState() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const l = () => setTick((n) => n + 1);
    listeners.add(l);
    loadOutbox().then(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return { offline, waiting: outbox.length, flushing, lastFlush };
}

// On start-up: anything left from last time goes out as soon as it can.
loadOutbox().then(() => {
  if (outbox.length > 0) setTimeout(() => flushOutbox(), 3000);
});
