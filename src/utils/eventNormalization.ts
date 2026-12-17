import { MAP_ACTIVITY_OPTIONS, type MapActivityGroup, type MapActivityId } from '@/src/types/mapActivity';
import { getLocalTimezone, wallClockToUtcMs } from '@/src/types/club';
import {
  EVENT_CATEGORIES,
  getDefaultPosterForCategory,
  type EventAttendee,
  type EventAttendeeStatus,
  type EventCategory,
  type EventEnvironment,
  type EventFormat,
  type EventLifecycleStatus,
  type EventMode,
  type EventRegistrationType,
  type EventVisibility,
  type EventWaitlistWindowHours,
  type LegacyEventAttendeeStatus,
  type LegacyEventLifecycleStatus,
  type RunningEvent,
} from '@/src/types/event';

export interface EventSportCatalogItem {
  id: string;
  label: string;
  shortLabel: string;
  group: MapActivityGroup;
  eventCategory: EventCategory;
  defaultEnvironment: EventEnvironment;
  supportsDistance: boolean;
  keywords: string[];
}

const SPORTS_CATEGORY_GROUPS = new Set<MapActivityGroup>([
  'Racket Sports',
  'Ball & Team Sports',
]);

const DISTANCE_CATEGORY_GROUPS = new Set<MapActivityGroup>([
  'Foot Sports',
  'Cycle Sports',
  'Motor & Wheeled',
]);

const INDOOR_DEFAULT_SPORT_IDS = new Set<string>([
  'badminton',
  'shuttlecock',
  'table_tennis',
  'squash',
  'racquetball',
  'basketball',
  'volleyball',
  'futsal',
  'bowling',
  'ice_hockey',
  'handball',
  'arm_wrestling',
  'boxing',
  'wrestling',
  'mma',
  'kickboxing',
  'muay_thai',
  'karate',
  'taekwondo',
  'judo',
  'bjj',
  'fencing',
  'strength',
  'weightlifting',
  'powerlifting',
  'bodybuilding',
  'crossfit',
  'swimming',
  'water_polo',
  'diving',
  'ice_skating',
  'bouldering',
  'weight_loss',
  'core',
  'hiit',
  'yoga',
  'pilates',
  'jump_rope',
  'treadmill',
  'indoor_cycling',
  'elliptical',
  'stair_stepper',
  'gymnastics',
  'dance',
  'aerobics',
  'meditation',
]);

const SPORTS_CATEGORY_EXTRA_IDS = new Set<string>([
  'ice_skating',
  'surfing',
  'kitesurfing',
  'sailing',
]);

function mapActivityToEventCategory(opt: (typeof MAP_ACTIVITY_OPTIONS)[number]): EventCategory {
  if (SPORTS_CATEGORY_GROUPS.has(opt.group) || SPORTS_CATEGORY_EXTRA_IDS.has(opt.id)) {
    return 'sports';
  }
  if (DISTANCE_CATEGORY_GROUPS.has(opt.group) || opt.trackingMode === 'gps') {
    return 'distance';
  }
  return 'non_track';
}

const EXTRA_DISTANCE_EVENTS: EventSportCatalogItem[] = [
  {
    id: 'marathon',
    label: 'Marathon',
    shortLabel: 'Marathon',
    group: 'Foot Sports',
    eventCategory: 'distance',
    defaultEnvironment: 'outdoor',
    supportsDistance: true,
    keywords: ['marathon', 'half marathon', '42k', '21k', 'race', 'running'],
  },
  {
    id: 'walkathon',
    label: 'Walkathon',
    shortLabel: 'Walkathon',
    group: 'Foot Sports',
    eventCategory: 'distance',
    defaultEnvironment: 'outdoor',
    supportsDistance: true,
    keywords: ['walkathon', 'charity walk', 'walking'],
  },
];

export const EVENT_SPORT_CATALOG: EventSportCatalogItem[] = [
  ...MAP_ACTIVITY_OPTIONS.map((opt) => {
    const eventCategory = mapActivityToEventCategory(opt);
    return {
      id: opt.id,
      label: opt.label,
      shortLabel: opt.shortLabel,
      group: opt.group,
      eventCategory,
      defaultEnvironment: INDOOR_DEFAULT_SPORT_IDS.has(opt.id) ? ('indoor' as const) : ('outdoor' as const),
      supportsDistance: eventCategory === 'distance',
      keywords: opt.keywords,
    };
  }),
  ...EXTRA_DISTANCE_EVENTS,
];

const EVENT_SPORT_BY_ID: Record<string, EventSportCatalogItem> = EVENT_SPORT_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<string, EventSportCatalogItem>
);

