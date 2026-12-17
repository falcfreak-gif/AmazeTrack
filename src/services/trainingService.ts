import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import type {
  TrainingCategory,
  TrainingSessionRecord,
  TrainingSetLog,
  TrainingSummaryStats,
} from '@/src/types/training';
import { syncAllJoinedClubChallengesForUser } from '@/src/services/clubChallengeService';
import {
  removeUserActivityFromJoinedClubs,
  syncUserActivitiesAcrossJoinedClubs,
} from '@/src/services/clubActivityService';

export function getTrainingDayKey(timestampMs = Date.now()): string {
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTrainingDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(totalSec || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}h ${mins}m`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatHoldSeconds(sec: number): string {
  const safe = Math.max(0, Math.round(sec || 0));
  if (safe < 60) return `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

function sanitizeTrainingSets(rawSets: TrainingSetLog[]): TrainingSetLog[] {
  return rawSets.slice(0, 50).map((s, idx) => {
    const clean: TrainingSetLog = {
      setNumber: idx + 1,
      reps: Math.max(0, Math.min(10000, Math.round(Number(s.reps) || 0))),
      holdSec: Math.max(0, Math.min(86400, Math.round(Number(s.holdSec) || 0))),
      durationSec: Math.max(0, Math.min(86400, Math.round(Number(s.durationSec) || 0))),
      trackingMode: s.trackingMode === 'ai_camera' ? 'ai_camera' : 'timer',
      completedAt: typeof s.completedAt === 'number' && Number.isFinite(s.completedAt) ? s.completedAt : Date.now(),
    };
    if (typeof s.weightKg === 'number' && Number.isFinite(s.weightKg) && s.weightKg > 0) {
      clean.weightKg = Math.min(2000, Math.round(s.weightKg * 10) / 10);
    }
    return clean;
  });
}

function normalizeTrainingDoc(id: string, data: any): TrainingSessionRecord {
  const rawCategory = data?.category;
  const category: TrainingCategory =
    rawCategory === 'bodyweight' ||
    rawCategory === 'strength' ||
    rawCategory === 'weight_loss' ||
    rawCategory === 'core'
      ? rawCategory
      : 'strength';

  const sets: TrainingSetLog[] = Array.isArray(data?.sets)
    ? data.sets.map((s: any, idx: number) => ({
        setNumber: typeof s?.setNumber === 'number' ? s.setNumber : idx + 1,
        reps: typeof s?.reps === 'number' ? s.reps : 0,
        holdSec: typeof s?.holdSec === 'number' ? s.holdSec : 0,
        ...(typeof s?.weightKg === 'number' && s.weightKg > 0 ? { weightKg: s.weightKg } : {}),
        durationSec: typeof s?.durationSec === 'number' ? s.durationSec : 0,
        trackingMode: s?.trackingMode === 'ai_camera' ? 'ai_camera' : 'timer',
        completedAt: typeof s?.completedAt === 'number' ? s.completedAt : Date.now(),
      }))
    : [];

  const date = typeof data?.date === 'number' ? data.date : Date.now();

  return {
    id,
    userId: typeof data?.userId === 'string' ? data.userId : '',
    exerciseId: typeof data?.exerciseId === 'string' ? data.exerciseId : 'custom',
    exerciseName: typeof data?.exerciseName === 'string' ? data.exerciseName : 'Training Session',
    category,
    muscleGroup: typeof data?.muscleGroup === 'string' ? data.muscleGroup : 'Full Body',
    trackingMode:
      data?.trackingMode === 'ai_camera' || data?.trackingMode === 'mixed'
        ? data.trackingMode
        : 'timer',
    metricType: data?.metricType === 'hold' ? 'hold' : 'reps',
    sets,
    totalSets: typeof data?.totalSets === 'number' ? data.totalSets : sets.length,
    totalReps:
      typeof data?.totalReps === 'number'
        ? data.totalReps
        : sets.reduce((sum, s) => sum + s.reps, 0),
    totalHoldSec:
      typeof data?.totalHoldSec === 'number'
        ? data.totalHoldSec
        : sets.reduce((sum, s) => sum + s.holdSec, 0),
    totalVolumeKg:
      typeof data?.totalVolumeKg === 'number'
        ? data.totalVolumeKg
        : sets.reduce((sum, s) => sum + (s.weightKg ? s.weightKg * Math.max(1, s.reps) : 0), 0),
    durationSec: typeof data?.durationSec === 'number' ? data.durationSec : 0,
    estimatedCalories: typeof data?.estimatedCalories === 'number' ? data.estimatedCalories : 0,
    notes: typeof data?.notes === 'string' ? data.notes : '',
    visibility: data?.visibility === 'private' ? 'private' : 'public',
    date,
    dayKey: typeof data?.dayKey === 'string' && data.dayKey ? data.dayKey : getTrainingDayKey(date),
  };
}

export interface SaveTrainingSessionInput {
  exerciseId: string;
  exerciseName: string;
  category: TrainingCategory;
  muscleGroup: string;
  metricType: 'reps' | 'hold';
  sets: TrainingSetLog[];
  durationSec: number;
  caloriesPerUnit?: number;
  notes?: string;
  visibility?: 'public' | 'private';
}

export async function saveTrainingSession(
  input: SaveTrainingSessionInput
): Promise<TrainingSessionRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in to save your training session.');
  }

  const cleanSets = sanitizeTrainingSets(input.sets);
  if (cleanSets.length === 0) {
    throw new Error('Complete at least one set before saving your workout.');
  }

  const hasCv = cleanSets.some((s) => s.trackingMode === 'ai_camera');
  const hasTimer = cleanSets.some((s) => s.trackingMode === 'timer');
  const trackingMode = hasCv && hasTimer ? 'mixed' : hasCv ? 'ai_camera' : 'timer';

  const totalSets = cleanSets.length;
  const totalReps = cleanSets.reduce((sum, s) => sum + s.reps, 0);
  const totalHoldSec = cleanSets.reduce((sum, s) => sum + s.holdSec, 0);
  const totalVolumeKg = Math.round(
    cleanSets.reduce((sum, s) => sum + (s.weightKg ? s.weightKg * Math.max(1, s.reps) : 0), 0)
  );
  const durationSec = Math.max(
    1,
    Math.min(86400, Math.round(input.durationSec || cleanSets.reduce((s, item) => s + item.durationSec, 0)))
  );

  const unitTotal = input.metricType === 'hold' ? totalHoldSec : totalReps;
  const calFactor = input.caloriesPerUnit ?? 0.45;
  const estimatedCalories = Math.max(
    1,
    Math.round(unitTotal * calFactor + (durationSec / 60) * 3.2)
  );

  const now = Date.now();
  const dayKey = getTrainingDayKey(now);
  const trainingId = `trn_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const payload = {
    userId: uid,
    exerciseId: input.exerciseId.slice(0, 80),
    exerciseName: input.exerciseName.trim().slice(0, 100),
    category: input.category,
    muscleGroup: input.muscleGroup.trim().slice(0, 100),
    trackingMode,
    metricType: input.metricType,
    sets: cleanSets,
    totalSets,
    totalReps,
    totalHoldSec,
    totalVolumeKg,
    durationSec,
    estimatedCalories,
    notes: (input.notes || '').trim().slice(0, 300),
    visibility: input.visibility === 'private' ? 'private' : 'public',
    date: now,
    dayKey,
  };

  const docRef = doc(db, 'users', uid, 'trainings', trainingId);
  try {
    await setDoc(docRef, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/trainings/${trainingId}`);
    throw err;
  }

  // Update lightweight user aggregate training counters (best-effort)
  try {
    await setDoc(
      doc(db, 'users', uid),
      {
        totalTrainingSessions: increment(1),
        totalTrainingSets: increment(totalSets),
        totalTrainingReps: increment(totalReps),
        updatedAt: now,
      },
      { merge: true }
    );
  } catch {
    // Non-blocking: core training doc is already persisted
  }

  // Reconcile joined club challenges and sanitized club activity feeds
  syncAllJoinedClubChallengesForUser(auth.currentUser).catch(() => {});
  syncUserActivitiesAcrossJoinedClubs(auth.currentUser).catch(() => {});

  return normalizeTrainingDoc(trainingId, payload);
}

