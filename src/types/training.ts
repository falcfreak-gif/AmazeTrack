import type { CVExerciseType } from '@/src/utils/taskVerification';

export type TrainingCategory = 'bodyweight' | 'strength' | 'weight_loss' | 'core';

export type ExerciseTrackingMode = 'cv' | 'timer';

export type SessionTrackingMode = 'ai_camera' | 'timer' | 'mixed';

export type ExerciseMetricType = 'reps' | 'hold';

export interface TrainingExercise {
  id: string;
  name: string;
  shortName: string;
  category: TrainingCategory;
  muscleGroup: string;
  trackingMode: ExerciseTrackingMode;
  metricType: ExerciseMetricType;
  cvKey?: CVExerciseType;
  defaultSets: number;
  defaultTarget: number;
  defaultSetDurationSec: number;
  supportsWeight: boolean;
  caloriesPerUnit: number;
  cameraTip: string;
  formCue: string;
  keywords: string[];
  isCustom?: boolean;
}

export interface TrainingSetLog {
  setNumber: number;
  reps: number;
  holdSec: number;
  weightKg?: number;
  durationSec: number;
  trackingMode: 'ai_camera' | 'timer';
  completedAt: number;
}

export interface TrainingSessionRecord {
  id: string;
  userId: string;
  exerciseId: string;
  exerciseName: string;
  category: TrainingCategory;
  muscleGroup: string;
  trackingMode: SessionTrackingMode;
  metricType: ExerciseMetricType;
  sets: TrainingSetLog[];
  totalSets: number;
  totalReps: number;
  totalHoldSec: number;
  totalVolumeKg: number;
  durationSec: number;
  estimatedCalories: number;
  notes?: string;
  visibility?: 'public' | 'private';
  date: number;
  dayKey: string;
}

export interface TrainingSummaryStats {
  totalSessions: number;
  totalSets: number;
  totalReps: number;
  totalHoldSec: number;
  totalDurationSec: number;
  totalVolumeKg: number;
  todaySessions: number;
  todaySets: number;
  todayReps: number;
  todayHoldSec: number;
  streakDays: number;
}
