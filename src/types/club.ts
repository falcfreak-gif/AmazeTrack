import type { TrainingCategory } from '@/src/types/training';
import {
  MAP_ACTIVITY_OPTIONS,
  type MapActivityGroup,
  type MapActivityId,
  type MapActivityOption,
} from '@/src/types/mapActivity';

export type ClubPrivacy = 'public' | 'private' | 'invite_only';
export type ClubRole = 'owner' | 'admin' | 'member';
export type ClubMembershipStatus =
  | 'owner'
  | 'admin'
  | 'member'
  | 'pending_request'
  | 'invited'
  | 'none';

export type ClubSportId = 'multisport' | MapActivityId;

export interface ClubSportMeta {
  id: ClubSportId;
  label: string;
  shortLabel: string;
  group: 'All Sports' | MapActivityGroup;
  description: string;
  keywords: string[];
  acceptedActivityTypes: ChallengeActivityType[];
  primaryMetric: 'distance_km' | 'duration_sec';
  primaryMetricLabel: string;
  isMultisport: boolean;
  supportsDistance: boolean;
  supportsElevation: boolean;
}

function buildClubSportMetaFromActivity(opt: MapActivityOption): ClubSportMeta {
  const isGpsDistance = opt.trackingMode === 'gps';
  let accepted: ChallengeActivityType[] = ['run', 'bodyweight', 'strength', 'weight_loss', 'core'];

  if (opt.id === 'running' || opt.id === 'jogging' || opt.id === 'trail_running' || opt.id === 'walking' || opt.id === 'hiking' || opt.id === 'sprint_track') {
    accepted = ['run'];
  } else if (opt.id === 'strength' || opt.id === 'weightlifting' || opt.id === 'powerlifting' || opt.id === 'bodybuilding') {
    accepted = ['strength', 'run'];
  } else if (opt.id === 'bodyweight' || opt.id === 'crossfit') {
    accepted = ['bodyweight', 'run'];
  } else if (opt.id === 'weight_loss' || opt.id === 'hiit') {
    accepted = ['weight_loss', 'run'];
  } else if (opt.id === 'core' || opt.id === 'yoga' || opt.id === 'pilates') {
    accepted = ['core', 'run'];
  } else if (isGpsDistance) {
    accepted = ['run'];
  } else {
    accepted = ['run', 'strength', 'bodyweight', 'weight_loss', 'core'];
  }

  return {
    id: opt.id,
    label: opt.label,
    shortLabel: opt.shortLabel,
    group: opt.group,
    description: opt.subtitle,
    keywords: opt.keywords,
    acceptedActivityTypes: accepted,
    primaryMetric: isGpsDistance ? 'distance_km' : 'duration_sec',
    primaryMetricLabel: isGpsDistance ? 'Weekly Distance' : 'Weekly Active Time',
    isMultisport: false,
    supportsDistance: isGpsDistance,
    supportsElevation: isGpsDistance,
  };
}

export const CLUB_SPORT_OPTIONS: ClubSportMeta[] = [
  {
    id: 'multisport',
    label: 'All Sports',
    shortLabel: 'All Sports',
    group: 'All Sports',
    description: 'Running, Cycling, Swimming, Badminton, Football, Gym & All Sports',
    keywords: ['all', 'multisport', 'every', 'general', 'fitness'],
    acceptedActivityTypes: ['run', 'bodyweight', 'strength', 'weight_loss', 'core'],
    primaryMetric: 'duration_sec',
    primaryMetricLabel: 'Weekly Active Time',
    isMultisport: true,
    supportsDistance: true,
    supportsElevation: true,
  },
  ...MAP_ACTIVITY_OPTIONS.map(buildClubSportMetaFromActivity),
];

const CLUB_SPORT_BY_ID: Record<string, ClubSportMeta> = CLUB_SPORT_OPTIONS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, ClubSportMeta>
);

export const CLUB_TAG_OPTIONS: string[] = [
  'Just for fun',
  'Brand or organization',
  'Team',
  'Employee group',
  'Coach-led',
  'Creator',
  'Event or race',
  'Social',
  'Competitive',
  'Beginner Friendly',
  'Morning Crew',
  'Weekend Group',
];

