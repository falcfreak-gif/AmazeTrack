import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import {
  OneEuroFilter,
  computeJointAngle2D,
  computeRobustJointAngle,
  computeSegmentVerticalTiltDeg,
  type EquipmentCheckResult,
} from '@/src/utils/visionAntiCheat';

export type CVExerciseType =
  | 'squats'
  | 'pushups'
  | 'high_knees'
  | 'jumping_jacks'
  | 'lunges'
  | 'plank'
  | 'pullups'
  | 'bicep_curls'
  | 'shoulder_press'
  | 'lateral_raises'
  | 'tricep_dips'
  | 'deadlifts'
  | 'glute_bridges'
  | 'crunches'
  | 'mountain_climbers'
  | 'burpees'
  | 'calf_raises'
  | 'wall_sit';

export type VerificationMethod =
  | 'gps_run'
  | 'cv_pose'
  | 'guided_timer';

export interface GuidedStep {
  title: string;
  instruction: string;
  durationSec: number;
  breatheCue?: string;
}

export interface CVExerciseSpec {
  id: CVExerciseType;
  label: string;
  shortLabel: string;
  mode: 'reps' | 'hold';
  defaultTarget: number;
  unitLabel: string;
  cameraTip: string;
  formGuide: string;
}

export interface TaskVerificationPlan {
  primaryMethod: VerificationMethod;
  fallbackMethod?: VerificationMethod;
  cvExercise?: CVExerciseType;
  targetReps?: number;
  targetHoldSec?: number;
  timerDurationSec: number;
  guidedSteps: GuidedStep[];
  badgeLabel: string;
}

export interface VerifiedProofRecord {
  taskId: string;
  category: string;
  method: VerificationMethod;
  verifiedAt: number;
  summary: string;
  exercise?: CVExerciseType;
  reps?: number;
  holdSeconds?: number;
  durationSec?: number;
  distanceKm?: number;
}

export const CV_EXERCISES: Record<CVExerciseType, CVExerciseSpec> = {
  squats: {
    id: 'squats',
    label: 'Bodyweight Squats',
    shortLabel: 'Squats',
    mode: 'reps',
    defaultTarget: 12,
    unitLabel: 'reps',
    cameraTip: 'Stand 2m back at a slight 45° angle so hips, knees, and ankles stay visible.',
    formGuide: 'Sit hips down until knees bend past 95°, then drive smoothly back to standing tall.'
  },
  pushups: {
    id: 'pushups',
    label: 'Push-Ups',
    shortLabel: 'Push-Ups',
    mode: 'reps',
    defaultTarget: 12,
    unitLabel: 'reps',
    cameraTip: 'Place phone low on the floor to your side so shoulders, elbows, hips, and ankles are in frame.',
    formGuide: 'Hold a rigid plank, lower chest until elbows bend past 95°, and press to full extension.'
  },
  high_knees: {
    id: 'high_knees',
    label: 'High Knees',
    shortLabel: 'High Knees',
    mode: 'reps',
    defaultTarget: 20,
    unitLabel: 'reps',
    cameraTip: 'Face the camera 2m back with your torso, hips, and knees clearly visible.',
    formGuide: 'Stay upright and drive alternating knees cleanly up to hip height.'
  },
  jumping_jacks: {
    id: 'jumping_jacks',
    label: 'Jumping Jacks',
    shortLabel: 'Jumping Jacks',
    mode: 'reps',
    defaultTarget: 20,
    unitLabel: 'reps',
    cameraTip: 'Stand 2.5m back facing the camera with full head-to-ankle room in frame.',
    formGuide: 'Jump feet wide while sweeping both hands overhead, then return feet and arms together.'
  },
  lunges: {
    id: 'lunges',
    label: 'Alternating Lunges',
    shortLabel: 'Lunges',
    mode: 'reps',
    defaultTarget: 12,
    unitLabel: 'reps',
    cameraTip: 'Angle sideways 2.2m from the camera so both legs and ankles stay in frame.',
    formGuide: 'Step into a split stance, drop hips until front knee bends below 102°, then stand upright.'
  },
  plank: {
    id: 'plank',
    label: 'Forearm Plank Hold',
    shortLabel: 'Plank Hold',
    mode: 'hold',
    defaultTarget: 45,
    unitLabel: 'sec',
    cameraTip: 'Set phone low to your side so elbows, shoulders, hips, and ankles form a clear elevated line.',
    formGuide: 'Keep body elevated off the floor and straight from shoulders to ankles — timer runs only while held.'
  },
  pullups: {
    id: 'pullups',
    label: 'Pull-Ups',
    shortLabel: 'Pull-Ups',
    mode: 'reps',
    defaultTarget: 8,
    unitLabel: 'reps',
    cameraTip: 'Position camera facing the bar so your head, wrists, elbows, and shoulders stay in frame.',
    formGuide: 'Keep hands fixed on the bar, pull your body up until chin clears wrists, then lower to dead hang.'
  },
  bicep_curls: {
    id: 'bicep_curls',
    label: 'Dumbbell Bicep Curls',
    shortLabel: 'Bicep Curls',
    mode: 'reps',
    defaultTarget: 12,
    unitLabel: 'reps',
    cameraTip: 'Hold real dumbbells and stand at 45° so shoulder, elbow, and gripped hand stay visible.',
    formGuide: 'Keep elbows pinned at your ribs with upright torso, curl dumbbells past 56°, then extend fully.'
  },
  shoulder_press: {
    id: 'shoulder_press',
    label: 'Overhead Shoulder Press',
    shortLabel: 'Shoulder Press',
    mode: 'reps',
    defaultTarget: 12,
    unitLabel: 'reps',
    cameraTip: 'Hold weights in both hands facing camera 2m back with full overhead clearance.',
    formGuide: 'Rack weights at shoulder height, press both arms smoothly to overhead lockout, and lower under control.'
  },
  lateral_raises: {
    id: 'lateral_raises',
    label: 'Dumbbell Lateral Raises',
    shortLabel: 'Lateral Raises',
    mode: 'reps',
    defaultTarget: 15,
    unitLabel: 'reps',
    cameraTip: 'Hold dumbbells in both hands facing camera 2.5m back so full wingspan fits in frame.',
    formGuide: 'Keep torso upright and elbows softly straight, raise both dumbbells out to shoulder height, then lower slowly.'
  },
  tricep_dips: {
    id: 'tricep_dips',
    label: 'Tricep Dips',
    shortLabel: 'Tricep Dips',
    mode: 'reps',
    defaultTarget: 12,
    unitLabel: 'reps',
    cameraTip: 'Place camera sideways showing hands planted on bench/bars, elbows, shoulders, and hips.',
    formGuide: 'Keep wrists anchored on support, lower shoulders until elbows pass 95°, then press to lockout.'
  },
  deadlifts: {
    id: 'deadlifts',
    label: 'Deadlifts / RDL',
    shortLabel: 'Deadlifts',
    mode: 'reps',
    defaultTarget: 10,
    unitLabel: 'reps',
    cameraTip: 'Hold barbell or dumbbells sideways 2.5m away so shoulders, hips, knees, and hands are clear.',
    formGuide: 'Hinge hips back past 116° with soft knees while lowering weight past hips, then lock upright.'
  },
  glute_bridges: {
    id: 'glute_bridges',
    label: 'Glute Bridges',
    shortLabel: 'Glute Bridges',
    mode: 'reps',
    defaultTarget: 15,
    unitLabel: 'reps',
    cameraTip: 'Lie on mat sideways to camera showing shoulders, hips, knees, and ankles.',
    formGuide: 'Keep shoulders planted and knees bent, drive hips high until torso and thighs align, then lower.'
  },
  crunches: {
    id: 'crunches',
    label: 'Sit-Ups / Crunches',
    shortLabel: 'Sit-Ups',
    mode: 'reps',
    defaultTarget: 15,
    unitLabel: 'reps',
    cameraTip: 'Lie on the floor sideways so shoulders, hips, knees, and feet stay visible.',
    formGuide: 'Start flat with bent knees, curl chest smoothly toward knees, then lower shoulders back down.'
  },
  mountain_climbers: {
    id: 'mountain_climbers',
    label: 'Mountain Climbers',
    shortLabel: 'Mountain Climbers',
    mode: 'reps',
    defaultTarget: 24,
    unitLabel: 'reps',
    cameraTip: 'Place camera low to your side showing high-plank hands, shoulders, hips, and knees.',
    formGuide: 'Hold a steady horizontal plank and drive alternating knees cleanly toward your chest.'
  },
  burpees: {
    id: 'burpees',
    label: 'Burpees',
    shortLabel: 'Burpees',
    mode: 'reps',
    defaultTarget: 10,
    unitLabel: 'reps',
    cameraTip: 'Stand 2.5m back at a slight angle with floor plank and overhead reach in frame.',
    formGuide: 'Drop into a horizontal plank on the floor, pop back up to standing, and reach both hands overhead.'
  },
  calf_raises: {
    id: 'calf_raises',
    label: 'Standing Calf Raises',
    shortLabel: 'Calf Raises',
    mode: 'reps',
    defaultTarget: 20,
    unitLabel: 'reps',
    cameraTip: 'Stand 2.2m back with full body from shoulders to ankles visible.',
    formGuide: 'Keep knees straight and rise tall onto toes lifting hips and shoulders together, then lower heels.'
  },
  wall_sit: {
    id: 'wall_sit',
    label: 'Wall Sit Hold',
    shortLabel: 'Wall Sit',
    mode: 'hold',
    defaultTarget: 45,
    unitLabel: 'sec',
    cameraTip: 'Position camera sideways 2m away so shoulders, hips, knees, and ankles stay clear.',
    formGuide: 'Keep torso vertical against wall with knees locked at 90° and hips level with knees.'
  }
};

export const CV_EXERCISE_LIST: CVExerciseSpec[] = [
  CV_EXERCISES.squats,
  CV_EXERCISES.pushups,
  CV_EXERCISES.high_knees,
  CV_EXERCISES.jumping_jacks,
  CV_EXERCISES.lunges,
  CV_EXERCISES.plank,
  CV_EXERCISES.pullups
];

// MediaPipe Pose landmark indices
export const LM = {
  NOSE: 0,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28
} as const;

// Clean anatomical skeleton connections for canvas overlay
export const POSE_SKELETON_EDGES: [number, number][] = [
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.LEFT_KNEE],
  [LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.RIGHT_HIP, LM.RIGHT_KNEE],
  [LM.RIGHT_KNEE, LM.RIGHT_ANKLE]
];

