import { getMapActivityMeta, type MapActivityId } from '../types/mapActivity';

export type DuoSessionState =
  | 'waiting_for_partner'
  | 'ready'
  | 'countdown'
  | 'active'
  | 'paused'
  | 'finished'
  | 'cancelled';

export type PartnerConnectionStatus = 'connected' | 'reconnecting' | 'offline';

export interface DuoRoutePoint {
  lat: number;
  lng: number;
  t: number;
  seq: number;
  heading?: number | null;
  accuracy?: number | null;
}

export interface DuoRouteChunk {
  chunkIndex: number;
  startPointIndex: number;
  startSeq: number;
  endSeq: number;
  points: DuoRoutePoint[];
  updatedAtMs?: number;
}

export interface DuoParticipantTelemetry {
  uid: string;
  name: string;
  photoUrl?: string;
  seq: number;
  status: DuoSessionState | 'reconnecting';
  isAppOpen: boolean;
  readyToStart?: boolean;
  lat: number | null;
  lng: number | null;
  heading: number | null;
  accuracy: number | null;
  locationUpdatedAt: number | null;
  clientUpdatedAt: number;
  serverUpdatedAtMs: number | null;
  distance: number;
  pace: number;
  speedKmh: number;
  movingTime: number;
  steps: number;
  cadence: number;
  routePointCount: number;
  latestChunkIndex: number;
  recentPoints: DuoRoutePoint[];
}

export interface DuoParticipantColor {
  slot: 0 | 1;
  primary: string;
  secondary: string;
  glow: string;
  halo: string;
  casing: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  label: string;
}

export const DUO_PARTICIPANT_PALETTE: readonly [DuoParticipantColor, DuoParticipantColor] = [
  {
    slot: 0,
    primary: '#B026FF',
    secondary: '#E29EFF',
    glow: 'rgba(176, 38, 255, 0.92)',
    halo: 'rgba(176, 38, 255, 0.34)',
    casing: '#18042C',
    badgeBg: 'rgba(20, 6, 38, 0.92)',
    badgeText: '#F2D6FF',
    badgeBorder: 'rgba(196, 77, 255, 0.85)',
    label: 'Violet',
  },
  {
    slot: 1,
    primary: '#00E5FF',
    secondary: '#99F6FF',
    glow: 'rgba(0, 229, 255, 0.92)',
    halo: 'rgba(0, 229, 255, 0.34)',
    casing: '#021829',
    badgeBg: 'rgba(2, 20, 34, 0.92)',
    badgeText: '#C9FAFF',
    badgeBorder: 'rgba(0, 229, 255, 0.85)',
    label: 'Cyan',
  },
];

export const DUO_CHUNK_SIZE = 40;
export const DUO_RECENT_TAIL_SIZE = 20;
export const DUO_CONNECTED_THRESHOLD_MS = 10_000;
export const DUO_RECONNECTING_THRESHOLD_MS = 30_000;
export const DUO_STALE_LOCATION_THRESHOLD_MS = 12_000;
export const DUO_APP_BACKGROUND_OFFLINE_MS = 18_000;

/**
 * Capability-driven check for timer-only activities (e.g. Boxing, Weightlifting, Gym, Swimming).
 * Never uses fragile sport-name matching; reads trackingMode directly from activity metadata.
 */
export function isActivityTimerOnly(activityId: MapActivityId | string | null | undefined): boolean {
  return getMapActivityMeta(activityId).trackingMode === 'timer';
}

/**
 * Canonical Duo session document ID (backward-compatible with existing duoSessions and runs docs).
 */
export function getCanonicalDuoSessionId(uidA: string, uidB: string): string {
  return ['duo', uidA, uidB].sort().join('_');
}

/**
 * Deterministic, sorted participant list for Firestore array storage and rule membership checks.
 */
export function getSortedParticipants(uidA: string, uidB: string): [string, string] {
  const sorted = [uidA, uidB].sort();
  return [sorted[0], sorted[1]];
}

/**
 * Assigns an identity-stable color palette to a participant based on sorted participant UIDs.
 * Both Runner A and Runner B see Runner A in the exact same color and Runner B in the exact same color.
 */
export function getDuoParticipantColor(
  participantUid: string,
  participants: readonly string[]
): DuoParticipantColor {
  const uniqueSorted = Array.from(new Set(participants.filter(Boolean))).sort();
  const idx = uniqueSorted.indexOf(participantUid);
  if (idx === 1) {
    return DUO_PARTICIPANT_PALETTE[1];
  }
  return DUO_PARTICIPANT_PALETTE[0];
}

