import {
  SegmentSummary,
  CreateSegmentResponse,
  LeaderboardResponse,
  GhostProfileResponse,
  SubmitRunResponse,
  User,
  LatLng,
  PlacePrediction,
  PlaceDetails,
  DirectionsResponse,
  SubmitTripResponse,
  PresenceUser,
  MapBounds,
  RunHistoryEntry,
  TripHistoryEntry,
  RaceHistoryEntry,
  TopSpeedResponse,
  RaceChallenge,
  RaceDistanceKey,
  RaceDirectionKey,
  RaceShape,
  VoicePeer,
  VoiceSignal,
  VoiceSignalKind,
  BlockedPlayer,
  GlobalStatsMetric,
  GlobalStatsResponse,
  SoloRun,
  SoloFinishResponse,
  SoloStatsResponse,
  SoloShape,
  CheckpointsResponse,
  Car,
} from "../types";

import {
  isCacheable,
  isOffline,
  markOffline,
  markOnline,
  readCached,
  saveCached,
  setPing,
  setOutboxSender,
  OutboxItem,
} from "../offline";

// Points at the deployed backend (Render), so the app works over any
// network -- Wi-Fi or cellular data -- not just your computer's LAN. The
// free Render tier spins the server down after 15 minutes idle, so the
// first request after a quiet period can take ~30-60s to wake it back up.
export const API_BASE_URL = "https://phantom-racing.onrender.com";

// Every request has a time limit. React Native's Android networking
// (OkHttp) has NO timeout by default and allows only 5 connections to one
// host at a time -- so a handful of requests that hang (a flaky cellular
// connection, or the server waking up from sleep) used to fill every slot
// forever, and everything after them (the track list, a route) queued behind
// them indefinitely: endless spinners. Aborting frees the slot.
//
// User-initiated loads get long enough to ride out a Render cold start
// (~30-60s). Background polls (heartbeat, presence, race/voice polling) get
// a short one: they repeat every few seconds anyway, so a slow one should
// just be dropped, not left holding a connection.
const DEFAULT_TIMEOUT_MS = 60000;
const POLL_TIMEOUT_MS = 8000;

// "Couldn't reach the server" -- as opposed to the server answering no.
// Offline mode (../offline.ts) keeps these drives for later.
export class NetworkError extends Error {
  network = true;
}

async function request<T>(path: string, options: RequestInit = {}, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const isRead = !options.method || options.method === "GET";
  const cacheable = isRead && isCacheable(path);
  // Known offline: answer from what's saved on the phone straight away
  // rather than waiting on a request that can't work.
  if (cacheable && isOffline()) {
    const cached = await readCached<T>(path);
    if (cached !== undefined) return cached;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    const timedOut = controller.signal.aborted;
    // No connection at all: we're offline (a timeout may just be the
    // server waking up, so that alone doesn't count).
    if (!timedOut) markOffline();
    if (cacheable) {
      const cached = await readCached<T>(path);
      if (cached !== undefined) return cached;
    }
    if (timedOut) {
      throw new NetworkError("The server took too long to answer -- it may be waking up. Try again in a moment.");
    }
    throw new NetworkError("Couldn't reach the server -- check your connection and try again.");
  }
  markOnline();
  try {
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error((data && data.error) || `Request failed (${res.status})`);
    }
    if (cacheable) saveCached(path, data);
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}

// For background calls that repeat on a timer -- see POLL_TIMEOUT_MS.
function poll<T>(path: string, options: RequestInit = {}): Promise<T> {
  return request<T>(path, options, POLL_TIMEOUT_MS);
}