export const POSE_MAIN_JOINTS: number[] = [
  LM.NOSE,
  LM.LEFT_SHOULDER,
  LM.RIGHT_SHOULDER,
  LM.LEFT_ELBOW,
  LM.RIGHT_ELBOW,
  LM.LEFT_WRIST,
  LM.RIGHT_WRIST,
  LM.LEFT_HIP,
  LM.RIGHT_HIP,
  LM.LEFT_KNEE,
  LM.RIGHT_KNEE,
  LM.LEFT_ANKLE,
  LM.RIGHT_ANKLE
];

/**
 * Computes interior angle ABC in degrees (0..180) from normalized 2D coordinates.
 */
export function computeJointAngle(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark
): number {
  return computeJointAngle2D(a, b, c);
}

function getVis(lm: NormalizedLandmark | undefined): number {
  if (!lm) return 0;
  return typeof lm.visibility === 'number' ? lm.visibility : 1;
}

function isVisible(lm: NormalizedLandmark | undefined, minVis = 0.45): boolean {
  if (!lm) return false;
  if (lm.x < -0.04 || lm.x > 1.04 || lm.y < -0.04 || lm.y > 1.04) return false;
  return getVis(lm) >= minVis;
}

export interface PoseFrameEvaluation {
  reps: number;
  holdSeconds: number;
  target: number;
  progress: number;
  phase: 'setup' | 'ready' | 'down' | 'up' | 'holding' | 'complete';
  tone: 'neutral' | 'amber' | 'emerald' | 'rose';
  feedback: string;
  primaryAngle: number | null;
  justRepped: boolean;
  isComplete: boolean;
  activeJoints: number[];
  /** Equipment check status for weighted exercises */
  equipmentStatus?: 'not_required' | 'verified' | 'open_hands' | 'missing_weights';
  /** Specific anti-cheat / form violation notice when a rep attempt is rejected */
  cheatFlag?: string | null;
}

/**
 * Hardened, anti-cheat real-time exercise verifier supporting all 18 CV exercises.
 * Features:
 *  - 3D metric world-landmark angles blended with 2D normalized landmarks
 *  - One-Euro adaptive low-pass filtering (zero jitter, zero lag)
 *  - Multi-frame dwell hysteresis (blocks 1-frame spikes & rapid flapping)
 *  - Anatomical posture locks & stationary-anchor verification (pull-ups, dips, plank, supine, calf)
 *  - Equipment & hand-grip gate for dumbbell/barbell exercises (blocks empty-hand faking)
 */
export class PoseRepCounter {
  public readonly exercise: CVExerciseType;
  public target: number;

  private reps = 0;
  private holdSeconds = 0;
  private primaryFilter = new OneEuroFilter(1.5, 0.045, 1.0);
  private secondaryFilter = new OneEuroFilter(1.5, 0.045, 1.0);
  private stage: 'up' | 'down' = 'up';
  private peakDwellFrames = 0;
  private returnDwellFrames = 0;
  private stageEnteredAtMs = 0;
  private lastRepTimeMs = 0;
  private lastFrameTimeMs = 0;
  private lastKneeSide: 'left' | 'right' | null = null;
  private leftKneeUp = false;
  private rightKneeUp = false;
  private jackOpen = false;
  private bodyLostFrames = 0;

  // Anatomical baselines for anti-cheat displacement checks
  private baselineTorsoH: number | null = null;
  private prevTorsoH: number | null = null;
  private baselineHipY: number | null = null;
  private baselineShoulderY: number | null = null;
  private baselineWristY: number | null = null;
  private calfUp = false;
  private burpeeStage: 'stand' | 'plank' = 'stand';
  private peakDisplacementReached = false;

  constructor(exercise: CVExerciseType, customTarget?: number) {
    this.exercise = exercise;
    const spec = CV_EXERCISES[exercise];
    this.target = customTarget && customTarget > 0 ? Math.round(customTarget) : spec.defaultTarget;
  }

  public setTarget(nextTarget: number) {
    if (Number.isFinite(nextTarget) && nextTarget > 0) {
      this.target = Math.round(nextTarget);
    }
  }

  public adjustReps(delta: number) {
    this.reps = Math.max(0, this.reps + delta);
  }

  public getCurrentCount(): { reps: number; holdSeconds: number } {
    return {
      reps: this.reps,
      holdSeconds: Math.round(this.holdSeconds * 10) / 10,
    };
  }

  public reset() {
    this.reps = 0;
    this.holdSeconds = 0;
    this.primaryFilter.reset();
    this.secondaryFilter.reset();
    this.stage = 'up';
    this.peakDwellFrames = 0;
    this.returnDwellFrames = 0;
    this.stageEnteredAtMs = 0;
    this.lastRepTimeMs = 0;
    this.lastFrameTimeMs = 0;
    this.lastKneeSide = null;
    this.leftKneeUp = false;
    this.rightKneeUp = false;
    this.jackOpen = false;
    this.bodyLostFrames = 0;
    this.baselineTorsoH = null;
    this.prevTorsoH = null;
    this.baselineHipY = null;
    this.baselineShoulderY = null;
    this.baselineWristY = null;
    this.calfUp = false;
    this.burpeeStage = 'stand';
    this.peakDisplacementReached = false;
  }

  private smoothPrimary(value: number, nowMs: number): number {
    return this.primaryFilter.filter(value, nowMs);
  }

  private smoothSecondary(value: number, nowMs: number): number {
    return this.secondaryFilter.filter(value, nowMs);
  }

  private buildResult(
    partial: Omit<PoseFrameEvaluation, 'reps' | 'holdSeconds' | 'target' | 'progress' | 'isComplete'>,
    equipmentCheck?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const spec = CV_EXERCISES[this.exercise];
    const current = spec.mode === 'hold' ? this.holdSeconds : this.reps;
    const isComplete = current >= this.target;
    const equipmentStatus = equipmentCheck?.status ?? partial.equipmentStatus ?? 'not_required';
    return {
      ...partial,
      equipmentStatus,
      cheatFlag: partial.cheatFlag ?? null,
      reps: this.reps,
      holdSeconds: Math.round(this.holdSeconds * 10) / 10,
      target: this.target,
      progress: Math.min(1, current / Math.max(1, this.target)),
      isComplete,
      phase: isComplete ? 'complete' : partial.phase,
      tone: isComplete ? 'emerald' : partial.tone,
      feedback: isComplete ? 'Target reached! Keep going or log set' : partial.feedback
    };
  }

  /**
   * Anti-camera-shake check: detects violent camera/distance jumps (>18% frame-to-frame scale jump).
   */
  private isCameraStable(lm: NormalizedLandmark[]): boolean {
    if (
      !isVisible(lm[LM.LEFT_SHOULDER], 0.35) ||
      !isVisible(lm[LM.RIGHT_SHOULDER], 0.35) ||
      !isVisible(lm[LM.LEFT_HIP], 0.35) ||
      !isVisible(lm[LM.RIGHT_HIP], 0.35)
    ) {
      return true;
    }
    const shY = (lm[LM.LEFT_SHOULDER].y + lm[LM.RIGHT_SHOULDER].y) / 2;
    const hpY = (lm[LM.LEFT_HIP].y + lm[LM.RIGHT_HIP].y) / 2;
    const shX = (lm[LM.LEFT_SHOULDER].x + lm[LM.RIGHT_SHOULDER].x) / 2;
    const hpX = (lm[LM.LEFT_HIP].x + lm[LM.RIGHT_HIP].x) / 2;
    const torsoLen = Math.hypot(hpX - shX, hpY - shY);
    if (torsoLen < 0.08) return true;

    if (this.prevTorsoH === null) {
      this.prevTorsoH = torsoLen;
      this.baselineTorsoH = torsoLen;
      return true;
    }

    const relDelta = Math.abs(torsoLen - this.prevTorsoH) / Math.max(0.1, this.prevTorsoH);
    this.prevTorsoH = torsoLen;
    return relDelta < 0.18;
  }

  private getTorsoMetrics(lm: NormalizedLandmark[]) {
    const shX = (lm[LM.LEFT_SHOULDER].x + lm[LM.RIGHT_SHOULDER].x) / 2;
    const shY = (lm[LM.LEFT_SHOULDER].y + lm[LM.RIGHT_SHOULDER].y) / 2;
    const hpX = (lm[LM.LEFT_HIP].x + lm[LM.RIGHT_HIP].x) / 2;
    const hpY = (lm[LM.LEFT_HIP].y + lm[LM.RIGHT_HIP].y) / 2;
    const torsoH = Math.max(0.14, Math.hypot(hpX - shX, hpY - shY));
    const shoulderWidth = Math.max(0.06, Math.abs(lm[LM.LEFT_SHOULDER].x - lm[LM.RIGHT_SHOULDER].x));
    const torsoTiltDeg = computeSegmentVerticalTiltDeg(
      { x: shX, y: shY, z: 0, visibility: 1 },
      { x: hpX, y: hpY, z: 0, visibility: 1 }
    );
    return { shX, shY, hpX, hpY, torsoH, shoulderWidth, torsoTiltDeg };
  }