/**
 * Validates geographic coordinates (rejects NaN, Infinity, out-of-range, and (0,0) GPS null-island glitches).
 */
export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLng = (lng2 - lng1) * toRad;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Validates an incoming route point and filters out invalid, out-of-order, or duplicate points.
 */
export function validateAndFilterRoutePoint(
  candidate: DuoRoutePoint,
  lastAccepted: DuoRoutePoint | null,
  minDistanceMeters: number = 0.8
): DuoRoutePoint | null {
  if (!candidate || !isValidCoordinate(candidate.lat, candidate.lng)) return null;
  if (!Number.isFinite(candidate.t) || candidate.t <= 0) return null;
  if (!Number.isFinite(candidate.seq) || candidate.seq < 0) return null;

  if (lastAccepted) {
    if (candidate.seq < lastAccepted.seq) return null;
    if (candidate.seq === lastAccepted.seq && candidate.t <= lastAccepted.t) return null;
    if (candidate.t < lastAccepted.t) return null;

    const dist = haversineMeters(lastAccepted.lat, lastAccepted.lng, candidate.lat, candidate.lng);
    if (dist < minDistanceMeters) {
      return null;
    }
  }

  const normalizedHeading =
    typeof candidate.heading === 'number' && Number.isFinite(candidate.heading)
      ? ((candidate.heading % 360) + 360) % 360
      : null;

  const normalizedAccuracy =
    typeof candidate.accuracy === 'number' && Number.isFinite(candidate.accuracy) && candidate.accuracy >= 0
      ? Math.round(candidate.accuracy * 10) / 10
      : null;

  return {
    lat: candidate.lat,
    lng: candidate.lng,
    t: Math.round(candidate.t),
    seq: Math.floor(candidate.seq),
    ...(normalizedHeading !== null ? { heading: Math.round(normalizedHeading) } : {}),
    ...(normalizedAccuracy !== null ? { accuracy: normalizedAccuracy } : {}),
  };
}

/**
 * Monotonic ordering guard for per-participant telemetry updates.
 * Delayed or out-of-order snapshots cannot move a runner backward or overwrite newer telemetry.
 */
export function shouldAcceptTelemetryUpdate(
  current: Pick<DuoParticipantTelemetry, 'seq' | 'locationUpdatedAt' | 'serverUpdatedAtMs' | 'clientUpdatedAt'> | null,
  incoming: Pick<DuoParticipantTelemetry, 'seq' | 'locationUpdatedAt' | 'serverUpdatedAtMs' | 'clientUpdatedAt'>
): boolean {
  if (!current) return true;

  // Primary ordering key: strictly increasing per-participant sequence number
  if (typeof incoming.seq === 'number' && typeof current.seq === 'number') {
    if (incoming.seq > current.seq) return true;
    if (incoming.seq < current.seq) return false;
  }

  // Tie-breaker when seq is equal (e.g., serverTimestamp resolved after local latency compensation)
  const incomingServer = incoming.serverUpdatedAtMs ?? 0;
  const currentServer = current.serverUpdatedAtMs ?? 0;
  if (incomingServer > 0 && currentServer > 0) {
    if (incomingServer > currentServer) return true;
    if (incomingServer < currentServer) return false;
  }

  const incomingLocTs = incoming.locationUpdatedAt ?? 0;
  const currentLocTs = current.locationUpdatedAt ?? 0;
  if (incomingLocTs > currentLocTs) return true;
  if (incomingLocTs < currentLocTs) return false;

  return incoming.clientUpdatedAt >= current.clientUpdatedAt;
}

export interface PartnerConnectionAssessment {
  status: PartnerConnectionStatus;
  isLocationStale: boolean;
  lastUpdateAgoLabel: string;
  ageMs: number | null;
  locationAgeMs: number | null;
}

/**
 * Formats relative time since partner's last update for clear UI display.
 */
export function formatLastUpdateAgo(lastUpdateMs: number | null | undefined, nowMs: number = Date.now()): string {
  if (!lastUpdateMs || !Number.isFinite(lastUpdateMs) || lastUpdateMs <= 0) {
    return 'No location yet';
  }
  const diffSec = Math.max(0, Math.floor((nowMs - lastUpdateMs) / 1000));
  if (diffSec < 3) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s ago` : `${mins}m ago`;
  }
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m ago`;
}