export function getClubSportMeta(sport?: string): ClubSportMeta {
  if (sport && CLUB_SPORT_BY_ID[sport]) {
    return CLUB_SPORT_BY_ID[sport];
  }
  return CLUB_SPORT_BY_ID.running || CLUB_SPORT_OPTIONS[0];
}

export interface ClubItem {
  id: string;
  name: string;
  description: string;
  coverPhotoUrl?: string;
  sport: ClubSportId;
  acceptedActivityTypes: ChallengeActivityType[];
  tags: string[];
  privacy: ClubPrivacy;
  isPublic: boolean;
  discoverable: boolean;
  memberCount: number;
  ownerId: string;
  category?: string;
  location?: string;
  isGlobal?: boolean;
  locationLat?: number | null;
  locationLng?: number | null;
  timezone: string;
  pace?: string;
  showActivityFeed?: boolean;
  showLeaderboardStats?: boolean;
  onlyAdminsCanPost?: boolean;
  createdAt: number;
  updatedAt?: number;
  // Client-hydrated state
  userRole?: ClubRole | null;
  membershipStatus?: ClubMembershipStatus;
  isMember?: boolean;
  isOwner?: boolean;
  isAdmin?: boolean;
}

export interface ClubActivityRecord {
  id: string; // deterministic: run_<runId> | training_<trainingId>
  clubId: string;
  sourceKind: 'run' | 'training';
  sourceId: string;
  activityType: ChallengeActivityType;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  title: string;
  distanceKm: number;
  durationSec: number;
  elevationGainM: number;
  pace: number;
  steps: number;
  calories: number;
  totalSets: number;
  totalReps: number;
  totalHoldSec: number;
  exerciseName?: string;
  muscleGroup?: string;
  metricType?: 'reps' | 'hold';
  isDuo?: boolean;
  date: number;
  dayKey: string;
  syncedAt: number;
}

export interface ClubWeekWindow {
  weekKey: string; // YYYY-MM-DD of Monday in club timezone
  timezone: string;
  startDateStr: string; // Monday YYYY-MM-DD
  endDateStr: string; // Sunday YYYY-MM-DD
  startAt: number; // Monday 00:00:00.000 in timezone -> UTC ms
  endAt: number; // Sunday 23:59:59.999 in timezone -> UTC ms
  label: string;
}

export interface ClubMember {
  id: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  role: ClubRole;
  joinedAt: number;
  invitedBy?: string;
}

export interface ClubJoinRequest {
  id: string;
  clubId: string;
  clubName: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  message?: string;
  createdAt: number;
  reviewedAt?: number;
  reviewedByUserId?: string;
  reviewedByName?: string;
}

export interface ClubInvite {
  id: string;
  clubId: string;
  clubName: string;
  clubPrivacy: ClubPrivacy;
  clubCoverUrl?: string;
  invitedUserId: string;
  invitedUserName?: string;
  invitedUserPhotoUrl?: string;
  invitedByUserId: string;
  invitedByName: string;
  status: 'pending' | 'accepted' | 'declined' | 'revoked';
  createdAt: number;
  respondedAt?: number;
}

// ==========================================
// Club Challenges
// ==========================================

export type ChallengeMode = 'target' | 'total';
export type ChallengeMetric = 'distance_km' | 'duration_min' | 'elevation_m' | 'activity_count';
export type ChallengeActivityType = 'run' | TrainingCategory;
export type ChallengeParticipationMode = 'auto_all_members' | 'opt_in';
export type ChallengeStatus = 'upcoming' | 'active' | 'completed' | 'cancelled';