export const api = {
  // Creates a real account (racer name + password) so it -- and everything
  // tied to it -- can be logged back into from any device.
  register: (displayName: string, password: string) =>
    request<User>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ displayName, password }),
    }),

  login: (displayName: string, password: string) =>
    request<User>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ displayName, password }),
    }),

  // Live "is this racer name free?" check for the sign-up/rename forms.
  // Pass deviceId when renaming so your own current name counts as yours.
  checkNameAvailable: (name: string, deviceId?: string) =>
    poll<{ available: boolean; reason: string | null; name: string }>(
      `/api/users/name-available?name=${encodeURIComponent(name)}${
        deviceId ? `&deviceId=${encodeURIComponent(deviceId)}` : ""
      }`
    ),

  // Your car (null clears it).
  // Your vehicles, and which one you're driving now.
  setGarage: (deviceId: string, cars: Car[], activeId: string | null) =>
    request<User>(`/api/users/${deviceId}/garage`, {
      method: "PUT",
      body: JSON.stringify({ cars, activeId }),
    }),

  setCar: (deviceId: string, car: Car | null) =>
    request<User>(`/api/users/${deviceId}/car`, {
      method: "PUT",
      body: JSON.stringify({ car }),
    }),

  updateDisplayName: (deviceId: string, displayName: string) =>
    request<User>(`/api/users/${deviceId}`, {
      method: "PATCH",
      body: JSON.stringify({ displayName }),
    }),

  // `deviceId` is optional -- pass it so your own private tracks come back
  // alongside the public ones; omit it (or an anonymous caller) for the
  // public list only.
  listSegments: (deviceId?: string) =>
    request<SegmentSummary[]>(`/api/segments${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ""}`),

  getSegment: (segmentId: string, deviceId?: string) =>
    request<SegmentSummary>(
      `/api/segments/${segmentId}${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ""}`
    ),

  // `trace` is the full recorded drive (with timestamps) that defines this
  // segment -- the backend auto-submits it as the segment's first run, so
  // the response includes that run alongside the segment (see
  // CreateSegmentResponse). `isPrivate` starts the track hidden from
  // everyone but you -- toggle it later with setSegmentPrivacy.
  createSegment: (
    name: string,
    trace: { lat: number; lng: number; t: number }[],
    deviceId: string,
    maxSpeedKmh: number,
    isPrivate: boolean,
    offroad = false
  ) =>
    request<CreateSegmentResponse>("/api/segments", {
      method: "POST",
      body: JSON.stringify({ name, trace, deviceId, maxSpeedKmh, isPrivate, offroad }),
    }),

  // A track built on the map (not driven): just its line. No first run.
  createDrawnSegment: (name: string, points: LatLng[], deviceId: string, isPrivate: boolean, offroad: boolean) =>
    request<CreateSegmentResponse>("/api/segments/drawn", {
      method: "POST",
      body: JSON.stringify({ name, points, deviceId, isPrivate, offroad }),
    }),

  // Flip a track you created between private and public.
  setSegmentPrivacy: (segmentId: string, deviceId: string, isPrivate: boolean) =>
    request<SegmentSummary>(`/api/segments/${segmentId}`, {
      method: "PATCH",
      body: JSON.stringify({ deviceId, isPrivate }),
    }),

  getLeaderboard: (segmentId: string, deviceId?: string) =>
    request<LeaderboardResponse>(
      `/api/segments/${segmentId}/leaderboard${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ""}`
    ),

  // The track's four checkpoints with sector records.
  getCheckpoints: (segmentId: string, deviceId?: string) =>
    request<CheckpointsResponse>(
      `/api/segments/${segmentId}/checkpoints${deviceId ? `?deviceId=${encodeURIComponent(deviceId)}` : ""}`
    ),

  getGhost: (segmentId: string, runId?: string, deviceId?: string) => {
    const params = new URLSearchParams();
    if (runId) params.set("runId", runId);
    if (deviceId) params.set("deviceId", deviceId);
    const qs = params.toString();
    return request<GhostProfileResponse>(`/api/segments/${segmentId}/ghost${qs ? `?${qs}` : ""}`);
  },

  submitRun: (
    segmentId: string,
    deviceId: string,
    trace: { lat: number; lng: number; t: number }[],
    maxSpeedKmh: number
  ) =>
    request<SubmitRunResponse>(`/api/segments/${segmentId}/runs`, {
      method: "POST",
      body: JSON.stringify({ deviceId, trace, maxSpeedKmh }),
    }),

  getUserRuns: (deviceId: string) => request<RunHistoryEntry[]>(`/api/users/${deviceId}/runs`),

  getUserTrips: (deviceId: string) => request<TripHistoryEntry[]>(`/api/users/${deviceId}/trips`),

  getUserRaces: (deviceId: string) => request<RaceHistoryEntry[]>(`/api/users/${deviceId}/races`),

  // Your fastest speed ever, tracked whenever the app is open -- not just
  // during a recorded drive. Reported with poll() rather than the default
  // timeout: it's a background nicety, and it must never hold a connection
  // slot that something the user is waiting on could use.
  getTopSpeed: (deviceId: string) => poll<TopSpeedResponse>(`/api/users/${deviceId}/top-speed`),

  reportTopSpeed: (deviceId: string, speedKmh: number) =>
    poll<TopSpeedResponse>(`/api/users/${deviceId}/top-speed`, {
      method: "POST",
      body: JSON.stringify({ speedKmh }),
    }),

  // Everyone's lifetime stats ranked by one metric, plus your own rank.
  getGlobalStats: (metric: GlobalStatsMetric, deviceId?: string) =>
    request<GlobalStatsResponse>(
      `/api/stats/global?metric=${encodeURIComponent(metric)}${deviceId ? `&deviceId=${encodeURIComponent(deviceId)}` : ""}`
    ),

  // "Go to a place" -- destination search (Places), routing (Directions),
  // and submitting the resulting drive as a tracked trip.
  placesAutocomplete: (query: string, near?: LatLng) =>
    request<{ predictions: PlacePrediction[] }>(
      `/api/places/autocomplete?query=${encodeURIComponent(query)}${
        near ? `&lat=${near.lat}&lng=${near.lng}` : ""
      }`
    ),

  placeDetails: (placeId: string) =>
    request<PlaceDetails>(`/api/places/details?placeId=${encodeURIComponent(placeId)}`),

  getDirections: (origin: LatLng, destination: LatLng) =>
    request<DirectionsResponse>(
      `/api/directions?originLat=${origin.lat}&originLng=${origin.lng}&destLat=${destination.lat}&destLng=${destination.lng}`
    ),

  submitTrip: (
    deviceId: string,
    destinationName: string,
    destination: LatLng,
    trace: { lat: number; lng: number; t: number }[],
    maxSpeedKmh: number,
    estimatedDurationS: number | null
  ) =>
    request<SubmitTripResponse>("/api/trips", {
      method: "POST",
      body: JSON.stringify({ deviceId, destinationName, destination, trace, maxSpeedKmh, estimatedDurationS }),
    }),

  // Live presence -- "who else is using the app right now, and where."
  // sendHeartbeat is fire-and-forget from the caller's point of view (Home
  // screen swallows failures so a dropped heartbeat never surfaces as an
  // error to the driver); queryPresence takes the current visible map
  // region so the same call naturally covers "who's near me" and "who's
  // over there" after panning.
  sendHeartbeat: (
    deviceId: string,
    position: LatLng,
    heading: number | null,
    incognito: boolean,
    voiceEnabled: boolean
  ) =>
    poll<{ ok: true }>("/api/presence", {
      method: "POST",
      body: JSON.stringify({ deviceId, lat: position.lat, lng: position.lng, heading, incognito, voiceEnabled }),
    }),

  queryPresence: (deviceId: string, bounds: MapBounds) =>
    poll<{ users: PresenceUser[] }>(
      `/api/presence?deviceId=${encodeURIComponent(deviceId)}&north=${bounds.north}&south=${bounds.south}&east=${bounds.east}&west=${bounds.west}`
    ),

  // Live race challenges -- head-to-head against a specific nearby player,
  // addressed by deviceId (the same id presence markers already carry, so a
  // tap on a marker needs no extra lookup).
  createRaceChallenge: (
    fromDeviceId: string,
    toDeviceId: string,
    distanceKey: RaceDistanceKey,
    directionKey: RaceDirectionKey,
    shape: RaceShape = "road"
  ) =>
    request<RaceChallenge>("/api/races", {
      method: "POST",
      body: JSON.stringify({ fromDeviceId, toDeviceId, distanceKey, directionKey, shape }),
    }),

  getIncomingRaceChallenges: (deviceId: string) =>
    poll<RaceChallenge[]>(`/api/races/incoming?deviceId=${encodeURIComponent(deviceId)}`),

  getRaceChallenge: (raceId: string, deviceId: string) =>
    poll<RaceChallenge>(`/api/races/${raceId}?deviceId=${encodeURIComponent(deviceId)}`),

  // `position` is where the accepting racer is standing -- the server lays
  // the road course out from there, so both phones race the same stretch.
  respondToRaceChallenge: (raceId: string, deviceId: string, accept: boolean, position?: LatLng | null) =>
    request<RaceChallenge>(`/api/races/${raceId}/respond`, {
      method: "POST",
      body: JSON.stringify({ deviceId, accept, lat: position?.lat, lng: position?.lng }),
    }),

  postRaceProgress: (raceId: string, deviceId: string, distanceM: number, elapsedMs: number, speedKmh: number) =>
    poll<RaceChallenge>(`/api/races/${raceId}/progress`, {
      method: "POST",
      body: JSON.stringify({ deviceId, distanceM, elapsedMs, speedKmh }),
    }),

  finishRace: (
    raceId: string,
    deviceId: string,
    durationMs: number,
    distanceM: number,
    avgSpeedKmh: number,
    maxSpeedKmh: number
  ) =>
    request<RaceChallenge>(`/api/races/${raceId}/finish`, {
      method: "POST",
      body: JSON.stringify({ deviceId, durationMs, distanceM, avgSpeedKmh, maxSpeedKmh }),
    }),

  // Dropping out: the opponent takes the win, and the distance you did
  // cover still counts toward your own stats. Distinct from cancelRace,
  // which voids the race for both of you and records nothing.
  forfeitRace: (
    raceId: string,
    deviceId: string,
    durationMs: number,
    distanceM: number,
    avgSpeedKmh: number,
    maxSpeedKmh: number
  ) =>
    request<RaceChallenge>(`/api/races/${raceId}/forfeit`, {
      method: "POST",
      body: JSON.stringify({ deviceId, durationMs, distanceM, avgSpeedKmh, maxSpeedKmh }),
    }),

  // Solo timed runs. Creating one lays out the road course from where you
  // are (position required for that); finishing records your time.
  createSoloRun: (
    deviceId: string,
    distanceKey: RaceDistanceKey,
    directionKey: RaceDirectionKey,
    position: LatLng | null,
    shape: SoloShape = "sprint"
  ) =>
    request<SoloRun>("/api/solo", {
      method: "POST",
      body: JSON.stringify({ deviceId, distanceKey, directionKey, shape, lat: position?.lat, lng: position?.lng }),
    }),

  finishSoloRun: (
    runId: string,
    deviceId: string,
    durationMs: number,
    distanceM: number,
    avgSpeedKmh: number,
    maxSpeedKmh: number
  ) =>
    request<SoloFinishResponse>(`/api/solo/${runId}/finish`, {
      method: "POST",
      body: JSON.stringify({ deviceId, durationMs, distanceM, avgSpeedKmh, maxSpeedKmh }),
    }),

  abandonSoloRun: (runId: string, deviceId: string) =>
    poll<{ abandoned: boolean }>(`/api/solo/${runId}/abandon`, {
      method: "POST",
      body: JSON.stringify({ deviceId }),
    }),

  getUserSolo: (deviceId: string) => request<SoloStatsResponse>(`/api/users/${deviceId}/solo`),

  // Cancels whatever race is still open between the two of you, so a race
  // left hanging by a closed app doesn't permanently block new challenges.
  clearRacesWith: (deviceId: string, otherDeviceId: string) =>
    request<{ cleared: number }>(`/api/races/clear`, {
      method: "POST",
      body: JSON.stringify({ deviceId, otherDeviceId }),
    }),

  // Deletes the account and everything tied to it (runs, trips, races,
  // blocks, private tracks); public tracks they created stay on the map.
  deleteAccount: (deviceId: string, password: string) =>
    request<{ deleted: boolean; displayName: string }>(`/api/users/${deviceId}/delete`, {
      method: "POST",
      body: JSON.stringify({ password }),
    }),

  cancelRace: (raceId: string, deviceId: string) =>
    request<RaceChallenge>(`/api/races/${raceId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ deviceId }),
    }),

  // Proximity voice -- real-time audio (WebRTC) with whoever's nearby right
  // now. The server never touches audio itself: `nearbyVoicePeers` says who
  // you should be connected to, and `sendVoiceSignal`/`pollVoiceSignals` are
  // just a mailbox for the SDP offers/answers/ICE candidates the two
  // devices negotiate directly with each other.
  nearbyVoicePeers: (deviceId: string, position: LatLng) =>
    poll<{ peers: VoicePeer[] }>(
      `/api/voice/nearby?deviceId=${encodeURIComponent(deviceId)}&lat=${position.lat}&lng=${position.lng}`
    ),

  sendVoiceSignal: (fromDeviceId: string, toDeviceId: string, kind: VoiceSignalKind, data: any) =>
    poll<{ ok: true }>("/api/voice/signal", {
      method: "POST",
      body: JSON.stringify({ fromDeviceId, toDeviceId, kind, data }),
    }),

  // Drains (not just reads) whatever signals have arrived since the last
  // poll -- see the backend route for why a mailbox model fits WebRTC
  // signaling better than the "always returns the full list" pattern used
  // elsewhere (races, presence).
  pollVoiceSignals: (deviceId: string) =>
    poll<{ signals: VoiceSignal[] }>(`/api/voice/signal?deviceId=${encodeURIComponent(deviceId)}`),

  blockPlayer: (deviceId: string, blockedDeviceId: string) =>
    request<{ ok: true }>("/api/voice/block", {
      method: "POST",
      body: JSON.stringify({ deviceId, blockedDeviceId }),
    }),

  unblockPlayer: (deviceId: string, blockedDeviceId: string) =>
    request<{ ok: true }>("/api/voice/unblock", {
      method: "POST",
      body: JSON.stringify({ deviceId, blockedDeviceId }),
    }),

  getBlockedPlayers: (deviceId: string) =>
    request<{ blocked: BlockedPlayer[] }>(`/api/voice/blocked?deviceId=${encodeURIComponent(deviceId)}`),
};

// Offline mode: how to check the server is back, and how to send each kind
// of drive saved while offline.
setPing(async () => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${API_BASE_URL}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
});

setOutboxSender((item: OutboxItem) => {
  const a = item.args as any[];
  switch (item.kind) {
    case "run":
      return api.submitRun(a[0], a[1], a[2], a[3]);
    case "trip":
      return api.submitTrip(a[0], a[1], a[2], a[3], a[4], a[5]);
    case "segment":
      return api.createSegment(a[0], a[1], a[2], a[3], a[4], a[5] ?? false);
    case "solo":
      return api.finishSoloRun(a[0], a[1], a[2], a[3], a[4], a[5]);
    case "drawn":
      return api.createDrawnSegment(a[0], a[1], a[2], a[3], a[4]);
  }
  return Promise.resolve();
});