/**
 * Classifies partner connectivity with hysteresis to avoid false offline flashes on brief delays.
 */
export function classifyPartnerConnection(params: {
  lastHeartbeatMs: number | null;
  lastLocationMs: number | null;
  isAppOpen: boolean;
  nowMs?: number;
}): PartnerConnectionAssessment {
  const nowMs = params.nowMs ?? Date.now();
  const heartbeatAge =
    params.lastHeartbeatMs && params.lastHeartbeatMs > 0
      ? Math.max(0, nowMs - params.lastHeartbeatMs)
      : null;
  const locationAge =
    params.lastLocationMs && params.lastLocationMs > 0
      ? Math.max(0, nowMs - params.lastLocationMs)
      : null;

  let status: PartnerConnectionStatus;
  if (heartbeatAge === null) {
    status = 'offline';
  } else if (!params.isAppOpen) {
    // When app is backgrounded, give a grace window as 'reconnecting' before marking offline
    status = heartbeatAge <= DUO_APP_BACKGROUND_OFFLINE_MS ? 'reconnecting' : 'offline';
  } else if (heartbeatAge <= DUO_CONNECTED_THRESHOLD_MS) {
    status = 'connected';
  } else if (heartbeatAge <= DUO_RECONNECTING_THRESHOLD_MS) {
    status = 'reconnecting';
  } else {
    status = 'offline';
  }

  const isLocationStale =
    locationAge === null ||
    locationAge > DUO_STALE_LOCATION_THRESHOLD_MS ||
    status !== 'connected';

  const referenceTs = params.lastLocationMs || params.lastHeartbeatMs;

  return {
    status,
    isLocationStale,
    lastUpdateAgoLabel: formatLastUpdateAgo(referenceTs, nowMs),
    ageMs: heartbeatAge,
    locationAgeMs: locationAge,
  };
}

/**
 * Produces only the incremental route chunks that need to be written since lastFlushedCount,
 * avoiding full route rewrites on every GPS fix.
 */
export function buildIncrementalRouteChunks(
  points: readonly DuoRoutePoint[],
  lastFlushedCount: number,
  chunkSize: number = DUO_CHUNK_SIZE
): { chunksToWrite: DuoRouteChunk[]; nextFlushedCount: number } {
  const safeStart = Math.max(0, Math.min(lastFlushedCount, points.length));
  if (points.length <= safeStart) {
    return { chunksToWrite: [], nextFlushedCount: safeStart };
  }

  const firstDirtyChunk = Math.floor(safeStart / chunkSize);
  const lastDirtyChunk = Math.floor((points.length - 1) / chunkSize);
  const chunksToWrite: DuoRouteChunk[] = [];

  for (let chunkIndex = firstDirtyChunk; chunkIndex <= lastDirtyChunk; chunkIndex++) {
    const startIdx = chunkIndex * chunkSize;
    const endIdx = Math.min(points.length, startIdx + chunkSize);
    const slice = points.slice(startIdx, endIdx).filter((p) => isValidCoordinate(p.lat, p.lng));
    if (slice.length === 0) continue;

    chunksToWrite.push({
      chunkIndex,
      startPointIndex: startIdx,
      startSeq: slice[0].seq,
      endSeq: slice[slice.length - 1].seq,
      points: slice,
    });
  }

  return {
    chunksToWrite,
    nextFlushedCount: points.length,
  };
}

/**
 * Merges ordered incremental route chunks + recentPoints tail into a clean, monotonic route array.
 */
export function mergeIncrementalRouteChunks(
  chunksByIndex: ReadonlyMap<number, DuoRouteChunk> | readonly DuoRouteChunk[],
  recentPoints: readonly DuoRoutePoint[] = []
): DuoRoutePoint[] {
  const chunks = Array.isArray(chunksByIndex)
    ? [...chunksByIndex]
    : Array.from(chunksByIndex.values());

  chunks.sort((a, b) => a.chunkIndex - b.chunkIndex);

  const combined: DuoRoutePoint[] = [];
  for (const chunk of chunks) {
    if (Array.isArray(chunk.points)) {
      for (const pt of chunk.points) {
        if (isValidCoordinate(pt.lat, pt.lng)) {
          combined.push(pt);
        }
      }
    }
  }

  for (const pt of recentPoints) {
    if (isValidCoordinate(pt.lat, pt.lng)) {
      combined.push(pt);
    }
  }

  combined.sort((a, b) => {
    if (a.seq !== b.seq) return a.seq - b.seq;
    return a.t - b.t;
  });

  const deduped: DuoRoutePoint[] = [];
  let lastSeq = -1;
  for (const pt of combined) {
    if (pt.seq > 0 && pt.seq === lastSeq) continue;
    const prev = deduped.length > 0 ? deduped[deduped.length - 1] : null;
    if (
      prev &&
      prev.t === pt.t &&
      Math.abs(prev.lat - pt.lat) < 1e-7 &&
      Math.abs(prev.lng - pt.lng) < 1e-7
    ) {
      continue;
    }
    deduped.push(pt);
    if (pt.seq > 0) lastSeq = pt.seq;
  }

  return deduped;
}

