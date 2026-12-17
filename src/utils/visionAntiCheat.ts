import type { Landmark, NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { CVExerciseType } from '@/src/utils/taskVerification';

/**
 * One-Euro Adaptive Low-Pass Filter (Casiez et al., CHI 2012).
 * Eliminates high-frequency landmark jitter when stationary while preserving
 * instant responsiveness during rapid exercise movement.
 */
export class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  private prevValue: number | null = null;
  private prevDeriv = 0;
  private prevTimeMs: number | null = null;

  constructor(minCutoff = 1.4, beta = 0.045, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dtSec: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / Math.max(1e-4, dtSec));
  }

  public filter(value: number, timestampMs: number): number {
    if (this.prevValue === null || this.prevTimeMs === null) {
      this.prevValue = value;
      this.prevDeriv = 0;
      this.prevTimeMs = timestampMs;
      return value;
    }

    const dtSec = Math.max(0.004, Math.min(0.25, (timestampMs - this.prevTimeMs) / 1000));
    this.prevTimeMs = timestampMs;

    const rawDeriv = (value - this.prevValue) / dtSec;
    const aD = this.alpha(this.dCutoff, dtSec);
    const smoothedDeriv = aD * rawDeriv + (1 - aD) * this.prevDeriv;
    this.prevDeriv = smoothedDeriv;

    const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDeriv);
    const a = this.alpha(cutoff, dtSec);
    const filtered = a * value + (1 - a) * this.prevValue;
    this.prevValue = filtered;
    return filtered;
  }

  public reset() {
    this.prevValue = null;
    this.prevDeriv = 0;
    this.prevTimeMs = null;
  }
}

/**
 * Computes true 3D interior angle ABC (in degrees, 0..180) from MediaPipe
 * metric worldLandmarks (x, y, z in meters). Perspective-invariant across camera angles.
 */
export function computeJointAngle3D(a: Landmark, b: Landmark, c: Landmark): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const abz = (a.z ?? 0) - (b.z ?? 0);

  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const cbz = (c.z ?? 0) - (b.z ?? 0);

  const magAB = Math.hypot(abx, aby, abz);
  const magCB = Math.hypot(cbx, cby, cbz);
  if (magAB < 1e-5 || magCB < 1e-5) return 180;

  const dot = abx * cbx + aby * cby + abz * cbz;
  const cos = Math.max(-1, Math.min(1, dot / (magAB * magCB)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Computes 2D interior angle ABC in degrees (0..180) from normalized screen coordinates.
 */
export function computeJointAngle2D(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark
): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const magAB = Math.hypot(abx, aby);
  const magCB = Math.hypot(cbx, cby);
  if (magAB < 1e-5 || magCB < 1e-5) return 180;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / (magAB * magCB)));
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Blends 3D metric world-landmark angle (70% weight) with 2D angle (30% weight)
 * when world landmarks are available, yielding perspective-proof joint angles.
 */
export function computeRobustJointAngle(
  lm2D: NormalizedLandmark[],
  worldLm: Landmark[] | null | undefined,
  aIdx: number,
  bIdx: number,
  cIdx: number
): number {
  const a2 = lm2D[aIdx];
  const b2 = lm2D[bIdx];
  const c2 = lm2D[cIdx];
  const angle2D = a2 && b2 && c2 ? computeJointAngle2D(a2, b2, c2) : 180;

  if (worldLm && worldLm[aIdx] && worldLm[bIdx] && worldLm[cIdx]) {
    const angle3D = computeJointAngle3D(worldLm[aIdx], worldLm[bIdx], worldLm[cIdx]);
    return angle3D * 0.72 + angle2D * 0.28;
  }
  return angle2D;
}

/**
 * Angle of segment (top -> bottom) away from pure vertical (0 deg = upright, 90 deg = horizontal).
 */
