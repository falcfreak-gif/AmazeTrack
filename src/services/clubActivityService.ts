import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type DocumentData,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import type {
  ChallengeActivityType,
  ClubActivityRecord,
  ClubItem,
  ClubMember,
  ClubSportId,
  ClubWeekWindow,
} from '@/src/types/club';
import { getClubSportMeta } from '@/src/types/club';
import { normalizeClubDoc } from '@/src/services/clubService';
import { formatMapSessionTitle, getMapActivityMeta } from '@/src/types/mapActivity';

export interface RawRunActivityLike {
  id: string;
  userId?: string;
  distance?: number; // km
  duration?: number; // seconds
  pace?: number;
  steps?: number;
  calories?: number;
  elevationGain?: number;
  date?: number;
  isLive?: boolean;
  isDuo?: boolean;
  isDeleted?: boolean;
  isInvalid?: boolean;
  vehicleMovementDetected?: boolean;
  hasHumanLimitViolation?: boolean;
  activityType?: string;
  activityLabel?: string;
  trackingMode?: 'gps' | 'timer';
  isVehicleActivity?: boolean;
  visibility?: 'public' | 'private';
  route?: unknown;
  partnerRoute?: unknown;
}

export interface RawTrainingActivityLike {
  id: string;
  userId?: string;
  exerciseName?: string;
  category?: 'bodyweight' | 'strength' | 'weight_loss' | 'core';
  muscleGroup?: string;
  metricType?: 'reps' | 'hold';
  totalSets?: number;
  totalReps?: number;
  totalHoldSec?: number;
  durationSec?: number;
  estimatedCalories?: number;
  date?: number;
  dayKey?: string;
  isDeleted?: boolean;
  isInvalid?: boolean;
  visibility?: 'public' | 'private';
}

