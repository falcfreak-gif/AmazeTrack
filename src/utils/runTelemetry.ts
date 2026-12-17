// Precision GNSS Kalman filtering, velocity-space pace estimation,
// true moving-time average pace calculation, and multi-signal vehicle detection.

export interface GeoCoord {
  lat: number;
  lng: number;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(a: GeoCoord, b: GeoCoord): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

/**
 * Formats pace (min/km) accurately without the classic "5'60"" rounding bug.
 */
export function formatPaceSafe(
  paceMinPerKm: number,
  separator: "'" | ':' = "'",
  fallback = `--'--"`
): string {
  if (!paceMinPerKm || !isFinite(paceMinPerKm) || paceMinPerKm <= 0 || paceMinPerKm > 45) {
    return fallback;
  }
  const totalSeconds = Math.round(paceMinPerKm * 60);
  if (totalSeconds <= 0) return fallback;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const paddedSecs = secs.toString().padStart(2, '0');
  return separator === "'" ? `${mins}'${paddedSecs}"` : `${mins}:${paddedSecs}`;
}

export interface EkfProcessResult {
  lat: number;
  lng: number;
  gain: number;
  speedMps: number;
  headingDeg: number | null;
  estimatedAccuracyMeters: number;
  mahalanobisSq: number;
}

/**
 * Computes WGS84 local tangent-plane scale factors (meters per degree latitude & longitude)
 * at a given reference latitude so the Extended Kalman Filter operates in true metric ENU space.
 */
function getEnuMetersPerDegree(refLatDeg: number): { metersPerDegLat: number; metersPerDegLng: number } {
  const latRad = (refLatDeg * Math.PI) / 180;
  const metersPerDegLat =
    111132.954 - 559.822 * Math.cos(2 * latRad) + 1.175 * Math.cos(4 * latRad);
  const metersPerDegLng = Math.max(
    1e-3,
    111412.84 * Math.cos(latRad) - 93.5 * Math.cos(3 * latRad)
  );
  return { metersPerDegLat, metersPerDegLng };
}

/**
 * 4-State Extended Kalman Filter (EKF) in local East-North metric coordinates:
 * State vector x = [p_east (m), p_north (m), v_east (m/s), v_north (m/s)]^T.
 *
 * Features:
 * - Constant-velocity damped motion model with speed-adaptive process acceleration covariance Q
 * - 2D accuracy-weighted GNSS position update with Chi-squared Mahalanobis multipath outlier gating
 * - Nonlinear GNSS Doppler speed measurement update via Jacobian H_speed = [0, 0, ve/s, vn/s]
 * - Nonlinear GNSS course/heading measurement update via Jacobian H_course = [0, 0, vn/s^2, -ve/s^2]
 * - Zero-Velocity Update (ZUPT) when hardware Doppler confirms stationary state (< 0.35 m/s)
 * - Numerically stable symmetric Joseph-form covariance updates
 */
export class ExtendedGpsKalmanFilter {
  private initialized = false;
  private originLat = 0;
  private originLng = 0;
  private metersPerDegLat = 111132.954;
  private metersPerDegLng = 111412.84;

  // State vector [pe, pn, ve, vn]
  private x: [number, number, number, number] = [0, 0, 0, 0];
  // 4x4 state covariance matrix
  private P: number[][] = [
    [100, 0, 0, 0],
    [0, 100, 0, 0],
    [0, 0, 9, 0],
    [0, 0, 0, 9],
  ];
  private timestampMs = 0;
  private readonly baseAccelSigma: number;

  constructor(baseAccelSigma = 2.0) {
    this.baseAccelSigma = Math.max(0.5, baseAccelSigma);
  }

  public reset(
    lat?: number,
    lng?: number,
    accuracyMeters = 10,
    timestampMs = Date.now(),
    initialSpeedMps = 0,
    initialHeadingDeg?: number | null
  ): void {
    if (typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng)) {
      this.initialized = true;
      this.originLat = lat;
      this.originLng = lng;
      const scale = getEnuMetersPerDegree(lat);
      this.metersPerDegLat = scale.metersPerDegLat;
      this.metersPerDegLng = scale.metersPerDegLng;

      let vx = 0;
      let vy = 0;
      if (
        typeof initialSpeedMps === 'number' &&
        isFinite(initialSpeedMps) &&
        initialSpeedMps > 0.25 &&
        typeof initialHeadingDeg === 'number' &&
        isFinite(initialHeadingDeg)
      ) {
        const rad = (initialHeadingDeg * Math.PI) / 180;
        vx = initialSpeedMps * Math.sin(rad);
        vy = initialSpeedMps * Math.cos(rad);
      }

      this.x = [0, 0, vx, vy];
      const acc = Math.max(2.5, Math.min(accuracyMeters || 10, 50));
      const pPos = acc * acc;
      const pVel = 9.0;
      this.P = [
        [pPos, 0, 0, 0],
        [0, pPos, 0, 0],
        [0, 0, pVel, 0],
        [0, 0, 0, pVel],
      ];
      this.timestampMs = timestampMs;
    } else {
      this.initialized = false;
      this.x = [0, 0, 0, 0];
      this.timestampMs = 0;
    }
  }

