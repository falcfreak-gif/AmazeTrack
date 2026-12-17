// Authoritative physiological human running limits and World Records across distances
// Grounded in official World Athletics records and human biomechanics.

export interface WorldRecord {
  event: string;
  distanceKm: number;
  timeSeconds: number;
  timeFormatted: string;
  paceMinPerKm: number;
  speedKmh: number;
  athlete: string;
  year: number;
  // Absolute physiological ceiling (slightly below WR to allow theoretical peak sprint)
  hardLimitPaceMinPerKm: number;
  hardLimitSpeedKmh: number;
}

export const OFFICIAL_WORLD_RECORDS: WorldRecord[] = [
  {
    event: '1,000m (1K)',
    distanceKm: 1.0,
    timeSeconds: 131.96, // 2:11.96
    timeFormatted: '2:11.96',
    paceMinPerKm: 2.199, // 2:12/km
    speedKmh: 27.28,
    athlete: 'Noah Ngeny',
    year: 1999,
    hardLimitPaceMinPerKm: 2.10, // ~2:06/km
    hardLimitSpeedKmh: 28.5
  },
  {
    event: '1 Mile (1.61K)',
    distanceKm: 1.609,
    timeSeconds: 223.13, // 3:43.13
    timeFormatted: '3:43.13',
    paceMinPerKm: 2.311, // 2:19/km
    speedKmh: 25.96,
    athlete: 'Hicham El Guerrouj',
    year: 1999,
    hardLimitPaceMinPerKm: 2.18,
    hardLimitSpeedKmh: 27.5
  },
  {
    event: '3,000m (3K)',
    distanceKm: 3.0,
    timeSeconds: 440.67, // 7:20.67
    timeFormatted: '7:20.67',
    paceMinPerKm: 2.448, // 2:27/km
    speedKmh: 24.51,
    athlete: 'Daniel Komen',
    year: 1996,
    hardLimitPaceMinPerKm: 2.22,
    hardLimitSpeedKmh: 27.0
  },
  {
    event: '5,000m (5K)',
    distanceKm: 5.0,
    timeSeconds: 755.36, // 12:35.36
    timeFormatted: '12:35.36',
    paceMinPerKm: 2.518, // 2:31/km
    speedKmh: 23.83,
    athlete: 'Joshua Cheptegei',
    year: 2020,
    hardLimitPaceMinPerKm: 2.30,
    hardLimitSpeedKmh: 26.0
  },
  {
    event: '10,000m (10K)',
    distanceKm: 10.0,
    timeSeconds: 1571.0, // 26:11.00
    timeFormatted: '26:11.00',
    paceMinPerKm: 2.618, // 2:37/km
    speedKmh: 22.92,
    athlete: 'Joshua Cheptegei',
    year: 2020,
    hardLimitPaceMinPerKm: 2.38,
    hardLimitSpeedKmh: 25.2
  },
  {
    event: '15K Road',
    distanceKm: 15.0,
    timeSeconds: 2465.0, // 41:05
    timeFormatted: '41:05',
    paceMinPerKm: 2.739, // 2:44/km
    speedKmh: 21.91,
    athlete: 'Joshua Cheptegei',
    year: 2018,
    hardLimitPaceMinPerKm: 2.42,
    hardLimitSpeedKmh: 24.8
  },
  {
    event: 'Half Marathon (21.1K)',
    distanceKm: 21.0975,
    timeSeconds: 3450.0, // 57:30
    timeFormatted: '57:30',
    paceMinPerKm: 2.725, // 2:43/km
    speedKmh: 22.02,
    athlete: 'Yomif Kejelcha',
    year: 2024,
    hardLimitPaceMinPerKm: 2.45,
    hardLimitSpeedKmh: 24.5
  },
  {
    event: 'Marathon (42.2K)',
    distanceKm: 42.195,
    timeSeconds: 7235.0, // 2:00:35
    timeFormatted: '2:00:35',
    paceMinPerKm: 2.858, // 2:51/km
    speedKmh: 20.99,
    athlete: 'Kelvin Kiptum',
    year: 2023,
    hardLimitPaceMinPerKm: 2.50,
    hardLimitSpeedKmh: 24.0
  },
  {
    event: '100K Ultra',
    distanceKm: 100.0,
    timeSeconds: 21935.0, // 6:05:35
    timeFormatted: '6:05:35',
    paceMinPerKm: 3.656, // 3:39/km
    speedKmh: 16.41,
    athlete: 'Aleksandr Sorokin',
    year: 2023,
    hardLimitPaceMinPerKm: 3.20,
    hardLimitSpeedKmh: 18.75
  }
];