export function getDayKeyFromMs(ms: number): string {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Pure eligibility rule for runs entering a club feed & stats.
 * Excludes: private/only-you runs, live/incomplete runs, zero/negative duration or distance,
 * deleted runs, flagged vehicle/human-limit runs, and sports that do not accept runs.
 */
export function isEligibleRunForClub(
  run: RawRunActivityLike,
  sport: ClubSportId
): boolean {
  if (!run || !run.id) return false;
  const meta = getClubSportMeta(sport);
  if (!meta.acceptedActivityTypes.includes('run')) return false;
  if (run.visibility === 'private') return false;
  if (run.isLive === true) return false;
  if (run.isDeleted === true || run.isInvalid === true) return false;
  const activityMeta = getMapActivityMeta(run.activityType);
  const isTimerSession = run.trackingMode === 'timer' || activityMeta.trackingMode === 'timer';
  const isVehicleRide = Boolean(run.isVehicleActivity) || activityMeta.isVehicleActivity;
  if (sport === 'running' && (isVehicleRide || isTimerSession)) return false;
  if (sport === 'cycling' && activityMeta.group !== 'Cycle Sports') return false;
  if (
    sport !== 'multisport' &&
    sport !== 'running' &&
    sport !== 'cycling' &&
    activityMeta.id !== sport
  ) {
    return false;
  }
  if (!isTimerSession && !isVehicleRide && (run.vehicleMovementDetected === true || run.hasHumanLimitViolation === true)) {
    return false;
  }

  const duration = Number(run.duration || 0);
  const distance = Number(run.distance || 0);
  const date = Number(run.date || 0);

  if (!Number.isFinite(duration) || duration < 1 || duration > 86400) return false;
  if (!Number.isFinite(distance) || distance < 0 || distance > 300) return false;
  if (!isTimerSession && distance <= 0) return false;
  if (!Number.isFinite(date) || date <= 0) return false;

  return true;
}

/**
 * Pure eligibility rule for training sessions entering a club feed & stats.
 * Excludes: private/only-you logs, deleted/invalid logs, zero/negative duration,
 * and categories not accepted by the club sport.
 */
export function isEligibleTrainingForClub(
  training: RawTrainingActivityLike,
  sport: ClubSportId
): boolean {
  if (!training || !training.id) return false;
  const meta = getClubSportMeta(sport);
  const category = training.category || 'strength';
  if (!meta.acceptedActivityTypes.includes(category)) return false;
  if (training.visibility === 'private') return false;
  if (training.isDeleted === true || training.isInvalid === true) return false;

  const duration = Number(training.durationSec || 0);
  const date = Number(training.date || 0);
  if (!Number.isFinite(duration) || duration < 1 || duration > 86400) return false;
  if (!Number.isFinite(date) || date <= 0) return false;

  return true;
}

/**
 * Produces a strictly sanitized, GPS-free ClubActivityRecord from a run.
 * NEVER includes route coordinates, partnerRoute, or start/end lat/lng.
 */
export function buildSanitizedRunActivity(
  clubId: string,
  run: RawRunActivityLike,
  user: { uid: string; displayName?: string | null; photoURL?: string | null },
  syncedAt = Date.now()
): ClubActivityRecord {
  const distanceKm = Math.round(Math.max(0, Math.min(300, Number(run.distance || 0))) * 100) / 100;
  const durationSec = Math.max(1, Math.min(86400, Math.round(Number(run.duration || 0))));
  const elevationGainM = Math.max(0, Math.min(20000, Math.round(Number(run.elevationGain || 0))));
  const pace = Number.isFinite(Number(run.pace)) && Number(run.pace) >= 0 && Number(run.pace) < 100
    ? Math.round(Number(run.pace) * 100) / 100
    : distanceKm > 0
      ? Math.round((durationSec / 60 / distanceKm) * 100) / 100
      : 0;
  const steps = Math.max(0, Math.min(500000, Math.round(Number(run.steps || 0))));
  const calories = Math.max(0, Math.min(50000, Math.round(Number(run.calories || 0))));
  const date = Number(run.date || syncedAt);

  return {
    id: `run_${run.id}`,
    clubId,
    sourceKind: 'run',
    sourceId: run.id,
    activityType: 'run',
    userId: user.uid,
    userName: (user.displayName || 'Athlete').slice(0, 100),
    userPhotoUrl: (user.photoURL || '').slice(0, 500),
    title: formatMapSessionTitle(run.isDuo ? 'duo' : 'solo', run.activityType).slice(0, 120),
    distanceKm,
    durationSec,
    elevationGainM,
    pace,
    steps,
    calories,
    totalSets: 0,
    totalReps: 0,
    totalHoldSec: 0,
    isDuo: Boolean(run.isDuo),
    date,
    dayKey: getDayKeyFromMs(date),
    syncedAt,
  };
}

/**
 * Produces a strictly sanitized ClubActivityRecord from a training session.
 */
export function buildSanitizedTrainingActivity(
  clubId: string,
  training: RawTrainingActivityLike,
  user: { uid: string; displayName?: string | null; photoURL?: string | null },
  syncedAt = Date.now()
): ClubActivityRecord {
  const category: ChallengeActivityType = training.category || 'strength';
  const durationSec = Math.max(1, Math.min(86400, Math.round(Number(training.durationSec || 0))));
  const calories = Math.max(0, Math.min(50000, Math.round(Number(training.estimatedCalories || 0))));
  const date = Number(training.date || syncedAt);

  return {
    id: `training_${training.id}`,
    clubId,
    sourceKind: 'training',
    sourceId: training.id,
    activityType: category,
    userId: user.uid,
    userName: (user.displayName || 'Athlete').slice(0, 100),
    userPhotoUrl: (user.photoURL || '').slice(0, 500),
    title: (training.exerciseName || 'Training Session').slice(0, 120),
    distanceKm: 0,
    durationSec,
    elevationGainM: 0,
    pace: 0,
    steps: 0,
    calories,
    totalSets: Math.max(0, Math.min(500, Math.round(Number(training.totalSets || 0)))),
    totalReps: Math.max(0, Math.min(50000, Math.round(Number(training.totalReps || 0)))),
    totalHoldSec: Math.max(0, Math.min(86400, Math.round(Number(training.totalHoldSec || 0)))),
    exerciseName: (training.exerciseName || 'Training Session').slice(0, 100),
    muscleGroup: (training.muscleGroup || 'Full Body').slice(0, 100),
    metricType: training.metricType === 'hold' ? 'hold' : 'reps',
    isDuo: false,
    date,
    dayKey: training.dayKey || getDayKeyFromMs(date),
    syncedAt,
  };
}

export function normalizeClubActivityDoc(id: string, data: any): ClubActivityRecord {
  return {
    id,
    clubId: String(data?.clubId || ''),
    sourceKind: data?.sourceKind === 'training' ? 'training' : 'run',
    sourceId: String(data?.sourceId || id),
    activityType: (data?.activityType || 'run') as ChallengeActivityType,
    userId: String(data?.userId || ''),
    userName: String(data?.userName || 'Athlete'),
    userPhotoUrl: typeof data?.userPhotoUrl === 'string' ? data.userPhotoUrl : '',
    title: String(data?.title || 'Activity'),
    distanceKm: typeof data?.distanceKm === 'number' ? data.distanceKm : 0,
    durationSec: typeof data?.durationSec === 'number' ? data.durationSec : 0,
    elevationGainM: typeof data?.elevationGainM === 'number' ? data.elevationGainM : 0,
    pace: typeof data?.pace === 'number' ? data.pace : 0,
    steps: typeof data?.steps === 'number' ? data.steps : 0,
    calories: typeof data?.calories === 'number' ? data.calories : 0,
    totalSets: typeof data?.totalSets === 'number' ? data.totalSets : 0,
    totalReps: typeof data?.totalReps === 'number' ? data.totalReps : 0,
    totalHoldSec: typeof data?.totalHoldSec === 'number' ? data.totalHoldSec : 0,
    exerciseName: typeof data?.exerciseName === 'string' ? data.exerciseName : undefined,
    muscleGroup: typeof data?.muscleGroup === 'string' ? data.muscleGroup : undefined,
    metricType: data?.metricType === 'hold' ? 'hold' : data?.metricType === 'reps' ? 'reps' : undefined,
    isDuo: Boolean(data?.isDuo),
    date: typeof data?.date === 'number' ? data.date : Date.now(),
    dayKey: typeof data?.dayKey === 'string' ? data.dayKey : getDayKeyFromMs(typeof data?.date === 'number' ? data.date : Date.now()),
    syncedAt: typeof data?.syncedAt === 'number' ? data.syncedAt : Date.now(),
  };
}

/**
 * Reconciles the signed-in member's eligible activities into communities/{clubId}/activities.
 * Writes/updates eligible sanitized records and deletes stale/deleted/private/ineligible ones.
 */
export async function syncUserActivitiesToClub(
  club: Pick<ClubItem, 'id' | 'sport'>,
  user: User,
  preloaded?: { runs: RawRunActivityLike[]; trainings: RawTrainingActivityLike[] }
): Promise<number> {
  const memberSnap = await getDoc(doc(db, 'communities', club.id, 'members', user.uid));
  if (!memberSnap.exists()) return 0;

  let runs: RawRunActivityLike[] = preloaded?.runs || [];
  let trainings: RawTrainingActivityLike[] = preloaded?.trainings || [];

  if (!preloaded) {
    const [runSnap, trSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', user.uid, 'runs'), orderBy('date', 'desc'), limit(60))).catch(() => null),
      getDocs(query(collection(db, 'users', user.uid, 'trainings'), orderBy('date', 'desc'), limit(60))).catch(() => null),
    ]);
    runs = runSnap ? runSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) : [];
    trainings = trSnap ? trSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) : [];
  }

  const syncedAt = Date.now();
  const desired = new Map<string, ClubActivityRecord>();

  for (const r of runs) {
    if (isEligibleRunForClub(r, club.sport)) {
      const rec = buildSanitizedRunActivity(club.id, r, user, syncedAt);
      desired.set(rec.id, rec);
    }
  }
  for (const t of trainings) {
    if (isEligibleTrainingForClub(t, club.sport)) {
      const rec = buildSanitizedTrainingActivity(club.id, t, user, syncedAt);
      desired.set(rec.id, rec);
    }
  }

  // Fetch existing club activity records authored by this user so deleted/private/edited ones reconcile cleanly
  const existingSnap = await getDocs(
    query(collection(db, 'communities', club.id, 'activities'), where('userId', '==', user.uid), limit(150))
  ).catch(() => null);

  const existingIds = new Set<string>();
  const existingMap = new Map<string, any>();
  existingSnap?.forEach((d) => {
    existingIds.add(d.id);
    existingMap.set(d.id, d.data());
  });

  const ops: Array<{ type: 'set' | 'delete'; id: string; payload?: ClubActivityRecord }> = [];

  // Delete records no longer eligible, deleted, or turned private
  existingIds.forEach((existingId) => {
    if (!desired.has(existingId)) {
      ops.push({ type: 'delete', id: existingId });
    }
  });

  // Upsert new or changed records
  desired.forEach((rec, id) => {
    const prev = existingMap.get(id);
    const unchanged =
      prev &&
      prev.distanceKm === rec.distanceKm &&
      prev.durationSec === rec.durationSec &&
      prev.elevationGainM === rec.elevationGainM &&
      prev.calories === rec.calories &&
      prev.title === rec.title &&
      prev.date === rec.date &&
      prev.activityType === rec.activityType &&
      prev.userName === rec.userName;
    if (!unchanged) {
      ops.push({ type: 'set', id, payload: rec });
    }
  });

  if (ops.length === 0) return desired.size;

  // Commit in chunks of 400 (Firestore batch limit is 500)
  for (let i = 0; i < ops.length; i += 400) {
    const chunk = ops.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const op of chunk) {
      const ref = doc(db, 'communities', club.id, 'activities', op.id);
      if (op.type === 'delete') {
        batch.delete(ref);
      } else if (op.payload) {
        // Strip undefined fields before writing to Firestore
        const cleanPayload: Record<string, any> = {};
        for (const [k, v] of Object.entries(op.payload)) {
          if (v !== undefined) cleanPayload[k] = v;
        }
        batch.set(ref, cleanPayload);
      }
    }
    await batch.commit();
  }

  return desired.size;
}