  public isInitialized(): boolean {
    return this.initialized;
  }

  public getCurrentAccuracyMeters(): number {
    if (!this.initialized) return 10;
    const meanVar = Math.max(1, 0.5 * (this.P[0][0] + this.P[1][1]));
    return Math.sqrt(meanVar);
  }

  public getEstimatedVelocity(): { speedMps: number; headingDeg: number | null } {
    const vx = this.x[2];
    const vy = this.x[3];
    const speedMps = Math.hypot(vx, vy);
    if (speedMps < 0.25) return { speedMps, headingDeg: null };
    const rad = Math.atan2(vx, vy);
    const headingDeg = ((rad * 180) / Math.PI + 360) % 360;
    return { speedMps, headingDeg };
  }

  public getCurrentPosition(): GeoCoord | null {
    if (!this.initialized) return null;
    return {
      lat: this.originLat + this.x[1] / this.metersPerDegLat,
      lng: this.originLng + this.x[0] / this.metersPerDegLng,
    };
  }

  private reCenterOriginIfFar(): void {
    if (Math.abs(this.x[0]) < 4000 && Math.abs(this.x[1]) < 4000) return;
    const curLat = this.originLat + this.x[1] / this.metersPerDegLat;
    const curLng = this.originLng + this.x[0] / this.metersPerDegLng;
    this.originLat = curLat;
    this.originLng = curLng;
    const scale = getEnuMetersPerDegree(curLat);
    this.metersPerDegLat = scale.metersPerDegLat;
    this.metersPerDegLng = scale.metersPerDegLng;
    this.x[0] = 0;
    this.x[1] = 0;
  }

  private scalarJosephUpdate(H: [number, number, number, number], innovation: number, R: number): number {
    // PHt = P * H^T (4x1)
    const PHt: [number, number, number, number] = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      PHt[i] =
        this.P[i][0] * H[0] +
        this.P[i][1] * H[1] +
        this.P[i][2] * H[2] +
        this.P[i][3] * H[3];
    }

    const S =
      H[0] * PHt[0] + H[1] * PHt[1] + H[2] * PHt[2] + H[3] * PHt[3] + Math.max(1e-6, R);
    if (!isFinite(S) || S <= 1e-9) return 0;

    const K: [number, number, number, number] = [
      PHt[0] / S,
      PHt[1] / S,
      PHt[2] / S,
      PHt[3] / S,
    ];

    for (let i = 0; i < 4; i++) {
      this.x[i] += K[i] * innovation;
    }

    // Joseph form: P_next = (I - K*H) * P * (I - K*H)^T + K * R * K^T
    const IKH: number[][] = [
      [1 - K[0] * H[0], -K[0] * H[1], -K[0] * H[2], -K[0] * H[3]],
      [-K[1] * H[0], 1 - K[1] * H[1], -K[1] * H[2], -K[1] * H[3]],
      [-K[2] * H[0], -K[2] * H[1], 1 - K[2] * H[2], -K[2] * H[3]],
      [-K[3] * H[0], -K[3] * H[1], -K[3] * H[2], 1 - K[3] * H[3]],
    ];