/**
 * Derives countdown remaining seconds from the shared countdownStartAt epoch
 * so both devices experience the exact same synchronized countdown regardless of network delay.
 */
export function computeSynchronizedCountdown(params: {
  countdownStartAt: number;
  durationSec?: number;
  nowMs?: number;
}): { remainingSec: number; isComplete: boolean; sessionStartTime: number } {
  const durationSec = params.durationSec ?? 3;
  const nowMs = params.nowMs ?? Date.now();
  const sessionStartTime = params.countdownStartAt + durationSec * 1000;
  const remainingMs = sessionStartTime - nowMs;

  if (remainingMs <= 0) {
    return { remainingSec: 0, isComplete: true, sessionStartTime };
  }

  return {
    remainingSec: Math.min(durationSec, Math.ceil(remainingMs / 1000)),
    isComplete: false,
    sessionStartTime,
  };
}

/**
 * Idempotency guard for Duo session lifecycle transitions.
 * Prevents duplicate countdowns, duplicate active starts, duplicate finishes,
 * duplicate cancellations, and double-saving the user's Firestore run record.
 */
export class DuoSessionLifecycleGuard {
  private countdownInstances = new Set<string>();
  private startedInstances = new Set<string>();
  private finishedInstances = new Set<string>();
  private cancelledInstances = new Set<string>();
  private savedInstances = new Set<string>();

  claimCountdown(runInstanceId: string): boolean {
    if (!runInstanceId || this.countdownInstances.has(runInstanceId)) return false;
    this.countdownInstances.add(runInstanceId);
    return true;
  }

  claimActiveStart(runInstanceId: string): boolean {
    if (!runInstanceId || this.startedInstances.has(runInstanceId)) return false;
    this.startedInstances.add(runInstanceId);
    return true;
  }

  claimFinish(runInstanceId: string): boolean {
    if (!runInstanceId || this.finishedInstances.has(runInstanceId)) return false;
    this.finishedInstances.add(runInstanceId);
    return true;
  }

  claimCancel(runInstanceId: string): boolean {
    if (!runInstanceId || this.cancelledInstances.has(runInstanceId)) return false;
    this.cancelledInstances.add(runInstanceId);
    return true;
  }

  claimRunSave(runInstanceId: string): boolean {
    if (!runInstanceId || this.savedInstances.has(runInstanceId)) return false;
    this.savedInstances.add(runInstanceId);
    return true;
  }

  hasHandledFinish(runInstanceId: string): boolean {
    return this.finishedInstances.has(runInstanceId);
  }

  hasHandledCancel(runInstanceId: string): boolean {
    return this.cancelledInstances.has(runInstanceId);
  }

  hasSavedRun(runInstanceId: string): boolean {
    return this.savedInstances.has(runInstanceId);
  }

  reset(): void {
    this.countdownInstances.clear();
    this.startedInstances.clear();
    this.finishedInstances.clear();
    this.cancelledInstances.clear();
    this.savedInstances.clear();
  }
}

/**
 * Determines whether a reconnecting participant should automatically recover into an active
 * or countdown shared session without sending a duplicate ready/start write.
 */
export function shouldRecoverSharedSession(params: {
  remoteState: DuoSessionState | string | undefined;
  localStatus: 'ready' | 'countdown' | 'tracking' | 'paused' | 'summary';
  runInstanceId: string | undefined;
  guard: DuoSessionLifecycleGuard;
}): 'recover_countdown' | 'recover_active' | 'none' {
  const { remoteState, localStatus, runInstanceId, guard } = params;
  if (!runInstanceId) return 'none';
  if (guard.hasHandledFinish(runInstanceId) || guard.hasHandledCancel(runInstanceId)) {
    return 'none';
  }
  if (localStatus === 'summary') return 'none';

  if (remoteState === 'countdown' && localStatus === 'ready') {
    return 'recover_countdown';
  }
  if ((remoteState === 'active' || remoteState === 'tracking') && localStatus === 'ready') {
    return 'recover_active';
  }
  return 'none';
}