/**
 * Syncs the signed-in user's eligible activities across all clubs they belong to.
 */
export async function syncUserActivitiesAcrossJoinedClubs(user: User | null): Promise<void> {
  if (!user) return;
  try {
    const memIdxSnap = await getDocs(collection(db, 'users', user.uid, 'clubMemberships'));
    if (memIdxSnap.empty) return;

    const [runSnap, trSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', user.uid, 'runs'), orderBy('date', 'desc'), limit(60))).catch(() => null),
      getDocs(query(collection(db, 'users', user.uid, 'trainings'), orderBy('date', 'desc'), limit(60))).catch(() => null),
    ]);
    const runs: RawRunActivityLike[] = runSnap
      ? runSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
      : [];
    const trainings: RawTrainingActivityLike[] = trSnap
      ? trSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }))
      : [];

    for (const idxDoc of memIdxSnap.docs) {
      const clubId = idxDoc.id;
      const clubSnap = await getDoc(doc(db, 'communities', clubId)).catch(() => null);
      if (!clubSnap?.exists()) continue;
      const club = normalizeClubDoc(clubSnap.id, clubSnap.data());
      await syncUserActivitiesToClub(club, user, { runs, trainings }).catch(() => {});
    }
  } catch {
    // Non-blocking background sync
  }
}