export function getEventSportById(sportId?: string | null): EventSportCatalogItem | null {
  if (!sportId) return null;
  return EVENT_SPORT_BY_ID[sportId] || null;
}

export function findEventSportByNameOrId(input?: string | null): EventSportCatalogItem | null {
  if (!input) return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  const direct = EVENT_SPORT_BY_ID[trimmed.toLowerCase()];
  if (direct) return direct;
  const lower = trimmed.toLowerCase();
  return (
    EVENT_SPORT_CATALOG.find(
      (s) =>
        s.label.toLowerCase() === lower ||
        s.shortLabel.toLowerCase() === lower ||
        s.keywords.includes(lower)
    ) || null
  );
}

export function getEventSportsForCategory(category: EventCategory): EventSportCatalogItem[] {
  return EVENT_SPORT_CATALOG.filter((s) => s.eventCategory === category);
}

export function inferClubDefaultEventCategory(clubSport?: string | null): EventCategory {
  if (!clubSport || clubSport === 'multisport') return 'distance';
  const match = findEventSportByNameOrId(clubSport);
  if (match) return match.eventCategory;
  return 'non_track';
}

export function inferClubDefaultEventSport(clubSport?: string | null): {
  category: EventCategory;
  sportId: string;
  sportName: string;
  environment: EventEnvironment;
} {
  if (!clubSport || clubSport === 'multisport') {
    return {
      category: 'distance',
      sportId: 'running',
      sportName: 'Running',
      environment: 'outdoor',
    };
  }
  const match = findEventSportByNameOrId(clubSport);
  if (match) {
    return {
      category: match.eventCategory,
      sportId: match.id,
      sportName: match.label,
      environment: match.defaultEnvironment,
    };
  }
  return {
    category: 'non_track',
    sportId: 'strength',
    sportName: 'Strength Training',
    environment: 'indoor',
  };
}

// ==========================================
// Timezone & Exact Date/Time Parsing
// ==========================================

export function isValidIanaTimezone(timezone?: string | null): boolean {
  if (!timezone || typeof timezone !== 'string') return false;
  const trimmed = timezone.trim();
  if (!trimmed || trimmed.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export interface ParsedClockTime {
  hour: number;
  minute: number;
  time24: string;
  time12: string;
}

export function format24hTo12h(hour: number, minute: number): string {
  const safeH = ((Math.floor(hour) % 24) + 24) % 24;
  const safeM = Math.max(0, Math.min(59, Math.floor(minute)));
  const period = safeH >= 12 ? 'PM' : 'AM';
  const h12 = safeH % 12 === 0 ? 12 : safeH % 12;
  return `${String(h12).padStart(2, '0')}:${String(safeM).padStart(2, '0')} ${period}`;
}

/**
 * Parses either 24-hour ("06:30", "18:45") or 12-hour ("6:30 AM", "12:00 AM", "12:30 PM", "7:15 pm")
 * time strings into exact hour/minute values. Never approximates AM/PM.
 */
export function parseTimeStringTo24h(rawTime: string): ParsedClockTime | null {
  if (typeof rawTime !== 'string') return null;
  const cleaned = rawTime.trim().replace(/\s+/g, ' ');
  if (!cleaned) return null;

  // 12-hour format: e.g. "6:30 AM", "12:00 pm", "06:30AM"
  const match12 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (match12) {
    const rawHour = Number(match12[1]);
    const minute = Number(match12[2]);
    const meridiem = match12[3].toUpperCase();
    if (!Number.isInteger(rawHour) || rawHour < 1 || rawHour > 12) return null;
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;

    let hour24 = rawHour % 12;
    if (meridiem === 'PM') hour24 += 12;
    return {
      hour: hour24,
      minute,
      time24: `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      time12: format24hTo12h(hour24, minute),
    };
  }

  // 24-hour format: e.g. "06:30", "18:45", "0:05"
  const match24 = cleaned.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const hour24 = Number(match24[1]);
    const minute = Number(match24[2]);
    if (!Number.isInteger(hour24) || hour24 < 0 || hour24 > 23) return null;
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;

    return {
      hour: hour24,
      minute,
      time24: `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
      time12: format24hTo12h(hour24, minute),
    };
  }

  return null;
}

export function resolveEventStartUtcMs(
  dateStr: string,
  timeInput: string,
  timezone: string
): { startAtUtc: number; time24: string; time12: string; timezone: string } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test((dateStr || '').trim())) return null;
  const [y, m, d] = dateStr.trim().split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }

  const parsedTime = parseTimeStringTo24h(timeInput);
  if (!parsedTime) return null;

  const safeTz = isValidIanaTimezone(timezone) ? timezone.trim() : null;
  if (!safeTz) return null;

  const startAtUtc = wallClockToUtcMs(dateStr.trim(), `${parsedTime.time24}:00`, safeTz, 0);
  if (!Number.isFinite(startAtUtc)) return null;

  return {
    startAtUtc,
    time24: parsedTime.time24,
    time12: parsedTime.time12,
    timezone: safeTz,
  };
}

