import type { MapActivityId } from '../types/mapActivity';

export interface StoredRoutePoint {
  lat: number;
  lng: number;
  time: number;
  speed?: number | null;
  altitude?: number | null;
}

export interface StoredSplit {
  km: number;
  time: number;
  pace: number;
  elevationChange: number;
}

export interface ActiveRunSession {
  id?: string;
  userId: string;
  status: 'tracking' | 'paused';
  mode: 'solo' | 'duo';
  activityType?: MapActivityId;
  distance: number; // km
  duration: number; // seconds
  movingTime: number; // seconds
  currentPace: number;
  avgPace: number;
  stepCount: number;
  cadence: number;
  elevationGain: number;
  route: StoredRoutePoint[];
  splits: StoredSplit[];
  startedAt: number; // timestamp ms
  activeSegmentStartTime: number | null; // timestamp ms when tracking resumed
  accumulatedSeconds: number; // seconds accumulated before current active segment
  lastActiveTimestamp: number; // timestamp ms of last save
  selectedPartner?: {
    id: string;
    userId?: string;
    name: string;
    avatarUrl?: string;
    photoUrl?: string;
    isPacer?: boolean;
    isBot?: boolean;
    isGhost?: boolean;
  } | null;
  partnerDistance?: number;
  partnerPace?: number;
  partnerRoute?: Array<{ lat: number; lng: number }>;
  partnerExactLocation?: { lat: number; lng: number } | null;
  duoSessionId?: string | null;
  duoRunInstanceId?: string | null;
  duoSeq?: number;
  lastFlushedRouteCount?: number;
  targetGoal?: string;
  eventId?: string;
  eventTitle?: string;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key?: (index: number) => string | null;
  readonly length?: number;
}

const LEGACY_STORAGE_KEY = 'tandemgo_active_run_session';
const USER_STORAGE_PREFIX = 'tandemgo_active_run_session:';
const MAX_SESSION_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours

function getStorage(override?: KeyValueStorage | null): KeyValueStorage | null {
  if (override) return override;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return null;
}

export function getActiveRunStorageKey(userId: string): string {
  return `${USER_STORAGE_PREFIX}${userId}`;
}

/**
 * High-precision Haversine formula to compute great-circle distance between two GPS coordinates in kilometers.
 */
export function calculateHaversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  if (lat1 === lat2 && lon1 === lon2) return 0;
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Persist the current running session scoped strictly to the signed-in userId.
 */
export function saveActiveRunSession(
  session: ActiveRunSession,
  storageOverride?: KeyValueStorage
): void {
  const storage = getStorage(storageOverride);
  if (!storage) return;
  if (!session.userId || typeof session.userId !== 'string' || !session.userId.trim()) {
    return;
  }

  try {
    const dataToSave: ActiveRunSession = {
      ...session,
      userId: session.userId.trim(),
      lastActiveTimestamp: Date.now(),
    };
    storage.setItem(getActiveRunStorageKey(dataToSave.userId), JSON.stringify(dataToSave));
    // Clean up legacy unscoped key so a different account can never read it
    storage.removeItem(LEGACY_STORAGE_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tandemgo_run_updated', { detail: dataToSave }));
    }
  } catch (err) {
    console.warn('Failed to save active run session to storage:', err);
  }
}

/**
 * Retrieve the active running session ONLY for the given signed-in userId.
 * Never restores or exposes another user's active session or GPS route.
 */
export function getActiveRunSession(
  currentUserId?: string | null,
  storageOverride?: KeyValueStorage
): ActiveRunSession | null {
  const storage = getStorage(storageOverride);
  if (!storage) return null;
  if (!currentUserId || typeof currentUserId !== 'string' || !currentUserId.trim()) {
    return null;
  }

  const uid = currentUserId.trim();
  try {
    const key = getActiveRunStorageKey(uid);
    const raw = storage.getItem(key);
    if (!raw) return null;

    const parsed: ActiveRunSession = JSON.parse(raw);

    // Strictly verify session belongs to the signed-in user
    if (!parsed.userId || parsed.userId !== uid) {
      storage.removeItem(key);
      return null;
    }

    // Check if session has timed out (older than 6 hours since last active timestamp)
    if (!parsed.lastActiveTimestamp || Date.now() - parsed.lastActiveTimestamp > MAX_SESSION_AGE_MS) {
      clearActiveRunSession(uid, storageOverride);
      return null;
    }

    // Verify valid status
    if (parsed.status !== 'tracking' && parsed.status !== 'paused') {
      clearActiveRunSession(uid, storageOverride);
      return null;
    }

    return parsed;
  } catch (err) {
    console.warn('Failed to parse active run session:', err);
    return null;
  }
}

/**
 * Calculate the exact elapsed time taking into account wall-clock time passed while backgrounded/closed.
 */
export function calculateRestoredDuration(session: ActiveRunSession): number {
  if (session.status === 'paused') {
    return session.duration || Math.round(session.accumulatedSeconds || 0);
  }

  const now = Date.now();
  const segmentStart = session.activeSegmentStartTime || session.lastActiveTimestamp || now;
  const elapsedSegmentSecs = Math.max(0, (now - segmentStart) / 1000);
  const total = Math.round((session.accumulatedSeconds || 0) + elapsedSegmentSecs);
  return Math.max(session.duration || 0, total);
}

/**
 * Clear the active run session for a specific user (or all active sessions on logout).
 */
export function clearActiveRunSession(
  currentUserId?: string | null,
  storageOverride?: KeyValueStorage
): void {
  const storage = getStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(LEGACY_STORAGE_KEY);
    if (currentUserId && currentUserId.trim()) {
      storage.removeItem(getActiveRunStorageKey(currentUserId.trim()));
    } else if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(USER_STORAGE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => storage.removeItem(k));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('tandemgo_run_cleared'));
    }
  } catch (err) {
    console.warn('Failed to clear active run session:', err);
  }
}