    // tmp = IKH * P
    const tmp: number[][] = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        tmp[i][j] =
          IKH[i][0] * this.P[0][j] +
          IKH[i][1] * this.P[1][j] +
          IKH[i][2] * this.P[2][j] +
          IKH[i][3] * this.P[3][j];
      }
    }

    const nextP: number[][] = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    for (let i = 0; i < 4; i++) {
      for (let j = i; j < 4; j++) {
        const joseph =
          tmp[i][0] * IKH[j][0] +
          tmp[i][1] * IKH[j][1] +
          tmp[i][2] * IKH[j][2] +
          tmp[i][3] * IKH[j][3] +
          K[i] * R * K[j];
        nextP[i][j] = joseph;
        nextP[j][i] = joseph;
      }
    }
    this.P = nextP;
    return K[0];
  }

  public process(
    lat: number,
    lng: number,
    accuracyMeters: number,
    timestampMs: number,
    chipSpeedMps?: number | null,
    chipHeadingDeg?: number | null
  ): EkfProcessResult {
    const clampedAcc = Math.max(2.2, Math.min(accuracyMeters || 12, 50));
    const hasChipSpeed =
      typeof chipSpeedMps === 'number' && isFinite(chipSpeedMps) && chipSpeedMps >= 0;
    const hasChipHeading =
      typeof chipHeadingDeg === 'number' &&
      isFinite(chipHeadingDeg) &&
      chipHeadingDeg >= 0 &&
      chipHeadingDeg <= 360;

    if (!this.initialized) {
      this.reset(
        lat,
        lng,
        clampedAcc,
        timestampMs,
        hasChipSpeed ? (chipSpeedMps as number) : 0,
        hasChipHeading ? (chipHeadingDeg as number) : null
      );
      const vel = this.getEstimatedVelocity();
      return {
        lat,
        lng,
        gain: 1,
        speedMps: vel.speedMps,
        headingDeg: vel.headingDeg,
        estimatedAccuracyMeters: clampedAcc,
        mahalanobisSq: 0,
      };
    }

    const dtSec = Math.max(0, (timestampMs - this.timestampMs) / 1000);
    if (dtSec > 20) {
      this.reset(
        lat,
        lng,
        clampedAcc,
        timestampMs,
        hasChipSpeed ? (chipSpeedMps as number) : 0,
        hasChipHeading ? (chipHeadingDeg as number) : null
      );
      const vel = this.getEstimatedVelocity();
      return {
        lat,
        lng,
        gain: 1,
        speedMps: vel.speedMps,
        headingDeg: vel.headingDeg,
        estimatedAccuracyMeters: clampedAcc,
        mahalanobisSq: 0,
      };
    }

    // 1. EKF PREDICTION STEP (Damped Constant Velocity Kinematics in local ENU meters)
    if (dtSec > 0) {
      const damping = Math.exp(-dtSec / 6.5);
      const F: number[][] = [
        [1, 0, dtSec, 0],
        [0, 1, 0, dtSec],
        [0, 0, damping, 0],
        [0, 0, 0, damping],
      ];

      const [pe, pn, ve, vn] = this.x;
      this.x = [pe + ve * dtSec, pn + vn * dtSec, ve * damping, vn * damping];

      const curSpeed = Math.hypot(ve, vn);
      const refSpeed = hasChipSpeed ? Math.max(curSpeed, chipSpeedMps as number) : curSpeed;
      const isLikelyStationary = hasChipSpeed && (chipSpeedMps as number) < 0.35 && curSpeed < 0.5;
      const qAccel = isLikelyStationary
        ? 0.55
        : Math.max(1.0, Math.min(4.2, this.baseAccelSigma * 0.65 + refSpeed * 0.35));
      const q2 = qAccel * qAccel;
      const dt2 = dtSec * dtSec;
      const dt3 = dt2 * dtSec;
      const dt4 = dt2 * dt2;
      const qPosPos = 0.25 * q2 * dt4 + 0.04 * dtSec;
      const qPosVel = 0.5 * q2 * dt3;
      const qVelVel = q2 * dt2 + 0.02 * dtSec;

      // FP = F * P
      const FP: number[][] = [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ];
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          FP[i][j] =
            F[i][0] * this.P[0][j] +
            F[i][1] * this.P[1][j] +
            F[i][2] * this.P[2][j] +
            F[i][3] * this.P[3][j];
        }
      }

      const nextP: number[][] = [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ];
      for (let i = 0; i < 4; i++) {
        for (let j = i; j < 4; j++) {
          const val =
            FP[i][0] * F[j][0] +
            FP[i][1] * F[j][1] +
            FP[i][2] * F[j][2] +
            FP[i][3] * F[j][3];
          nextP[i][j] = val;
          nextP[j][i] = val;
        }
      }

      nextP[0][0] += qPosPos;
      nextP[1][1] += qPosPos;
      nextP[0][2] += qPosVel;
      nextP[2][0] += qPosVel;
      nextP[1][3] += qPosVel;
      nextP[3][1] += qPosVel;
      nextP[2][2] += qVelVel;
      nextP[3][3] += qVelVel;

      this.P = nextP;
      this.timestampMs = timestampMs;
    }

    // 2. POSITION MEASUREMENT UPDATE (ENU East/North meters + Mahalanobis outlier gating)
    const zx = (lng - this.originLng) * this.metersPerDegLng;
    const zy = (lat - this.originLat) * this.metersPerDegLat;
    const yx = zx - this.x[0];
    const yy = zy - this.x[1];
    const rawDistMeters = Math.hypot(yx, yy);

    const baseR = clampedAcc * clampedAcc;
    const s00 = this.P[0][0] + baseR;
    const s01 = this.P[0][1];
    const s11 = this.P[1][1] + baseR;
    const det = Math.max(1e-6, s00 * s11 - s01 * s01);
    const mahalanobisSq =
      (s11 * yx * yx - 2 * s01 * yx * yy + s00 * yy * yy) / det;

    // 2-DOF Chi-square gating: > 9.21 (99%) indicates probable multipath bounce
    const outlierScale =
      mahalanobisSq > 9.21 && rawDistMeters > 12
        ? Math.min(25, Math.pow(mahalanobisSq / 9.21, 1.5))
        : 1.0;
    const rPos = baseR * outlierScale;

    const gainX = this.scalarJosephUpdate([1, 0, 0, 0], zx - this.x[0], rPos);
    const gainY = this.scalarJosephUpdate([0, 1, 0, 0], zy - this.x[1], rPos);
    const avgPosGain = 0.5 * (gainX + gainY);

    // 3. NONLINEAR GNSS DOPPLER SPEED & COURSE JACOBIAN UPDATES
    if (hasChipSpeed) {
      const measSpeed = chipSpeedMps as number;
      if (measSpeed < 0.35) {
        // Zero-Velocity Update (ZUPT): lock velocity toward 0 to prevent stationary drift
        const rZupt = 0.14 * 0.14;
        this.scalarJosephUpdate([0, 0, 1, 0], 0 - this.x[2], rZupt);
        this.scalarJosephUpdate([0, 0, 0, 1], 0 - this.x[3], rZupt);
      } else {
        // Seed velocity direction before Jacobian linearization if speed estimate is near zero
        let predSpeed = Math.hypot(this.x[2], this.x[3]);
        if (predSpeed < 0.25) {
          if (hasChipHeading) {
            const rad = ((chipHeadingDeg as number) * Math.PI) / 180;
            this.x[2] = Math.max(0.3, measSpeed * 0.5) * Math.sin(rad);
            this.x[3] = Math.max(0.3, measSpeed * 0.5) * Math.cos(rad);
          } else if (rawDistMeters > 0.4) {
            this.x[2] = (yx / rawDistMeters) * Math.max(0.3, measSpeed * 0.5);
            this.x[3] = (yy / rawDistMeters) * Math.max(0.3, measSpeed * 0.5);
          }
          predSpeed = Math.hypot(this.x[2], this.x[3]);
        }

        if (predSpeed >= 0.25) {
          // Nonlinear h_speed(x) = sqrt(ve^2 + vn^2) -> H_speed = [0, 0, ve/s, vn/s]
          const rSpeed = Math.pow(Math.max(0.45, Math.min(2.0, 0.45 + 0.035 * clampedAcc)), 2);
          this.scalarJosephUpdate(
            [0, 0, this.x[2] / predSpeed, this.x[3] / predSpeed],
            measSpeed - predSpeed,
            rSpeed
          );
        }

        // Nonlinear heading/course update: h_course(x) = atan2(ve, vn) -> H_course = [0, 0, vn/s^2, -ve/s^2]
        if (hasChipHeading && measSpeed >= 0.85) {
          const sNow = Math.hypot(this.x[2], this.x[3]);
          if (sNow >= 0.7) {
            const s2 = sNow * sNow;
            const measRad = ((chipHeadingDeg as number) * Math.PI) / 180;
            const predRad = Math.atan2(this.x[2], this.x[3]);
            const angleDiff = Math.atan2(Math.sin(measRad - predRad), Math.cos(measRad - predRad));
            const rHeading = 0.26 * 0.26; // ~15 deg standard deviation
            this.scalarJosephUpdate(
              [0, 0, this.x[3] / s2, -this.x[2] / s2],
              angleDiff,
              rHeading
            );
          }
        }
      }
    }

    const outLat = this.originLat + this.x[1] / this.metersPerDegLat;
    const outLng = this.originLng + this.x[0] / this.metersPerDegLng;
    this.reCenterOriginIfFar();
    const vel = this.getEstimatedVelocity();

    return {
      lat: outLat,
      lng: outLng,
      gain: avgPosGain,
      speedMps: vel.speedMps,
      headingDeg: vel.headingDeg,
      estimatedAccuracyMeters: this.getCurrentAccuracyMeters(),
      mahalanobisSq,
    };
  }
}