export function formatEventDateInTimezone(utcMs: number, timezone?: string): string {
  const tz = isValidIanaTimezone(timezone) ? timezone! : getLocalTimezone();
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(utcMs));
  } catch {
    return new Date(utcMs).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }
}

export function formatEventShortDateInTimezone(utcMs: number, timezone?: string): string {
  const tz = isValidIanaTimezone(timezone) ? timezone! : getLocalTimezone();
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    }).format(new Date(utcMs));
  } catch {
    return new Date(utcMs).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }
}

export function formatEventTimeInTimezone(utcMs: number, timezone?: string, fallbackTime?: string): string {
  const tz = isValidIanaTimezone(timezone) ? timezone! : getLocalTimezone();
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(new Date(utcMs));
    return formatted;
  } catch {
    return fallbackTime || new Date(utcMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
}

export function getDateAndTimeInputsInTimezone(
  utcMs: number,
  timezone?: string
): { dateStr: string; time24: string } {
  const tz = isValidIanaTimezone(timezone) ? timezone! : getLocalTimezone();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(utcMs));
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    const hh = map.hour === '24' ? '00' : (map.hour || '06').padStart(2, '0');
    return {
      dateStr: `${map.year}-${map.month}-${map.day}`,
      time24: `${hh}:${(map.minute || '30').padStart(2, '0')}`,
    };
  } catch {
    const d = new Date(utcMs);
    return {
      dateStr: d.toISOString().slice(0, 10),
      time24: '06:30',
    };
  }
}

// ==========================================
// Canonical Normalization / Legacy Migration
// ==========================================

export function normalizeEventFormat(
  rawFormat?: unknown,
  rawClubEventKind?: unknown
): EventFormat {
  const candidate = typeof rawFormat === 'string' && rawFormat ? rawFormat : rawClubEventKind;
  if (candidate === 'social' || candidate === 'workout' || candidate === 'competition') {
    return candidate;
  }
  if (candidate === 'group_run') return 'social';
  if (candidate === 'training') return 'workout';
  if (candidate === 'race') return 'competition';
  return 'social';
}

export function normalizeEventMode(
  rawMode?: unknown,
  rawEventType?: unknown,
  hasPhysicalLocation = true
): EventMode {
  if (rawMode === 'in_person' || rawMode === 'virtual' || rawMode === 'hybrid') {
    return rawMode;
  }
  if (rawEventType === 'in_person' || rawEventType === 'virtual' || rawEventType === 'hybrid') {
    return rawEventType;
  }
  if (rawEventType === 'race_challenge') {
    return hasPhysicalLocation ? 'hybrid' : 'virtual';
  }
  return 'in_person';
}

export function normalizeEventVisibility(
  rawVisibility?: unknown,
  rawIsPublic?: unknown,
  communityId?: string | null
): EventVisibility {
  if (
    rawVisibility === 'public' ||
    rawVisibility === 'unlisted' ||
    rawVisibility === 'members_only'
  ) {
    if (rawVisibility === 'members_only' && !communityId) {
      return 'unlisted';
    }
    return rawVisibility;
  }
  if (rawIsPublic === false) {
    return communityId ? 'members_only' : 'unlisted';
  }
  return 'public';
}

export function normalizeEventEnvironment(
  rawEnv?: unknown,
  sportIdOrName?: string | null,
  surface?: string | null
): EventEnvironment {
  if (rawEnv === 'outdoor' || rawEnv === 'indoor' || rawEnv === 'mixed') {
    return rawEnv;
  }
  if (typeof surface === 'string' && surface.toLowerCase().includes('indoor')) {
    return 'indoor';
  }
  const sport = findEventSportByNameOrId(sportIdOrName);
  if (sport) return sport.defaultEnvironment;
  return 'outdoor';
}

export function normalizeEventLifecycleStatus(
  rawStatus?: unknown,
  opts?: { registrationClosed?: boolean; registrationDeadline?: number | null; now?: number }
): EventLifecycleStatus {
  if (
    rawStatus === 'draft' ||
    rawStatus === 'upcoming' ||
    rawStatus === 'registration_closed' ||
    rawStatus === 'in_progress' ||
    rawStatus === 'completed' ||
    rawStatus === 'cancelled'
  ) {
    if (rawStatus === 'upcoming') {
      const now = opts?.now ?? Date.now();
      if (opts?.registrationClosed) return 'registration_closed';
      if (typeof opts?.registrationDeadline === 'number' && opts.registrationDeadline > 0 && now >= opts.registrationDeadline) {
        return 'registration_closed';
      }
    }
    return rawStatus;
  }
  // Legacy statuses: 'advertised' | 'happening_today'
  return 'upcoming';
}