/**
 * Returns the nearest world record reference for a given distance.
 */
export function getClosestWorldRecord(distanceKm: number): WorldRecord {
  if (distanceKm <= 1.2) return OFFICIAL_WORLD_RECORDS[0];
  if (distanceKm <= 2.2) return OFFICIAL_WORLD_RECORDS[1];
  if (distanceKm <= 4.0) return OFFICIAL_WORLD_RECORDS[2];
  if (distanceKm <= 7.5) return OFFICIAL_WORLD_RECORDS[3];
  if (distanceKm <= 12.5) return OFFICIAL_WORLD_RECORDS[4];
  if (distanceKm <= 18.0) return OFFICIAL_WORLD_RECORDS[5];
  if (distanceKm <= 30.0) return OFFICIAL_WORLD_RECORDS[6];
  if (distanceKm <= 60.0) return OFFICIAL_WORLD_RECORDS[7];
  return OFFICIAL_WORLD_RECORDS[8];
}

/**
 * Calculates the absolute minimum possible human average pace (min/km)
 * for any given distance, accounting for biological human limitations.
 */
export function getHumanMinimumPace(distanceKm: number): number {
  if (distanceKm <= 0.4) {
    // 400m sprint max burst ~ 33 km/h -> 1.82 min/km
    return 1.80;
  }
  if (distanceKm <= 1.0) {
    // 1K limit ~ 2:10/km
    return 2.10;
  }
  if (distanceKm <= 3.0) {
    // 3K limit ~ 2:20/km
    return 2.20;
  }
  if (distanceKm <= 5.0) {
    // 5K limit ~ 2:28/km
    return 2.28;
  }
  if (distanceKm <= 10.0) {
    // 10K limit ~ 2:35/km
    return 2.35;
  }
  if (distanceKm <= 21.1) {
    // Half Marathon limit ~ 2:42/km
    return 2.42;
  }
  if (distanceKm <= 42.2) {
    // Marathon limit ~ 2:48/km
    return 2.48;
  }
  // Ultra marathon
  return 3.10;
}

export interface HumanLimitCheckResult {
  isViolation: boolean;
  type?: 'bike_vehicle_speed' | 'superhuman_avg_pace' | 'impossible_target';
  currentSpeedKmh: number;
  currentPaceMinPerKm: number;
  limitPaceMinPerKm: number;
  limitSpeedKmh: number;
  title: string;
  message: string;
  recommendation: string;
}

export interface CheckHumanLimitsParams {
  distanceKm: number;
  instantSpeedKmh: number;
  avgPaceMinPerKm: number;
  instantPaceMinPerKm: number;
  sustainedCount?: number;
  sustainedDistanceMeters?: number;
  sustainedDurationSec?: number;
  gpsAccuracy?: number | null;
  windowAvgSpeedKmh?: number;
  straightnessRatio?: number;
  detectionTier?:
    | 'none'
    | 'high_speed_vehicle'
    | 'motorized_scooter_fast_bike'
    | 'sustained_cycling'
    | 'smooth_low_speed_vehicle';
}

/**
 * Validates whether the current speed or average pace violates human physical limits.
 * Accurately differentiates running on foot from bike/vehicle transport by combining
 * sustained velocity, trajectory straightness, and accelerometer gait telemetry.
 */
