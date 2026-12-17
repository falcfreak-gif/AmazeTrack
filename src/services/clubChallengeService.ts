import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import type {
  ChallengeActivityType,
  ChallengeEntry,
  ChallengeLeaderboardRow,
  ChallengeMetric,
  ChallengeMode,
  ChallengeParticipationMode,
  ClubChallenge,
  ClubMember,
  CountedActivitySnapshot,
} from '@/src/types/club';
import { resolveChallengeStatus, wallClockToUtcMs } from '@/src/types/club';
import type { TrainingSessionRecord } from '@/src/types/training';

export interface CreateClubChallengeInput {
  title: string;
  description: string;
  eligibleActivityTypes: ChallengeActivityType[];
  mode: ChallengeMode;
  metric: ChallengeMetric;
  targetValue: number | null;
  participationMode: ChallengeParticipationMode;
  startDateStr: string; // YYYY-MM-DD
  endDateStr: string; // YYYY-MM-DD
  timezone: string;
  lateSyncGraceHours?: number;
}

export function normalizeClubChallenge(id: string, clubId: string, data: any): ClubChallenge {
  const startAt = typeof data?.startAt === 'number' ? data.startAt : Date.now();
  const endAt = typeof data?.endAt === 'number' ? data.endAt : startAt + 7 * 86400000;
  const rawStatus = data?.status === 'cancelled' ? 'cancelled' : resolveChallengeStatus({ status: data?.status || 'upcoming', startAt, endAt });

  return {
    id,
    clubId: data?.clubId || clubId,
    title: data?.title || 'Club Challenge',
    description: data?.description || '',
    eligibleActivityTypes:
      Array.isArray(data?.eligibleActivityTypes) && data.eligibleActivityTypes.length > 0
        ? data.eligibleActivityTypes
        : ['run'],
    mode: data?.mode === 'target' ? 'target' : 'total',
    metric:
      data?.metric === 'duration_min' ||
      data?.metric === 'elevation_m' ||
      data?.metric === 'activity_count'
        ? data.metric
        : 'distance_km',
    targetValue: typeof data?.targetValue === 'number' && data.targetValue > 0 ? data.targetValue : null,
    participationMode: data?.participationMode === 'opt_in' ? 'opt_in' : 'auto_all_members',
    startDateStr: data?.startDateStr || new Date(startAt).toISOString().slice(0, 10),
    endDateStr: data?.endDateStr || new Date(endAt).toISOString().slice(0, 10),
    startAt,
    endAt,
    timezone: data?.timezone || 'UTC',
    lateSyncGraceHours: typeof data?.lateSyncGraceHours === 'number' ? data.lateSyncGraceHours : 48,
    status: rawStatus,
    createdByUserId: data?.createdByUserId || '',
    createdByName: data?.createdByName || 'Club Admin',
    ruleVersion: typeof data?.ruleVersion === 'number' ? data.ruleVersion : 1,
    lastChangeNote: data?.lastChangeNote || '',
    lastChangedAt: typeof data?.lastChangedAt === 'number' ? data.lastChangedAt : null,
    cancelledAt: typeof data?.cancelledAt === 'number' ? data.cancelledAt : null,
    cancelledByName: data?.cancelledByName || '',
    cancelReason: data?.cancelReason || '',
    createdAt: typeof data?.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
  };
}

export function normalizeChallengeEntry(id: string, data: any): ChallengeEntry {
  return {
    id,
    userId: data?.userId || id,
    userName: data?.userName || 'Athlete',
    userPhotoUrl: data?.userPhotoUrl || '',
    optedIn: data?.optedIn !== false,
    joinedAt: typeof data?.joinedAt === 'number' ? data.joinedAt : Date.now(),
    score: typeof data?.score === 'number' && Number.isFinite(data.score) ? data.score : 0,
    activityCount: typeof data?.activityCount === 'number' ? data.activityCount : 0,
    targetCompleted: Boolean(data?.targetCompleted),
    achievedAt: typeof data?.achievedAt === 'number' ? data.achievedAt : null,
    countedActivities:
      data?.countedActivities && typeof data.countedActivities === 'object'
        ? data.countedActivities
        : {},
    lateSyncCount: typeof data?.lateSyncCount === 'number' ? data.lateSyncCount : 0,
    lastSyncedAt: typeof data?.lastSyncedAt === 'number' ? data.lastSyncedAt : Date.now(),
  };
}