  public evaluate(
    landmarks: NormalizedLandmark[] | null,
    nowMs: number,
    worldLandmarks?: Landmark[] | null,
    equipmentCheck?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const dtSec =
      this.lastFrameTimeMs > 0 ? Math.min(0.2, Math.max(0, (nowMs - this.lastFrameTimeMs) / 1000)) : 0;
    this.lastFrameTimeMs = nowMs;

    if (!landmarks || landmarks.length < 29) {
      this.bodyLostFrames += 1;
      this.peakDwellFrames = 0;
      this.returnDwellFrames = 0;
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Step into camera view so your full body is clearly visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: []
        },
        equipmentCheck
      );
    }

    this.bodyLostFrames = 0;

    if (!this.isCameraStable(landmarks)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Hold camera steady on a stable surface',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [],
          cheatFlag: 'Camera motion detected'
        },
        equipmentCheck
      );
    }

    switch (this.exercise) {
      case 'squats':
        return this.evalSquats(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'pushups':
        return this.evalPushups(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'high_knees':
        return this.evalHighKnees(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'jumping_jacks':
        return this.evalJumpingJacks(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'lunges':
        return this.evalLunges(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'plank':
        return this.evalPlank(landmarks, worldLandmarks, dtSec, nowMs, equipmentCheck);
      case 'pullups':
        return this.evalPullups(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'bicep_curls':
        return this.evalBicepCurls(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'shoulder_press':
        return this.evalShoulderPress(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'lateral_raises':
        return this.evalLateralRaises(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'tricep_dips':
        return this.evalTricepDips(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'deadlifts':
        return this.evalDeadlifts(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'glute_bridges':
        return this.evalGluteBridges(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'crunches':
        return this.evalCrunches(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'mountain_climbers':
        return this.evalMountainClimbers(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'burpees':
        return this.evalBurpees(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'calf_raises':
        return this.evalCalfRaises(landmarks, worldLandmarks, nowMs, equipmentCheck);
      case 'wall_sit':
        return this.evalWallSit(landmarks, worldLandmarks, dtSec, nowMs, equipmentCheck);
      default:
        return this.evalSquats(landmarks, worldLandmarks, nowMs, equipmentCheck);
    }
  }

  private pickBestSide(
    landmarks: NormalizedLandmark[],
    leftIds: [number, number, number],
    rightIds: [number, number, number]
  ): { ids: [number, number, number]; isLeft: boolean; valid: boolean } {
    const lVis = leftIds.reduce((s, id) => s + getVis(landmarks[id]), 0);
    const rVis = rightIds.reduce((s, id) => s + getVis(landmarks[id]), 0);
    const isLeft = lVis >= rVis;
    const ids = isLeft ? leftIds : rightIds;
    const valid = ids.every((id) => isVisible(landmarks[id], 0.45));
    return { ids, isLeft, valid };
  }

  /**
   * 1. SQUATS (Anti-cheat: requires knee bend + hip flexion + physical vertical hip drop + grounded ankles)
   */
  private evalSquats(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
      [LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE]
    );
    const shIdx = isLeft ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;

    if (!valid || !isVisible(lm[shIdx], 0.42)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Step back so shoulders, hips, knees & ankles are in frame',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, shIdx]
        },
        eq
      );
    }

    const kneeRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const hipRaw = computeRobustJointAngle(lm, wlm, shIdx, ids[0], ids[1]);
    const kneeAngle = this.smoothPrimary(kneeRaw, nowMs);
    const hipAngle = this.smoothSecondary(hipRaw, nowMs);

    const torsoH = Math.max(0.14, Math.abs(lm[ids[0]].y - lm[shIdx].y));
    const hipY = lm[ids[0]].y;

    // Calibrate standing baseline hip height when standing tall
    if (kneeAngle > 158 && hipAngle > 152) {
      this.baselineHipY =
        this.baselineHipY === null ? hipY : this.baselineHipY * 0.85 + hipY * 0.15;
    }

    const hipDropRatio =
      this.baselineHipY !== null ? (hipY - this.baselineHipY) / torsoH : 0;

    let justRepped = false;

    // Require genuine knee bend (<98°), hip flexion (<118°), AND real vertical hip drop (>=0.18 torsoH)
    const atBottomDepth = kneeAngle < 98 && hipAngle < 118 && hipDropRatio >= 0.18;
    const atStandingLockout = kneeAngle > 158 && hipAngle > 152;

    if (atBottomDepth && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atBottomDepth && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atStandingLockout && this.stage === 'down') {
      this.returnDwellFrames += 1;
      const tempoOk = nowMs - this.lastRepTimeMs >= 850 && nowMs - this.stageEnteredAtMs >= 260;
      if (this.returnDwellFrames >= 2 && tempoOk) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atStandingLockout && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    if (justRepped) {
      return this.buildResult(
        {
          phase: 'up',
          tone: 'emerald',
          feedback: `Squat ${this.reps} verified`,
          primaryAngle: Math.round(kneeAngle),
          justRepped: true,
          activeJoints: [...ids, shIdx]
        },
        eq
      );
    }

    if (this.stage === 'down') {
      return this.buildResult(
        {
          phase: 'down',
          tone: 'emerald',
          feedback: 'Depth verified — drive hips back to full standing',
          primaryAngle: Math.round(kneeAngle),
          justRepped: false,
          activeJoints: [...ids, shIdx]
        },
        eq
      );
    }

    // Catch leg-curl / kicking heel back without dropping hips
    if (kneeAngle < 105 && hipDropRatio < 0.12) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Drop hips vertically — keep both feet planted on the floor',
          primaryAngle: Math.round(kneeAngle),
          justRepped: false,
          activeJoints: [...ids, shIdx],
          cheatFlag: 'No hip drop detected'
        },
        eq
      );
    }

    const descending = kneeAngle < 142;
    return this.buildResult(
      {
        phase: descending ? 'down' : 'ready',
        tone: descending ? 'amber' : 'neutral',
        feedback: descending ? 'Drop hips lower until parallel' : 'Squat down past parallel with feet planted',
        primaryAngle: Math.round(kneeAngle),
        justRepped: false,
        activeJoints: [...ids, shIdx]
      },
      eq
    );
  }

  /**
   * 2. PUSH-UPS (Anti-cheat: rigid horizontal plank + real vertical shoulder drop + full elbow ROM)
   */
  private evalPushups(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
      [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST]
    );
    const hipIdx = isLeft ? LM.LEFT_HIP : LM.RIGHT_HIP;
    const ankleIdx = isLeft ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE;

    if (!valid || !isVisible(lm[hipIdx], 0.4)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Place camera sideways showing shoulders, elbows, wrists & hips',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, hipIdx]
        },
        eq
      );
    }

    const shoulder = lm[ids[0]];
    const wrist = lm[ids[2]];
    const hip = lm[hipIdx];
    const torsoDx = Math.abs(shoulder.x - hip.x);
    const torsoDy = Math.abs(shoulder.y - hip.y);
    const isHorizontal = torsoDx > torsoDy * 0.95 && wrist.y > shoulder.y + 0.04;

    if (!isHorizontal) {
      this.peakDwellFrames = 0;
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Get into horizontal push-up plank with hands planted below shoulders',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, hipIdx],
          cheatFlag: 'Not in horizontal plank'
        },
        eq
      );
    }

    // Check spine alignment if ankle is visible (blocks sagging hips / worming)
    if (isVisible(lm[ankleIdx], 0.38)) {
      const bodyLine = computeRobustJointAngle(lm, wlm, ids[0], hipIdx, ankleIdx);
      if (bodyLine < 142) {
        return this.buildResult(
          {
            phase: 'setup',
            tone: 'rose',
            feedback: 'Brace core straight — avoid sagging or piking hips',
            primaryAngle: Math.round(bodyLine),
            justRepped: false,
            activeJoints: [ids[0], hipIdx, ankleIdx],
            cheatFlag: 'Hips sagging / piking'
          },
          eq
        );
      }
    }

    const elbowRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const angle = this.smoothPrimary(elbowRaw, nowMs);
    const armLen = Math.max(0.08, Math.hypot(wrist.x - shoulder.x, wrist.y - shoulder.y));

    if (angle > 152) {
      this.baselineShoulderY =
        this.baselineShoulderY === null
          ? shoulder.y
          : this.baselineShoulderY * 0.85 + shoulder.y * 0.15;
    }

    const shoulderDrop =
      this.baselineShoulderY !== null ? (shoulder.y - this.baselineShoulderY) / armLen : 0;

    let justRepped = false;
    const atBottom = angle < 95 && shoulderDrop >= 0.14;
    const atTop = angle > 154;

    if (atBottom && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atBottom && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atTop && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 800 && nowMs - this.stageEnteredAtMs >= 240) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atTop && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    if (justRepped) {
      return this.buildResult(
        {
          phase: 'up',
          tone: 'emerald',
          feedback: `Push-up ${this.reps} verified`,
          primaryAngle: Math.round(angle),
          justRepped: true,
          activeJoints: ids
        },
        eq
      );
    }

    if (this.stage === 'down') {
      return this.buildResult(
        {
          phase: 'down',
          tone: 'emerald',
          feedback: 'Chest depth locked — press all the way up',
          primaryAngle: Math.round(angle),
          justRepped: false,
          activeJoints: ids
        },
        eq
      );
    }

    const bending = angle < 142;
    return this.buildResult(
      {
        phase: bending ? 'down' : 'ready',
        tone: bending ? 'amber' : 'neutral',
        feedback: bending ? 'Lower chest closer to floor (past 95°)' : 'Lower chest with elbows tucked',
        primaryAngle: Math.round(angle),
        justRepped: false,
        activeJoints: ids
      },
      eq
    );
  }

  /**
   * 3. HIGH KNEES (Anti-cheat: upright posture + hip flexion + strictly alternating knees)
   */
  private evalHighKnees(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_HIP, LM.RIGHT_HIP, LM.LEFT_KNEE, LM.RIGHT_KNEE];
    if (!req.every((id) => isVisible(lm[id], 0.42))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Stand facing camera with shoulders, hips & knees visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const { hpY, torsoH, torsoTiltDeg } = this.getTorsoMetrics(lm);
    if (torsoTiltDeg > 24) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Stand tall upright — do not lean forward',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Torso leaning'
        },
        eq
      );
    }

    const lHipAngle = computeRobustJointAngle(lm, wlm, LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE);
    const rHipAngle = computeRobustJointAngle(lm, wlm, LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE);

    const highThreshold = hpY + torsoH * 0.2;
    const lowThreshold = hpY + torsoH * 0.44;

    const lIsHigh = lm[LM.LEFT_KNEE].y < highThreshold && lHipAngle < 112;
    const rIsHigh = lm[LM.RIGHT_KNEE].y < highThreshold && rHipAngle < 112;
    const lIsLow = lm[LM.LEFT_KNEE].y > lowThreshold;
    const rIsLow = lm[LM.RIGHT_KNEE].y > lowThreshold;

    if (lIsLow) this.leftKneeUp = false;
    if (rIsLow) this.rightKneeUp = false;

    let justRepped = false;
    // Block both knees lifting simultaneously (squat/jump cheat)
    if (!(lIsHigh && rIsHigh)) {
      if (lIsHigh && !this.leftKneeUp && this.lastKneeSide !== 'left' && nowMs - this.lastRepTimeMs >= 280) {
        this.leftKneeUp = true;
        this.lastKneeSide = 'left';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        justRepped = true;
      } else if (rIsHigh && !this.rightKneeUp && this.lastKneeSide !== 'right' && nowMs - this.lastRepTimeMs >= 280) {
        this.rightKneeUp = true;
        this.lastKneeSide = 'right';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        justRepped = true;
      }
    }

    return this.buildResult(
      {
        phase: lIsHigh || rIsHigh ? 'up' : 'ready',
        tone: justRepped || lIsHigh || rIsHigh ? 'emerald' : 'neutral',
        feedback: justRepped
          ? `Knee drive ${this.reps} verified`
          : 'Drive alternating knees up to hip height',
        primaryAngle: Math.round(Math.min(lHipAngle, rHipAngle)),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 4. JUMPING JACKS (Anti-cheat: requires BOTH overhead arm abduction AND wide ankle jump!)
   */
  private evalJumpingJacks(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.NOSE,
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST,
      LM.LEFT_HIP,
      LM.RIGHT_HIP,
      LM.LEFT_ANKLE,
      LM.RIGHT_ANKLE
    ];
    if (!req.every((id) => isVisible(lm[id], 0.4))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Step back so full body from overhead hands to ankles is visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const { shoulderWidth } = this.getTorsoMetrics(lm);
    const lAbduct = computeRobustJointAngle(lm, wlm, LM.LEFT_HIP, LM.LEFT_SHOULDER, LM.LEFT_WRIST);
    const rAbduct = computeRobustJointAngle(lm, wlm, LM.RIGHT_HIP, LM.RIGHT_SHOULDER, LM.RIGHT_WRIST);
    const avgAbduct = this.smoothPrimary((lAbduct + rAbduct) / 2, nowMs);

    const ankleSpread = Math.abs(lm[LM.LEFT_ANKLE].x - lm[LM.RIGHT_ANKLE].x);
    const handsOverhead =
      lAbduct > 132 &&
      rAbduct > 132 &&
      lm[LM.LEFT_WRIST].y < lm[LM.NOSE].y &&
      lm[LM.RIGHT_WRIST].y < lm[LM.NOSE].y;
    const feetWide = ankleSpread >= shoulderWidth * 1.18;

    const handsClosed = lAbduct < 42 && rAbduct < 42;
    const feetClosed = ankleSpread <= shoulderWidth * 1.02;

    let justRepped = false;

    if (handsOverhead && feetWide && !this.jackOpen) {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 2) {
        this.jackOpen = true;
        this.peakDwellFrames = 0;
      }
    } else if (handsOverhead && !feetWide && !this.jackOpen) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Jump feet wide as arms reach overhead',
          primaryAngle: Math.round(avgAbduct),
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Feet not jumping wide'
        },
        eq
      );
    } else if (handsClosed && feetClosed && this.jackOpen && nowMs - this.lastRepTimeMs >= 420) {
      this.jackOpen = false;
      this.reps += 1;
      this.lastRepTimeMs = nowMs;
      justRepped = true;
    }

    return this.buildResult(
      {
        phase: this.jackOpen ? 'up' : 'ready',
        tone: justRepped ? 'emerald' : this.jackOpen ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Jack ${this.reps} verified`
          : this.jackOpen
            ? 'Jump feet together & drop arms to sides'
            : 'Jump feet wide & sweep both hands overhead',
        primaryAngle: Math.round(avgAbduct),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 5. LUNGES (Anti-cheat: split stance + hip vertical drop + knee bend + full return)
   */
  private evalLunges(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.LEFT_HIP,
      LM.LEFT_KNEE,
      LM.LEFT_ANKLE,
      LM.RIGHT_HIP,
      LM.RIGHT_KNEE,
      LM.RIGHT_ANKLE
    ];
    const leftOk = [LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE].every((id) => isVisible(lm[id], 0.42));
    const rightOk = [LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE].every((id) => isVisible(lm[id], 0.42));

    if (!leftOk || !rightOk) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Angle sideways so both legs, knees & ankles stay in view',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const lAngle = computeRobustJointAngle(lm, wlm, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE);
    const rAngle = computeRobustJointAngle(lm, wlm, LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE);
    const minKnee = this.smoothPrimary(Math.min(lAngle, rAngle), nowMs);
    const maxKnee = Math.max(lAngle, rAngle);

    const { hpY, torsoH } = this.getTorsoMetrics(lm);
    if (lAngle > 158 && rAngle > 158) {
      this.baselineHipY = this.baselineHipY === null ? hpY : this.baselineHipY * 0.85 + hpY * 0.15;
    }

    const hipDrop = this.baselineHipY !== null ? (hpY - this.baselineHipY) / torsoH : 0;
    const ankleSplit =
      Math.hypot(lm[LM.LEFT_ANKLE].x - lm[LM.RIGHT_ANKLE].x, lm[LM.LEFT_ANKLE].y - lm[LM.RIGHT_ANKLE].y) /
      torsoH;

    let justRepped = false;
    const validLungeDepth = minKnee < 104 && maxKnee < 138 && hipDrop >= 0.16 && ankleSplit >= 0.45;
    const standingTop = lAngle > 155 && rAngle > 155;

    if (validLungeDepth && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!validLungeDepth && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (standingTop && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 800 && nowMs - this.stageEnteredAtMs >= 260) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!standingTop && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'down' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : minKnee < 138 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Lunge ${this.reps} verified`
          : this.stage === 'down'
            ? 'Depth locked — press back to standing'
            : minKnee < 135 && ankleSplit < 0.45
              ? 'Step further into a split lunge stance'
              : 'Step into a full lunge lowering back knee toward floor',
        primaryAngle: Math.round(minKnee),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 6. PLANK (Anti-cheat: elevated off floor — rejects lying flat on stomach!)
   */
  private evalPlank(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    dtSec: number,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_ANKLE],
      [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_ANKLE]
    );
    const elbowIdx = isLeft ? LM.LEFT_ELBOW : LM.RIGHT_ELBOW;

    if (!valid || !isVisible(lm[elbowIdx], 0.38)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Align sideways so elbows, shoulders, hips & ankles are visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, elbowIdx]
        },
        eq
      );
    }

    const shoulder = lm[ids[0]];
    const hip = lm[ids[1]];
    const ankle = lm[ids[2]];
    const elbow = lm[elbowIdx];

    const spanX = Math.abs(shoulder.x - ankle.x);
    const spanY = Math.abs(shoulder.y - ankle.y);
    const isHorizontal = spanX > spanY * 1.2;

    // Anti-lying-flat check: elbow/forearm MUST support body below shoulder level,
    // and hip must stay lifted above the elbow-ankle floor line!
    const floorLineY = Math.max(elbow.y, ankle.y);
    const bodyElevated = elbow.y > shoulder.y + 0.045 && hip.y < floorLineY - 0.03;

    const rawBodyAngle = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const bodyAngle = this.smoothPrimary(rawBodyAngle, nowMs);
    const goodAlignment = isHorizontal && bodyElevated && bodyAngle >= 152;

    if (goodAlignment) {
      this.holdSeconds += dtSec;
      return this.buildResult(
        {
          phase: 'holding',
          tone: 'emerald',
          feedback: 'Plank verified — keep core braced & elevated',
          primaryAngle: Math.round(bodyAngle),
          justRepped: false,
          activeJoints: [...ids, elbowIdx]
        },
        eq
      );
    }

    return this.buildResult(
      {
        phase: 'setup',
        tone: 'rose',
        feedback: !isHorizontal
          ? 'Get into horizontal forearm plank (timer paused)'
          : !bodyElevated
            ? 'Lift chest & hips off the floor onto elbows (timer paused)'
            : 'Straighten hips — avoid sagging or piking (timer paused)',
        primaryAngle: Math.round(bodyAngle),
        justRepped: false,
        activeJoints: [...ids, elbowIdx],
        cheatFlag: !bodyElevated ? 'Body resting on floor' : 'Alignment off'
      },
      eq
    );
  }

  /**
   * 7. PULL-UPS (Anti-cheat: wrists MUST stay anchored on stationary bar while shoulders rise!)
   */
  private evalPullups(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.NOSE,
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_ELBOW,
      LM.RIGHT_ELBOW,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST
    ];
    if (!req.every((id) => isVisible(lm[id], 0.42))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Frame your head, arms & pull-up bar clearly',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const lElbow = computeRobustJointAngle(lm, wlm, LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST);
    const rElbow = computeRobustJointAngle(lm, wlm, LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST);
    const avgElbow = this.smoothPrimary((lElbow + rElbow) / 2, nowMs);

    const wristY = (lm[LM.LEFT_WRIST].y + lm[LM.RIGHT_WRIST].y) / 2;
    const shoulderY = (lm[LM.LEFT_SHOULDER].y + lm[LM.RIGHT_SHOULDER].y) / 2;
    const noseY = lm[LM.NOSE].y;
    const { torsoH } = this.getTorsoMetrics(lm);

    const armsExtendedHang = lElbow > 144 && rElbow > 144 && wristY < noseY - 0.04;

    if (armsExtendedHang && this.stage === 'up') {
      this.baselineWristY =
        this.baselineWristY === null ? wristY : this.baselineWristY * 0.8 + wristY * 0.2;
      this.baselineShoulderY =
        this.baselineShoulderY === null ? shoulderY : this.baselineShoulderY * 0.8 + shoulderY * 0.2;
    }

    // Anti-standing-fake: wrists must stay fixed on the bar while body/shoulders climb!
    const wristMovedDown =
      this.baselineWristY !== null ? wristY - this.baselineWristY : 0;
    const shoulderRise =
      this.baselineShoulderY !== null ? (this.baselineShoulderY - shoulderY) / torsoH : 0;

    if (wristMovedDown > 0.085 && shoulderRise < 0.08) {
      this.peakDwellFrames = 0;
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Keep hands fixed on the bar — pull your body up instead of lowering arms',
          primaryAngle: Math.round(avgElbow),
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Hands moved instead of body'
        },
        eq
      );
    }

    const chinCleared =
      noseY <= wristY + 0.05 &&
      lElbow < 98 &&
      rElbow < 98 &&
      shoulderRise >= 0.14 &&
      Math.abs(wristMovedDown) < 0.085;

    let justRepped = false;

    if (chinCleared && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!chinCleared && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (armsExtendedHang && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 950 && nowMs - this.stageEnteredAtMs >= 300) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!armsExtendedHang && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'down' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : avgElbow < 125 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Pull-up ${this.reps} verified`
          : this.stage === 'down'
            ? 'Chin cleared bar — lower to full hang'
            : 'Start in dead hang & pull chin above wrists',
        primaryAngle: Math.round(avgElbow),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 8. DUMBBELL BICEP CURLS (Anti-cheat: Equipment/grip check + pinned elbow + upright torso + full ROM)
   */
  private evalBicepCurls(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
      [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST]
    );
    const hipIdx = isLeft ? LM.LEFT_HIP : LM.RIGHT_HIP;

    if (!valid || !isVisible(lm[hipIdx], 0.4)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Stand upright so shoulder, elbow, wrist & hip stay visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, hipIdx]
        },
        eq
      );
    }

    // Strict Equipment Verification Gate (blocks empty hands / open palms)
    if (eq && !eq.verified) {
      this.peakDwellFrames = 0;
      this.stage = 'up';
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: eq.message,
          primaryAngle: null,
          justRepped: false,
          activeJoints: ids,
          cheatFlag: eq.status === 'open_hands' ? 'Empty open hands' : 'No weight detected'
        },
        eq
      );
    }

    // Enforce upright torso (blocks back-swing momentum)
    const torsoTilt = computeSegmentVerticalTiltDeg(lm[ids[0]], lm[hipIdx]);
    if (torsoTilt > 18) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Stand tall — stop swinging your torso back',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [ids[0], hipIdx],
          cheatFlag: 'Torso swing detected'
        },
        eq
      );
    }

    // Enforce pinned upper arm (hip -> shoulder -> elbow angle must stay < 38° so user can't front-raise)
    const upperArmSwing = computeRobustJointAngle(lm, wlm, hipIdx, ids[0], ids[1]);
    if (upperArmSwing > 40) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Pin your elbow to your ribs — avoid swinging upper arm forward',
          primaryAngle: Math.round(upperArmSwing),
          justRepped: false,
          activeJoints: [...ids, hipIdx],
          cheatFlag: 'Elbow swinging forward'
        },
        eq
      );
    }

    const elbowRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const angle = this.smoothPrimary(elbowRaw, nowMs);
    const wristAboveElbow = lm[ids[2]].y < lm[ids[1]].y;
    let justRepped = false;

    const atPeakCurl = angle < 56 && wristAboveElbow;
    const atFullExtension = angle > 146;

    if (atPeakCurl && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atPeakCurl && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atFullExtension && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 850 && nowMs - this.stageEnteredAtMs >= 260) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atFullExtension && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'up' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : angle < 110 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Curl ${this.reps} verified`
          : this.stage === 'down'
            ? 'Peak squeeze — lower smoothly to full extension'
            : 'Curl dumbbell up toward shoulder keeping elbow pinned',
        primaryAngle: Math.round(angle),
        justRepped,
        activeJoints: ids
      },
      eq
    );
  }

  /**
   * 9. OVERHEAD SHOULDER PRESS (Anti-cheat: Both-hands equipment check + bilateral rack & overhead lockout)
   */
  private evalShoulderPress(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.NOSE,
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_ELBOW,
      LM.RIGHT_ELBOW,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST,
      LM.LEFT_HIP,
      LM.RIGHT_HIP
    ];
    if (!req.every((id) => isVisible(lm[id], 0.42))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Face camera 2m back with full overhead clearance for both arms',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    // Strict Both-Hands Equipment Verification Gate
    if (eq && !eq.verified) {
      this.peakDwellFrames = 0;
      this.stage = 'up';
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: eq.message,
          primaryAngle: null,
          justRepped: false,
          activeJoints: [LM.LEFT_WRIST, LM.RIGHT_WRIST],
          cheatFlag: eq.status === 'open_hands' ? 'Empty open hands' : 'Weights not detected'
        },
        eq
      );
    }

    const { shY, torsoH, torsoTiltDeg } = this.getTorsoMetrics(lm);
    if (torsoTiltDeg > 18) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Keep torso upright — avoid leaning back',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Torso leaning'
        },
        eq
      );
    }

    const lElbow = computeRobustJointAngle(lm, wlm, LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST);
    const rElbow = computeRobustJointAngle(lm, wlm, LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST);
    const avgElbow = this.smoothPrimary((lElbow + rElbow) / 2, nowMs);

    const bothRacked =
      lElbow < 102 &&
      rElbow < 102 &&
      Math.abs(lm[LM.LEFT_WRIST].y - shY) < torsoH * 0.4 &&
      Math.abs(lm[LM.RIGHT_WRIST].y - shY) < torsoH * 0.4;

    const bothLockedOverhead =
      lElbow > 152 &&
      rElbow > 152 &&
      lm[LM.LEFT_WRIST].y < lm[LM.NOSE].y - torsoH * 0.08 &&
      lm[LM.RIGHT_WRIST].y < lm[LM.NOSE].y - torsoH * 0.08;

    let justRepped = false;

    if (bothRacked && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 2) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!bothRacked && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (bothLockedOverhead && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 900 && nowMs - this.stageEnteredAtMs >= 260) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!bothLockedOverhead && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: bothLockedOverhead ? 'up' : this.stage === 'down' ? 'down' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Press ${this.reps} locked overhead`
          : this.stage === 'down'
            ? 'Drive both weights straight overhead to full lockout'
            : 'Lower both weights to shoulder height',
        primaryAngle: Math.round(avgElbow),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 10. DUMBBELL LATERAL RAISES (Anti-cheat gold standard:
   *     - Requires verified dumbbells in BOTH hands (blocks empty palms AND empty air fists!)
   *     - Bilateral symmetry (both arms >= 72°, delta < 26°)
   *     - Extended soft elbows (>= 130° — blocks chicken-wing bending)
   *     - True lateral wingspan (>= 2.15× shoulderWidth — blocks front raises)
   *     - Upright torso (< 16° tilt — blocks body sway momentum)
   *     - Controlled tempo >= 900ms + multi-frame dwell)
   */
  private evalLateralRaises(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.LEFT_HIP,
      LM.RIGHT_HIP,
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_ELBOW,
      LM.RIGHT_ELBOW,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST
    ];
    if (!req.every((id) => isVisible(lm[id], 0.42))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Stand facing camera 2.5m back with both arms & weights in view',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    // 1. Strict Both-Hands Equipment Verification Gate (prevents empty-hand faking!)
    if (eq && !eq.verified) {
      this.peakDwellFrames = 0;
      this.stage = 'up';
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: eq.message,
          primaryAngle: null,
          justRepped: false,
          activeJoints: [LM.LEFT_WRIST, LM.RIGHT_WRIST, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
          cheatFlag: eq.status === 'open_hands' ? 'Empty open hands' : 'No dumbbells detected'
        },
        eq
      );
    }

    const { shY, torsoH, shoulderWidth, torsoTiltDeg } = this.getTorsoMetrics(lm);

    // 2. Anti-torso-sway check
    if (torsoTiltDeg > 16) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Keep torso still & upright — avoid swaying for momentum',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_HIP, LM.RIGHT_HIP],
          cheatFlag: 'Torso swaying'
        },
        eq
      );
    }

    const lAbduct = computeRobustJointAngle(lm, wlm, LM.LEFT_HIP, LM.LEFT_SHOULDER, LM.LEFT_WRIST);
    const rAbduct = computeRobustJointAngle(lm, wlm, LM.RIGHT_HIP, LM.RIGHT_SHOULDER, LM.RIGHT_WRIST);
    const lElbow = computeRobustJointAngle(lm, wlm, LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST);
    const rElbow = computeRobustJointAngle(lm, wlm, LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST);

    const avgAbduct = this.smoothPrimary((lAbduct + rAbduct) / 2, nowMs);
    const symmetryDiff = Math.abs(lAbduct - rAbduct);
    const wristSpan = Math.abs(lm[LM.LEFT_WRIST].x - lm[LM.RIGHT_WRIST].x);
    const wristSpanRatio = wristSpan / shoulderWidth;

    const wristsAtShoulderBand =
      lm[LM.LEFT_WRIST].y <= shY + torsoH * 0.16 &&
      lm[LM.RIGHT_WRIST].y <= shY + torsoH * 0.16 &&
      lm[LM.LEFT_WRIST].y >= shY - torsoH * 0.35 &&
      lm[LM.RIGHT_WRIST].y >= shY - torsoH * 0.35;

    // 3. Catch bent chicken-wing elbows during lift
    if (avgAbduct > 55 && (lElbow < 126 || rElbow < 126)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Keep elbows softly straight — do not fold arms inward',
          primaryAngle: Math.round(avgAbduct),
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Elbows bent too far'
        },
        eq
      );
    }

    // 4. Catch front raises masquerading as lateral raises (wingspan stays narrow in front)
    if (avgAbduct > 65 && wristSpanRatio < 2.0) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Raise weights directly out to your sides, not in front',
          primaryAngle: Math.round(avgAbduct),
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Arms too narrow (front raise)'
        },
        eq
      );
    }

    // 5. Catch asymmetric single-arm waving
    if (avgAbduct > 52 && symmetryDiff > 28) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Lift both dumbbells evenly to shoulder height',
          primaryAngle: Math.round(avgAbduct),
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Uneven arm height'
        },
        eq
      );
    }

    const atLateralPeak =
      lAbduct >= 70 &&
      rAbduct >= 70 &&
      symmetryDiff <= 26 &&
      lElbow >= 126 &&
      rElbow >= 126 &&
      wristSpanRatio >= 2.05 &&
      wristsAtShoulderBand;

    const atBottomRest = lAbduct < 32 && rAbduct < 32;

    let justRepped = false;

    if (atLateralPeak && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atLateralPeak && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atBottomRest && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 900 && nowMs - this.stageEnteredAtMs >= 280) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atBottomRest && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'up' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : avgAbduct > 46 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Lateral raise ${this.reps} verified`
          : this.stage === 'down'
            ? 'Shoulder height locked — lower dumbbells slowly'
            : 'Raise both dumbbells out to shoulder height',
        primaryAngle: Math.round(avgAbduct),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 11. TRICEP DIPS (Anti-cheat: stationary anchored hands + vertical shoulder drop)
   */
  private evalTricepDips(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_ELBOW, LM.LEFT_WRIST],
      [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, LM.RIGHT_WRIST]
    );
    const hipIdx = isLeft ? LM.LEFT_HIP : LM.RIGHT_HIP;

    if (!valid || !isVisible(lm[hipIdx], 0.38)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Place camera sideways showing hands, elbows, shoulders & hips',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, hipIdx]
        },
        eq
      );
    }

    const shoulder = lm[ids[0]];
    const wrist = lm[ids[2]];
    const hip = lm[hipIdx];
    const torsoH = Math.max(0.14, Math.hypot(hip.x - shoulder.x, hip.y - shoulder.y));

    const elbowRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const angle = this.smoothPrimary(elbowRaw, nowMs);

    if (angle > 150 && wrist.y > shoulder.y + 0.08) {
      this.baselineWristY =
        this.baselineWristY === null ? wrist.y : this.baselineWristY * 0.8 + wrist.y * 0.2;
      this.baselineShoulderY =
        this.baselineShoulderY === null ? shoulder.y : this.baselineShoulderY * 0.8 + shoulder.y * 0.2;
    }

    const wristDrift = this.baselineWristY !== null ? Math.abs(wrist.y - this.baselineWristY) : 0;
    const shoulderDrop =
      this.baselineShoulderY !== null ? (shoulder.y - this.baselineShoulderY) / torsoH : 0;

    if (wristDrift > 0.085 && angle < 120) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Keep hands planted firmly on bench/bars — lower your body down',
          primaryAngle: Math.round(angle),
          justRepped: false,
          activeJoints: ids,
          cheatFlag: 'Hands not anchored'
        },
        eq
      );
    }

    let justRepped = false;
    const atBottom = angle < 95 && shoulderDrop >= 0.1 && wristDrift <= 0.085;
    const atLockout = angle > 152;

    if (atBottom && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atBottom && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atLockout && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 800 && nowMs - this.stageEnteredAtMs >= 240) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atLockout && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'down' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : angle < 135 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Dip ${this.reps} verified`
          : this.stage === 'down'
            ? 'Depth locked — press cleanly to lockout'
            : 'Lower hips until elbows hit 90°',
        primaryAngle: Math.round(angle),
        justRepped,
        activeJoints: ids
      },
      eq
    );
  }

  /**
   * 12. DEADLIFTS / RDL (Anti-cheat: Equipment check + true hip hinge with soft knees + hands tracking low)
   */
  private evalDeadlifts(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE],
      [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE]
    );
    const ankleIdx = isLeft ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE;
    const wristIdx = isLeft ? LM.LEFT_WRIST : LM.RIGHT_WRIST;

    if (!valid || !isVisible(lm[wristIdx], 0.38)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Angle sideways so shoulders, hips, knees & hands are visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, wristIdx]
        },
        eq
      );
    }

    // Equipment check gate for weighted deadlifts
    if (eq && !eq.verified) {
      this.peakDwellFrames = 0;
      this.stage = 'up';
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: eq.message,
          primaryAngle: null,
          justRepped: false,
          activeJoints: [LM.LEFT_WRIST, LM.RIGHT_WRIST],
          cheatFlag: eq.status === 'open_hands' ? 'Empty open hands' : 'No barbell/dumbbells detected'
        },
        eq
      );
    }

    const hipRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const hipAngle = this.smoothPrimary(hipRaw, nowMs);
    const kneeAngle = isVisible(lm[ankleIdx], 0.38)
      ? computeRobustJointAngle(lm, wlm, ids[1], ids[2], ankleIdx)
      : 160;

    const torsoH = Math.max(0.14, Math.hypot(lm[ids[1]].x - lm[ids[0]].x, lm[ids[1]].y - lm[ids[0]].y));
    const handsLow = lm[wristIdx].y > lm[ids[1]].y + torsoH * 0.16;

    // Prevent deep squats from counting as deadlifts
    if (hipAngle < 120 && kneeAngle < 108) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Hinge at the hips with softer knees — do not squat down',
          primaryAngle: Math.round(hipAngle),
          justRepped: false,
          activeJoints: [...ids, ankleIdx],
          cheatFlag: 'Knee bend too deep (squatting)'
        },
        eq
      );
    }

    let justRepped = false;
    const atHingeBottom = hipAngle < 116 && kneeAngle >= 112 && handsLow;
    const atUprightLockout = hipAngle > 162;

    if (atHingeBottom && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atHingeBottom && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atUprightLockout && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 1000 && nowMs - this.stageEnteredAtMs >= 300) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atUprightLockout && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'down' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : hipAngle < 146 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Deadlift ${this.reps} verified`
          : this.stage === 'down'
            ? 'Hinge loaded — drive hips forward to full lockout'
            : 'Hinge hips back lowering weight along thighs',
        primaryAngle: Math.round(hipAngle),
        justRepped,
        activeJoints: ids
      },
      eq
    );
  }

  /**
   * 13. GLUTE BRIDGES (Anti-cheat: supine floor posture + bent knees + vertical hip lift)
   */
  private evalGluteBridges(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE],
      [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE]
    );
    const ankleIdx = isLeft ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE;

    if (!valid || !isVisible(lm[ankleIdx], 0.38)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Lie sideways on mat showing shoulders, hips, knees & feet',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, ankleIdx]
        },
        eq
      );
    }

    const shoulder = lm[ids[0]];
    const hip = lm[ids[1]];
    const knee = lm[ids[2]];
    const ankle = lm[ankleIdx];

    // Enforce supine lying posture (shoulder & ankle near horizontal floor, knees bent upward)
    const kneeAngle = computeRobustJointAngle(lm, wlm, ids[1], ids[2], ankleIdx);
    const isSupine =
      Math.abs(shoulder.x - ankle.x) > Math.abs(shoulder.y - ankle.y) * 1.15 &&
      kneeAngle < 126 &&
      knee.y < ankle.y - 0.03;

    if (!isSupine) {
      this.peakDwellFrames = 0;
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Lie flat on your back sideways with knees bent and feet planted',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, ankleIdx],
          cheatFlag: 'Not lying supine'
        },
        eq
      );
    }

    const hipRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const angle = this.smoothPrimary(hipRaw, nowMs);
    const torsoLen = Math.max(0.14, Math.hypot(hip.x - shoulder.x, hip.y - shoulder.y));

    if (angle < 134) {
      this.baselineHipY = this.baselineHipY === null ? hip.y : this.baselineHipY * 0.85 + hip.y * 0.15;
    }

    const hipRise = this.baselineHipY !== null ? (this.baselineHipY - hip.y) / torsoLen : 0;

    let justRepped = false;
    const atBridgePeak = angle > 160 && hipRise >= 0.06;
    const atFloorRest = angle < 132;

    if (atBridgePeak && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atBridgePeak && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atFloorRest && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 750 && nowMs - this.stageEnteredAtMs >= 240) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atFloorRest && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'up' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : angle > 144 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Bridge ${this.reps} verified`
          : this.stage === 'down'
            ? 'Full hip extension — lower slowly to mat'
            : 'Drive hips up until torso and thighs align',
        primaryAngle: Math.round(angle),
        justRepped,
        activeJoints: ids
      },
      eq
    );
  }

  /**
   * 14. SIT-UPS / CRUNCHES (Anti-cheat: supine floor posture + bent knees + shoulder curl)
   */
  private evalCrunches(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE],
      [LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE]
    );
    const ankleIdx = isLeft ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE;

    if (!valid || !isVisible(lm[ankleIdx], 0.35)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Lie sideways on mat showing shoulders, hips, knees & feet',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, ankleIdx]
        },
        eq
      );
    }

    const hip = lm[ids[1]];
    const ankle = lm[ankleIdx];
    const kneeAngle = computeRobustJointAngle(lm, wlm, ids[1], ids[2], ankleIdx);
    // Hips and feet must both rest near floor level (blocks standing forward bends!)
    const isFloorLying =
      Math.abs(hip.x - ankle.x) > Math.abs(hip.y - ankle.y) * 0.9 && kneeAngle < 132;

    if (!isFloorLying) {
      this.peakDwellFrames = 0;
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Lie down sideways on the floor with knees bent to start',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, ankleIdx],
          cheatFlag: 'Not lying on mat'
        },
        eq
      );
    }

    const hipRaw = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const angle = this.smoothPrimary(hipRaw, nowMs);
    let justRepped = false;

    const atCurlPeak = angle < 96;
    const atFlatReturn = angle > 132;

    if (atCurlPeak && this.stage === 'up') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.stage = 'down';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!atCurlPeak && this.stage === 'up') {
      this.peakDwellFrames = 0;
    } else if (atFlatReturn && this.stage === 'down') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 700 && nowMs - this.stageEnteredAtMs >= 220) {
        this.stage = 'up';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!atFlatReturn && this.stage === 'down') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.stage === 'down' ? 'up' : 'ready',
        tone: justRepped ? 'emerald' : this.stage === 'down' ? 'emerald' : angle < 118 ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Crunch ${this.reps} verified`
          : this.stage === 'down'
            ? 'Core curled — lower shoulders smoothly back down'
            : 'Curl chest smoothly toward knees',
        primaryAngle: Math.round(angle),
        justRepped,
        activeJoints: ids
      },
      eq
    );
  }

  /**
   * 15. MOUNTAIN CLIMBERS (Anti-cheat: requires horizontal high-plank posture + alternating knee drives)
   */
  private evalMountainClimbers(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST,
      LM.LEFT_HIP,
      LM.RIGHT_HIP,
      LM.LEFT_KNEE,
      LM.RIGHT_KNEE
    ];
    if (!req.every((id) => isVisible(lm[id], 0.36))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Place camera sideways showing full high-plank body & knees',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const shX = (lm[LM.LEFT_SHOULDER].x + lm[LM.RIGHT_SHOULDER].x) / 2;
    const shY = (lm[LM.LEFT_SHOULDER].y + lm[LM.RIGHT_SHOULDER].y) / 2;
    const hpX = (lm[LM.LEFT_HIP].x + lm[LM.RIGHT_HIP].x) / 2;
    const hpY = (lm[LM.LEFT_HIP].y + lm[LM.RIGHT_HIP].y) / 2;
    const wrY = (lm[LM.LEFT_WRIST].y + lm[LM.RIGHT_WRIST].y) / 2;

    // Enforce horizontal plank position (blocks standing knee raises!)
    const inPlank = Math.abs(shX - hpX) > Math.abs(shY - hpY) * 0.95 && wrY > shY + 0.05;
    if (!inPlank) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Drop into a horizontal high plank with hands planted under shoulders',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Not in high plank'
        },
        eq
      );
    }

    const lAngle = computeRobustJointAngle(lm, wlm, LM.LEFT_SHOULDER, LM.LEFT_HIP, LM.LEFT_KNEE);
    const rAngle = computeRobustJointAngle(lm, wlm, LM.RIGHT_SHOULDER, LM.RIGHT_HIP, LM.RIGHT_KNEE);

    const lDriven = lAngle < 112;
    const rDriven = rAngle < 112;
    const lBack = lAngle > 144;
    const rBack = rAngle > 144;

    if (lBack) this.leftKneeUp = false;
    if (rBack) this.rightKneeUp = false;

    let justRepped = false;

    if (!(lDriven && rDriven)) {
      if (lDriven && !this.leftKneeUp && this.lastKneeSide !== 'left' && nowMs - this.lastRepTimeMs >= 260) {
        this.leftKneeUp = true;
        this.lastKneeSide = 'left';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        justRepped = true;
      } else if (rDriven && !this.rightKneeUp && this.lastKneeSide !== 'right' && nowMs - this.lastRepTimeMs >= 260) {
        this.rightKneeUp = true;
        this.lastKneeSide = 'right';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        justRepped = true;
      }
    }

    return this.buildResult(
      {
        phase: lDriven || rDriven ? 'up' : 'ready',
        tone: justRepped || lDriven || rDriven ? 'emerald' : 'neutral',
        feedback: justRepped
          ? `Climber ${this.reps} verified`
          : 'Hold high plank & drive alternating knees toward chest',
        primaryAngle: Math.round(Math.min(lAngle, rAngle)),
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 16. BURPEES (Anti-cheat: true floor plank -> upright standing overhead jump reach)
   */
  private evalBurpees(
    lm: NormalizedLandmark[],
    _wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.NOSE,
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_HIP,
      LM.RIGHT_HIP,
      LM.LEFT_WRIST,
      LM.RIGHT_WRIST
    ];
    if (!req.every((id) => isVisible(lm[id], 0.36))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Stand 2.5m back with floor plank & overhead jump space in frame',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const { shX, shY, hpX, hpY, torsoTiltDeg } = this.getTorsoMetrics(lm);
    const wrY = (lm[LM.LEFT_WRIST].y + lm[LM.RIGHT_WRIST].y) / 2;

    // Must truly drop to low floor plank (shoulders low + horizontal torso + hands low)
    const isFloorPlank =
      shY > 0.5 &&
      wrY > shY &&
      (Math.abs(shX - hpX) > Math.abs(shY - hpY) * 0.75 || Math.abs(shY - hpY) < 0.13);

    // Must return fully upright with BOTH hands reaching above head/nose
    const isStandingOverhead =
      torsoTiltDeg < 22 &&
      shY < 0.44 &&
      lm[LM.LEFT_WRIST].y < lm[LM.NOSE].y - 0.03 &&
      lm[LM.RIGHT_WRIST].y < lm[LM.NOSE].y - 0.03;

    let justRepped = false;

    if (isFloorPlank && this.burpeeStage === 'stand') {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 3) {
        this.burpeeStage = 'plank';
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (!isFloorPlank && this.burpeeStage === 'stand') {
      this.peakDwellFrames = 0;
    } else if (isStandingOverhead && this.burpeeStage === 'plank') {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 1200 && nowMs - this.stageEnteredAtMs >= 350) {
        this.burpeeStage = 'stand';
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (!isStandingOverhead && this.burpeeStage === 'plank') {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.burpeeStage === 'plank' ? 'down' : 'ready',
        tone: justRepped ? 'emerald' : this.burpeeStage === 'plank' ? 'amber' : 'neutral',
        feedback: justRepped
          ? `Burpee ${this.reps} verified`
          : this.burpeeStage === 'plank'
            ? 'Floor plank locked — pop up and reach both hands overhead'
            : 'Drop down into a floor plank to start rep',
        primaryAngle: null,
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 17. STANDING CALF RAISES (Anti-cheat: straight knees + BOTH hips & shoulders rising together — blocks shoulder shrugs!)
   */
  private evalCalfRaises(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const req = [
      LM.LEFT_SHOULDER,
      LM.RIGHT_SHOULDER,
      LM.LEFT_HIP,
      LM.RIGHT_HIP,
      LM.LEFT_KNEE,
      LM.RIGHT_KNEE,
      LM.LEFT_ANKLE,
      LM.RIGHT_ANKLE
    ];
    if (!req.every((id) => isVisible(lm[id], 0.42))) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'neutral',
          feedback: 'Stand upright facing camera with shoulders, hips, knees & ankles visible',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req
        },
        eq
      );
    }

    const lKnee = computeRobustJointAngle(lm, wlm, LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE);
    const rKnee = computeRobustJointAngle(lm, wlm, LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE);
    const minKnee = Math.min(lKnee, rKnee);

    // Block knee-bending / mini-squat bounces
    if (minKnee < 156) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Keep knees straight — lift strictly from your calves & ankles',
          primaryAngle: Math.round(minKnee),
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Knees bending'
        },
        eq
      );
    }

    const { shY, hpY, torsoH } = this.getTorsoMetrics(lm);

    if (this.baselineShoulderY === null || this.baselineHipY === null) {
      this.baselineShoulderY = shY;
      this.baselineHipY = hpY;
    } else if (!this.calfUp && hpY > this.baselineHipY) {
      this.baselineShoulderY = this.baselineShoulderY * 0.85 + shY * 0.15;
      this.baselineHipY = this.baselineHipY * 0.85 + hpY * 0.15;
    }

    // BOTH hips AND shoulders must rise synchronously (defeats shrugging your shoulders!)
    const shoulderRiseRatio = (this.baselineShoulderY - shY) / torsoH;
    const hipRiseRatio = (this.baselineHipY - hpY) / torsoH;
    const syncedRise = this.smoothPrimary(Math.min(shoulderRiseRatio, hipRiseRatio) * 100, nowMs);

    if (shoulderRiseRatio > 0.06 && hipRiseRatio < 0.025) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'rose',
          feedback: 'Rise onto your toes — do not shrug shoulders',
          primaryAngle: null,
          justRepped: false,
          activeJoints: req,
          cheatFlag: 'Shoulder shrug detected'
        },
        eq
      );
    }

    let justRepped = false;

    if (syncedRise >= 5.5 && !this.calfUp) {
      this.peakDwellFrames += 1;
      if (this.peakDwellFrames >= 2) {
        this.calfUp = true;
        this.stageEnteredAtMs = nowMs;
        this.peakDwellFrames = 0;
        this.returnDwellFrames = 0;
      }
    } else if (syncedRise < 5.5 && !this.calfUp) {
      this.peakDwellFrames = 0;
    } else if (syncedRise <= 2.2 && this.calfUp) {
      this.returnDwellFrames += 1;
      if (this.returnDwellFrames >= 2 && nowMs - this.lastRepTimeMs >= 600 && nowMs - this.stageEnteredAtMs >= 180) {
        this.calfUp = false;
        this.reps += 1;
        this.lastRepTimeMs = nowMs;
        this.returnDwellFrames = 0;
        justRepped = true;
      }
    } else if (syncedRise > 2.2 && this.calfUp) {
      this.returnDwellFrames = 0;
    }

    return this.buildResult(
      {
        phase: this.calfUp ? 'up' : 'ready',
        tone: justRepped ? 'emerald' : this.calfUp ? 'emerald' : 'neutral',
        feedback: justRepped
          ? `Calf raise ${this.reps} verified`
          : this.calfUp
            ? 'Squeeze peak — lower heels fully'
            : 'Keep knees straight & rise high onto toes',
        primaryAngle: null,
        justRepped,
        activeJoints: req
      },
      eq
    );
  }

  /**
   * 18. WALL SIT HOLD (Anti-cheat: upright vertical torso + 90° knees + hips seated near knee height)
   */
  private evalWallSit(
    lm: NormalizedLandmark[],
    wlm: Landmark[] | null | undefined,
    dtSec: number,
    nowMs: number,
    eq?: EquipmentCheckResult | null
  ): PoseFrameEvaluation {
    const { ids, isLeft, valid } = this.pickBestSide(
      lm,
      [LM.LEFT_HIP, LM.LEFT_KNEE, LM.LEFT_ANKLE],
      [LM.RIGHT_HIP, LM.RIGHT_KNEE, LM.RIGHT_ANKLE]
    );
    const shIdx = isLeft ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;

    if (!valid || !isVisible(lm[shIdx], 0.4)) {
      return this.buildResult(
        {
          phase: 'setup',
          tone: 'amber',
          feedback: 'Angle sideways so shoulders, hips, knees & ankles stay in frame',
          primaryAngle: null,
          justRepped: false,
          activeJoints: [...ids, shIdx]
        },
        eq
      );
    }

    const rawKnee = computeRobustJointAngle(lm, wlm, ids[0], ids[1], ids[2]);
    const kneeAngle = this.smoothPrimary(rawKnee, nowMs);
    const torsoTilt = computeSegmentVerticalTiltDeg(lm[shIdx], lm[ids[0]]);
    const torsoH = Math.max(0.14, Math.hypot(lm[ids[0]].x - lm[shIdx].x, lm[ids[0]].y - lm[shIdx].y));
    const hipNearKneeLevel = Math.abs(lm[ids[0]].y - lm[ids[1]].y) <= torsoH * 0.28;

    const uprightBack = torsoTilt <= 20;
    const goodHold = uprightBack && kneeAngle >= 75 && kneeAngle <= 114 && hipNearKneeLevel;

    if (goodHold) {
      this.holdSeconds += dtSec;
      return this.buildResult(
        {
          phase: 'holding',
          tone: 'emerald',
          feedback: 'Wall sit verified — keep back flat & thighs parallel',
          primaryAngle: Math.round(kneeAngle),
          justRepped: false,
          activeJoints: [...ids, shIdx]
        },
        eq
      );
    }

    return this.buildResult(
      {
        phase: 'setup',
        tone: 'rose',
        feedback: !uprightBack
          ? 'Keep back upright against the wall (timer paused)'
          : kneeAngle > 114
            ? 'Slide hips lower to 90° knee bend (timer paused)'
            : 'Adjust hips level with knees at 90° (timer paused)',
        primaryAngle: Math.round(kneeAngle),
        justRepped: false,
        activeJoints: [...ids, shIdx],
        cheatFlag: !uprightBack ? 'Torso not upright' : 'Knee angle off 90°'
      },
      eq
    );
  }
}