/**
 * Immediately removes a deleted or turned-private activity from every joined club.
 */
export async function removeUserActivityFromJoinedClubs(
  userId: string,
  sourceKind: 'run' | 'training',
  sourceId: string
): Promise<void> {
  if (!userId || !sourceId) return;
  const activityKey = `${sourceKind}_${sourceId}`;
  try {
    const memIdxSnap = await getDocs(collection(db, 'users', userId, 'clubMemberships'));
    await Promise.allSettled(
      memIdxSnap.docs.map((d) =>
        deleteDoc(doc(db, 'communities', d.id, 'activities', activityKey))
      )
    );
  } catch {
    // Non-blocking cleanup
  }
}

/**
 * Removes all synced activities by a user from a single club (e.g. when leaving a club).
 */
export async function removeUserActivitiesFromClub(clubId: string, userId: string): Promise<void> {
  try {
    const snap = await getDocs(
      query(collection(db, 'communities', clubId, 'activities'), where('userId', '==', userId), limit(200))
    );
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch {
    // Non-blocking
  }
}

export interface ClubActivitiesPageResult {
  items: ClubActivityRecord[];
  lastCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Cursor-paginated chronological feed of sanitized club activities (newest first).
 */
export async function fetchClubActivitiesPage(
  clubId: string,
  pageSize = 15,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null
): Promise<ClubActivitiesPageResult> {
  const colRef = collection(db, 'communities', clubId, 'activities');
  const q = cursor
    ? query(colRef, orderBy('date', 'desc'), startAfter(cursor), limit(pageSize + 1))
    : query(colRef, orderBy('date', 'desc'), limit(pageSize + 1));

  const snap = await getDocs(q);
  const docs = snap.docs;
  const hasMore = docs.length > pageSize;
  const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;

  return {
    items: pageDocs.map((d) => normalizeClubActivityDoc(d.id, d.data())),
    lastCursor: pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null,
    hasMore,
  };
}

/**
 * Bounded query for club activities inside a week window (with safety cap for large clubs).
 */
export async function fetchClubWeeklyActivities(
  clubId: string,
  startAt: number,
  endAt: number,
  maxDocs = 1200
): Promise<{ items: ClubActivityRecord[]; capped: boolean }> {
  const colRef = collection(db, 'communities', clubId, 'activities');
  const q = query(
    colRef,
    where('date', '>=', startAt),
    where('date', '<=', endAt),
    orderBy('date', 'desc'),
    limit(maxDocs)
  );
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => normalizeClubActivityDoc(d.id, d.data()));
  return { items, capped: snap.docs.length >= maxDocs };
}

// ==========================================
// Deterministic Weekly Stats & Leaderboard Engine
// ==========================================

export interface ClubLeaderboardEntry {
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  rank: number;
  isTied: boolean;
  primaryValue: number; // km for running, seconds for multisport/training
  distanceKm: number;
  durationSec: number;
  elevationGainM: number;
  activityCount: number;
  earliestCompletionAt: number; // earliest timestamp reaching their current total (deterministic tie display order)
}

export interface ClubScatterPoint {
  userId: string;
  userName: string;
  activityCount: number;
  durationMin: number;
  distanceKm: number;
  primaryValue: number;
  isCurrentUser: boolean;
}

export interface ClubWeeklyStatsResult {
  primaryMetric: 'distance_km' | 'duration_sec';
  primaryMetricLabel: string;
  weekWindow: ClubWeekWindow;
  clubTotalPrimary: number;
  clubTotalDistanceKm: number;
  clubTotalDurationSec: number;
  clubTotalElevationM: number;
  totalActivities: number;
  activeMemberCount: number;
  leader: ClubLeaderboardEntry | null;
  mostActive: ClubLeaderboardEntry | null;
  currentUserEntry: ClubLeaderboardEntry | null;
  leaderboard: ClubLeaderboardEntry[];
  topTen: ClubLeaderboardEntry[];
  currentUserNearby: ClubLeaderboardEntry[]; // populated when current user is ranked > 10
  previousWeekPodium: ClubLeaderboardEntry[]; // empty if no previous-week eligible data
  scatterplotPoints: ClubScatterPoint[]; // populated when club.memberCount <= 500
  scatterplotDisabledForScale: boolean;
}

export function buildWeeklyLeaderboard(
  sport: ClubSportId,
  activities: ClubActivityRecord[],
  weekWindow: ClubWeekWindow,
  memberLookup?: Map<string, Pick<ClubMember, 'userName' | 'userPhotoUrl'>>
): {
  entries: ClubLeaderboardEntry[];
  clubTotalPrimary: number;
  clubTotalDistanceKm: number;
  clubTotalDurationSec: number;
  clubTotalElevationM: number;
  totalActivities: number;
} {
  const sportMeta = getClubSportMeta(sport);
  const accepted = new Set<ChallengeActivityType>(sportMeta.acceptedActivityTypes);

  // Deduplicate by deterministic activity id & enforce date + sport + validity boundaries
  const deduped = new Map<string, ClubActivityRecord>();
  for (const act of activities) {
    if (!act || !act.id || !act.userId) continue;
    if (deduped.has(act.id)) continue;
    if (!accepted.has(act.activityType)) continue;
    if (act.date < weekWindow.startAt || act.date > weekWindow.endAt) continue;
    if (!Number.isFinite(act.durationSec) || act.durationSec <= 0) continue;
    if (sportMeta.primaryMetric === 'distance_km' && (!Number.isFinite(act.distanceKm) || act.distanceKm <= 0)) {
      continue;
    }
    deduped.set(act.id, act);
  }

  interface Acc {
    userId: string;
    userName: string;
    userPhotoUrl?: string;
    distanceKm: number;
    durationSec: number;
    elevationGainM: number;
    activityCount: number;
    earliestCompletionAt: number;
  }

  const byUser = new Map<string, Acc>();
  let clubTotalDistanceKm = 0;
  let clubTotalDurationSec = 0;
  let clubTotalElevationM = 0;
  let totalActivities = 0;

  deduped.forEach((act) => {
    const dist = Math.max(0, Number(act.distanceKm || 0));
    const dur = Math.max(0, Number(act.durationSec || 0));
    const elev = Math.max(0, Number(act.elevationGainM || 0));

    clubTotalDistanceKm += dist;
    clubTotalDurationSec += dur;
    clubTotalElevationM += elev;
    totalActivities += 1;

    const memberInfo = memberLookup?.get(act.userId);
    const prev = byUser.get(act.userId);
    if (!prev) {
      byUser.set(act.userId, {
        userId: act.userId,
        userName: memberInfo?.userName || act.userName || 'Athlete',
        userPhotoUrl: memberInfo?.userPhotoUrl || act.userPhotoUrl || '',
        distanceKm: dist,
        durationSec: dur,
        elevationGainM: elev,
        activityCount: 1,
        earliestCompletionAt: act.date,
      });
    } else {
      prev.distanceKm += dist;
      prev.durationSec += dur;
      prev.elevationGainM += elev;
      prev.activityCount += 1;
      // The timestamp at which the athlete reached their cumulative total is their latest counted activity timestamp
      if (act.date > prev.earliestCompletionAt) {
        prev.earliestCompletionAt = act.date;
      }
    }
  });

  const rawRows = Array.from(byUser.values()).map((acc) => {
    const roundedDist = Math.round(acc.distanceKm * 100) / 100;
    const roundedDur = Math.round(acc.durationSec);
    const primaryValue =
      sportMeta.primaryMetric === 'distance_km' ? roundedDist : roundedDur;
    return {
      userId: acc.userId,
      userName: acc.userName,
      userPhotoUrl: acc.userPhotoUrl,
      primaryValue,
      distanceKm: roundedDist,
      durationSec: roundedDur,
      elevationGainM: Math.round(acc.elevationGainM),
      activityCount: acc.activityCount,
      earliestCompletionAt: acc.earliestCompletionAt,
    };
  });

  // Sort descending by primaryValue; deterministic tie-breaker: earliest timestamp achieving total, then userId
  rawRows.sort((a, b) => {
    if (b.primaryValue !== a.primaryValue) return b.primaryValue - a.primaryValue;
    if (a.earliestCompletionAt !== b.earliestCompletionAt) {
      return a.earliestCompletionAt - b.earliestCompletionAt;
    }
    return a.userId.localeCompare(b.userId);
  });

  // Standard competition ranking (1, 1, 3) with explicit tie flags
  const entries: ClubLeaderboardEntry[] = rawRows.map((row, idx) => {
    let rank = idx + 1;
    if (idx > 0 && rawRows[idx - 1].primaryValue === row.primaryValue) {
      // Walk back to find the first index with this value
      let firstIdx = idx - 1;
      while (firstIdx > 0 && rawRows[firstIdx - 1].primaryValue === row.primaryValue) {
        firstIdx--;
      }
      rank = firstIdx + 1;
    }
    const isTied =
      (idx > 0 && rawRows[idx - 1].primaryValue === row.primaryValue) ||
      (idx < rawRows.length - 1 && rawRows[idx + 1].primaryValue === row.primaryValue);

    return {
      ...row,
      rank,
      isTied,
    };
  });

  const roundedClubDist = Math.round(clubTotalDistanceKm * 100) / 100;
  const roundedClubDur = Math.round(clubTotalDurationSec);

  return {
    entries,
    clubTotalPrimary: sportMeta.primaryMetric === 'distance_km' ? roundedClubDist : roundedClubDur,
    clubTotalDistanceKm: roundedClubDist,
    clubTotalDurationSec: roundedClubDur,
    clubTotalElevationM: Math.round(clubTotalElevationM),
    totalActivities,
  };
}

export function computeClubWeeklyStats(params: {
  club: Pick<ClubItem, 'sport' | 'memberCount'>;
  activities: ClubActivityRecord[];
  weekWindow: ClubWeekWindow;
  currentUserId?: string | null;
  members?: ClubMember[];
  previousWeekActivities?: ClubActivityRecord[];
  previousWeekWindow?: ClubWeekWindow;
}): ClubWeeklyStatsResult {
  const {
    club,
    activities,
    weekWindow,
    currentUserId,
    members = [],
    previousWeekActivities = [],
    previousWeekWindow,
  } = params;

  const sportMeta = getClubSportMeta(club.sport);
  const memberLookup = new Map<string, Pick<ClubMember, 'userName' | 'userPhotoUrl'>>();
  members.forEach((m) => memberLookup.set(m.userId, { userName: m.userName, userPhotoUrl: m.userPhotoUrl }));

  const current = buildWeeklyLeaderboard(club.sport, activities, weekWindow, memberLookup);
  const entries = current.entries;

  const leader = entries.length > 0 ? entries[0] : null;

  let mostActive: ClubLeaderboardEntry | null = null;
  for (const row of entries) {
    if (
      !mostActive ||
      row.activityCount > mostActive.activityCount ||
      (row.activityCount === mostActive.activityCount && row.primaryValue > mostActive.primaryValue)
    ) {
      mostActive = row;
    }
  }

  const currentUserIdx = currentUserId
    ? entries.findIndex((e) => e.userId === currentUserId)
    : -1;
  const currentUserEntry = currentUserIdx >= 0 ? entries[currentUserIdx] : null;

  const topTen = entries.slice(0, 10);

  let currentUserNearby: ClubLeaderboardEntry[] = [];
  if (currentUserIdx >= 10) {
    const start = Math.max(10, currentUserIdx - 1);
    const end = Math.min(entries.length, currentUserIdx + 2);
    currentUserNearby = entries.slice(start, end);
  }

  let previousWeekPodium: ClubLeaderboardEntry[] = [];
  if (previousWeekWindow && previousWeekActivities.length > 0) {
    const prev = buildWeeklyLeaderboard(club.sport, previousWeekActivities, previousWeekWindow, memberLookup);
    if (prev.entries.length > 0) {
      previousWeekPodium = prev.entries.slice(0, 3);
    }
  }

  const scatterplotDisabledForScale = (club.memberCount || 0) > 500;
  const scatterplotPoints: ClubScatterPoint[] = scatterplotDisabledForScale
    ? []
    : entries.map((e) => ({
        userId: e.userId,
        userName: e.userName,
        activityCount: e.activityCount,
        durationMin: Math.round((e.durationSec / 60) * 10) / 10,
        distanceKm: e.distanceKm,
        primaryValue: e.primaryValue,
        isCurrentUser: Boolean(currentUserId && e.userId === currentUserId),
      }));

  return {
    primaryMetric: sportMeta.primaryMetric,
    primaryMetricLabel: sportMeta.primaryMetricLabel,
    weekWindow,
    clubTotalPrimary: current.clubTotalPrimary,
    clubTotalDistanceKm: current.clubTotalDistanceKm,
    clubTotalDurationSec: current.clubTotalDurationSec,
    clubTotalElevationM: current.clubTotalElevationM,
    totalActivities: current.totalActivities,
    activeMemberCount: entries.length,
    leader,
    mostActive,
    currentUserEntry,
    leaderboard: entries,
    topTen,
    currentUserNearby,
    previousWeekPodium,
    scatterplotPoints,
    scatterplotDisabledForScale,
  };
}