export async function createClubChallenge(
  clubId: string,
  input: CreateClubChallengeInput,
  actor: User
): Promise<string> {
  const now = Date.now();
  const startAt = wallClockToUtcMs(input.startDateStr, '00:00:00', input.timezone, 0);
  const endAt = wallClockToUtcMs(input.endDateStr, '23:59:59', input.timezone, 999);

  if (endAt <= startAt) {
    throw new Error('Challenge end date must be on or after the start date.');
  }
  if (input.mode === 'target' && (!input.targetValue || input.targetValue <= 0)) {
    throw new Error('Please enter a positive target value for a target challenge.');
  }
  if (input.eligibleActivityTypes.length === 0) {
    throw new Error('Select at least one eligible activity type.');
  }

  const ref = doc(collection(db, 'communities', clubId, 'challenges'));
  const status = resolveChallengeStatus({ status: 'upcoming', startAt, endAt }, now);

  const payload = {
    clubId,
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 600),
    eligibleActivityTypes: input.eligibleActivityTypes,
    mode: input.mode,
    metric: input.metric,
    targetValue: input.mode === 'target' ? Number(input.targetValue) : null,
    participationMode: input.participationMode,
    startDateStr: input.startDateStr,
    endDateStr: input.endDateStr,
    startAt,
    endAt,
    timezone: input.timezone,
    lateSyncGraceHours: input.lateSyncGraceHours ?? 48,
    status,
    createdByUserId: actor.uid,
    createdByName: (actor.displayName || 'Club Admin').slice(0, 100),
    ruleVersion: 1,
    lastChangeNote: '',
    lastChangedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(ref, payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communities/${clubId}/challenges/${ref.id}`);
    throw err;
  }
}

export async function updateClubChallenge(
  clubId: string,
  clubName: string,
  existing: ClubChallenge,
  input: CreateClubChallengeInput,
  changeSummary: string,
  actor: User,
  memberUserIds: string[]
): Promise<void> {
  if (existing.status === 'cancelled') {
    throw new Error('Cancelled challenges cannot be edited.');
  }

  const now = Date.now();
  const startAt = wallClockToUtcMs(input.startDateStr, '00:00:00', input.timezone, 0);
  const endAt = wallClockToUtcMs(input.endDateStr, '23:59:59', input.timezone, 999);

  if (endAt <= startAt) {
    throw new Error('End date must be on or after start date.');
  }
  if (input.mode === 'target' && (!input.targetValue || input.targetValue <= 0)) {
    throw new Error('Target value must be greater than zero.');
  }

  const rulesOrDatesChanged =
    existing.startDateStr !== input.startDateStr ||
    existing.endDateStr !== input.endDateStr ||
    existing.timezone !== input.timezone ||
    existing.metric !== input.metric ||
    existing.mode !== input.mode ||
    existing.targetValue !== (input.mode === 'target' ? Number(input.targetValue) : null) ||
    existing.participationMode !== input.participationMode ||
    JSON.stringify([...existing.eligibleActivityTypes].sort()) !==
      JSON.stringify([...input.eligibleActivityTypes].sort());

  const autoNote =
    changeSummary.trim() ||
    (rulesOrDatesChanged ? 'Challenge rules or date boundaries were updated by an organizer.' : '');

  const nextStatus = resolveChallengeStatus({ status: 'upcoming', startAt, endAt }, now);

  const payload: Record<string, any> = {
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 600),
    eligibleActivityTypes: input.eligibleActivityTypes,
    mode: input.mode,
    metric: input.metric,
    targetValue: input.mode === 'target' ? Number(input.targetValue) : null,
    participationMode: input.participationMode,
    startDateStr: input.startDateStr,
    endDateStr: input.endDateStr,
    startAt,
    endAt,
    timezone: input.timezone,
    status: nextStatus,
    updatedAt: now,
  };

  if (rulesOrDatesChanged || autoNote) {
    payload.ruleVersion = (existing.ruleVersion || 1) + 1;
    payload.lastChangeNote = autoNote.slice(0, 300);
    payload.lastChangedAt = now;
  }

  try {
    await updateDoc(doc(db, 'communities', clubId, 'challenges', existing.id), payload);

    // Notify club participants of rule or date changes
    if (rulesOrDatesChanged && memberUserIds.length > 0) {
      const recipients = memberUserIds.filter((uid) => uid && uid !== actor.uid).slice(0, 80);
      const batch = writeBatch(db);
      for (const uid of recipients) {
        const notifId = `chal_upd_${existing.id}_${uid}_${now}`;
        batch.set(doc(db, 'requests', notifId), {
          id: notifId,
          type: 'club_challenge_updated',
          fromUserId: actor.uid,
          fromUserName: (actor.displayName || 'Club Admin').slice(0, 100),
          toUserId: uid,
          communityId: clubId,
          communityName: clubName.slice(0, 100),
          challengeId: existing.id,
          challengeTitle: payload.title,
          status: 'pending',
          message: autoNote || `Rules updated for "${payload.title}" in ${clubName}.`,
          createdAt: now,
        });
      }
      await batch.commit().catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}/challenges/${existing.id}`);
    throw err;
  }
}