export async function updateTrainingVisibility(
  trainingId: string,
  visibility: 'public' | 'private'
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in to update visibility.');
  }
  const ref = doc(db, 'users', uid, 'trainings', trainingId);
  try {
    await setDoc(ref, { visibility }, { merge: true });
    if (visibility === 'private') {
      await removeUserActivityFromJoinedClubs(uid, 'training', trainingId);
    } else {
      syncUserActivitiesAcrossJoinedClubs(auth.currentUser).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/trainings/${trainingId}`);
    throw err;
  }
}

export async function deleteTrainingSession(trainingId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Please sign in to delete this record.');
  }
  const ref = doc(db, 'users', uid, 'trainings', trainingId);
  try {
    await deleteDoc(ref);
    // Reconcile joined club challenges and remove from club activity feeds
    syncAllJoinedClubChallengesForUser(auth.currentUser).catch(() => {});
    removeUserActivityFromJoinedClubs(uid, 'training', trainingId).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/trainings/${trainingId}`);
    throw err;
  }
}

export function subscribeToUserTrainings(
  uid: string,
  onUpdate: (sessions: TrainingSessionRecord[]) => void,
  maxItems = 80
): () => void {
  const colRef = collection(db, 'users', uid, 'trainings');
  const q = query(colRef, orderBy('date', 'desc'), limit(maxItems));

  return onSnapshot(
    q,
    (snap) => {
      const list: TrainingSessionRecord[] = [];
      snap.forEach((d) => {
        list.push(normalizeTrainingDoc(d.id, d.data()));
      });
      list.sort((a, b) => b.date - a.date);
      onUpdate(list);
    },
    () => {
      getDocs(query(colRef, limit(maxItems)))
        .then((snap) => {
          const list: TrainingSessionRecord[] = [];
          snap.forEach((d) => list.push(normalizeTrainingDoc(d.id, d.data())));
          list.sort((a, b) => b.date - a.date);
          onUpdate(list);
        })
        .catch(() => onUpdate([]));
    }
  );
}