export interface SimpleLatLng {
  lat: number;
  lng: number;
}

/**
 * Computes map bounding box encompassing both runners and both routes for the Fit Both control.
 */
export function computeDuoMapBounds(params: {
  myLocation: SimpleLatLng | null;
  myRoute: readonly SimpleLatLng[];
  partnerLocation: SimpleLatLng | null;
  partnerRoute: readonly SimpleLatLng[];
}): {
  southWest: [number, number];
  northEast: [number, number];
  maxZoom: number;
  padding: [number, number];
  pointCount: number;
} | null {
  const pts: SimpleLatLng[] = [];

  if (params.myLocation && isValidCoordinate(params.myLocation.lat, params.myLocation.lng)) {
    pts.push(params.myLocation);
  }
  for (const p of params.myRoute) {
    if (isValidCoordinate(p.lat, p.lng)) pts.push(p);
  }
  if (params.partnerLocation && isValidCoordinate(params.partnerLocation.lat, params.partnerLocation.lng)) {
    pts.push(params.partnerLocation);
  }
  for (const p of params.partnerRoute) {
    if (isValidCoordinate(p.lat, p.lng)) pts.push(p);
  }

  if (pts.length === 0) return null;

  let minLat = pts[0].lat;
  let maxLat = pts[0].lat;
  let minLng = pts[0].lng;
  let maxLng = pts[0].lng;

  for (const p of pts) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  return {
    southWest: [minLat, minLng],
    northEast: [maxLat, maxLng],
    maxZoom: 17,
    padding: [72, 72],
    pointCount: pts.length,
  };
}

export interface PartnerFocusResolution {
  status: 'live' | 'stale' | 'unavailable';
  target: SimpleLatLng | null;
  zoom: number;
  notice: string;
}

/**
 * Resolves the Partner map control action.
 * Never pretends a stale or unavailable partner location is live.
 */
export function resolvePartnerFocusTarget(params: {
  partnerName: string;
  partnerLocation: SimpleLatLng | null;
  partnerRoute: readonly SimpleLatLng[];
  connectionStatus: PartnerConnectionStatus;
  isLocationStale: boolean;
  lastLocationMs: number | null;
  nowMs?: number;
}): PartnerFocusResolution {
  const firstName = (params.partnerName || 'Partner').split(' ')[0];
  const validLoc =
    params.partnerLocation && isValidCoordinate(params.partnerLocation.lat, params.partnerLocation.lng)
      ? params.partnerLocation
      : null;

  const fallbackRouteTail =
    !validLoc && params.partnerRoute.length > 0
      ? [...params.partnerRoute].reverse().find((p) => isValidCoordinate(p.lat, p.lng)) || null
      : null;

  const target = validLoc || fallbackRouteTail;

  if (!target) {
    return {
      status: 'unavailable',
      target: null,
      zoom: 16,
      notice: `${firstName}'s GPS location is not available yet.`,
    };
  }

  if (params.isLocationStale || params.connectionStatus !== 'connected') {
    const ago = formatLastUpdateAgo(params.lastLocationMs, params.nowMs);
    const stateWord = params.connectionStatus === 'offline' ? 'offline' : 'reconnecting';
    return {
      status: 'stale',
      target,
      zoom: 16,
      notice: `Showing ${firstName}'s last known location (${stateWord} · ${ago}).`,
    };
  }

  return {
    status: 'live',
    target,
    zoom: 16,
    notice: `Centered on ${firstName}'s live location.`,
  };
}

/**
 * Safely converts Firestore Timestamp, Date, or epoch number into epoch milliseconds.
 */
export function toEpochMs(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (value && typeof value === 'object') {
    const asTs = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof asTs.toMillis === 'function') {
      const ms = asTs.toMillis();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof asTs.seconds === 'number' && Number.isFinite(asTs.seconds)) {
      return Math.round(asTs.seconds * 1000 + (asTs.nanoseconds || 0) / 1e6);
    }
  }
  return null;
}

/**
 * Maps legacy or modern Duo session status strings into the normalized DuoSessionState union.
 */