/**
 * Backwards-compatible alias for ExtendedGpsKalmanFilter.
 */
export class GpsKalmanFilter extends ExtendedGpsKalmanFilter {}

export interface PaceSegment {
  meters: number;
  dtSec: number;
  timestampMs: number;
  chipSpeedMps: number | null;
  accuracyMeters: number;
}

/**
 * Velocity-Space Rolling Pace Estimator.
 *
 * Key accuracy advantages over naive pace averaging:
 * 1. Computes & smooths in velocity space (m/s) rather than pace space (min/km),
 *    eliminating harmonic-mean slow bias during speed oscillations.
 * 2. Uses a 12-second recency-weighted window with median outlier trimming to
 *    suppress single-fix GPS multipath spikes.
 * 3. Fuses GNSS hardware Doppler speed (coords.speed) with geometric window speed
 *    using accuracy-adaptive weights.
 * 4. Applies sampling-rate-independent adaptive EMA (1 - exp(-dt/tau)) so pace
 *    responds smoothly within ~2–3s of real surges/slowdowns.
 */
export class RollingPaceEstimator {
  private segments: PaceSegment[] = [];
  private smoothedSpeedMps = 0;
  private readonly windowMs = 12000;

  public reset(): void {
    this.segments = [];
    this.smoothedSpeedMps = 0;
  }