export function normalizeAttendeeStatus(rawStatus?: unknown): EventAttendeeStatus {
  if (
    rawStatus === 'interested' ||
    rawStatus === 'awaiting_approval' ||
    rawStatus === 'pending_payment' ||
    rawStatus === 'registered' ||
    rawStatus === 'waitlisted' ||
    rawStatus === 'waitlist_offered' ||
    rawStatus === 'cancelled' ||
    rawStatus === 'checked_in' ||
    rawStatus === 'attended' ||
    rawStatus === 'no_show'
  ) {
    return rawStatus;
  }
  if (rawStatus === 'accepted' || rawStatus === 'going') return 'registered';
  if (rawStatus === 'pending') return 'awaiting_approval';
  if (rawStatus === 'rejected') return 'cancelled';
  return 'registered';
}

/**
 * Returns true if the attendee currently holds a capacity seat.
 * Note: 'interested', 'awaiting_approval', 'waitlisted', 'cancelled', 'no_show' do NOT hold seats.
 * 'waitlist_offered' holds a seat only while its offerExpiresAt has not passed.
 */
export function isSeatOccupyingStatus(
  status?: LegacyEventAttendeeStatus | null,
  offerExpiresAt?: number | null,
  now = Date.now()
): boolean {
  if (!status) return false;
  const norm = normalizeAttendeeStatus(status);
  if (norm === 'registered' || norm === 'checked_in' || norm === 'attended') return true;
  if (norm === 'waitlist_offered') {
    return typeof offerExpiresAt === 'number' && offerExpiresAt > now;
  }
  return false;
}

/**
 * Returns true if the attendee is authorized to view restricted attendee-only info
 * such as virtual meeting links/instructions.
 */
export function isAuthorizedAttendeeStatus(status?: LegacyEventAttendeeStatus | null): boolean {
  if (!status) return false;
  const norm = normalizeAttendeeStatus(status);
  return norm === 'registered' || norm === 'checked_in' || norm === 'attended';
}

export function isValidCoordinates(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    (lat !== 0 || lng !== 0)
  );
}