export interface ClubChallenge {
  id: string;
  clubId: string;
  title: string;
  description: string;
  eligibleActivityTypes: ChallengeActivityType[];
  mode: ChallengeMode;
  metric: ChallengeMetric;
  targetValue: number | null;
  participationMode: ChallengeParticipationMode;
  startDateStr: string; // YYYY-MM-DD in challenge timezone
  endDateStr: string; // YYYY-MM-DD in challenge timezone
  startAt: number; // UTC ms for startDateStr 00:00:00 in timezone
  endAt: number; // UTC ms for endDateStr 23:59:59.999 in timezone
  timezone: string; // IANA timezone string
  lateSyncGraceHours: number; // Default 48h
  status: ChallengeStatus;
  createdByUserId: string;
  createdByName: string;
  ruleVersion: number;
  lastChangeNote?: string;
  lastChangedAt?: number | null;
  cancelledAt?: number | null;
  cancelledByName?: string;
  cancelReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CountedActivitySnapshot {
  activityKey: string; // run:<id> | training:<id>
  kind: 'run' | 'training';
  activityType: ChallengeActivityType;
  date: number;
  value: number;
  isLateSync?: boolean;
}

export interface ChallengeEntry {
  id: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  optedIn: boolean;
  joinedAt: number;
  score: number;
  activityCount: number;
  targetCompleted: boolean;
  achievedAt: number | null; // Earliest timestamp reaching target (or reaching current score)
  countedActivities: Record<string, CountedActivitySnapshot>;
  lateSyncCount: number;
  lastSyncedAt: number;
}

export interface ChallengeLeaderboardRow {
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  role?: ClubRole;
  rank: number;
  isTied: boolean;
  score: number;
  activityCount: number;
  targetCompleted: boolean;
  progressPct: number;
  achievedAt: number | null;
  lateSyncCount: number;
  lastSyncedAt: number | null;
  optedIn: boolean;
}

// ==========================================
// Club Events
// ==========================================

export type ClubEventLocationType = 'in_person' | 'virtual';
export type ClubEventStatus = 'upcoming' | 'in_progress' | 'completed' | 'cancelled';
export type ClubEventRsvpStatus =
  | 'going'
  | 'interested'
  | 'not_going'
  | 'waitlisted'
  | 'waitlist_offered';
export type WaitlistWindowHours = 1 | 6 | 24;

export interface ClubEvent {
  id: string;
  clubId: string;
  clubName?: string;
  title: string;
  description: string;
  hostUserId: string;
  hostName: string;
  hostPhotoUrl?: string;
  startDateStr: string; // YYYY-MM-DD
  startTimeStr: string; // HH:mm
  endDateStr: string; // YYYY-MM-DD
  endTimeStr: string; // HH:mm
  startAt: number; // UTC ms
  endAt: number; // UTC ms
  timezone: string; // IANA timezone string
  locationType: ClubEventLocationType;
  location: string; // In-person venue or short virtual platform label
  meetingPoint?: string;
  virtualMeetingUrl?: string;
  virtualMeetingDetails?: string;
  capacity: number | null; // null = unlimited
  waitlistWindowHours: WaitlistWindowHours;
  goingCount: number;
  interestedCount: number;
  waitlistCount: number;
  offeredCount: number;
  status: ClubEventStatus;
  changeNotice?: string;
  lastChangedAt?: number | null;
  cancelledAt?: number | null;
  cancelledByName?: string;
  cancelReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface ClubEventRsvp {
  id: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  status: ClubEventRsvpStatus;
  waitlistedAt?: number | null;
  offeredAt?: number | null;
  offerExpiresAt?: number | null;
  offerExpiredAt?: number | null;
  updatedAt: number;
}

// ==========================================
// Constants & Helpers
// ==========================================

export const CHALLENGE_ACTIVITY_OPTIONS: {
  id: ChallengeActivityType;
  label: string;
  shortLabel: string;
  source: 'run' | 'training';
}[] = [
  { id: 'run', label: 'Runs (GPS)', shortLabel: 'Run', source: 'run' },
  { id: 'bodyweight', label: 'Bodyweight Training', shortLabel: 'Bodyweight', source: 'training' },
  { id: 'strength', label: 'Strength Training', shortLabel: 'Strength', source: 'training' },
  { id: 'weight_loss', label: 'Cardio & Fat Burn', shortLabel: 'Cardio', source: 'training' },
  { id: 'core', label: 'Core & Mobility', shortLabel: 'Core', source: 'training' },
];

export const CHALLENGE_METRIC_META: Record<
  ChallengeMetric,
  { label: string; unit: string; shortUnit: string; decimals: number }
> = {
  distance_km: { label: 'Distance', unit: 'kilometers', shortUnit: 'km', decimals: 2 },
  duration_min: { label: 'Duration', unit: 'minutes', shortUnit: 'min', decimals: 0 },
  elevation_m: { label: 'Elevation Gain', unit: 'meters', shortUnit: 'm', decimals: 0 },
  activity_count: { label: 'Activity Count', unit: 'activities', shortUnit: 'acts', decimals: 0 },
};

export const COMMON_TIMEZONES: string[] = [
  'UTC',
  'America/Los_Angeles',
  'America/Denver',
  'America/Chicago',
  'America/New_York',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];

export function getLocalTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && typeof tz === 'string') return tz;
  } catch {
    // ignore
  }
  return 'UTC';
}