export async function cancelClubChallenge(
  clubId: string,
  clubName: string,
  challenge: ClubChallenge,
  reason: string,
  actor: User,
  memberUserIds: string[]
): Promise<void> {
  const now = Date.now();
  const cleanReason = (reason.trim() || 'Cancelled by club organizer.').slice(0, 300);
  try {
    await updateDoc(doc(db, 'communities', clubId, 'challenges', challenge.id), {
      status: 'cancelled',
      cancelledAt: now,
      cancelledByName: (actor.displayName || 'Club Admin').slice(0, 100),
      cancelReason: cleanReason,
      lastChangeNote: `Cancelled: ${cleanReason}`.slice(0, 300),
      lastChangedAt: now,
      updatedAt: now,
    });

    const recipients = memberUserIds.filter((uid) => uid && uid !== actor.uid).slice(0, 80);
    if (recipients.length > 0) {
      const batch = writeBatch(db);
      for (const uid of recipients) {
        const notifId = `chal_can_${challenge.id}_${uid}_${now}`;
        batch.set(doc(db, 'requests', notifId), {
          id: notifId,
          type: 'club_challenge_updated',
          fromUserId: actor.uid,
          fromUserName: (actor.displayName || 'Club Admin').slice(0, 100),
          toUserId: uid,
          communityId: clubId,
          communityName: clubName.slice(0, 100),
          challengeId: challenge.id,
          challengeTitle: challenge.title,
          status: 'pending',
          message: `"${challenge.title}" was cancelled: ${cleanReason}`,
          createdAt: now,
        });
      }
      await batch.commit().catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}/challenges/${challenge.id}`);
    throw err;
  }
}

export async function joinOptInChallenge(
  clubId: string,
  challenge: ClubChallenge,
  user: User
): Promise<void> {
  const now = Date.now();
  const ref = doc(db, 'communities', clubId, 'challenges', challenge.id, 'entries', user.uid);
  try {
    await setDoc(
      ref,
      {
        userId: user.uid,
        userName: (user.displayName || 'Athlete').slice(0, 100),
        userPhotoUrl: user.photoURL || '',
        optedIn: true,
        joinedAt: now,
        score: 0,
        activityCount: 0,
        targetCompleted: false,
        achievedAt: null,
        countedActivities: {},
        lateSyncCount: 0,
        lastSyncedAt: now,
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `communities/${clubId}/challenges/${challenge.id}/entries/${user.uid}`
    );
    throw err;
  }
}

export async function leaveOptInChallenge(
  clubId: string,
  challengeId: string,
  userId: string
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'communities', clubId, 'challenges', challengeId, 'entries', userId));
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.DELETE,
      `communities/${clubId}/challenges/${challengeId}/entries/${userId}`
    );
    throw err;
  }
}

/**
 * Pure deterministic scoring calculation from recorded runs & training sessions.
 * - Counts an activity ONLY if its timestamp falls within [startAt, endAt] and its type is eligible.
 * - Deduplicates strictly by activityKey (`run:<id>` / `training:<id>`), never double-counting.
 * - Handles edits & deletions automatically by recomputing the full ledger from source logs.
 * - Tracks late-synced activities recorded within [startAt, endAt] that sync after endAt within grace period.
 */
export function computeChallengeScoreFromActivities(
  challenge: ClubChallenge,
  runs: any[],
  trainings: TrainingSessionRecord[],
  now = Date.now()
): {
  score: number;
  activityCount: number;
  targetCompleted: boolean;
  achievedAt: number | null;
  countedActivities: Record<string, CountedActivitySnapshot>;
  lateSyncCount: number;
} {
  const eligibleSet = new Set<ChallengeActivityType>(challenge.eligibleActivityTypes);
  const deduped = new Map<string, CountedActivitySnapshot>();

  const isAfterEnd = now > challenge.endAt;

  // 1. Evaluate GPS Runs
  if (eligibleSet.has('run')) {
    for (const r of runs) {
      if (!r?.id || r.isLive === true) continue;
      const recordedMs = typeof r.date === 'number' ? r.date : 0;
      if (recordedMs < challenge.startAt || recordedMs > challenge.endAt) continue;

      let value = 0;
      if (challenge.metric === 'distance_km') {
        value = typeof r.distance === 'number' && Number.isFinite(r.distance) ? Math.max(0, r.distance) : 0;
      } else if (challenge.metric === 'duration_min') {
        value = typeof r.duration === 'number' && Number.isFinite(r.duration) ? Math.max(0, r.duration / 60) : 0;
      } else if (challenge.metric === 'elevation_m') {
        const elev =
          typeof r.elevationGain === 'number'
            ? r.elevationGain
            : typeof r.elevation === 'number'
            ? r.elevation
            : 0;
        value = Number.isFinite(elev) ? Math.max(0, elev) : 0;
      } else if (challenge.metric === 'activity_count') {
        value = 1;
      }

      if (value <= 0) continue;

      const key = `run:${r.id}`;
      if (!deduped.has(key)) {
        const syncedMs = typeof r.syncedAt === 'number' ? r.syncedAt : typeof r.createdAt === 'number' ? r.createdAt : recordedMs;
        deduped.set(key, {
          activityKey: key,
          kind: 'run',
          activityType: 'run',
          date: recordedMs,
          value: Math.round(value * 1000) / 1000,
          isLateSync: isAfterEnd && syncedMs > challenge.endAt,
        });
      }
    }
  }

  // 2. Evaluate Training Sessions
  for (const t of trainings) {
    if (!t?.id) continue;
    if (!eligibleSet.has(t.category)) continue;
    const recordedMs = typeof t.date === 'number' ? t.date : 0;
    if (recordedMs < challenge.startAt || recordedMs > challenge.endAt) continue;

    let value = 0;
    if (challenge.metric === 'duration_min') {
      value = typeof t.durationSec === 'number' && Number.isFinite(t.durationSec) ? Math.max(0, t.durationSec / 60) : 0;
    } else if (challenge.metric === 'activity_count') {
      value = 1;
    } else {
      // Distance & elevation metrics are 0 for indoor training logs
      value = 0;
    }

    if (value <= 0) continue;

    const key = `training:${t.id}`;
    if (!deduped.has(key)) {
      deduped.set(key, {
        activityKey: key,
        kind: 'training',
        activityType: t.category,
        date: recordedMs,
        value: Math.round(value * 1000) / 1000,
        isLateSync: isAfterEnd,
      });
    }
  }

  // Sort chronologically to determine exact tie-breaking timestamp
  const ordered = Array.from(deduped.values()).sort((a, b) => a.date - b.date);

  let cumulative = 0;
  let achievedAt: number | null = null;
  let lateSyncCount = 0;
  const countedActivities: Record<string, CountedActivitySnapshot> = {};

  for (const item of ordered) {
    cumulative = Math.round((cumulative + item.value) * 1000) / 1000;
    countedActivities[item.activityKey] = item;
    if (item.isLateSync) lateSyncCount += 1;

    if (challenge.mode === 'target' && challenge.targetValue && challenge.targetValue > 0) {
      if (achievedAt === null && cumulative >= challenge.targetValue) {
        achievedAt = item.date;
      }
    } else {
      achievedAt = item.date;
    }
  }

  const targetCompleted =
    challenge.mode === 'target' && challenge.targetValue !== null && challenge.targetValue > 0
      ? cumulative >= challenge.targetValue
      : false;

  // If target mode hasn't reached target yet, use latest qualifying activity timestamp for tie order
  if (challenge.mode === 'target' && achievedAt === null && ordered.length > 0) {
    achievedAt = ordered[ordered.length - 1].date;
  }

  return {
    score: cumulative,
    activityCount: ordered.length,
    targetCompleted,
    achievedAt,
    countedActivities,
    lateSyncCount,
  };
}

/**
 * Standard Competition Ranking (1, 1, 3):
 * - Higher score ranks higher.
 * - Equal scores share the SAME rank (e.g., 1, 1, 3).
 * - Earlier achievedAt timestamp breaks display order among tied participants.
 */
export function buildChallengeLeaderboard(
  challenge: ClubChallenge,
  entries: ChallengeEntry[],
  members: ClubMember[]
): ChallengeLeaderboardRow[] {
  const entryMap = new Map<string, ChallengeEntry>();
  for (const e of entries) {
    entryMap.set(e.userId, e);
  }

  const memberMap = new Map<string, ClubMember>();
  for (const m of members) {
    memberMap.set(m.userId, m);
  }

  const rawRows: Omit<ChallengeLeaderboardRow, 'rank' | 'isTied'>[] = [];

  if (challenge.participationMode === 'auto_all_members') {
    const seenIds = new Set<string>();
    for (const m of members) {
      seenIds.add(m.userId);
      const entry = entryMap.get(m.userId);
      const score = entry ? entry.score : 0;
      const progressPct =
        challenge.mode === 'target' && challenge.targetValue && challenge.targetValue > 0
          ? Math.min(100, Math.round((score / challenge.targetValue) * 100))
          : 0;
      rawRows.push({
        userId: m.userId,
        userName: entry?.userName || m.userName || 'Athlete',
        userPhotoUrl: entry?.userPhotoUrl || m.userPhotoUrl || '',
        role: m.role,
        score,
        activityCount: entry?.activityCount || 0,
        targetCompleted: Boolean(entry?.targetCompleted),
        progressPct,
        achievedAt: entry?.achievedAt ?? null,
        lateSyncCount: entry?.lateSyncCount || 0,
        lastSyncedAt: entry?.lastSyncedAt ?? null,
        optedIn: true,
      });
    }
    // Include any entry whose member doc hasn't finished hydrating yet
    for (const e of entries) {
      if (!seenIds.has(e.userId)) {
        const progressPct =
          challenge.mode === 'target' && challenge.targetValue && challenge.targetValue > 0
            ? Math.min(100, Math.round((e.score / challenge.targetValue) * 100))
            : 0;
        rawRows.push({
          userId: e.userId,
          userName: e.userName || 'Athlete',
          userPhotoUrl: e.userPhotoUrl || '',
          score: e.score,
          activityCount: e.activityCount,
          targetCompleted: e.targetCompleted,
          progressPct,
          achievedAt: e.achievedAt,
          lateSyncCount: e.lateSyncCount,
          lastSyncedAt: e.lastSyncedAt,
          optedIn: true,
        });
      }
    }
  } else {
    for (const e of entries) {
      if (!e.optedIn) continue;
      const m = memberMap.get(e.userId);
      const progressPct =
        challenge.mode === 'target' && challenge.targetValue && challenge.targetValue > 0
          ? Math.min(100, Math.round((e.score / challenge.targetValue) * 100))
          : 0;
      rawRows.push({
        userId: e.userId,
        userName: e.userName || m?.userName || 'Athlete',
        userPhotoUrl: e.userPhotoUrl || m?.userPhotoUrl || '',
        role: m?.role,
        score: e.score,
        activityCount: e.activityCount,
        targetCompleted: e.targetCompleted,
        progressPct,
        achievedAt: e.achievedAt,
        lateSyncCount: e.lateSyncCount,
        lastSyncedAt: e.lastSyncedAt,
        optedIn: true,
      });
    }
  }

  // Sort: score DESC -> earliest achievedAt ASC -> name ASC
  const roundScore = (n: number) => Math.round((n || 0) * 1000) / 1000;
  rawRows.sort((a, b) => {
    const sa = roundScore(a.score);
    const sb = roundScore(b.score);
    if (sb !== sa) return sb - sa;
    const ta = a.achievedAt ?? Number.MAX_SAFE_INTEGER;
    const tb = b.achievedAt ?? Number.MAX_SAFE_INTEGER;
    if (ta !== tb) return ta - tb;
    return a.userName.localeCompare(b.userName);
  });

  // Assign standard competition rank (1, 1, 3)
  const scoreFreq = new Map<number, number>();
  for (const r of rawRows) {
    const k = roundScore(r.score);
    scoreFreq.set(k, (scoreFreq.get(k) || 0) + 1);
  }

  const ranked: ChallengeLeaderboardRow[] = [];
  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const key = roundScore(row.score);
    const prevKey = i > 0 ? roundScore(rawRows[i - 1].score) : null;
    const rank = i > 0 && key === prevKey ? ranked[i - 1].rank : i + 1;
    ranked.push({
      ...row,
      rank,
      isTied: (scoreFreq.get(key) || 0) > 1,
    });
  }

  return ranked;
}

/**
 * Fetches the current user's runs & training logs once and reconciles their score
 * across the given club's eligible challenges.
 */
export async function syncUserChallengesInClub(
  clubId: string,
  challenges: ClubChallenge[],
  user: User,
  existingEntriesByChallenge?: Map<string, ChallengeEntry | undefined>
): Promise<number> {
  const now = Date.now();
  const eligibleChallenges = challenges.filter((c) => {
    if (c.status === 'cancelled') return false;
    const graceMs = (c.lateSyncGraceHours ?? 48) * 3600000;
    // Sync active challenges and completed challenges still within late-sync grace window
    return now >= c.startAt && now <= c.endAt + graceMs;
  });

  if (eligibleChallenges.length === 0) return 0;

  const [runsSnap, trainingsSnap] = await Promise.all([
    getDocs(query(collection(db, 'users', user.uid, 'runs'), limit(250))),
    getDocs(query(collection(db, 'users', user.uid, 'trainings'), limit(250))),
  ]);

  const runs = runsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const trainings = trainingsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as TrainingSessionRecord));

  let syncedCount = 0;

  for (const chal of eligibleChallenges) {
    const existingEntry = existingEntriesByChallenge?.get(chal.id);
    if (chal.participationMode === 'opt_in' && !existingEntry?.optedIn) {
      continue;
    }

    const computed = computeChallengeScoreFromActivities(chal, runs, trainings, now);

    // Avoid redundant writes when nothing changed
    const sameScore = existingEntry && Math.abs(existingEntry.score - computed.score) < 0.0005;
    const sameCount = existingEntry && existingEntry.activityCount === computed.activityCount;
    const sameTarget = existingEntry && existingEntry.targetCompleted === computed.targetCompleted;
    const sameAchieved = existingEntry && existingEntry.achievedAt === computed.achievedAt;

    if (existingEntry && sameScore && sameCount && sameTarget && sameAchieved) {
      continue;
    }

    const entryRef = doc(db, 'communities', clubId, 'challenges', chal.id, 'entries', user.uid);
    try {
      await setDoc(
        entryRef,
        {
          userId: user.uid,
          userName: (user.displayName || 'Athlete').slice(0, 100),
          userPhotoUrl: user.photoURL || '',
          optedIn: true,
          joinedAt: existingEntry?.joinedAt || now,
          score: computed.score,
          activityCount: computed.activityCount,
          targetCompleted: computed.targetCompleted,
          achievedAt: computed.achievedAt,
          countedActivities: computed.countedActivities,
          lateSyncCount: computed.lateSyncCount,
          lastSyncedAt: now,
        },
        { merge: true }
      );
      syncedCount += 1;
    } catch (err) {
      console.warn(`Challenge sync notice for ${chal.id}:`, err);
    }
  }

  return syncedCount;
}

/**
 * Reconciles a user's activities across ALL joined clubs whenever they record, edit, or delete a workout.
 */
export async function syncAllJoinedClubChallengesForUser(user: User | null): Promise<void> {
  if (!user) return;
  try {
    const membershipsSnap = await getDocs(
      query(collection(db, 'users', user.uid, 'clubMemberships'), limit(30))
    );
    if (membershipsSnap.empty) return;

    const [runsSnap, trainingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', user.uid, 'runs'), limit(250))),
      getDocs(query(collection(db, 'users', user.uid, 'trainings'), limit(250))),
    ]);

    const runs = runsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const trainings = trainingsSnap.docs.map((d) => ({ id: d.id, ...d.data() } as TrainingSessionRecord));
    const now = Date.now();

    for (const memDoc of membershipsSnap.docs) {
      const clubId = memDoc.id;
      try {
        const chalSnap = await getDocs(query(collection(db, 'communities', clubId, 'challenges'), limit(20)));
        for (const cDoc of chalSnap.docs) {
          const chal = normalizeClubChallenge(cDoc.id, clubId, cDoc.data());
          if (chal.status === 'cancelled') continue;
          const graceMs = (chal.lateSyncGraceHours ?? 48) * 3600000;
          if (now < chal.startAt || now > chal.endAt + graceMs) continue;

          const entryRef = doc(db, 'communities', clubId, 'challenges', chal.id, 'entries', user.uid);
          const entrySnap = await getDocs(
            query(collection(db, 'communities', clubId, 'challenges', chal.id, 'entries'), limit(1))
          ).catch(() => null);
          void entrySnap;

          // Read own entry directly to verify opt-in state
          const myEntryDoc = await import('firebase/firestore').then(({ getDoc }) => getDoc(entryRef)).catch(() => null);
          const existingEntry = myEntryDoc?.exists() ? normalizeChallengeEntry(user.uid, myEntryDoc.data()) : undefined;
          if (chal.participationMode === 'opt_in' && !existingEntry?.optedIn) continue;

          const computed = computeChallengeScoreFromActivities(chal, runs, trainings, now);
          await setDoc(
            entryRef,
            {
              userId: user.uid,
              userName: (user.displayName || 'Athlete').slice(0, 100),
              userPhotoUrl: user.photoURL || '',
              optedIn: true,
              joinedAt: existingEntry?.joinedAt || now,
              score: computed.score,
              activityCount: computed.activityCount,
              targetCompleted: computed.targetCompleted,
              achievedAt: computed.achievedAt,
              countedActivities: computed.countedActivities,
              lateSyncCount: computed.lateSyncCount,
              lastSyncedAt: now,
            },
            { merge: true }
          ).catch(() => {});
        }
      } catch {
        // Non-blocking background sync per club
      }
    }
  } catch {
    // Non-blocking background sync
  }
}