/**
 * Extracts a bounded integer count from a task title/description matching a pattern.
 */
function extractNumberNear(text: string, regex: RegExp, min: number, max: number): number | null {
  const m = text.match(regex);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return null;
  return Math.max(min, Math.min(max, Math.round(val)));
}

function detectCVExerciseFromTask(title: string, description: string): {
  exercise: CVExerciseType;
  targetReps?: number;
  targetHoldSec?: number;
} {
  const text = `${title} ${description}`.toLowerCase();

  if (text.includes('pull-up') || text.includes('pullup') || text.includes('chin-up')) {
    const reps = extractNumberNear(text, /(\d+)\s*(?:pull-?ups?|chin-?ups?|reps?)/i, 4, 15) ?? 6;
    return { exercise: 'pullups', targetReps: reps };
  }
  if (text.includes('push-up') || text.includes('pushup')) {
    const reps = extractNumberNear(text, /(\d+)\s*(?:push-?ups?|reps?)/i, 6, 25) ?? 10;
    return { exercise: 'pushups', targetReps: reps };
  }
  if (text.includes('plank')) {
    const sec = extractNumberNear(text, /(\d+)\s*(?:-?sec(?:ond)?s?|s\b)/i, 20, 60) ?? 30;
    return { exercise: 'plank', targetHoldSec: sec };
  }
  if (text.includes('jumping jack') || text.includes('pogo') || text.includes('hop')) {
    const reps = extractNumberNear(text, /(\d+)\s*(?:jumping jacks?|jacks?|hops?|reps?)/i, 12, 30) ?? 20;
    return { exercise: 'jumping_jacks', targetReps: reps };
  }
  if (text.includes('high knee') || text.includes('a-skip') || text.includes('stride activation')) {
    const reps = extractNumberNear(text, /(\d+)\s*(?:high knees?|reps?)/i, 14, 30) ?? 20;
    return { exercise: 'high_knees', targetReps: reps };
  }
  if (text.includes('lunge')) {
    const reps = extractNumberNear(text, /(\d+)\s*(?:walking\s+)?(?:lunges?|reps?)/i, 8, 20) ?? 10;
    return { exercise: 'lunges', targetReps: reps };
  }
  if (text.includes('squat') || text.includes('glute') || text.includes('leg')) {
    const reps = extractNumberNear(text, /(\d+)\s*(?:bodyweight\s+)?(?:squats?|reps?)/i, 8, 25) ?? 12;
    return { exercise: 'squats', targetReps: reps };
  }

  // Deterministic fallback for any other warmup task
  return { exercise: 'squats', targetReps: 12 };
}