export function computeSegmentVerticalTiltDeg(
  top: NormalizedLandmark,
  bottom: NormalizedLandmark
): number {
  const dx = Math.abs(top.x - bottom.x);
  const dy = Math.abs(bottom.y - top.y);
  if (dx < 1e-5 && dy < 1e-5) return 0;
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

export type EquipmentRequirement = 'none' | 'both_hands' | 'active_hand';

export const EXERCISE_EQUIPMENT_REQUIREMENT: Record<CVExerciseType, EquipmentRequirement> = {
  squats: 'none',
  pushups: 'none',
  high_knees: 'none',
  jumping_jacks: 'none',
  lunges: 'none',
  plank: 'none',
  pullups: 'none',
  bicep_curls: 'active_hand',
  shoulder_press: 'both_hands',
  lateral_raises: 'both_hands',
  tricep_dips: 'none',
  deadlifts: 'both_hands',
  glute_bridges: 'none',
  crunches: 'none',
  mountain_climbers: 'none',
  burpees: 'none',
  calf_raises: 'none',
  wall_sit: 'none',
};

export interface SingleHandLoadState {
  visible: boolean;
  /** True when 21-point HandLandmarker confirms open/flat empty fingers */
  openHandDetected: boolean;
  /** True when 21-point HandLandmarker confirms clenched/cylindrical grip */
  closedGripDetected: boolean;
  /** 0..1 visual object mass & lateral dumbbell protrusion confidence */
  objectMassScore: number;
  /** Final smoothed boolean: weight/equipment verified in this hand */
  hasWeight: boolean;
  /** Normalized center of the analyzed hand ROI (0..1) */
  roiCenterX: number;
  roiCenterY: number;
  /** Normalized radius of the analyzed hand ROI */
  roiRadius: number;
}

export interface EquipmentCheckResult {
  required: EquipmentRequirement;
  left: SingleHandLoadState;
  right: SingleHandLoadState;
  /** True when exercise equipment requirement is satisfied */
  verified: boolean;
  /** Human-readable status reason when not verified */
  status: 'not_required' | 'verified' | 'open_hands' | 'missing_weights';
  message: string;
}

const EMPTY_HAND_STATE: SingleHandLoadState = {
  visible: false,
  openHandDetected: false,
  closedGripDetected: false,
  objectMassScore: 0,
  hasWeight: false,
  roiCenterX: 0,
  roiCenterY: 0,
  roiRadius: 0,
};

/**
 * Evaluates 21-point MediaPipe hand landmarks to distinguish a closed cylindrical
 * weight grip (fingers wrapped tightly around a dumbbell/bar handle) from an open
 * or loosely waving empty hand.
 */
function analyzeHandGrip(handLm: NormalizedLandmark[]): {
  isOpen: boolean;
  isClosedGrip: boolean;
  curlScore: number;
} {
  const wrist = handLm[0];
  if (!wrist) return { isOpen: false, isClosedGrip: false, curlScore: 0 };

  // Finger landmark quadruples: [MCP, PIP, DIP, TIP] for index, middle, ring, pinky
  const fingers: [number, number, number, number][] = [
    [5, 6, 7, 8],
    [9, 10, 11, 12],
    [13, 14, 15, 16],
    [17, 18, 19, 20],
  ];

  let openFingers = 0;
  let curledFingers = 0;
  let totalRatio = 0;

  for (const [mcpIdx, pipIdx, , tipIdx] of fingers) {
    const mcp = handLm[mcpIdx];
    const pip = handLm[pipIdx];
    const tip = handLm[tipIdx];
    if (!mcp || !pip || !tip) continue;

    const mcpToWrist = Math.hypot(mcp.x - wrist.x, mcp.y - wrist.y) + 1e-4;
    const tipToWrist = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
    const ratio = tipToWrist / mcpToWrist;
    totalRatio += ratio;

    // Interior angle at PIP joint (straight finger ~165-180 deg, curled grip <115 deg)
    const pipAngle = computeJointAngle2D(mcp, pip, tip);

    if (ratio > 1.52 && pipAngle > 142) {
      openFingers += 1;
    } else if (ratio < 1.36 || pipAngle < 122) {
      curledFingers += 1;
    }
  }

  const avgRatio = totalRatio / 4;
  // Open empty hand: 2+ fingers clearly straight/extended
  const isOpen = openFingers >= 2 || avgRatio > 1.54;
  // Closed dumbbell/barbell power grip: at least 3 fingers curled around handle
  const isClosedGrip = !isOpen && curledFingers >= 3;
  const curlScore = Math.max(0, Math.min(1, (1.65 - avgRatio) / 0.65));

  return { isOpen, isClosedGrip, curlScore };
}

/**
 * Chai & Ngan YCbCr skin-tone classifier.
 * Identifies bare skin pixels so empty clenched fists are NOT mistaken for dumbbells.
 */
function isSkinPixel(r: number, g: number, b: number): boolean {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y > 45 && cb >= 75 && cb <= 130 && cr >= 131 && cr <= 178;
}

/**
 * Real-time on-device Equipment & Hand-Load Verifier.
 *
 * Combines TWO independent free computer-vision signals so weighted exercises
 * (Dumbbell Lateral Raises, Bicep Curls, Overhead Press, Deadlifts) CANNOT be
 * faked with empty hands or clenched air fists:
 *   1. MediaPipe 21-point HandLandmarker grip-closure analysis (rejects open empty hands).
 *   2. Forearm-aligned Wrist ROI pixel analysis (YCbCr non-skin foreground segmentation,
 *      Sobel structural edge energy, and bilateral lateral dumbbell-head protrusion beyond
 *      the fist contour relative to the local room background).
 */
export class HandLoadVerifier {
  private readonly patchSize = 48;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  private leftScoreEma = 0;
  private rightScoreEma = 0;
  private leftLocked = false;
  private rightLocked = false;
  private leftOpenStreak = 0;
  private rightOpenStreak = 0;

  private ensureCanvas() {
    if (!this.canvas && typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.patchSize;
      this.canvas.height = this.patchSize;
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
  }

  public reset() {
    this.leftScoreEma = 0;
    this.rightScoreEma = 0;
    this.leftLocked = false;
    this.rightLocked = false;
    this.leftOpenStreak = 0;
    this.rightOpenStreak = 0;
  }

  /**
   * Analyzes the video pixels around a single wrist/hand aligned with the forearm vector.
   * Detects non-skin solid weight mass protruding laterally past the clenched fist
   * (dumbbell heads, weight plates, barbell shaft, kettlebell body).
   */
  private measureWristObjectMass(
    video: HTMLVideoElement,
    elbow: NormalizedLandmark,
    wrist: NormalizedLandmark,
    handTip: NormalizedLandmark | undefined,
    bodyScale: number
  ): { score: number; cx: number; cy: number; radius: number } {
    this.ensureCanvas();
    const ctx = this.ctx;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!ctx || vw < 64 || vh < 64) {
      return { score: 0, cx: wrist.x, cy: wrist.y, radius: 0.06 };
    }

    // Estimate palm center slightly past wrist along forearm direction
    const fx = handTip ? handTip.x - wrist.x : (wrist.x - elbow.x) * 0.28;
    const fy = handTip ? handTip.y - wrist.y : (wrist.y - elbow.y) * 0.28;
    const cx = Math.max(0.04, Math.min(0.96, wrist.x + fx * 0.55));
    const cy = Math.max(0.04, Math.min(0.96, wrist.y + fy * 0.55));

    // Scale ROI radius proportionally to athlete's torso size so it works at 1.5m or 3.5m
    const normRadius = Math.max(0.055, Math.min(0.145, bodyScale * 0.34));
    const halfPx = Math.max(24, Math.round(normRadius * Math.max(vw, vh)));

    const centerPxX = cx * vw;
    const centerPxY = cy * vh;
    const sx = Math.max(0, Math.min(vw - 2, Math.round(centerPxX - halfPx)));
    const sy = Math.max(0, Math.min(vh - 2, Math.round(centerPxY - halfPx)));
    const sw = Math.max(2, Math.min(vw - sx, halfPx * 2));
    const sh = Math.max(2, Math.min(vh - sy, halfPx * 2));

    const N = this.patchSize;
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, N, N);
    let data: Uint8ClampedArray;
    try {
      data = ctx.getImageData(0, 0, N, N).data;
    } catch {
      return { score: 0, cx, cy, radius: normRadius };
    }

    // Forearm unit vector (pointing from elbow -> wrist) & perpendicular lateral axis
    const armDx = (wrist.x - elbow.x) * vw;
    const armDy = (wrist.y - elbow.y) * vh;
    const armLen = Math.hypot(armDx, armDy) || 1;
    const ux = armDx / armLen; // along forearm
    const uy = armDy / armLen;
    const px = -uy; // perpendicular to forearm (dumbbell head protrusion axis!)
    const py = ux;

    // 1. Sample outer border ring (local background RGB reference)
    let bgR = 0;
    let bgG = 0;
    let bgB = 0;
    let bgCount = 0;
    const halfN = N / 2;

    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (x < 4 || x >= N - 4 || y < 4 || y >= N - 4) {
          const i = (y * N + x) * 4;
          bgR += data[i];
          bgG += data[i + 1];
          bgB += data[i + 2];
          bgCount++;
        }
      }
    }
    if (bgCount > 0) {
      bgR /= bgCount;
      bgG /= bgCount;
      bgB /= bgCount;
    }

    // Precompute grayscale buffer for Sobel edge energy
    const gray = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) {
      const i = k * 4;
      gray[k] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }

    // 2. Analyze three anatomical zones around the fist:
    //    - Core grip zone: |along| <= 0.36, |perp| <= 0.36
    //    - Left lateral wing (dumbbell head 1): |along| <= 0.45, perp in [-0.90, -0.36]
    //    - Right lateral wing (dumbbell head 2): |along| <= 0.45, perp in [+0.36, +0.90]
    let coreTotal = 0;
    let coreNonSkinFg = 0;
    let coreSkin = 0;

    let wingLTotal = 0;
    let wingLNonSkinFg = 0;
    let wingLEdge = 0;

    let wingRTotal = 0;
    let wingRNonSkinFg = 0;
    let wingREdge = 0;

    let darkSolidPixels = 0;
    let totalZonePixels = 0;

    for (let y = 2; y < N - 2; y++) {
      for (let x = 2; x < N - 2; x++) {
        const dx = (x - halfN) / halfN; // -1..1
        const dy = (y - halfN) / halfN; // -1..1

        const along = dx * ux + dy * uy;
        const perp = dx * px + dy * py;

        // Ignore forearm shaft behind the wrist (along < -0.42)
        if (along < -0.42 || along > 0.56) continue;

        const idx = y * N + x;
        const i = idx * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const skin = isSkinPixel(r, g, b);
        const bgDiff = Math.hypot(r - bgR, g - bgG, b - bgB);
        const isForeground = bgDiff > 34;

        // Fast Sobel gradient magnitude
        const gx =
          -gray[idx - N - 1] +
          gray[idx - N + 1] -
          2 * gray[idx - 1] +
          2 * gray[idx + 1] -
          gray[idx + N - 1] +
          gray[idx + N + 1];
        const gy =
          -gray[idx - N - 1] -
          2 * gray[idx - N] -
          gray[idx - N + 1] +
          gray[idx + N - 1] +
          2 * gray[idx + N] +
          gray[idx + N + 1];
        const edgeMag = Math.hypot(gx, gy);
        const strongEdge = edgeMag > 95 ? 1 : 0;

        // Dark/metallic dumbbell iron/rubber check (low luminance & low chroma saturation)
        const lum = gray[idx];
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const isDarkOrMetallicSolid = !skin && isForeground && (lum < 88 || chroma < 26);

        const isNonSkinObject = !skin && isForeground;

        if (Math.abs(perp) <= 0.34 && Math.abs(along) <= 0.36) {
          coreTotal++;
          totalZonePixels++;
          if (skin) coreSkin++;
          if (isNonSkinObject) coreNonSkinFg++;
          if (isDarkOrMetallicSolid) darkSolidPixels++;
        } else if (perp < -0.34 && perp >= -0.92 && Math.abs(along) <= 0.46) {
          wingLTotal++;
          totalZonePixels++;
          if (isNonSkinObject) wingLNonSkinFg++;
          if (!skin && strongEdge) wingLEdge++;
          if (isDarkOrMetallicSolid) darkSolidPixels++;
        } else if (perp > 0.34 && perp <= 0.92 && Math.abs(along) <= 0.46) {
          wingRTotal++;
          totalZonePixels++;
          if (isNonSkinObject) wingRNonSkinFg++;
          if (!skin && strongEdge) wingREdge++;
          if (isDarkOrMetallicSolid) darkSolidPixels++;
        }
      }
    }

    const wingLRatio = wingLTotal > 0 ? wingLNonSkinFg / wingLTotal : 0;
    const wingRRatio = wingRTotal > 0 ? wingRNonSkinFg / wingRTotal : 0;
    const coreObjRatio = coreTotal > 0 ? coreNonSkinFg / coreTotal : 0;
    const coreSkinRatio = coreTotal > 0 ? coreSkin / coreTotal : 0;
    const wingEdgeRatio =
      wingLTotal + wingRTotal > 0 ? (wingLEdge + wingREdge) / (wingLTotal + wingRTotal) : 0;
    const darkMassRatio = totalZonePixels > 0 ? darkSolidPixels / totalZonePixels : 0;

    // A real dumbbell protrudes on BOTH sides of the fist (symmetric min+max blend).
    // An empty clenched fist has high coreSkinRatio and near-zero non-skin pixels in BOTH wings!
    const bilateralWing = Math.min(wingLRatio, wingRRatio) * 0.65 + Math.max(wingLRatio, wingRRatio) * 0.35;

    // Penalize bare skin-dominated empty fists with no lateral object protrusion
    const bareFistPenalty = coreSkinRatio > 0.48 && bilateralWing < 0.14 ? 0.45 : 1.0;

    const rawScore =
      (bilateralWing * 1.45 + coreObjRatio * 0.45 + wingEdgeRatio * 1.15 + darkMassRatio * 0.55) *
      bareFistPenalty;

    return {
      score: Math.max(0, Math.min(1, rawScore)),
      cx,
      cy,
      radius: normRadius,
    };
  }

  public evaluate(
    exercise: CVExerciseType,
    video: HTMLVideoElement | null,
    poseLm: NormalizedLandmark[] | null,
    handLandmarksList: NormalizedLandmark[][] | null
  ): EquipmentCheckResult {
    const req = EXERCISE_EQUIPMENT_REQUIREMENT[exercise];
    if (req === 'none') {
      return {
        required: 'none',
        left: EMPTY_HAND_STATE,
        right: EMPTY_HAND_STATE,
        verified: true,
        status: 'not_required',
        message: 'Bodyweight exercise',
      };
    }

    if (!video || !poseLm || poseLm.length < 25) {
      return {
        required: req,
        left: EMPTY_HAND_STATE,
        right: EMPTY_HAND_STATE,
        verified: false,
        status: 'missing_weights',
        message: 'Step into frame holding weights',
      };
    }

    const lShoulder = poseLm[11];
    const rShoulder = poseLm[12];
    const lElbow = poseLm[13];
    const rElbow = poseLm[14];
    const lWrist = poseLm[15];
    const rWrist = poseLm[16];
    const lIndex = poseLm[19];
    const rIndex = poseLm[20];
    const lHip = poseLm[23];
    const rHip = poseLm[24];

    const torsoH =
      lShoulder && rShoulder && lHip && rHip
        ? Math.max(0.16, Math.abs((lHip.y + rHip.y) / 2 - (lShoulder.y + rShoulder.y) / 2))
        : 0.28;

    const matchHandToWrist = (wrist: NormalizedLandmark | undefined) => {
      if (!wrist || !handLandmarksList || handLandmarksList.length === 0) return null;
      let best: NormalizedLandmark[] | null = null;
      let bestDist = 0.22;
      for (const h of handLandmarksList) {
        const hw = h[0];
        if (!hw) continue;
        const d = Math.hypot(hw.x - wrist.x, hw.y - wrist.y);
        if (d < bestDist) {
          bestDist = d;
          best = h;
        }
      }
      return best;
    };

    const evalSide = (
      side: 'left' | 'right',
      elbow: NormalizedLandmark | undefined,
      wrist: NormalizedLandmark | undefined,
      tip: NormalizedLandmark | undefined
    ): SingleHandLoadState => {
      const vis =
        Boolean(elbow && wrist) &&
        (wrist!.visibility ?? 1) >= 0.4 &&
        wrist!.x >= 0.01 &&
        wrist!.x <= 0.99 &&
        wrist!.y >= 0.01 &&
        wrist!.y <= 0.99;

      if (!vis || !elbow || !wrist) {
        return { ...EMPTY_HAND_STATE };
      }

      const matchedHand = matchHandToWrist(wrist);
      const grip = matchedHand ? analyzeHandGrip(matchedHand) : null;
      const roi = this.measureWristObjectMass(video, elbow, wrist, tip, torsoH);

      // Combine ROI visual object score with HandLandmarker grip confirmation:
      // - Open empty hand immediately suppresses score toward 0 (impossible to fake with open palms!)
      // - Closed power grip gives a small boost ONLY when real visual object mass is also present
      let frameScore = roi.score;
      if (grip?.isOpen) {
        frameScore *= 0.12;
        if (side === 'left') this.leftOpenStreak = Math.min(8, this.leftOpenStreak + 2);
        else this.rightOpenStreak = Math.min(8, this.rightOpenStreak + 2);
      } else {
        if (side === 'left') this.leftOpenStreak = Math.max(0, this.leftOpenStreak - 1);
        else this.rightOpenStreak = Math.max(0, this.rightOpenStreak - 1);

        if (grip?.isClosedGrip && roi.score >= 0.22) {
          frameScore = Math.min(1, frameScore + 0.14);
        }
      }

      // Smooth temporal EMA with hysteresis lock so brief motion blur mid-rep never flickers
      if (side === 'left') {
        this.leftScoreEma = this.leftScoreEma === 0 ? frameScore : this.leftScoreEma * 0.68 + frameScore * 0.32;
        if (this.leftOpenStreak >= 3) {
          this.leftLocked = false;
        } else if (this.leftScoreEma >= 0.34) {
          this.leftLocked = true;
        } else if (this.leftScoreEma < 0.23) {
          this.leftLocked = false;
        }
        return {
          visible: true,
          openHandDetected: this.leftOpenStreak >= 2,
          closedGripDetected: Boolean(grip?.isClosedGrip),
          objectMassScore: Math.round(this.leftScoreEma * 100) / 100,
          hasWeight: this.leftLocked && this.leftOpenStreak < 2,
          roiCenterX: roi.cx,
          roiCenterY: roi.cy,
          roiRadius: roi.radius,
        };
      } else {
        this.rightScoreEma = this.rightScoreEma === 0 ? frameScore : this.rightScoreEma * 0.68 + frameScore * 0.32;
        if (this.rightOpenStreak >= 3) {
          this.rightLocked = false;
        } else if (this.rightScoreEma >= 0.34) {
          this.rightLocked = true;
        } else if (this.rightScoreEma < 0.23) {
          this.rightLocked = false;
        }
        return {
          visible: true,
          openHandDetected: this.rightOpenStreak >= 2,
          closedGripDetected: Boolean(grip?.isClosedGrip),
          objectMassScore: Math.round(this.rightScoreEma * 100) / 100,
          hasWeight: this.rightLocked && this.rightOpenStreak < 2,
          roiCenterX: roi.cx,
          roiCenterY: roi.cy,
          roiRadius: roi.radius,
        };
      }
    };

    const left = evalSide('left', lElbow, lWrist, lIndex);
    const right = evalSide('right', rElbow, rWrist, rIndex);

    const anyOpen = left.openHandDetected || right.openHandDetected;
    const verified =
      req === 'both_hands'
        ? left.hasWeight && right.hasWeight
        : left.hasWeight || right.hasWeight;

    if (verified) {
      return {
        required: req,
        left,
        right,
        verified: true,
        status: 'verified',
        message: req === 'both_hands' ? 'Weights verified in both hands' : 'Weight verified in grip',
      };
    }

    if (anyOpen) {
      return {
        required: req,
        left,
        right,
        verified: false,
        status: 'open_hands',
        message: 'Open empty hands detected — grip real dumbbells to count reps',
      };
    }

    return {
      required: req,
      left,
      right,
      verified: false,
      status: 'missing_weights',
      message:
        req === 'both_hands'
          ? 'No dumbbells detected — hold weights in both hands to start'
          : 'No weight detected in hand — hold a dumbbell to count reps',
    };
  }
}