export function checkRunningHumanLimits({
  distanceKm,
  instantSpeedKmh,
  avgPaceMinPerKm,
  instantPaceMinPerKm,
  sustainedCount = 0,
  sustainedDistanceMeters = 0,
  sustainedDurationSec = 0,
  gpsAccuracy = null,
  windowAvgSpeedKmh,
  straightnessRatio = 1,
  detectionTier = 'none'
}: CheckHumanLimitsParams): HumanLimitCheckResult | null {
  // If GPS accuracy is very low (> 28m uncertainty), coordinate jumps must NOT trigger false vehicle alerts
  if (gpsAccuracy !== null && gpsAccuracy > 28) {
    return null;
  }

  const minPace = getHumanMinimumPace(distanceKm);
  const maxAllowedSpeed = 60 / minPace;
  const effectiveSpeedKmh =
    typeof windowAvgSpeedKmh === 'number' && windowAvgSpeedKmh > 0
      ? Math.max(windowAvgSpeedKmh, instantSpeedKmh * 0.9)
      : instantSpeedKmh;
  const effectivePace =
    instantPaceMinPerKm > 0
      ? instantPaceMinPerKm
      : effectiveSpeedKmh > 0
      ? 60 / effectiveSpeedKmh
      : 0;

  // 1. Sensor-fused 4-tier Vehicle / Motorcycle / Scooter / Bicycle detection
  if (detectionTier !== 'none') {
    const formattedSpeed = effectiveSpeedKmh.toFixed(1);
    const paceFormatted = formatPaceString(effectivePace);

    const tierDetails: Record<
      Exclude<typeof detectionTier, 'none'>,
      { title: string; label: string }
    > = {
      high_speed_vehicle: {
        title: 'Motor Vehicle Speed Detected',
        label: 'a car, motorcycle, or motorized vehicle',
      },
      motorized_scooter_fast_bike: {
        title: 'Vehicle / Motorized Movement Detected',
        label: 'a motorized vehicle, scooter, moped, or fast bicycle',
      },
      sustained_cycling: {
        title: 'Cycling / E-Scooter Movement Detected',
        label: 'a bicycle, e-scooter, or wheeled transport',
      },
      smooth_low_speed_vehicle: {
        title: 'Smooth Vehicle / Wheeled Transport Detected',
        label: 'smooth rolling vehicle transport (no running footstrike cadence detected)',
      },
    };

    const meta = tierDetails[detectionTier];
    return {
      isViolation: true,
      type: 'bike_vehicle_speed',
      currentSpeedKmh: effectiveSpeedKmh,
      currentPaceMinPerKm: effectivePace,
      limitPaceMinPerKm: minPace,
      limitSpeedKmh: maxAllowedSpeed,
      title: meta.title,
      message: `Sustained velocity of ${formattedSpeed} km/h (${paceFormatted}/km) detected over ${Math.round(sustainedDistanceMeters)}m in ${Math.max(1, Math.round(sustainedDurationSec))}s. Movement profile matches ${meta.label}. Distance & pace tracking paused until on-foot running resumes.`,
      recommendation: 'Running sessions must be performed on foot. Slow down to a natural running pace to resume distance recording.'
    };
  }

  // Fallback speed-only vehicle threshold (for callers not passing detectionTier)
  const isVehicleSpeedThreshold =
    effectiveSpeedKmh >= 30.5 || (instantPaceMinPerKm > 0 && instantPaceMinPerKm < 1.95);

  if (isVehicleSpeedThreshold && straightnessRatio >= 0.55) {
    const isExtremeSpeed = effectiveSpeedKmh >= 45.0 && sustainedCount >= 2 && sustainedDistanceMeters >= 30;
    const isSustainedVehicle =
      effectiveSpeedKmh >= 30.5 &&
      sustainedCount >= 3 &&
      sustainedDurationSec >= 3.0 &&
      sustainedDistanceMeters >= 38;

    if (isExtremeSpeed || isSustainedVehicle) {
      const formattedSpeed = effectiveSpeedKmh.toFixed(1);
      const paceFormatted = formatPaceString(effectivePace);
      return {
        isViolation: true,
        type: 'bike_vehicle_speed',
        currentSpeedKmh: effectiveSpeedKmh,
        currentPaceMinPerKm: effectivePace,
        limitPaceMinPerKm: minPace,
        limitSpeedKmh: maxAllowedSpeed,
        title: 'Vehicle / Motorized Movement Detected',
        message: `Sustained velocity of ${formattedSpeed} km/h (${paceFormatted}/km) detected over ${Math.round(sustainedDistanceMeters)}m. This exceeds natural human running capabilities and indicates vehicle, motorcycle, scooter, or bicycle movement.`,
        recommendation: 'Running sessions must be performed on foot. Slow down to a human running pace.'
      };
    }
  }

  // 2. Check for superhuman average pace sustained over distance
  // Enforced only after at least 800m (0.8km) to allow GPS stabilization and start-line strides
  if (distanceKm >= 0.8 && avgPaceMinPerKm > 0 && avgPaceMinPerKm < minPace) {
    const closestWr = getClosestWorldRecord(distanceKm);
    const avgSpeed = (60 / avgPaceMinPerKm).toFixed(1);
    return {
      isViolation: true,
      type: 'superhuman_avg_pace',
      currentSpeedKmh: 60 / avgPaceMinPerKm,
      currentPaceMinPerKm: avgPaceMinPerKm,
      limitPaceMinPerKm: minPace,
      limitSpeedKmh: maxAllowedSpeed,
      title: 'Average Pace Exceeds Human Limits',
      message: `Average pace of ${formatPaceString(avgPaceMinPerKm)}/km (${avgSpeed} km/h) over ${distanceKm.toFixed(2)} km exceeds the official World Record (${closestWr.event}: ${closestWr.timeFormatted} by ${closestWr.athlete}).`,
      recommendation: 'Running sessions monitor biomechanical human limits. Sustained speeds above this threshold suggest vehicle assistance.'
    };
  }

  return null;
}