export function getAvailableTimezones(): string[] {
  const local = getLocalTimezone();
  if (COMMON_TIMEZONES.includes(local)) return COMMON_TIMEZONES;
  return [local, ...COMMON_TIMEZONES];
}

export function deriveClubPrivacy(data: { privacy?: string; isPublic?: boolean }): ClubPrivacy {
  if (data.privacy === 'public' || data.privacy === 'private' || data.privacy === 'invite_only') {
    return data.privacy;
  }
  return data.isPublic === false ? 'private' : 'public';
}

export const CLUB_PRIVACY_META: Record<
  ClubPrivacy,
  { label: string; shortLabel: string; description: string }
> = {
  public: {
    label: 'Public',
    shortLabel: 'Public',
    description: 'Anyone can discover and join this club immediately.',
  },
  private: {
    label: 'Private',
    shortLabel: 'Private',
    description: 'Discoverable, but members must request to join and be approved. Content is hidden from non-members.',
  },
  invite_only: {
    label: 'Invite-only',
    shortLabel: 'Invite-only',
    description: 'Hidden from public discovery. Athletes can join only by direct invitation.',
  },
};

export function getPrivacyMeta(privacy: ClubPrivacy): {
  label: string;
  summary: string;
  shortLabel: string;
} {
  if (privacy === 'public') {
    return {
      label: 'Public',
      shortLabel: 'Public',
      summary: 'Visible in discovery. Anyone can join instantly.',
    };
  }
  if (privacy === 'private') {
    return {
      label: 'Private',
      shortLabel: 'Private',
      summary: 'Visible in discovery. Members must request to join and be approved.',
    };
  }
  return {
    label: 'Invite-only',
    shortLabel: 'Invite-only',
    summary: 'Hidden from public discovery. Join by direct invitation only.',
  };
}

/**
 * Resolves a calendar date + wall-clock time in a specific IANA timezone into a UTC timestamp (ms).
 * Uses iterative Intl.DateTimeFormat offset resolution so DST boundaries stay consistent.
 */
export function wallClockToUtcMs(
  dateStr: string,
  timeStr: string,
  timezone: string,
  endOfSecondMs = 0
): number {
  const [yStr, mStr, dStr] = (dateStr || '').split('-');
  const [hhStr = '0', mmStr = '0', ssStr = '0'] = (timeStr || '00:00:00').split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hhStr);
  const minute = Number(mmStr);
  const second = Number(ssStr);

  if (!year || !month || !day) {
    return Date.now();
  }

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, second, endOfSecondMs);

  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });

    const getTzAsUtc = (ms: number): number => {
      const parts = formatter.formatToParts(new Date(ms));
      const map: Record<string, number> = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = Number(p.value);
      }
      return Date.UTC(
        map.year,
        (map.month || 1) - 1,
        map.day || 1,
        map.hour === 24 ? 0 : map.hour || 0,
        map.minute || 0,
        map.second || 0,
        endOfSecondMs
      );
    };

    // Two-pass refinement handles DST transitions accurately
    let guess = targetAsUtc;
    const diff1 = getTzAsUtc(guess) - targetAsUtc;
    guess -= diff1;
    const diff2 = getTzAsUtc(guess) - targetAsUtc;
    guess -= diff2;
    return guess;
  } catch {
    return targetAsUtc;
  }
}

export function formatTimezoneShort(timezone: string, refMs = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'short',
    }).formatToParts(new Date(refMs));
    const tzName = parts.find((p) => p.type === 'timeZoneName')?.value;
    return tzName ? `${timezone} (${tzName})` : timezone;
  } catch {
    return timezone || 'UTC';
  }
}

export function formatDateInTimezone(ms: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleDateString();
  }
}