function buildGuidedSteps(category: string, title: string, description: string, targetMinutes?: number): {
  timerDurationSec: number;
  steps: GuidedStep[];
} {
  const text = `${title} ${description}`.toLowerCase();

  // Keep guided timers practical, focused, and honest (2 to 5 minutes)
  const rawMinutes = typeof targetMinutes === 'number' && targetMinutes > 0 ? targetMinutes : 4;
  const clampedSec =
    category === 'warmup'
      ? Math.max(120, Math.min(240, Math.round(rawMinutes * 35)))
      : Math.max(150, Math.min(300, Math.round(rawMinutes * 35)));

  const split = (weights: number[], items: Omit<GuidedStep, 'durationSec'>[]): GuidedStep[] => {
    const sumW = weights.reduce((a, b) => a + b, 0);
    let remaining = clampedSec;
    return items.map((item, idx) => {
      const dur =
        idx === items.length - 1
          ? Math.max(20, remaining)
          : Math.max(20, Math.round((clampedSec * weights[idx]) / sumW));
      remaining -= dur;
      return { ...item, durationSec: dur };
    });
  };

  if (text.includes('box breathing') || text.includes('breath')) {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 2, 2, 1], [
        { title: 'Settle Posture', instruction: 'Sit upright or lie flat, drop your shoulders, and place one hand on your belly.', breatheCue: 'Slow nasal inhales' },
        { title: '4-4-4-4 Box Cycle I', instruction: 'Inhale 4s through the nose, hold 4s calmly, exhale 4s slowly, pause 4s.', breatheCue: '4s in • 4s hold • 4s out • 4s hold' },
        { title: '4-4-4-4 Box Cycle II', instruction: 'Keep your jaw unclenched and lengthen each exhale smoothly as heart rate drops.', breatheCue: 'Quiet, steady rhythm' },
        { title: 'Parasympathetic Close', instruction: 'Take 3 natural deep belly breaths and notice how calm your pulse feels.', breatheCue: 'Relaxed recovery state' }
      ])
    };
  }

  if (text.includes('calf') || text.includes('achilles') || text.includes('hamstring')) {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 1, 1, 1], [
        { title: 'Right Calf & Achilles Wall Stretch', instruction: 'Press heel gently down with straight knee, then bend knee slightly for deep soleus.', breatheCue: 'No bouncing — steady hold' },
        { title: 'Left Calf & Achilles Wall Stretch', instruction: 'Switch legs and keep hips square toward the wall with smooth slow exhales.', breatheCue: 'Soften tension on exhale' },
        { title: 'Right Hamstring Decompression', instruction: 'Extend right heel forward, hinge gently from hips with a flat back.', breatheCue: 'Mild stretch only' },
        { title: 'Left Hamstring Decompression', instruction: 'Switch sides and relax your neck and shoulders through the final stretch.', breatheCue: 'Deep steady breaths' }
      ])
    };
  }

  if (text.includes('hip') || text.includes('pigeon') || text.includes('glute')) {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 1, 1, 1], [
        { title: 'Right Kneeling Hip Flexor', instruction: 'Tuck pelvis slightly under and lean gently forward until the front hip opens.', breatheCue: 'Exhale into tight spots' },
        { title: 'Left Kneeling Hip Flexor', instruction: 'Switch legs, keep ribcage stacked over pelvis, and breathe deeply.', breatheCue: 'Tall spine, calm breath' },
        { title: 'Right Pigeon / Figure-4 Glute', instruction: 'Cross ankle over opposite knee or fold smoothly into pigeon pose.', breatheCue: 'Release outer hip tension' },
        { title: 'Left Pigeon / Figure-4 Glute', instruction: 'Switch sides and hold evenly to balance both hips for your next run.', breatheCue: 'Slow nasal breathing' }
      ])
    };
  }

  if (text.includes('foam roll') || text.includes('quad') || text.includes('it-band')) {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 1, 1, 1], [
        { title: 'Roll Right Quad & Outer Glute', instruction: 'Glide slowly at 1 inch per second, pausing 10 seconds on tight spots.', breatheCue: 'Breathe through knots' },
        { title: 'Roll Left Quad & Outer Glute', instruction: 'Match the same calm tempo on the left leg without tensing shoulders.', breatheCue: 'Steady exhales' },
        { title: 'Calf & Shin Flush', instruction: 'Roll slowly from ankle to below the knee, rotating foot inward and outward.', breatheCue: 'Loosen lower-leg fascia' },
        { title: 'Final Shakeout & Standing Reset', instruction: 'Stand tall, shake out both legs gently, and take 4 slow breaths.', breatheCue: 'Fresh light legs' }
      ])
    };
  }

  if (text.includes('wall') || text.includes('venous')) {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 2, 1], [
        { title: 'Position Legs Up Wall', instruction: 'Scoot hips comfortably close to the wall and rest both legs vertically with soft knees.', breatheCue: 'Unclench hands & jaw' },
        { title: 'Gravity Venous Drain', instruction: 'Let legs feel heavy and supported while taking slow 5-second belly breaths.', breatheCue: '5s inhale • 5s exhale' },
        { title: 'Slow Ankle Circles & Roll Out', instruction: 'Make 10 slow ankle circles in each direction before rolling smoothly onto your side.', breatheCue: 'Stand up unhurried' }
      ])
    };
  }

  if (text.includes('electrolyte') || text.includes('hydration') || text.includes('sleep') || text.includes('rinse') || text.includes('plantar') || text.includes('arch')) {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 2, 1], [
        { title: 'Prep & Settle In', instruction: 'Gather your water, towel, or mobility ball and step away from distractions.', breatheCue: 'Focused recovery window' },
        { title: 'Active Recovery Execution', instruction: description, breatheCue: 'Stay present on screen' },
        { title: 'Full-Body Check-In', instruction: 'Roll shoulders back, stretch calves lightly, and lock in your recovery habit.', breatheCue: 'Stronger tomorrow' }
      ])
    };
  }

  if (category === 'warmup') {
    return {
      timerDurationSec: clampedSec,
      steps: split([1, 1, 1, 1], [
        { title: 'Joint Circles & March', instruction: 'Roll ankles, hips, and shoulders while marching lightly in place.', breatheCue: 'Wake up joints smoothly' },
        { title: 'Leg Swings & Hip Openers', instruction: 'Perform 10 front-to-back and 10 side-to-side leg swings per leg.', breatheCue: 'Keep core braced' },
        { title: 'Dynamic Stride Drills', instruction: description, breatheCue: 'Light, springy ground contact' },
        { title: 'Posture & Cadence Prime', instruction: 'Finish with 20 quick ankle pops and crisp arm-swing rhythm drills.', breatheCue: 'Ready to run!' }
      ])
    };
  }

  return {
    timerDurationSec: clampedSec,
    steps: split([1, 1, 1], [
      { title: 'Ease Into Recovery', instruction: 'Take 5 slow nasal breaths to transition your body out of workout mode.', breatheCue: 'Slow down heart rate' },
      { title: 'Guided Mobility & Release', instruction: description, breatheCue: 'Hold smoothly — zero rushing' },
      { title: 'Reset & Rehydrate', instruction: 'Roll your shoulders loose, shake out calves, and finish strong.', breatheCue: 'Session verified soon' }
    ])
  };
}