export function normalizeDuoSessionState(raw: unknown): DuoSessionState {
  switch (raw) {
    case 'waiting_for_partner':
    case 'waiting':
      return 'waiting_for_partner';
    case 'ready':
      return 'ready';
    case 'countdown':
      return 'countdown';
    case 'active':
    case 'tracking':
      return 'active';
    case 'paused':
      return 'paused';
    case 'finished':
      return 'finished';
    case 'cancelled':
      return 'cancelled';
    default:
      return 'ready';
  }
}

export const DUO_WAITING_LOBBY_TTL_MS = 5 * 60 * 1000;
export const DUO_COUNTDOWN_TTL_MS = 20 * 1000;
export const DUO_ACTIVE_SESSION_IDLE_TTL_MS = 10 * 60 * 1000;
export const DUO_ACTIVE_SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * Determines whether an existing shared Duo session header is stale/abandoned
 * and should NOT block or hijack a brand-new Duo run between two crewmates.
 */
export function isStaleDuoSessionHeader(
  header: Record<string, any> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!header || typeof header !== 'object') return true;
  const state = normalizeDuoSessionState(header.state || header.status);
  const lastUpdated =
    typeof header.lastUpdated === 'number' && Number.isFinite(header.lastUpdated)
      ? header.lastUpdated
      : toEpochMs(header.updatedAt) ?? 0;

  if (state === 'ready' || state === 'finished' || state === 'cancelled') {
    return true;
  }

  if (state === 'waiting_for_partner') {
    return lastUpdated <= 0 || nowMs - lastUpdated > DUO_WAITING_LOBBY_TTL_MS;
  }

  if (state === 'countdown') {
    const countdownStartAt =
      typeof header.countdownStartAt === 'number' && Number.isFinite(header.countdownStartAt)
        ? header.countdownStartAt
        : 0;
    return (
      !header.runInstanceId ||
      countdownStartAt <= 0 ||
      nowMs - countdownStartAt > DUO_COUNTDOWN_TTL_MS
    );
  }

  if (state === 'active' || state === 'paused') {
    if (!header.runInstanceId) return true;
    const countdownStartAt =
      typeof header.countdownStartAt === 'number' && Number.isFinite(header.countdownStartAt)
        ? header.countdownStartAt
        : 0;
    if (countdownStartAt > 0 && nowMs - countdownStartAt > DUO_ACTIVE_SESSION_MAX_AGE_MS) {
      return true;
    }
    if (lastUpdated > 0 && nowMs - lastUpdated > DUO_ACTIVE_SESSION_IDLE_TTL_MS) {
      return true;
    }
    return lastUpdated <= 0 && countdownStartAt <= 0;
  }

  return true;
}

/**
 * Builds a clean lobby initialization payload when connecting or accepting a Duo invite.
 * Preserves a fresh waiting partner's ready state if they already tapped Start within the lobby TTL,
 * while wiping stale ready flags, runInstanceIds, and timestamps from old runs.
 */
export function buildDuoLobbyConnectUpdate(params: {
  myUid: string;
  partnerUid: string;
  duoRunId: string;
  existing?: Record<string, any> | null;
  activityType?: string;
  trackingMode?: 'gps' | 'timer';
  hostUserId?: string;
  inviteAccepted?: boolean;
  preserveFreshPartnerReady?: boolean;
  nowMs?: number;
}): Record<string, any> {
  const nowMs = params.nowMs ?? Date.now();
  const participants = getSortedParticipants(params.myUid, params.partnerUid);
  const existing = params.existing && typeof params.existing === 'object' ? params.existing : null;
  const existingState = existing ? normalizeDuoSessionState(existing.state || existing.status) : 'ready';
  const partnerAlreadyWaitingFresh = Boolean(
    params.preserveFreshPartnerReady !== false &&
      existing &&
      !isStaleDuoSessionHeader(existing, nowMs) &&
      existingState === 'waiting_for_partner' &&
      (existing.readyMap?.[params.partnerUid] === true ||
        existing.confirmations?.[params.partnerUid] === true)
  );

  const nextReadyMap = {
    [params.myUid]: false,
    [params.partnerUid]: partnerAlreadyWaitingFresh,
  };

  return {
    id: params.duoRunId,
    type: 'duo',
    participants,
    ...(params.hostUserId ? { hostUserId: params.hostUserId } : {}),
    ...(params.activityType ? { activityType: params.activityType } : {}),
    ...(params.trackingMode ? { trackingMode: params.trackingMode } : {}),
    ...(params.inviteAccepted !== undefined ? { inviteAccepted: params.inviteAccepted } : {}),
    state: partnerAlreadyWaitingFresh ? 'waiting_for_partner' : 'ready',
    status: partnerAlreadyWaitingFresh ? 'waiting_for_partner' : 'ready',
    runInstanceId: null,
    countdownStartAt: null,
    sessionStartTime: null,
    bothConfirmed: false,
    bothStarted: false,
    readyMap: nextReadyMap,
    confirmations: nextReadyMap,
    lastUpdated: nowMs,
  };
}