export function normalizeEventDoc(id: string, data: Record<string, any>): RunningEvent {
  const rawCategory: EventCategory =
    data.eventCategory === 'distance' ||
    data.eventCategory === 'non_track' ||
    data.eventCategory === 'sports'
      ? data.eventCategory
      : 'distance';

  const catMeta = EVENT_CATEGORIES.find((c) => c.id === rawCategory) || EVENT_CATEGORIES[0];
  const matchedSport =
    findEventSportByNameOrId(data.sportId) || findEventSportByNameOrId(data.sportName);

  const sportName =
    typeof data.sportName === 'string' && data.sportName.trim()
      ? data.sportName.trim()
      : matchedSport?.label || catMeta.sports[0];

  const hasPhysical =
    Boolean(typeof data.location === 'string' && data.location.trim()) ||
    isValidCoordinates(data.locationLat, data.locationLng);

  const communityId =
    typeof data.communityId === 'string' && data.communityId.trim() ? data.communityId.trim() : null;

  const eventFormat = normalizeEventFormat(data.eventFormat, data.clubEventKind);
  const eventMode = normalizeEventMode(data.eventMode, data.eventType, hasPhysical);
  const visibility = normalizeEventVisibility(data.visibility, data.isPublic, communityId);
  const environment = normalizeEventEnvironment(data.environment, data.sportId || sportName, data.surface);
  const timezone = isValidIanaTimezone(data.timezone) ? data.timezone : getLocalTimezone();
  const registrationType: EventRegistrationType = data.registrationType === 'paid' ? 'paid' : 'free';
  const startAtUtc =
    typeof data.startAtUtc === 'number' && Number.isFinite(data.startAtUtc)
      ? data.startAtUtc
      : typeof data.date === 'number' && Number.isFinite(data.date)
      ? data.date
      : Date.now();

  const poster = data.posterUrl || data.coverPhotoUrl || getDefaultPosterForCategory(rawCategory);
  const status: LegacyEventLifecycleStatus =
    typeof data.status === 'string' && data.status ? (data.status as LegacyEventLifecycleStatus) : 'upcoming';

  return {
    id,
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Athletic Event',
    description: typeof data.description === 'string' ? data.description : '',
    coverPhotoUrl: poster,
    posterUrl: poster,
    eventCategory: rawCategory,
    sportId: typeof data.sportId === 'string' ? data.sportId : matchedSport?.id || null,
    sportName,
    formatDetails: typeof data.formatDetails === 'string' ? data.formatDetails : data.targetPace || '',
    environment,
    eventFormat,
    eventMode,
    visibility,
    registrationType,
    hostType: data.hostType === 'organization' || !communityId ? 'organization' : 'community',
    communityId,
    communityName: typeof data.communityName === 'string' ? data.communityName : null,
    organizationName: typeof data.organizationName === 'string' ? data.organizationName : null,
    hostUserId: typeof data.hostUserId === 'string' ? data.hostUserId : '',
    hostName: typeof data.hostName === 'string' && data.hostName.trim() ? data.hostName : 'Event Host',
    hostPhotoUrl: typeof data.hostPhotoUrl === 'string' ? data.hostPhotoUrl : '',
    hostIsParticipating: typeof data.hostIsParticipating === 'boolean' ? data.hostIsParticipating : undefined,
    eventType: eventMode,
    isPublic: visibility === 'public',
    clubPrivacy:
      data.clubPrivacy === 'public' || data.clubPrivacy === 'private' || data.clubPrivacy === 'invite_only'
        ? data.clubPrivacy
        : null,
    clubEventKind: communityId ? eventFormat : null,
    date: startAtUtc,
    startAtUtc,
    startDateStr: typeof data.startDateStr === 'string' ? data.startDateStr : undefined,
    startTime24: typeof data.startTime24 === 'string' ? data.startTime24 : undefined,
    time: typeof data.time === 'string' && data.time.trim() ? data.time : '06:30 AM',
    timezone,
    location:
      typeof data.location === 'string' && data.location.trim()
        ? data.location.trim()
        : eventMode === 'virtual'
        ? data.virtualPlatform || 'Virtual Event'
        : 'Venue TBA',
    locationLat: typeof data.locationLat === 'number' && Number.isFinite(data.locationLat) ? data.locationLat : null,
    locationLng: typeof data.locationLng === 'number' && Number.isFinite(data.locationLng) ? data.locationLng : null,
    meetingPoint: typeof data.meetingPoint === 'string' ? data.meetingPoint : '',
    virtualPlatform: typeof data.virtualPlatform === 'string' ? data.virtualPlatform : '',
    hasVirtualDetails: Boolean(data.hasVirtualDetails),
    distance: rawCategory === 'distance' && typeof data.distance === 'number' && Number.isFinite(data.distance) ? Math.max(0, data.distance) : 0,
    distanceLabel: typeof data.distanceLabel === 'string' ? data.distanceLabel : '',
    targetPace: typeof data.targetPace === 'string' ? data.targetPace : '',
    surface: typeof data.surface === 'string' ? data.surface : '',
    paceGroups: typeof data.paceGroups === 'string' ? data.paceGroups : '',
    routeSummary: typeof data.routeSummary === 'string' ? data.routeSummary : '',
    changeNotice: typeof data.changeNotice === 'string' ? data.changeNotice : '',
    lastChangedAt: typeof data.lastChangedAt === 'number' ? data.lastChangedAt : null,
    requiresApproval: Boolean(data.requiresApproval),
    registrationDeadline: typeof data.registrationDeadline === 'number' ? data.registrationDeadline : null,
    registrationClosed: Boolean(data.registrationClosed),
    maxParticipants: typeof data.maxParticipants === 'number' && Number.isFinite(data.maxParticipants) ? Math.max(0, Math.floor(data.maxParticipants)) : 0,
    waitlistEnabled: Boolean(data.waitlistEnabled),
    waitlistWindowHours:
      data.waitlistWindowHours === 1 || data.waitlistWindowHours === 6 || data.waitlistWindowHours === 24
        ? data.waitlistWindowHours
        : 6,
    attendeeCount: typeof data.attendeeCount === 'number' && Number.isFinite(data.attendeeCount) ? Math.max(0, Math.floor(data.attendeeCount)) : 0,
    interestedCount: typeof data.interestedCount === 'number' && Number.isFinite(data.interestedCount) ? Math.max(0, Math.floor(data.interestedCount)) : 0,
    waitlistCount: typeof data.waitlistCount === 'number' && Number.isFinite(data.waitlistCount) ? Math.max(0, Math.floor(data.waitlistCount)) : 0,
    offeredCount: typeof data.offeredCount === 'number' && Number.isFinite(data.offeredCount) ? Math.max(0, Math.floor(data.offeredCount)) : 0,
    pendingRequestCount: typeof data.pendingRequestCount === 'number' && Number.isFinite(data.pendingRequestCount) ? Math.max(0, Math.floor(data.pendingRequestCount)) : 0,
    checkedInCount: typeof data.checkedInCount === 'number' && Number.isFinite(data.checkedInCount) ? Math.max(0, Math.floor(data.checkedInCount)) : 0,
    waiverText: typeof data.waiverText === 'string' ? data.waiverText : '',
    waiverVersion: typeof data.waiverVersion === 'number' && data.waiverVersion >= 1 ? Math.floor(data.waiverVersion) : null,
    status,
    startedAt: typeof data.startedAt === 'number' ? data.startedAt : null,
    startedByUserId: typeof data.startedByUserId === 'string' ? data.startedByUserId : undefined,
    startedByName: typeof data.startedByName === 'string' ? data.startedByName : undefined,
    endedAt: typeof data.endedAt === 'number' ? data.endedAt : null,
    eventDurationSec: typeof data.eventDurationSec === 'number' ? data.eventDurationSec : null,
    concludedAt: typeof data.concludedAt === 'number' ? data.concludedAt : undefined,
    concludedByName: typeof data.concludedByName === 'string' ? data.concludedByName : undefined,
    cancelledAt: typeof data.cancelledAt === 'number' ? data.cancelledAt : null,
    cancelledByName: typeof data.cancelledByName === 'string' ? data.cancelledByName : undefined,
    cancelReason: typeof data.cancelReason === 'string' ? data.cancelReason : undefined,
    finisherCount: typeof data.finisherCount === 'number' ? data.finisherCount : 0,
    podiumWinners: Array.isArray(data.podiumWinners) ? data.podiumWinners : [],
    podiumPublishedAt: typeof data.podiumPublishedAt === 'number' ? data.podiumPublishedAt : null,
    podiumPublishedByName: typeof data.podiumPublishedByName === 'string' ? data.podiumPublishedByName : undefined,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

export function normalizeAttendeeDoc(id: string, data: Record<string, any>): EventAttendee {
  return {
    id,
    userId: typeof data.userId === 'string' && data.userId ? data.userId : id,
    userName: typeof data.userName === 'string' && data.userName.trim() ? data.userName : 'Athlete',
    userPhotoUrl: typeof data.userPhotoUrl === 'string' ? data.userPhotoUrl : '',
    status: normalizeAttendeeStatus(data.status),
    targetPace: typeof data.targetPace === 'string' ? data.targetPace : undefined,
    runnerNotes: typeof data.runnerNotes === 'string' ? data.runnerNotes : undefined,
    bibNumber: typeof data.bibNumber === 'string' ? data.bibNumber : undefined,
    requestedAt: typeof data.requestedAt === 'number' ? data.requestedAt : undefined,
    respondedAt: typeof data.respondedAt === 'number' ? data.respondedAt : undefined,
    respondedByName: typeof data.respondedByName === 'string' ? data.respondedByName : undefined,
    rsvpAt: typeof data.rsvpAt === 'number' ? data.rsvpAt : typeof data.requestedAt === 'number' ? data.requestedAt : Date.now(),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : typeof data.rsvpAt === 'number' ? data.rsvpAt : Date.now(),
    waitlistedAt: typeof data.waitlistedAt === 'number' ? data.waitlistedAt : null,
    offeredAt: typeof data.offeredAt === 'number' ? data.offeredAt : null,
    offerExpiresAt: typeof data.offerExpiresAt === 'number' ? data.offerExpiresAt : null,
    offerExpiredAt: typeof data.offerExpiredAt === 'number' ? data.offerExpiredAt : null,
    checkedInAt: typeof data.checkedInAt === 'number' ? data.checkedInAt : null,
    checkedInByUserId: typeof data.checkedInByUserId === 'string' ? data.checkedInByUserId : null,
    checkedInByName: typeof data.checkedInByName === 'string' ? data.checkedInByName : null,
    attendanceMarkedAt: typeof data.attendanceMarkedAt === 'number' ? data.attendanceMarkedAt : null,
    attendanceMarkedByName: typeof data.attendanceMarkedByName === 'string' ? data.attendanceMarkedByName : null,
    waiverAcceptedVersion: typeof data.waiverAcceptedVersion === 'number' ? data.waiverAcceptedVersion : null,
    waiverAcceptedAt: typeof data.waiverAcceptedAt === 'number' ? data.waiverAcceptedAt : null,
    linkedActivityId: typeof data.linkedActivityId === 'string' ? data.linkedActivityId : null,
    linkedActivityType: data.linkedActivityType === 'run' || data.linkedActivityType === 'training' ? data.linkedActivityType : null,
    linkedActivityTitle: typeof data.linkedActivityTitle === 'string' ? data.linkedActivityTitle : null,
    linkedActivitySummary: typeof data.linkedActivitySummary === 'string' ? data.linkedActivitySummary : null,
    showLinkedActivity: data.showLinkedActivity === false ? false : Boolean(data.linkedActivityId),
  };
}

// ==========================================
// Validation & Capacity / Waitlist Helpers
// ==========================================

export interface EventDraftValidationInput {
  title: string;
  eventCategory: EventCategory;
  sportName: string;
  customSport?: string;
  eventFormat: EventFormat;
  eventMode: EventMode;
  visibility: EventVisibility;
  environment: EventEnvironment;
  registrationType: EventRegistrationType;
  hostType: 'community' | 'organization';
  communityId?: string | null;
  dateStr: string;
  timeInput: string;
  timezone: string;
  location: string;
  locationLat: number | null;
  locationLng: number | null;
  virtualPlatform?: string;
  virtualMeetingUrl?: string;
  maxParticipantsRaw?: string | number;
  registrationDeadlineDateStr?: string;
  registrationDeadlineTimeInput?: string;
  waiverText?: string;
  isDraft?: boolean;
  now?: number;
}

export interface EventDraftValidationResult {
  valid: boolean;
  error?: string;
  resolvedStartUtc?: number;
  resolvedTime24?: string;
  resolvedTime12?: string;
  resolvedDeadlineUtc?: number | null;
  resolvedSportName?: string;
  resolvedCapacity?: number;
}

export function validateEventDraftInput(input: EventDraftValidationInput): EventDraftValidationResult {
  const now = input.now ?? Date.now();
  const trimmedTitle = (input.title || '').trim();
  if (trimmedTitle.length < 3) {
    return { valid: false, error: 'Event title must be at least 3 characters.' };
  }
  if (trimmedTitle.length > 120) {
    return { valid: false, error: 'Event title must be 120 characters or fewer.' };
  }

  if (input.registrationType === 'paid') {
    return {
      valid: false,
      error: 'Paid registration will be updated soon. Please publish this event as Free RSVP for now.',
    };
  }

  const customTrim = (input.customSport || '').trim();
  if (customTrim.length > 40) {
    return { valid: false, error: 'Custom sport name must be 40 characters or fewer.' };
  }
  const resolvedSportName = customTrim || (input.sportName || '').trim();
  if (!resolvedSportName) {
    return { valid: false, error: 'Please select or enter a sport for this event.' };
  }

  if (!isValidIanaTimezone(input.timezone)) {
    return { valid: false, error: 'Please select a valid timezone.' };
  }

  const resolvedSchedule = resolveEventStartUtcMs(input.dateStr, input.timeInput, input.timezone);
  if (!resolvedSchedule) {
    return { valid: false, error: 'Please enter a valid event date and exact start time.' };
  }

  if (!input.isDraft && resolvedSchedule.startAtUtc <= now) {
    return { valid: false, error: 'Event start time must be in the future before publishing.' };
  }

  let resolvedDeadlineUtc: number | null = null;
  if (input.registrationDeadlineDateStr && input.registrationDeadlineDateStr.trim()) {
    const dl = resolveEventStartUtcMs(
      input.registrationDeadlineDateStr.trim(),
      input.registrationDeadlineTimeInput?.trim() || '23:59',
      input.timezone
    );
    if (!dl) {
      return { valid: false, error: 'Registration deadline date/time is invalid.' };
    }
    if (dl.startAtUtc > resolvedSchedule.startAtUtc) {
      return { valid: false, error: 'Registration deadline must be at or before the event start time.' };
    }
    resolvedDeadlineUtc = dl.startAtUtc;
  }

  if (input.hostType === 'community' && !(input.communityId && input.communityId.trim())) {
    return { valid: false, error: 'Please choose a club you manage to host this event.' };
  }
  if (input.hostType === 'organization' && input.visibility === 'members_only') {
    return { valid: false, error: 'Club members-only visibility is only available for club-hosted events.' };
  }

  const hasVenueText = Boolean((input.location || '').trim());
  const hasPin = isValidCoordinates(input.locationLat, input.locationLng);

  if (input.eventMode === 'in_person' && !hasVenueText && !hasPin) {
    return { valid: false, error: 'In-person events require a venue name or a valid map pin.' };
  }
  if (input.eventMode === 'hybrid' && !hasVenueText && !hasPin) {
    return { valid: false, error: 'Hybrid events require a physical venue name or map pin alongside virtual details.' };
  }
  if (input.virtualMeetingUrl && input.virtualMeetingUrl.trim()) {
    const u = input.virtualMeetingUrl.trim();
    if (!/^https?:\/\/.+/i.test(u)) {
      return { valid: false, error: 'Virtual meeting URL must start with https:// or http://.' };
    }
  }

  let resolvedCapacity = 0;
  if (
    input.maxParticipantsRaw !== undefined &&
    input.maxParticipantsRaw !== null &&
    String(input.maxParticipantsRaw).trim() !== ''
  ) {
    const parsedCap = Number(String(input.maxParticipantsRaw).trim());
    if (!Number.isInteger(parsedCap) || (parsedCap !== 0 && (parsedCap < 2 || parsedCap > 5000))) {
      return { valid: false, error: 'Capacity must be 0 (unlimited) or a whole number between 2 and 5,000.' };
    }
    resolvedCapacity = parsedCap;
  }

  if (input.waiverText && input.waiverText.trim().length > 1500) {
    return { valid: false, error: 'Waiver / consent text must be 1,500 characters or fewer.' };
  }

  return {
    valid: true,
    resolvedStartUtc: resolvedSchedule.startAtUtc,
    resolvedTime24: resolvedSchedule.time24,
    resolvedTime12: resolvedSchedule.time12,
    resolvedDeadlineUtc,
    resolvedSportName,
    resolvedCapacity,
  };
}

export function doesAttendeeNeedWaiverAcceptance(
  event: Pick<RunningEvent, 'waiverText' | 'waiverVersion'>,
  attendee?: Pick<EventAttendee, 'waiverAcceptedVersion'> | null
): boolean {
  const hasWaiver = Boolean(event.waiverText && event.waiverText.trim() && event.waiverVersion && event.waiverVersion >= 1);
  if (!hasWaiver) return false;
  return attendee?.waiverAcceptedVersion !== event.waiverVersion;
}

export interface WaitlistReconciliationPlan {
  expiredUserIds: string[];
  promoteUserIds: string[];
  nextSeatCount: number;
  nextWaitlistCount: number;
  nextOfferedCount: number;
}

/**
 * Pure deterministic FIFO waitlist reconciliation:
 * 1. Expires any waitlist_offered records whose offerExpiresAt <= now.
 * 2. Computes current occupied seats (registered + checked_in + attended + active waitlist_offered).
 * 3. Promotes the earliest waitlisted users (ordered by waitlistedAt, then rsvpAt) into waitlist_offered
 *    up to maxParticipants.
 */
export function computeWaitlistReconciliation(
  attendees: EventAttendee[],
  maxParticipants: number,
  waitlistEnabled: boolean,
  now = Date.now()
): WaitlistReconciliationPlan {
  const expiredUserIds: string[] = [];
  let activeSeated = 0;
  let activeOffered = 0;

  const waitlistedQueue: EventAttendee[] = [];

  for (const att of attendees) {
    const norm = normalizeAttendeeStatus(att.status);
    if (norm === 'registered' || norm === 'checked_in' || norm === 'attended') {
      activeSeated++;
    } else if (norm === 'waitlist_offered') {
      if (typeof att.offerExpiresAt === 'number' && att.offerExpiresAt > now) {
        activeSeated++;
        activeOffered++;
      } else {
        expiredUserIds.push(att.userId);
      }
    } else if (norm === 'waitlisted') {
      waitlistedQueue.push(att);
    }
  }

  waitlistedQueue.sort((a, b) => {
    const wa = a.waitlistedAt ?? a.rsvpAt ?? 0;
    const wb = b.waitlistedAt ?? b.rsvpAt ?? 0;
    if (wa !== wb) return wa - wb;
    return a.userId.localeCompare(b.userId);
  });

  const promoteUserIds: string[] = [];
  if (waitlistEnabled) {
    const openSlots = maxParticipants <= 0 ? waitlistedQueue.length : Math.max(0, maxParticipants - activeSeated);
    for (let i = 0; i < Math.min(openSlots, waitlistedQueue.length); i++) {
      promoteUserIds.push(waitlistedQueue[i].userId);
    }
  }

  const promotedCount = promoteUserIds.length;
  return {
    expiredUserIds,
    promoteUserIds,
    nextSeatCount: activeSeated + promotedCount,
    nextWaitlistCount: Math.max(0, waitlistedQueue.length - promotedCount),
    nextOfferedCount: activeOffered + promotedCount,
  };
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getWaitlistWindowMs(hours?: EventWaitlistWindowHours | number | null): number {
  const validHours = hours === 1 || hours === 6 || hours === 24 ? hours : 6;
  return validHours * 60 * 60 * 1000;
}

export function getEventShareUrl(eventId: string): string {
  if (typeof window === 'undefined') return `/community?tab=events&eventId=${encodeURIComponent(eventId)}`;
  return `${window.location.origin}/community?tab=events&eventId=${encodeURIComponent(eventId)}`;
}
