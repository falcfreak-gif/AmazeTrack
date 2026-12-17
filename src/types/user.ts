export type RunningLevel = 'beginner' | 'intermediate' | 'advanced' | 'elite';
export type Gender = 'male' | 'female' | 'non_binary' | 'prefer_not_to_say';
export type MeasurementUnit = 'metric' | 'imperial';

export interface RunningLevelInfo {
  id: RunningLevel;
  title: string;
  subtitle: string;
  badge: string;
  color: string;
  distanceRange: string;
  description: string;
  weeklyTargetSuggestion: number; // in km
}

export const RUNNING_LEVELS: Record<RunningLevel, RunningLevelInfo> = {
  beginner: {
    id: 'beginner',
    title: 'Beginner Runner',
    subtitle: 'Building base stamina',
    badge: '🟢 Level 1',
    color: 'emerald',
    distanceRange: '0 - 5 km per run',
    description: 'New to running or returning after a break. Focus on continuous pacing, breathing, and consistency.',
    weeklyTargetSuggestion: 10,
  },
  intermediate: {
    id: 'intermediate',
    title: 'Intermediate Athlete',
    subtitle: 'Regular weekly runner',
    badge: '🟡 Level 2',
    color: 'amber',
    distanceRange: '5 - 15 km per run',
    description: 'Runs 2–4 times a week with solid endurance. Ready to tackle 5K and 10K events comfortably.',
    weeklyTargetSuggestion: 25,
  },
  advanced: {
    id: 'advanced',
    title: 'Advanced Runner',
    subtitle: 'Competitive & half-marathons',
    badge: '🔴 Level 3',
    color: 'orange',
    distanceRange: '15 - 30 km per run',
    description: 'Experienced distance runner focused on cadence, interval training, half-marathons, and peak pacing.',
    weeklyTargetSuggestion: 45,
  },
  elite: {
    id: 'elite',
    title: 'Elite / Marathoner',
    subtitle: 'Marathons & Ultra distances',
    badge: '🟣 Level 4',
    color: 'purple',
    distanceRange: '30+ km per run',
    description: 'Marathon, ultra-marathon, and competitive club athlete with high-volume weekly mileage.',
    weeklyTargetSuggestion: 70,
  },
};

export interface AthletePerformanceLevel {
  level: number;
  badge: string;
  title: string;
  subtitle: string;
  color: string;
  currentTierStartKm: number;
  nextTierKm: number;
  kmNeededForNextLevel: number;
  progressPercent: number;
}

/**
 * Calculates user's running level automatically based on actual logged performance (total distance covered in km).
 * For example:
 * - 0 to 10 km covered = Level 1
 * - 10 to 20 km covered = Level 2
 * - 20 to 30 km covered = Level 3
 * - Each 10 km milestone promotes the athlete to the next performance level.
 */
export function calculateAthleteLevel(totalDistanceKm: number = 0): AthletePerformanceLevel {
  const dist = Math.max(0, Number(totalDistanceKm) || 0);
  const level = Math.floor(dist / 10) + 1;
  const currentTierStartKm = (level - 1) * 10;
  const nextTierKm = level * 10;
  const kmRemaining = Math.max(0, nextTierKm - dist);
  const progressInLevel = dist - currentTierStartKm;
  const progressPercent = Math.min(100, Math.max(0, (progressInLevel / 10) * 100));

  let badge = `⚡ Level ${level}`;
  let title = 'Base Runner';
  let subtitle = '0 – 10 km Base Stamina';
  let color = 'emerald';

  if (level === 1) {
    badge = '🟢 Level 1';
    title = 'Base Runner';
    subtitle = '0 – 10 km Base Stamina';
    color = 'emerald';
  } else if (level === 2) {
    badge = '🟡 Level 2';
    title = 'Pace Builder';
    subtitle = '10 – 20 km Consistency';
    color = 'amber';
  } else if (level === 3) {
    badge = '🟠 Level 3';
    title = 'Endurance Athlete';
    subtitle = '20 – 30 km Stamina';
    color = 'orange';
  } else if (level === 4) {
    badge = '🔴 Level 4';
    title = 'Distance Striker';
    subtitle = '30 – 40 km Milestone';
    color = 'red';
  } else if (level === 5) {
    badge = '🟣 Level 5';
    title = 'Road Champion';
    subtitle = '40 – 50 km Milestone';
    color = 'purple';
  } else if (level < 10) {
    badge = `⚡ Level ${level}`;
    title = `Elite Runner L${level}`;
    subtitle = `${currentTierStartKm} – ${nextTierKm} km Distance`;
    color = 'cyan';
  } else {
    badge = `👑 Level ${level}`;
    title = `Ultra Master L${level}`;
    subtitle = `${dist.toFixed(1)} km Total Mileage`;
    color = 'amber';
  }

  return {
    level,
    badge,
    title,
    subtitle,
    color,
    currentTierStartKm,
    nextTierKm,
    kmNeededForNextLevel: Number(kmRemaining.toFixed(1)),
    progressPercent: Number(progressPercent.toFixed(1)),
  };
}