  public seedFromPace(paceMinPerKm: number): void {
    if (paceMinPerKm > 0 && isFinite(paceMinPerKm)) {
      this.smoothedSpeedMps = 1000 / (paceMinPerKm * 60);
    } else {
      this.smoothedSpeedMps = 0;
    }
  }

  public addSegment(segment: PaceSegment, maxSpeedMps = 11.2): number {
    const now = segment.timestampMs;
    const chipMaxMps = Math.max(13.0, maxSpeedMps * 1.15);

    // Reset rolling buffer after long pause/background gap (> 9s)
    if (segment.dtSec > 9) {
      this.segments = [];
      if (segment.chipSpeedMps !== null && segment.chipSpeedMps >= 0.45 && segment.chipSpeedMps <= chipMaxMps) {
        this.segments.push({
          meters: segment.chipSpeedMps * 1.5,
          dtSec: 1.5,
          timestampMs: now,
          chipSpeedMps: segment.chipSpeedMps,
          accuracyMeters: segment.accuracyMeters,
        });
      }
    } else if (segment.dtSec > 0 && segment.meters >= 0) {
      this.segments.push(segment);
    }

    this.segments = this.segments.filter((s) => now - s.timestampMs <= this.windowMs);

    const totalMeters = this.segments.reduce((sum, s) => sum + s.meters, 0);
    const totalSecs = this.segments.reduce((sum, s) => sum + s.dtSec, 0);

    const hasValidChip =
      segment.chipSpeedMps !== null &&
      isFinite(segment.chipSpeedMps) &&
      segment.chipSpeedMps >= 0.45 &&
      segment.chipSpeedMps <= chipMaxMps;

    let geometricSpeedMps = 0;

    if (totalMeters >= 1.5 && totalSecs > 0) {
      // Compute per-segment speeds for robust median outlier clipping
      const segSpeeds = this.segments
        .filter((s) => s.dtSec >= 0.25 && s.meters > 0)
        .map((s) => s.meters / s.dtSec)
        .sort((a, b) => a - b);

      const medianSpeed =
        segSpeeds.length > 0 ? segSpeeds[Math.floor(segSpeeds.length / 2)] : totalMeters / totalSecs;

      // Recency- and accuracy-weighted average in velocity space (m/s)
      let weightedSpeedSum = 0;
      let weightTotal = 0;

      for (const s of this.segments) {
        if (s.dtSec <= 0) continue;
        let segSpeed = s.meters / s.dtSec;

        // Suppress isolated GPS bounce outliers when we have >= 4 segments
        if (segSpeeds.length >= 4 && medianSpeed > 0.4) {
          const minAllowed = medianSpeed * 0.45;
          const maxAllowed = medianSpeed * 1.75;
          if (!hasValidChip) {
            segSpeed = Math.max(minAllowed, Math.min(maxAllowed, segSpeed));
          }
        }

        const ageSec = Math.max(0, (now - s.timestampMs) / 1000);
        // Exponential recency decay (half-life ~5.5s)
        const recencyWeight = Math.exp(-ageSec / 5.5);
        // Better GPS accuracy gets higher weight
        const accWeight = 1 / Math.max(4, Math.min(s.accuracyMeters, 30));
        const w = recencyWeight * accWeight * Math.max(0.4, Math.min(s.dtSec, 4.0));

        weightedSpeedSum += segSpeed * w;
        weightTotal += w;
      }

      geometricSpeedMps = weightTotal > 0 ? weightedSpeedSum / weightTotal : totalMeters / totalSecs;
    }

    // Fuse hardware GNSS Doppler velocity with trimmed geometric velocity (in m/s)
    let fusedSpeedMps = 0;
    if (hasValidChip && geometricSpeedMps > 0.35) {
      const chipMps = segment.chipSpeedMps as number;
      // Trust Doppler more when GPS accuracy is high; blend evenly when accuracy degrades
      const dopplerWeight =
        segment.accuracyMeters <= 10 ? 0.7 : segment.accuracyMeters <= 18 ? 0.6 : 0.48;
      fusedSpeedMps = chipMps * dopplerWeight + geometricSpeedMps * (1 - dopplerWeight);
    } else if (hasValidChip) {
      fusedSpeedMps = segment.chipSpeedMps as number;
    } else if (geometricSpeedMps > 0.35) {
      fusedSpeedMps = geometricSpeedMps;
    }

    // Plausible activity speed range: 0.55 m/s up to activity-aware maxSpeedMps
    if (fusedSpeedMps >= 0.55 && fusedSpeedMps <= maxSpeedMps) {
      if (this.smoothedSpeedMps <= 0) {
        this.smoothedSpeedMps = fusedSpeedMps;
      } else {
        const speedDelta = Math.abs(fusedSpeedMps - this.smoothedSpeedMps);
        // Faster time constant when genuinely accelerating/decelerating (> 0.65 m/s change)
        const tauSec = speedDelta > 0.65 ? 1.85 : 3.2;
        const dt = Math.max(0.3, Math.min(segment.dtSec, 5.0));
        const alpha = Math.max(0.14, Math.min(0.72, 1 - Math.exp(-dt / tauSec)));
        this.smoothedSpeedMps = this.smoothedSpeedMps * (1 - alpha) + fusedSpeedMps * alpha;
      }
    }

    if (this.smoothedSpeedMps <= 0.45) return 0;
    const paceMinPerKm = 1000 / (this.smoothedSpeedMps * 60);
    const minValidPace = Math.min(1.45, 1000 / (maxSpeedMps * 60) * 0.9);
    if (paceMinPerKm < minValidPace || paceMinPerKm > 30.0) return 0;
    return paceMinPerKm;
  }