export type DuoStartTransactionResolution =
  | {
      action: 'recover_countdown' | 'recover_active';
      runInstanceId: string;
      countdownStartAt: number;
    }
  | {
      action: 'start_countdown';
      runInstanceId: string;
      countdownStartAt: number;
      headerPayload: Record<string, any>;
    }
  | {
      action: 'waiting';
      runInstanceId: '';
      countdownStartAt: 0;
      headerPayload: Record<string, any>;
    };

/**
 * Resolves the atomic Duo Start transaction cleanly:
 * - Recovers ONLY live, non-stale countdown/active sessions
 * - Immediately starts synchronized countdown if partner is already ready in the current lobby
 * - Otherwise marks current runner ready with canonical 'waiting_for_partner' status
 */
export function resolveDuoStartTransaction(params: {
  myUid: string;
  partnerUid: string;
  duoRunId: string;
  myDisplayName?: string;
  existing?: Record<string, any> | null;
  activityType: string;
  activityLabel?: string;
  trackingMode: 'gps' | 'timer';
  partnerTelemetryReady?: boolean;
  partnerTelemetryHeartbeatMs?: number | null;
  forceNewIfActiveOlderThanMs?: number;
  nowMs?: number;
}): DuoStartTransactionResolution {
  const nowMs = params.nowMs ?? Date.now();
  const existing = params.existing && typeof params.existing === 'object' ? params.existing : {};
  const existingState = normalizeDuoSessionState(existing.state || existing.status);
  const participants = getSortedParticipants(params.myUid, params.partnerUid);
  const existingRunInstanceId =
    typeof existing.runInstanceId === 'string' ? existing.runInstanceId : '';
  const existingCountdownAt =
    typeof existing.countdownStartAt === 'number' ? existing.countdownStartAt : 0;
  const existingLastUpdated =
    typeof existing.lastUpdated === 'number'
      ? existing.lastUpdated
      : toEpochMs(existing.updatedAt) ?? 0;

  if (!isStaleDuoSessionHeader(existing, nowMs)) {
    if (existingState === 'countdown' && existingRunInstanceId && existingCountdownAt > 0) {
      return {
        action: 'recover_countdown',
        runInstanceId: existingRunInstanceId,
        countdownStartAt: existingCountdownAt,
      };
    }

    const activeHeartbeatWindow = params.forceNewIfActiveOlderThanMs ?? 90_000;
    const partnerActivelyLive =
      typeof params.partnerTelemetryHeartbeatMs === 'number' &&
      nowMs - params.partnerTelemetryHeartbeatMs < activeHeartbeatWindow;
    const headerRecentlyActive =
      existingLastUpdated > 0 && nowMs - existingLastUpdated < activeHeartbeatWindow;

    if (
      existingState === 'active' &&
      existingRunInstanceId &&
      existingCountdownAt > 0 &&
      (partnerActivelyLive || headerRecentlyActive)
    ) {
      return {
        action: 'recover_active',
        runInstanceId: existingRunInstanceId,
        countdownStartAt: existingCountdownAt,
      };
    }
  }

  const isWaitingLobbyFresh =
    existingState === 'waiting_for_partner' &&
    existingLastUpdated > 0 &&
    nowMs - existingLastUpdated <= DUO_WAITING_LOBBY_TTL_MS;

  const partnerReadyInHeader = Boolean(
    isWaitingLobbyFresh &&
      (existing.readyMap?.[params.partnerUid] === true ||
        existing.confirmations?.[params.partnerUid] === true)
  );

  const partnerReadyInTelemetry = Boolean(
    params.partnerTelemetryReady === true &&
      typeof params.partnerTelemetryHeartbeatMs === 'number' &&
      nowMs - params.partnerTelemetryHeartbeatMs <= 15_000
  );

  if (partnerReadyInHeader || partnerReadyInTelemetry) {
    const runInstanceId = `duo_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
    const countdownStartAt = nowMs;
    const bothReadyMap = {
      [params.myUid]: true,
      [params.partnerUid]: true,
    };

    return {
      action: 'start_countdown',
      runInstanceId,
      countdownStartAt,
      headerPayload: {
        id: params.duoRunId,
        type: 'duo',
        participants,
        activityType: params.activityType,
        trackingMode: params.trackingMode,
        state: 'countdown',
        status: 'countdown',
        runInstanceId,
        readyMap: bothReadyMap,
        confirmations: bothReadyMap,
        bothConfirmed: true,
        bothStarted: true,
        countdownStartAt,
        countdownDurationSec: 3,
        countdownDurationMs: 3000,
        sessionStartTime: countdownStartAt + 3000,
        lastUpdated: nowMs,
      },
    };
  }

  const waitingReadyMap = {
    [params.myUid]: true,
    [params.partnerUid]: false,
  };
  const senderName = params.myDisplayName || 'Runner';
  const sportLabel = params.activityLabel || params.activityType;

  return {
    action: 'waiting',
    runInstanceId: '',
    countdownStartAt: 0,
    headerPayload: {
      id: params.duoRunId,
      type: 'duo',
      participants,
      activityType: params.activityType,
      trackingMode: params.trackingMode,
      state: 'waiting_for_partner',
      status: 'waiting_for_partner',
      runInstanceId: null,
      readyMap: waitingReadyMap,
      confirmations: waitingReadyMap,
      bothConfirmed: false,
      bothStarted: false,
      countdownStartAt: null,
      sessionStartTime: null,
      readyPing: {
        from: senderName,
        fromUid: params.myUid,
        text: `${senderName} is ready for Duo ${sportLabel}! Tap START to begin together!`,
        time: nowMs,
      },
      lastUpdated: nowMs,
    },
  };
}

/**
 * Determines whether a Duo header snapshot should auto-enter countdown or active tracking.
 * Prevents stale abandoned sessions from hijacking a runner opening a fresh lobby.
 */
export function shouldAutoRecoverDuoSession(params: {
  header: Record<string, any> | null | undefined;
  myUid: string;
  userReadyToStart: boolean;
  localStatus: 'ready' | 'countdown' | 'tracking' | 'paused' | 'summary';
  sessionMountTimeMs: number;
  localActiveRunInstanceId?: string | null;
  partnerTelemetryHeartbeatMs?: number | null;
  partnerTelemetryStatus?: string | null;
  guard: DuoSessionLifecycleGuard;
  nowMs?: number;
}): 'recover_countdown' | 'recover_active' | 'none' {
  const nowMs = params.nowMs ?? Date.now();
  const { header, myUid, userReadyToStart, localStatus, sessionMountTimeMs, guard } = params;
  if (!header || typeof header !== 'object') return 'none';

  const remoteState = normalizeDuoSessionState(header.state || header.status);
  const runInstanceId = typeof header.runInstanceId === 'string' ? header.runInstanceId : '';
  const countdownStartAt = typeof header.countdownStartAt === 'number' ? header.countdownStartAt : null;

  if (!runInstanceId || !countdownStartAt) return 'none';
  if (isStaleDuoSessionHeader(header, nowMs)) return 'none';

  const recovery = shouldRecoverSharedSession({
    remoteState,
    localStatus,
    runInstanceId,
    guard,
  });
  if (recovery === 'none') return 'none';

  const myConfirmedInHeader = Boolean(
    header.readyMap?.[myUid] === true ||
      header.confirmations?.[myUid] === true ||
      userReadyToStart
  );
  if (!myConfirmedInHeader) return 'none';

  if (recovery === 'recover_countdown') {
    return 'recover_countdown';
  }

  // For active recovery: only auto-rejoin if started around this mount, matches local saved runInstanceId,
  // OR partner is genuinely actively transmitting right now (< 45s)
  const startedAroundMount = countdownStartAt >= sessionMountTimeMs - 20_000;
  const matchesLocalSession =
    Boolean(params.localActiveRunInstanceId) && params.localActiveRunInstanceId === runInstanceId;
  const partnerActivelyRunning =
    (params.partnerTelemetryStatus === 'active' || params.partnerTelemetryStatus === 'tracking') &&
    typeof params.partnerTelemetryHeartbeatMs === 'number' &&
    nowMs - params.partnerTelemetryHeartbeatMs < 45_000;

  if (startedAroundMount || matchesLocalSession || partnerActivelyRunning) {
    return 'recover_active';
  }

  return 'none';
}