/**
 * Checks a planned target pace for biological plausibility.
 */
export function validateTargetPace(distanceKm: number, targetPaceMinPerKm: number): {
  isFeasible: boolean;
  tier: string;
  tierColor: string;
  warning?: string;
  recordComparison?: string;
} {
  const minPace = getHumanMinimumPace(distanceKm);
  const closestWr = getClosestWorldRecord(distanceKm);

  if (targetPaceMinPerKm < minPace) {
    return {
      isFeasible: false,
      tier: 'Superhuman / Vehicle',
      tierColor: 'text-rose-400',
      warning: `Impossible Human Pace: An average pace of ${formatPaceString(targetPaceMinPerKm)}/km over ${distanceKm} km is faster than the Olympic World Record (${closestWr.timeFormatted} by ${closestWr.athlete}). This requires a bicycle or vehicle.`,
      recordComparison: `World Record: ${formatPaceString(closestWr.paceMinPerKm)}/km (${closestWr.timeFormatted})`
    };
  }

  if (targetPaceMinPerKm < closestWr.paceMinPerKm + 0.3) {
    return {
      isFeasible: true,
      tier: 'Olympic / Elite World Class',
      tierColor: 'text-amber-300',
      recordComparison: `Near World Record: ${closestWr.athlete} ran ${closestWr.event} in ${closestWr.timeFormatted}`
    };
  }

  if (targetPaceMinPerKm < 4.0) {
    return {
      isFeasible: true,
      tier: 'Advanced / Competitive Athlete',
      tierColor: 'text-emerald-400',
      recordComparison: `Target speed: ${(60 / targetPaceMinPerKm).toFixed(1)} km/h`
    };
  }

  if (targetPaceMinPerKm < 5.25) {
    return {
      isFeasible: true,
      tier: 'Intermediate / Strong Runner',
      tierColor: 'text-sky-300',
      recordComparison: `Target speed: ${(60 / targetPaceMinPerKm).toFixed(1)} km/h`
    };
  }

  if (targetPaceMinPerKm < 6.5) {
    return {
      isFeasible: true,
      tier: 'Recreational / Steady Jog',
      tierColor: 'text-emerald-300',
      recordComparison: `Target speed: ${(60 / targetPaceMinPerKm).toFixed(1)} km/h`
    };
  }

  return {
    isFeasible: true,
    tier: 'Easy Jog / Aerobic Walk',
    tierColor: 'text-teal-300',
    recordComparison: `Target speed: ${(60 / targetPaceMinPerKm).toFixed(1)} km/h`
  };
}

export function formatPaceString(paceMinPerKm: number): string {
  if (!paceMinPerKm || paceMinPerKm <= 0 || !isFinite(paceMinPerKm) || paceMinPerKm > 45) return `--'--"`;
  const totalSeconds = Math.round(paceMinPerKm * 60);
  if (totalSeconds <= 0) return `--'--"`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}'${secs.toString().padStart(2, '0')}"`;
}

export function formatSecondsToHms(totalSecs: number): { hours: number; minutes: number; seconds: number; formatted: string } {
  const h = Math.floor(totalSecs / 3600);
  const m = Math.floor((totalSecs % 3600) / 60);
  const s = Math.floor(totalSecs % 60);

  const formatted = h > 0 
    ? `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
    : `${m}:${s.toString().padStart(2, '0')}`;

  return { hours: h, minutes: m, seconds: s, formatted };
}