  public getCurrentSpeedMps(): number {
    return this.smoothedSpeedMps;
  }
}

/**
 * Computes accurate Average Pace (min/km) using exact floating-point moving seconds
 * and verified distance, guarded against early-session warmup noise.
 */
export function calculateAccurateAveragePace(
  distanceKm: number,
  exactMovingSeconds: number,
  minDistanceKm = 0.025,
  minSeconds = 5,
  minPaceMinPerKm = 1.1
): number {
  if (!isFinite(distanceKm) || !isFinite(exactMovingSeconds)) return 0;
  if (distanceKm < minDistanceKm || exactMovingSeconds < minSeconds) return 0;

  const paceMinPerKm = exactMovingSeconds / 60 / distanceKm;
  if (!isFinite(paceMinPerKm) || paceMinPerKm < minPaceMinPerKm || paceMinPerKm > 35.0) {
    return 0;
  }
  return paceMinPerKm;
}

export interface VehicleObservation {
  lat: number;
  lng: number;
  timestampMs: number;
  deltaMeters: number;
  dtSec: number;
  deltaSpeedKmh: number;
  chipSpeedKmh: number | null;
  accuracyMeters: number;
  recentCadenceSpm: number;
  hasActiveMotionSensor: boolean;
  motionImpactStdDev: number;
}

export interface VehicleDetectionResult {
  isGlitchTeleport: boolean;
  isVehicleConfirmed: boolean;
  shouldAutoClearWarning: boolean;
  verifiedSpeedKmh: number;
  windowAvgSpeedKmh: number;
  sustainedCount: number;
  sustainedDistanceMeters: number;
  sustainedDurationSec: number;
  straightnessRatio: number;
  detectionTier:
    | 'none'
    | 'high_speed_vehicle'
    | 'motorized_scooter_fast_bike'
    | 'sustained_cycling'
    | 'smooth_low_speed_vehicle';
}

/**
 * Multi-Signal Sensor-Fusion Vehicle Movement Detector.
 *
 * Fixes the classic flaws in GPS-only vehicle detectors:
 * 1. Runs BEFORE human-speed caps so 45–160 km/h cars are never dropped as "GPS glitches".
 * 2. Distinguishes single-point GPS teleport warps from genuine sustained vehicle velocity.
 * 3. Uses trajectory straightness (net displacement / path length) to reject urban-canyon
 *    GPS multipath ping-pong jitter.
 * 4. Fuses hardware GNSS Doppler speed + geometric speed + live DeviceMotion footstrike
 *    cadence (when available) to catch smooth slow cars/buses/e-scooters (16.5–30 km/h)
 *    without false-triggering on fast runners or track sprinters.
 * 5. Applies recovery hysteresis (3 consecutive on-foot fixes over >= 3s) so warnings
 *    never flicker when a vehicle slows briefly for a turn.
 */
export class VehicleMovementDetector {
  private streakSamples: Array<{
    lat: number;
    lng: number;
    timestampMs: number;
    deltaMeters: number;
    dtSec: number;
    speedKmh: number;
    cadenceSpm: number;
  }> = [];
  private activeVehicleFlag = false;
  private onFootRecoveryFixes = 0;
  private onFootRecoveryStartMs: number | null = null;