/**
 * Deterministically assigns a tamper-resistant verification plan to ANY daily task
 * (whether generated by Gemini AI or from the local curated engine).
 */
export function resolveTaskVerification(task: {
  title: string;
  description: string;
  category: string;
  targetDistanceKm?: number;
  targetMinutes?: number;
}): TaskVerificationPlan {
  const cat = (task.category || '').toLowerCase();

  if (cat === 'run') {
    return {
      primaryMethod: 'gps_run',
      timerDurationSec: 0,
      guidedSteps: [],
      badgeLabel: 'GPS Verified'
    };
  }

  if (cat === 'warmup' || cat === 'strength') {
    const cv = detectCVExerciseFromTask(task.title, task.description);
    const guided = buildGuidedSteps('warmup', task.title, task.description, task.targetMinutes);
    return {
      primaryMethod: 'cv_pose',
      fallbackMethod: 'guided_timer',
      cvExercise: cv.exercise,
      targetReps: cv.targetReps,
      targetHoldSec: cv.targetHoldSec,
      timerDurationSec: guided.timerDurationSec,
      guidedSteps: guided.steps,
      badgeLabel: 'Live Vision CV'
    };
  }

  const guided = buildGuidedSteps('recovery', task.title, task.description, task.targetMinutes);
  return {
    primaryMethod: 'guided_timer',
    timerDurationSec: guided.timerDurationSec,
    guidedSteps: guided.steps,
    badgeLabel: 'Guided Timer'
  };
}

/**
 * Formats seconds as MM:SS.
 */
export function formatTimerMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
