export interface ProgressPhotoItem {
  id: string;
  userId: string;
  photoUrl: string;
  url?: string;
  caption?: string;
  dayNumber?: number;
  date: number;
  createdAt: number;
  isRunPost?: boolean;
  runMeta?: {
    distance: number;
    duration: number;
    pace: number;
    mode?: string;
    title?: string;
    partnerName?: string | null;
  };
}

/**
 * Returns a local calendar date string "YYYY-MM-DD"
 */
export function getCalendarDateKey(timestamp: number | Date): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Checks if two timestamps fall on the exact same local calendar day
 */
export function isSameCalendarDay(t1: number | Date, t2: number | Date = Date.now()): boolean {
  return getCalendarDateKey(t1) === getCalendarDateKey(t2);
}

/**
 * Returns time remaining until midnight tonight (when the next day unlocks)
 */
export function getTimeUntilNextCalendarDay(): { hours: number; minutes: number; formatted: string } {
  const now = new Date();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0, 0);
  const diffMs = Math.max(0, tomorrow.getTime() - now.getTime());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  
  const formatted = hours > 0 
    ? `${hours}h ${minutes}m` 
    : `${minutes}m`;
  return { hours, minutes, formatted };
}

export type DayStatus = 'completed' | 'unlocked_today' | 'unlocks_tomorrow' | 'locked';

export interface ChallengeDayInfo {
  dayNumber: number;
  status: DayStatus;
  photo: ProgressPhotoItem | null;
  dateKey?: string;
}

export interface ChallengeState {
  dayMap: Map<number, ProgressPhotoItem>;
  dayInfoList: ChallengeDayInfo[];
  completedCount: number;
  hasLoggedToday: boolean;
  todayPhoto: ProgressPhotoItem | null;
  nextDayToLog: number;
  isCompletedAll: boolean;
  timeUntilTomorrow: { hours: number; minutes: number; formatted: string };
}

/**
 * Computes the 30-day runner transformation challenge state.
 * Strictly enforces:
 *  - Maximum 1 challenge photo per calendar day.
 *  - Sequential unlocking: another day unlocks on another day only (next calendar day).
 *  - Days cannot be skipped ahead or filled in a single day.
 *  - Strava-style run map posts (isRunPost: true) are tracked separately and do not consume the daily challenge slot.
 */
export function computeChallengeState(photos: ProgressPhotoItem[]): ChallengeState {
  const todayKey = getCalendarDateKey(Date.now());
  const timeUntilTomorrow = getTimeUntilNextCalendarDay();

  // 1. Sort challenge photos chronologically (excluding Strava run map posts)
  const chronological = photos
    .filter((p) => !p.isRunPost)
    .sort((a, b) => {
      const timeA = a.date || a.createdAt || 0;
      const timeB = b.date || b.createdAt || 0;
      return timeA - timeB;
    });

  // 2. Group photos by unique calendar day
  const dateMap = new Map<string, ProgressPhotoItem[]>();
  chronological.forEach((photo) => {
    const key = getCalendarDateKey(photo.date || photo.createdAt);
    if (!dateMap.has(key)) {
      dateMap.set(key, []);
    }
    dateMap.get(key)!.push(photo);
  });

  // 3. Map each distinct calendar day to a sequential Challenge Day (Day 1, Day 2, ... up to 30)
  const dayMap = new Map<number, ProgressPhotoItem>();
  const dayDateKeyMap = new Map<number, string>();
  let assignedDay = 1;

  dateMap.forEach((photosOnDay, key) => {
    if (assignedDay <= 30) {
      // Pick the most recent photo on that day as the day's featured progress photo
      const primaryPhoto = photosOnDay[photosOnDay.length - 1];
      dayMap.set(assignedDay, {
        ...primaryPhoto,
        dayNumber: assignedDay
      });
      dayDateKeyMap.set(assignedDay, key);
      assignedDay++;
    }
  });

  const completedCount = dayMap.size;
  const isCompletedAll = completedCount >= 30;
  const hasLoggedToday = dateMap.has(todayKey);
  const todayPhotos = dateMap.get(todayKey);
  const todayPhoto = todayPhotos ? todayPhotos[todayPhotos.length - 1] : null;

  // Calculate next day to log
  let nextDayToLog = completedCount + 1;
  if (nextDayToLog > 30) nextDayToLog = 30;

  // Build status for all 30 days
  const dayInfoList: ChallengeDayInfo[] = [];
  for (let d = 1; d <= 30; d++) {
    const photo = dayMap.get(d) || null;
    let status: DayStatus = 'locked';

    if (d <= completedCount) {
      status = 'completed';
    } else if (d === completedCount + 1) {
      status = hasLoggedToday ? 'unlocks_tomorrow' : 'unlocked_today';
    } else {
      status = 'locked';
    }

    dayInfoList.push({
      dayNumber: d,
      status,
      photo,
      dateKey: dayDateKeyMap.get(d)
    });
  }

  return {
    dayMap,
    dayInfoList,
    completedCount,
    hasLoggedToday,
    todayPhoto,
    nextDayToLog,
    isCompletedAll,
    timeUntilTomorrow
  };
}