export type FitnessExperience = 'beginner' | 'intermediate' | 'advanced';

export type WorkoutGoalCategory =
  | 'weight_loss'
  | 'weight_gain'
  | 'bodybuilding'
  | 'stamina_building'
  | 'strength_conditioning'
  | 'general_fitness';

export interface WorkoutGoalCategoryInfo {
  id: WorkoutGoalCategory;
  title: string;
  subtitle: string;
  recommendedWeeklyWorkouts: number;
  recommendedWeeklyKm: number;
}

export const WORKOUT_GOAL_CATEGORIES: WorkoutGoalCategoryInfo[] = [
  {
    id: 'weight_loss',
    title: 'Weight Loss',
    subtitle: 'Fat burn, cardio & calorie deficit',
    recommendedWeeklyWorkouts: 5,
    recommendedWeeklyKm: 25,
  },
  {
    id: 'weight_gain',
    title: 'Weight Gain',
    subtitle: 'Lean mass & surplus conditioning',
    recommendedWeeklyWorkouts: 4,
    recommendedWeeklyKm: 10,
  },
  {
    id: 'bodybuilding',
    title: 'Bodybuilding',
    subtitle: 'Hypertrophy, muscle split & volume',
    recommendedWeeklyWorkouts: 5,
    recommendedWeeklyKm: 10,
  },
  {
    id: 'stamina_building',
    title: 'Stamina Building',
    subtitle: 'Endurance, pace & aerobic capacity',
    recommendedWeeklyWorkouts: 4,
    recommendedWeeklyKm: 35,
  },
  {
    id: 'strength_conditioning',
    title: 'Strength & Power',
    subtitle: 'Compound lifts & athletic power',
    recommendedWeeklyWorkouts: 4,
    recommendedWeeklyKm: 15,
  },
  {
    id: 'general_fitness',
    title: 'General Fitness',
    subtitle: 'Balanced movement, mobility & health',
    recommendedWeeklyWorkouts: 3,
    recommendedWeeklyKm: 15,
  },
];

export const WORKOUT_GOAL_LABELS: Record<WorkoutGoalCategory, string> = {
  weight_loss: 'Weight Loss',
  weight_gain: 'Weight Gain',
  bodybuilding: 'Bodybuilding',
  stamina_building: 'Stamina Building',
  strength_conditioning: 'Strength & Power',
  general_fitness: 'General Fitness',
};

export interface UserProfile {
  name: string;
  photoUrl?: string;
  country?: string;
  age?: number;
  gender?: Gender;
  height?: number; // in cm
  weight?: number; // in kg
  runningLevel?: RunningLevel;
  fitnessExperience?: FitnessExperience;
  workoutCategories?: WorkoutGoalCategory[];
  primaryGoal?: WorkoutGoalCategory;
  weeklyWorkoutsTarget?: number;
  weeklyGoalKm?: number;
  units?: MeasurementUnit;
  onboardingCompleted?: boolean;
  isPrivateAccount?: boolean;
  bio?: string;
  createdAt?: number;
  updatedAt?: number;
}