export function computeTrainingSummary(sessions: TrainingSessionRecord[]): TrainingSummaryStats {
  const todayKey = getTrainingDayKey(Date.now());
  const activeDayKeys = new Set<string>();

  let totalSets = 0;
  let totalReps = 0;
  let totalHoldSec = 0;
  let totalDurationSec = 0;
  let totalVolumeKg = 0;
  let todaySessions = 0;
  let todaySets = 0;
  let todayReps = 0;
  let todayHoldSec = 0;

  sessions.forEach((s) => {
    totalSets += s.totalSets || 0;
    totalReps += s.totalReps || 0;
    totalHoldSec += s.totalHoldSec || 0;
    totalDurationSec += s.durationSec || 0;
    totalVolumeKg += s.totalVolumeKg || 0;

    const dk = s.dayKey || getTrainingDayKey(s.date);
    activeDayKeys.add(dk);

    if (dk === todayKey) {
      todaySessions += 1;
      todaySets += s.totalSets || 0;
      todayReps += s.totalReps || 0;
      todayHoldSec += s.totalHoldSec || 0;
    }
  });

  // Compute consecutive daily training streak
  let streakDays = 0;
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  let cursor: Date | null = null;
  if (activeDayKeys.has(getTrainingDayKey(now.getTime()))) {
    cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else if (activeDayKeys.has(getTrainingDayKey(yesterday.getTime()))) {
    cursor = yesterday;
  }

  while (cursor && activeDayKeys.has(getTrainingDayKey(cursor.getTime()))) {
    streakDays += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }

  return {
    totalSessions: sessions.length,
    totalSets,
    totalReps,
    totalHoldSec,
    totalDurationSec,
    totalVolumeKg,
    todaySessions,
    todaySets,
    todayReps,
    todayHoldSec,
    streakDays,
  };
}