export function formatDateTimeInTimezone(ms: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function formatTimeInTimezone(ms: number, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
}

export function resolveChallengeStatus(
  challenge: Pick<ClubChallenge, 'status' | 'startAt' | 'endAt'>,
  now = Date.now()
): ChallengeStatus {
  if (challenge.status === 'cancelled') return 'cancelled';
  if (now < challenge.startAt) return 'upcoming';
  if (now <= challenge.endAt) return 'active';
  return 'completed';
}

export function resolveClubEventStatus(
  evt: Pick<ClubEvent, 'status' | 'startAt' | 'endAt'>,
  now = Date.now()
): ClubEventStatus {
  if (evt.status === 'cancelled') return 'cancelled';
  if (now < evt.startAt) return 'upcoming';
  if (now <= evt.endAt) return 'in_progress';
  return 'completed';
}

export function formatChallengeMetricValue(metric: ChallengeMetric, value: number): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (metric === 'distance_km') {
    return `${safe.toFixed(safe >= 100 ? 1 : 2)} km`;
  }
  if (metric === 'duration_min') {
    const mins = Math.round(safe);
    if (mins >= 60) {
      const h = Math.floor(mins / 60);
      const m = mins % 60;
      return m > 0 ? `${h}h ${m}m` : `${h}h`;
    }
    return `${mins} min`;
  }
  if (metric === 'elevation_m') {
    return `${Math.round(safe)} m`;
  }
  const cnt = Math.round(safe);
  return `${cnt} ${cnt === 1 ? 'activity' : 'activities'}`;
}

export function formatRemainingCountdown(expiresAt: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  if (diffSec === 0) return 'Expired';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  if (mins > 0) return `${mins}m ${secs}s left`;
  return `${secs}s left`;
}

function addCalendarDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function getDatePartsInTimezone(ms: number, timezone: string): { dateStr: string; weekday: number } {
  const weekdayMap: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(new Date(ms));
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const dateStr = `${map.year}-${map.month}-${map.day}`;
    const weekday = weekdayMap[map.weekday] || 1;
    return { dateStr, weekday };
  } catch {
    const d = new Date(ms);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const jsDay = d.getUTCDay();
    return { dateStr: `${yyyy}-${mm}-${dd}`, weekday: jsDay === 0 ? 7 : jsDay };
  }
}

/**
 * Computes the Monday 00:00:00.000 -> Sunday 23:59:59.999 weekly window in the club's IANA timezone.
 * Handles Daylight Saving Time transitions cleanly via wallClockToUtcMs.
 * weekOffset = 0 -> current week; weekOffset = -1 -> previous week.
 */
export function getClubWeekWindow(
  timezone: string,
  weekOffset = 0,
  now = Date.now()
): ClubWeekWindow {
  const safeTz = timezone || 'UTC';
  const { dateStr, weekday } = getDatePartsInTimezone(now, safeTz);
  const mondayDateStr = addCalendarDays(dateStr, -(weekday - 1) + weekOffset * 7);
  const sundayDateStr = addCalendarDays(mondayDateStr, 6);

  const startAt = wallClockToUtcMs(mondayDateStr, '00:00:00', safeTz, 0);
  const endAt = wallClockToUtcMs(sundayDateStr, '23:59:59', safeTz, 999);

  const fmtShort = (dateIso: string) => {
    const [y, m, d] = dateIso.split('-').map(Number);
    const ref = Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0);
    try {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        month: 'short',
        day: 'numeric',
      }).format(new Date(ref));
    } catch {
      return dateIso;
    }
  };

  return {
    weekKey: mondayDateStr,
    timezone: safeTz,
    startDateStr: mondayDateStr,
    endDateStr: sundayDateStr,
    startAt,
    endAt,
    label: `${fmtShort(mondayDateStr)} – ${fmtShort(sundayDateStr)}`,
  };
}

export function formatActiveDuration(totalSec: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(totalSec) ? totalSec : 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  }
  if (mins > 0) {
    return `${mins}m`;
  }
  return `${secs}s`;
}

export function formatClubPrimaryMetric(
  metric: 'distance_km' | 'duration_sec',
  value: number
): string {
  const safe = Number.isFinite(value) ? Math.max(0, value) : 0;
  if (metric === 'distance_km') {
    return `${safe.toFixed(safe >= 100 ? 1 : 2)} km`;
  }
  return formatActiveDuration(safe);
}