  public reset(): void {
    this.streakSamples = [];
    this.activeVehicleFlag = false;
    this.onFootRecoveryFixes = 0;
    this.onFootRecoveryStartMs = null;
  }

  public isVehicleActive(): boolean {
    return this.activeVehicleFlag;
  }

  public evaluate(obs: VehicleObservation): VehicleDetectionResult {
    const {
      lat,
      lng,
      timestampMs,
      deltaMeters,
      dtSec,
      deltaSpeedKmh,
      chipSpeedKmh,
      accuracyMeters,
      recentCadenceSpm,
      hasActiveMotionSensor,
      motionImpactStdDev,
    } = obs;

    // 1. Reject ONLY truly impossible single-point GPS teleport warps
    const hasChip = chipSpeedKmh !== null && isFinite(chipSpeedKmh) && chipSpeedKmh >= 0;
    const chipProvesSlow = hasChip && (chipSpeedKmh as number) < 14.0;
    const isImpossibleTeleport =
      deltaSpeedKmh > 220 ||
      (deltaMeters > 300 && dtSec < 2.5) ||
      (deltaSpeedKmh > 68 && deltaMeters > 45 && chipProvesSlow);

    if (isImpossibleTeleport) {
      return {
        isGlitchTeleport: true,
        isVehicleConfirmed: this.activeVehicleFlag,
        shouldAutoClearWarning: false,
        verifiedSpeedKmh: 0,
        windowAvgSpeedKmh: 0,
        sustainedCount: this.streakSamples.length,
        sustainedDistanceMeters: 0,
        sustainedDurationSec: 0,
        straightnessRatio: 0,
        detectionTier: 'none',
      };
    }

    // 2. Compute verified fused speed (km/h)
    let verifiedSpeedKmh = 0;
    if (hasChip && (chipSpeedKmh as number) > 0.5) {
      const chip = chipSpeedKmh as number;
      if (deltaSpeedKmh > chip * 1.65 + 9) {
        // Geometric jump far exceeds Doppler — multipath spike, trust Doppler
        verifiedSpeedKmh = chip;
      } else if (deltaMeters < 3.5 && chip > 20 && dtSec >= 1.2) {
        // Stale Doppler reading while phone hasn't moved
        verifiedSpeedKmh = deltaSpeedKmh;
      } else if (deltaSpeedKmh > 0) {
        verifiedSpeedKmh = chip * 0.65 + deltaSpeedKmh * 0.35;
      } else {
        verifiedSpeedKmh = chip;
      }
    } else {
      verifiedSpeedKmh = dtSec >= 0.65 ? deltaSpeedKmh : 0;
    }

    // Poor GPS accuracy (> 28m) should not initiate a new vehicle alert
    if (accuracyMeters > 28 && !this.activeVehicleFlag) {
      return {
        isGlitchTeleport: false,
        isVehicleConfirmed: false,
        shouldAutoClearWarning: false,
        verifiedSpeedKmh,
        windowAvgSpeedKmh: verifiedSpeedKmh,
        sustainedCount: 0,
        sustainedDistanceMeters: 0,
        sustainedDurationSec: 0,
        straightnessRatio: 1,
        detectionTier: 'none',
      };
    }

    // 3. Determine whether this sample belongs to a potential vehicle streak
    const isLowSpeedSmoothCandidate =
      hasActiveMotionSensor &&
      verifiedSpeedKmh >= 16.5 &&
      recentCadenceSpm < 40 &&
      motionImpactStdDev < 1.35;

    const isPotentialVehicleSpeed = verifiedSpeedKmh >= 24.5 || isLowSpeedSmoothCandidate;

    if (isPotentialVehicleSpeed) {
      this.onFootRecoveryFixes = 0;
      this.onFootRecoveryStartMs = null;

      this.streakSamples.push({
        lat,
        lng,
        timestampMs,
        deltaMeters,
        dtSec,
        speedKmh: verifiedSpeedKmh,
        cadenceSpm: recentCadenceSpm,
      });

      // Keep recent 16s of sustained streak
      this.streakSamples = this.streakSamples.filter((s) => timestampMs - s.timestampMs <= 16000);

      const sustainedCount = this.streakSamples.length;
      const firstSample = this.streakSamples[0];
      const sustainedDurationSec =
        sustainedCount >= 2 ? (timestampMs - firstSample.timestampMs) / 1000 : dtSec;
      const sustainedDistanceMeters = this.streakSamples.reduce((sum, s) => sum + s.deltaMeters, 0);
      const totalStreakDt = this.streakSamples.reduce((sum, s) => sum + s.dtSec, 0);
      const windowAvgSpeedKmh =
        totalStreakDt > 0 ? (sustainedDistanceMeters / 1000) / (totalStreakDt / 3600) : verifiedSpeedKmh;

      // Trajectory straightness: separates smooth road travel from GPS zig-zag bounce
      const netDisplacementMeters =
        sustainedCount >= 2
          ? haversineMeters({ lat: firstSample.lat, lng: firstSample.lng }, { lat, lng })
          : deltaMeters;
      const straightnessRatio =
        sustainedDistanceMeters > 1
          ? Math.min(1, netDisplacementMeters / sustainedDistanceMeters)
          : 1;

      const avgStreakCadence =
        this.streakSamples.reduce((sum, s) => sum + s.cadenceSpm, 0) / Math.max(1, sustainedCount);
      const hasStrongRunningGait = hasActiveMotionSensor && avgStreakCadence >= 145;
      const hasNoRunningGait = hasActiveMotionSensor && avgStreakCadence < 40;

      let detectionTier: VehicleDetectionResult['detectionTier'] = 'none';

      // Tier 1: Car / Motorcycle / Fast Motor Vehicle (>= 45 km/h)
      if (
        verifiedSpeedKmh >= 45.0 &&
        sustainedCount >= 2 &&
        sustainedDistanceMeters >= 30 &&
        straightnessRatio >= 0.55
      ) {
        detectionTier = 'high_speed_vehicle';
      }
      // Tier 2: Scooter / Moped / Fast E-Bike / City Car (30.5 - 45 km/h)
      else if (
        verifiedSpeedKmh >= 30.5 &&
        windowAvgSpeedKmh >= 29.0 &&
        sustainedCount >= 3 &&
        sustainedDurationSec >= 3.0 &&
        sustainedDistanceMeters >= 38 &&
        straightnessRatio >= 0.58
      ) {
        detectionTier = 'motorized_scooter_fast_bike';
      }
      // Tier 3: Sustained Cycling / E-Scooter (24.5 - 30.5 km/h)
      else if (
        windowAvgSpeedKmh >= (hasStrongRunningGait ? 28.5 : 24.5) &&
        sustainedCount >= (hasNoRunningGait ? 3 : 5) &&
        sustainedDurationSec >= (hasNoRunningGait ? 4.5 : 6.5) &&
        sustainedDistanceMeters >= (hasNoRunningGait ? 38 : 50) &&
        straightnessRatio >= 0.62
      ) {
        detectionTier = 'sustained_cycling';
      }
      // Tier 4: Sensor-Fused Smooth Low-Speed Vehicle (bus / slow traffic / smooth bike 16.5 - 24.5 km/h)
      else if (
        hasActiveMotionSensor &&
        hasNoRunningGait &&
        motionImpactStdDev < 1.35 &&
        windowAvgSpeedKmh >= 16.5 &&
        sustainedCount >= 5 &&
        sustainedDurationSec >= 8.0 &&
        sustainedDistanceMeters >= 55 &&
        straightnessRatio >= 0.72
      ) {
        detectionTier = 'smooth_low_speed_vehicle';
      }

      if (detectionTier !== 'none') {
        this.activeVehicleFlag = true;
      }

      return {
        isGlitchTeleport: false,
        isVehicleConfirmed: this.activeVehicleFlag,
        shouldAutoClearWarning: false,
        verifiedSpeedKmh,
        windowAvgSpeedKmh,
        sustainedCount,
        sustainedDistanceMeters,
        sustainedDurationSec,
        straightnessRatio,
        detectionTier,
      };
    }

    // 4. Below vehicle threshold: handle clean on-foot recovery with hysteresis
    let shouldAutoClearWarning = false;
    if (verifiedSpeedKmh <= 22.0) {
      this.streakSamples = [];
      if (this.activeVehicleFlag) {
        this.onFootRecoveryFixes += 1;
        if (this.onFootRecoveryStartMs === null) {
          this.onFootRecoveryStartMs = timestampMs;
        }
        const recoveryElapsedSec = (timestampMs - this.onFootRecoveryStartMs) / 1000;
        if (this.onFootRecoveryFixes >= 3 && recoveryElapsedSec >= 3.0) {
          this.activeVehicleFlag = false;
          this.onFootRecoveryFixes = 0;
          this.onFootRecoveryStartMs = null;
          shouldAutoClearWarning = true;
        }
      }
    }

    return {
      isGlitchTeleport: false,
      isVehicleConfirmed: this.activeVehicleFlag,
      shouldAutoClearWarning,
      verifiedSpeedKmh,
      windowAvgSpeedKmh: verifiedSpeedKmh,
      sustainedCount: this.streakSamples.length,
      sustainedDistanceMeters: 0,
      sustainedDurationSec: 0,
      straightnessRatio: 1,
      detectionTier: 'none',
    };
  }
}
