export type EventJoinStatus =
  | 'none'
  | 'interested'
  | 'awaiting_approval'
  | 'pending'
  | 'pending_payment'
  | 'accepted'
  | 'registered'
  | 'waitlisted'
  | 'waitlist_offered'
  | 'cancelled'
  | 'rejected'
  | 'checked_in'
  | 'attended'
  | 'no_show';

export type EventCategory = 'distance' | 'non_track' | 'sports';

export type EventFormat = 'social' | 'workout' | 'competition';

export type EventMode = 'in_person' | 'virtual' | 'hybrid';

export type EventVisibility = 'public' | 'unlisted' | 'members_only';

export type EventEnvironment = 'outdoor' | 'indoor' | 'mixed';

export type EventRegistrationType = 'free' | 'paid';

export type EventLifecycleStatus =
  | 'draft'
  | 'upcoming'
  | 'registration_closed'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type LegacyEventLifecycleStatus = EventLifecycleStatus | 'advertised' | 'happening_today';

export type EventAttendeeStatus =
  | 'interested'
  | 'awaiting_approval'
  | 'pending_payment'
  | 'registered'
  | 'waitlisted'
  | 'waitlist_offered'
  | 'cancelled'
  | 'checked_in'
  | 'attended'
  | 'no_show';

export type LegacyEventAttendeeStatus =
  | EventAttendeeStatus
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'going';

export type EventWaitlistWindowHours = 1 | 6 | 24;

export interface EventCategoryMeta {
  id: EventCategory;
  label: string;
  shortLabel: string;
  subtitle: string;
  locationLabel: string;
  locationPlaceholder: string;
  meetingPointLabel: string;
  meetingPointPlaceholder: string;
  formatLabel: string;
  formatPlaceholder: string;
  sports: string[];
  formatPresets: string[];
}

export const EVENT_CATEGORIES: EventCategoryMeta[] = [
  {
    id: 'distance',
    label: 'Distance-Covering',
    shortLabel: 'Distance',
    subtitle: 'Running, Marathon, Jogging, Trail, Walking & Cycling with mapped routes or virtual distances.',
    locationLabel: 'Start Location',
    locationPlaceholder: 'e.g., Marina Beach Start Gate',
    meetingPointLabel: 'Start Line / Check-in Point',
    meetingPointPlaceholder: 'e.g., Main archway near North Pier',
    formatLabel: 'Pace / Group Format',
    formatPlaceholder: 'e.g., Open to all paces, road & hybrid bikes',
    sports: ['Running', 'Marathon', 'Jogging', 'Cycling', 'Trail Run', 'Walking', 'Track & Athletics', 'Hiking'],
    formatPresets: ['Open to All Levels', 'Timed Community Race', 'Group Pace Run / Ride', 'Charity Fun Run'],
  },
  {
    id: 'non_track',
    label: 'Strength & Non-Track',
    shortLabel: 'Strength',
    subtitle: 'Weightlifting, Boxing, Calisthenics, Cross-Training, Swimming & indoor or outdoor arena events.',
    locationLabel: 'Venue / Gym / Arena',
    locationPlaceholder: 'e.g., Iron House Fitness Arena',
    meetingPointLabel: 'Check-in / Weigh-in Spot',
    meetingPointPlaceholder: 'e.g., Ground floor reception desk',
    formatLabel: 'Division / Workout Format',
    formatPlaceholder: 'e.g., Open Weight Class, Max Reps in 3 Min',
    sports: ['Weightlifting', 'Powerlifting', 'Boxing', 'Bodyweight & Calisthenics', 'CrossFit', 'Strength Training', 'HIIT', 'Swimming'],
    formatPresets: ['Open Division', 'Weight-Class Bracket', 'Freestyle / Skill Battle', 'Max Reps Challenge', 'Timed WOD Circuit'],
  },
  {
    id: 'sports',
    label: 'Team & Court Sports',
    shortLabel: 'Sports',
    subtitle: 'Football, Badminton, Basketball, Cricket, Tennis, Table Tennis & indoor/outdoor matches or cups.',
    locationLabel: 'Court / Turf / Stadium',
    locationPlaceholder: 'e.g., City Sports Complex Turf 2',
    meetingPointLabel: 'Court / Field Entrance',
    meetingPointPlaceholder: 'e.g., East Court #3 entrance',
    formatLabel: 'Match / Team Format',
    formatPlaceholder: 'e.g., 5v5 Knockout, Singles & Doubles',
    sports: ['Football / Soccer', 'Badminton', 'Basketball', 'Cricket', 'Tennis', 'Volleyball', 'Table Tennis', 'Pickleball'],
    formatPresets: ['Knockout Tournament', 'Singles & Doubles', '5v5 / Team League', 'Friendly Community Match'],
  },
];

export const EVENT_FORMAT_OPTIONS: {
  id: EventFormat;
  label: string;
  description: string;
}[] = [
  { id: 'social', label: 'Social', description: 'Community meetup, casual group session, or friendly play.' },
  { id: 'workout', label: 'Workout', description: 'Structured training, coached intervals, or group conditioning.' },
  { id: 'competition', label: 'Competition', description: 'Timed race, bracket tournament, lift meet, or scored contest.' },
];

export const EVENT_MODE_OPTIONS: {
  id: EventMode;
  label: string;
  description: string;
}[] = [
  { id: 'in_person', label: 'In-Person', description: 'Meet physically at a venue, court, gym, or start line.' },
  { id: 'virtual', label: 'Virtual', description: 'Join remotely from anywhere with attendee-only access info.' },
  { id: 'hybrid', label: 'Hybrid', description: 'Physical venue plus remote virtual participation.' },
];

export const EVENT_ENVIRONMENT_OPTIONS: {
  id: EventEnvironment;
  label: string;
}[] = [
  { id: 'outdoor', label: 'Outdoor' },
  { id: 'indoor', label: 'Indoor' },
  { id: 'mixed', label: 'Indoor & Outdoor' },
];

export const EVENT_VISIBILITY_OPTIONS: {
  id: EventVisibility;
  label: string;
  description: string;
}[] = [
  {
    id: 'public',
    label: 'Public (Discoverable)',
    description: 'Visible in Events discovery and open to link sharing.',
  },
  {
    id: 'unlisted',
    label: 'Unlisted (Link Only)',
    description: 'Hidden from public browse; accessible only to people with the link.',
  },
  {
    id: 'members_only',
    label: 'Club Members Only',
    description: 'Strictly hidden from non-members, including venue, roster, and meeting details.',
  },
];

export function getEventCategoryMeta(category?: EventCategory): EventCategoryMeta {
  return EVENT_CATEGORIES.find((c) => c.id === category) || EVENT_CATEGORIES[0];
}

export interface EventPrivateVirtualDetails {
  virtualMeetingUrl?: string;
  virtualMeetingDetails?: string;
  updatedAt: number;
  updatedByUserId: string;
}

export interface RunningEvent {
  id: string;
  title: string;
  description: string;
  coverPhotoUrl?: string;
  posterUrl?: string;
  // Sport & Category
  eventCategory: EventCategory;
  sportId?: string | null;
  sportName: string;
  formatDetails?: string;
  environment?: EventEnvironment;
  // Separated canonical concepts
  eventFormat: EventFormat;
  eventMode: EventMode;
  visibility: EventVisibility;
  registrationType: EventRegistrationType;
  // Host
  hostType: 'community' | 'organization';
  communityId?: string | null;
  communityName?: string | null;
  organizationName?: string | null;
  hostUserId: string;
  hostName: string;
  hostPhotoUrl?: string;
  hostIsParticipating?: boolean;
  // Legacy mirrors kept synced for backward compatibility
  eventType?: 'in_person' | 'virtual' | 'hybrid' | 'race_challenge';
  isPublic: boolean;
  clubPrivacy?: 'public' | 'private' | 'invite_only' | null;
  clubEventKind?: 'social' | 'workout' | 'competition' | 'group_run' | 'training' | 'race' | null;
  // Schedule & Timezone
  date: number; // Exact UTC epoch ms
  startAtUtc?: number; // Explicit alias for UTC start ms
  startDateStr?: string; // YYYY-MM-DD in event timezone
  startTime24?: string; // HH:mm in event timezone
  time: string; // Human display e.g. "06:30 AM"
  timezone: string; // Valid IANA timezone identifier
  // Location & Virtual public summary
  location: string;
  locationLat?: number | null;
  locationLng?: number | null;
  meetingPoint?: string;
  virtualPlatform?: string; // Public-safe platform label e.g. "Zoom" or "Live Stream"
  hasVirtualDetails?: boolean; // True when /privateDetails/virtual holds restricted join details
  // Distance & Optional Details
  distance: number; // in km (used for 'distance' events; 0 for non_track/sports)
  distanceLabel?: string;
  targetPace?: string;
  surface?: string;
  paceGroups?: string;
  routeSummary?: string;
  changeNotice?: string;
  lastChangedAt?: number | null;
  // Registration, Capacity & Waitlist
  requiresApproval?: boolean;
  registrationDeadline?: number | null;
  registrationClosed?: boolean;
  maxParticipants?: number; // 0 = unlimited, or 2..5000
  waitlistEnabled?: boolean;
  waitlistWindowHours?: EventWaitlistWindowHours;
  attendeeCount: number; // Confirmed seats only (registered + checked_in + attended + active waitlist_offered)
  interestedCount?: number;
  waitlistCount?: number;
  offeredCount?: number;
  pendingRequestCount?: number;
  admittedCount?: number;
  checkedInCount?: number;
  // Optional organizer-provided waiver
  waiverText?: string;
  waiverVersion?: number | null;
  // Lifecycle
  status: LegacyEventLifecycleStatus;
  startedAt?: number | null;
  startedByUserId?: string;
  startedByName?: string;
  endedAt?: number | null;
  eventDurationSec?: number | null;
  completedAt?: number;
  concludedAt?: number;
  concludedByName?: string;
  cancelledAt?: number | null;
  cancelledByName?: string;
  cancelReason?: string;
  finisherCount?: number;
  podiumWinners?: PodiumWinnerSummary[];
  podiumPublishedAt?: number | null;
  podiumPublishedByName?: string;
  createdAt: number;
  updatedAt?: number;
  // Client-hydrated viewer registration state
  userRsvp?: 'going' | 'interested' | null;
  userJoinStatus?: EventJoinStatus;
  userAttendeeStatus?: EventAttendeeStatus | null;
  userWaitlistOfferExpiresAt?: number | null;
  hasUserFinished?: boolean;
  userResult?: EventRaceResult;
}

export interface EventAttendee {
  id: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  status: LegacyEventAttendeeStatus;
  targetPace?: string;
  runnerNotes?: string;
  bibNumber?: string;
  requestedAt?: number;
  respondedAt?: number;
  respondedByName?: string;
  rsvpAt?: number;
  updatedAt?: number;
  // Waitlist fields
  waitlistedAt?: number | null;
  offeredAt?: number | null;
  offerExpiresAt?: number | null;
  offerExpiredAt?: number | null;
  // Check-in & attendance fields
  checkedInAt?: number | null;
  checkedInByUserId?: string | null;
  checkedInByName?: string | null;
  attendanceMarkedAt?: number | null;
  attendanceMarkedByName?: string | null;
  // Waiver acceptance
  waiverAcceptedVersion?: number | null;
  waiverAcceptedAt?: number | null;
  // Explicit activity link (member-controlled)
  linkedActivityId?: string | null;
  linkedActivityType?: 'run' | 'training' | null;
  linkedActivityTitle?: string | null;
  linkedActivitySummary?: string | null;
  showLinkedActivity?: boolean;
}

export interface EventRaceResult {
  id: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  userCountry?: string;
  eventCategory?: EventCategory;
  // Distance metrics (distance events)
  distance: number;
  duration: number;
  pace: number;
  speed?: number;
  // Non-distance / competition metrics (strength, combat, team/racquet)
  score?: number;
  weightKg?: number | null;
  reps?: number | null;
  matchScore?: string;
  division?: string;
  resultNote?: string;
  activityMode?: 'solo' | 'duo';
  partnerName?: string;
  partnerUserId?: string;
  linkedActivityId?: string | null;
  linkedActivityType?: 'run' | 'training' | null;
  completedAt: number;
  hasCompletedTarget?: boolean;
  rank?: number;
  prizeCategory?: 'first_prize' | 'second_prize' | 'third_prize' | 'participation';
  prizeLabel?: string;
}

export interface PodiumWinnerSummary {
  rank: 1 | 2 | 3 | number;
  prize: 'first_prize' | 'second_prize' | 'third_prize';
  prizeLabel: string;
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  resultNote?: string;
  isGuest?: boolean;
  // Legacy optional fields kept for backward compatibility
  distance?: number;
  duration?: number;
  pace?: number;
  speed?: number;
  score?: number;
  activityMode?: 'solo' | 'duo';
  partnerName?: string;
}

export interface CoverThemeItem {
  id: string;
  label: string;
  category: 'distance' | 'non_track' | 'sports' | 'glass' | 'minimal';
  url: string;
}

const encodeSvgDataUri = (svg: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

export const SPORT_POSTER_PRESETS: CoverThemeItem[] = [
  // Distance-Covering Presets
  {
    id: 'poster-marathon-dawn',
    label: 'City Marathon Dawn',
    category: 'distance',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0B1633"/><stop offset="52%" stop-color="#1E3A8A"/><stop offset="100%" stop-color="#090D16"/></linearGradient><radialGradient id="glow" cx="78%" cy="22%" r="55%"><stop offset="0%" stop-color="#60A5FA" stop-opacity="0.45"/><stop offset="100%" stop-color="#1E3A8A" stop-opacity="0"/></radialGradient></defs><rect width="960" height="540" fill="url(#bg)"/><rect width="960" height="540" fill="url(#glow)"/><path d="M0 420 Q240 310 480 370 T960 280 L960 540 L0 540 Z" fill="#0A0E1A" opacity="0.82"/><path d="M-20 470 Q260 355 520 405 T980 315" fill="none" stroke="#93C5FD" stroke-width="4" stroke-dasharray="14 12" opacity="0.72"/><path d="M-20 495 Q260 385 520 432 T980 345" fill="none" stroke="#2554C6" stroke-width="8" opacity="0.85"/><circle cx="755" cy="128" r="52" fill="#3B82F6" opacity="0.24"/><circle cx="755" cy="128" r="24" fill="#DBEAFE" opacity="0.85"/><g opacity="0.16" stroke="#FFFFFF" stroke-width="1"><line x1="60" y1="80" x2="360" y2="80"/><line x1="60" y1="108" x2="260" y2="108"/></g></svg>`
    ),
  },
  {
    id: 'poster-cycling-peloton',
    label: 'Road Cycling Circuit',
    category: 'distance',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#090A0F"/><stop offset="50%" stop-color="#1A2238"/><stop offset="100%" stop-color="#2554C6"/></linearGradient></defs><rect width="960" height="540" fill="url(#bg)"/><circle cx="720" cy="310" r="150" fill="none" stroke="#60A5FA" stroke-width="3" opacity="0.32"/><circle cx="720" cy="310" r="108" fill="none" stroke="#93C5FD" stroke-width="2" stroke-dasharray="10 10" opacity="0.45"/><circle cx="720" cy="310" r="22" fill="#2554C6" stroke="#DBEAFE" stroke-width="3"/><path d="M0 435 L960 220" stroke="#3B82F6" stroke-width="5" opacity="0.55"/><path d="M0 465 L960 250" stroke="#FFFFFF" stroke-width="2" stroke-dasharray="20 14" opacity="0.38"/><path d="M0 510 L960 295 L960 540 L0 540 Z" fill="#07090F" opacity="0.78"/></svg>`
    ),
  },
  {
    id: 'poster-trail-summit',
    label: 'Trail & Horizon Run',
    category: 'distance',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#121826"/><stop offset="55%" stop-color="#1E293B"/><stop offset="100%" stop-color="#0F172A"/></linearGradient><radialGradient id="sun" cx="72%" cy="32%" r="42%"><stop offset="0%" stop-color="#F59E0B" stop-opacity="0.58"/><stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/></radialGradient></defs><rect width="960" height="540" fill="url(#sky)"/><rect width="960" height="540" fill="url(#sun)"/><polygon points="0,420 220,230 430,360 660,185 960,390 960,540 0,540" fill="#0B1120" opacity="0.88"/><polygon points="0,470 310,315 560,425 810,280 960,360 960,540 0,540" fill="#070A12"/><path d="M180 540 Q380 430 520 445 T880 350" fill="none" stroke="#FBBF24" stroke-width="4" opacity="0.72"/></svg>`
    ),
  },
  // Strength & Non-Track Presets
  {
    id: 'poster-iron-arena',
    label: 'Weightlifting Arena',
    category: 'non_track',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#121214"/><stop offset="50%" stop-color="#1F1D24"/><stop offset="100%" stop-color="#09090B"/></linearGradient><radialGradient id="spot" cx="50%" cy="22%" r="58%"><stop offset="0%" stop-color="#F97316" stop-opacity="0.34"/><stop offset="100%" stop-color="#09090B" stop-opacity="0"/></radialGradient></defs><rect width="960" height="540" fill="url(#bg)"/><rect width="960" height="540" fill="url(#spot)"/><line x1="170" y1="270" x2="790" y2="270" stroke="#E4E4E7" stroke-width="10" stroke-linecap="round" opacity="0.82"/><rect x="210" y="170" width="38" height="200" rx="10" fill="#27272A" stroke="#F97316" stroke-width="3"/><rect x="258" y="196" width="28" height="148" rx="8" fill="#3F3F46" stroke="#A1A1AA" stroke-width="2"/><rect x="712" y="170" width="38" height="200" rx="10" fill="#27272A" stroke="#F97316" stroke-width="3"/><rect x="674" y="196" width="28" height="148" rx="8" fill="#3F3F46" stroke="#A1A1AA" stroke-width="2"/><rect x="0" y="420" width="960" height="120" fill="#09090B" opacity="0.72"/></svg>`
    ),
  },
  {
    id: 'poster-calisthenics-park',
    label: 'Calisthenics Jam',
    category: 'non_track',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#091315"/><stop offset="55%" stop-color="#102A30"/><stop offset="100%" stop-color="#090B0E"/></linearGradient><radialGradient id="g" cx="70%" cy="26%" r="50%"><stop offset="0%" stop-color="#2DD4BF" stop-opacity="0.32"/><stop offset="100%" stop-color="#091315" stop-opacity="0"/></radialGradient></defs><rect width="960" height="540" fill="url(#bg)"/><rect width="960" height="540" fill="url(#g)"/><g stroke="#5EEAD4" stroke-width="6" stroke-linecap="round" opacity="0.55"><line x1="210" y1="130" x2="210" y2="480"/><line x1="750" y1="130" x2="750" y2="480"/><line x1="170" y1="165" x2="790" y2="165"/><line x1="210" y1="265" x2="460" y2="265" opacity="0.45"/><line x1="500" y1="265" x2="750" y2="265" opacity="0.45"/></g><rect x="0" y="455" width="960" height="85" fill="#05080A" opacity="0.8"/></svg>`
    ),
  },
  {
    id: 'poster-conditioning-open',
    label: 'Strength & Conditioning',
    category: 'non_track',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#14090B"/><stop offset="52%" stop-color="#3B0D16"/><stop offset="100%" stop-color="#0B0A0D"/></linearGradient></defs><rect width="960" height="540" fill="url(#bg)"/><polygon points="560,60 880,60 720,480 400,480" fill="#FB7185" opacity="0.14"/><polygon points="640,95 920,95 760,480 480,480" fill="none" stroke="#FB7185" stroke-width="2" opacity="0.42"/><circle cx="705" cy="270" r="88" fill="none" stroke="#FDA4AF" stroke-width="3" opacity="0.5"/></svg>`
    ),
  },
  // Team & Court Sports Presets
  {
    id: 'poster-floodlit-pitch',
    label: 'Floodlit Pitch & Turf',
    category: 'sports',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#071A12"/><stop offset="52%" stop-color="#0B3B24"/><stop offset="100%" stop-color="#06140E"/></linearGradient><radialGradient id="light" cx="50%" cy="18%" r="60%"><stop offset="0%" stop-color="#34D399" stop-opacity="0.34"/><stop offset="100%" stop-color="#071A12" stop-opacity="0"/></radialGradient></defs><rect width="960" height="540" fill="url(#bg)"/><rect width="960" height="540" fill="url(#light)"/><g fill="none" stroke="#A7F3D0" stroke-width="3" opacity="0.48"><rect x="95" y="75" width="770" height="390" rx="8"/><line x1="480" y1="75" x2="480" y2="465"/><circle cx="480" cy="270" r="78"/><circle cx="480" cy="270" r="7" fill="#A7F3D0"/><rect x="95" y="165" width="110" height="210"/><rect x="755" y="165" width="110" height="210"/></g></svg>`
    ),
  },
  {
    id: 'poster-indoor-court',
    label: 'Court Championship',
    category: 'sports',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#17112B"/><stop offset="52%" stop-color="#2E1A5C"/><stop offset="100%" stop-color="#0D0A17"/></linearGradient></defs><rect width="960" height="540" fill="url(#bg)"/><g fill="none" stroke="#C4B5FD" stroke-width="3" opacity="0.46"><rect x="115" y="85" width="730" height="370" rx="6"/><line x1="480" y1="85" x2="480" y2="455" stroke-dasharray="10 8"/><line x1="255" y1="85" x2="255" y2="455"/><line x1="705" y1="85" x2="705" y2="455"/><line x1="115" y1="270" x2="845" y2="270" opacity="0.35"/></g><circle cx="725" cy="140" r="90" fill="#8B5CF6" opacity="0.22"/></svg>`
    ),
  },
  {
    id: 'poster-stadium-cup',
    label: 'Community Sports Cup',
    category: 'sports',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0B1324"/><stop offset="50%" stop-color="#172554"/><stop offset="100%" stop-color="#090C14"/></linearGradient><radialGradient id="gold" cx="76%" cy="28%" r="48%"><stop offset="0%" stop-color="#FBBF24" stop-opacity="0.38"/><stop offset="100%" stop-color="#172554" stop-opacity="0"/></radialGradient></defs><rect width="960" height="540" fill="url(#bg)"/><rect width="960" height="540" fill="url(#gold)"/><path d="M120 440 A360 360 0 0 1 840 440" fill="none" stroke="#60A5FA" stroke-width="3" opacity="0.35"/><path d="M195 440 A285 285 0 0 1 765 440" fill="none" stroke="#FCD34D" stroke-width="2" opacity="0.48"/></svg>`
    ),
  },
];

export const EMBER_GLASS_COVER_THEMES: CoverThemeItem[] = [
  {
    id: 'ember-smoked-glass',
    label: 'Ember Smoked Glass',
    category: 'glass',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480"><defs><radialGradient id="g1" cx="50%" cy="28%" r="72%"><stop offset="0%" stop-color="#F2641E"/><stop offset="48%" stop-color="#B93607"/><stop offset="100%" stop-color="#1A0904"/></radialGradient><radialGradient id="g2" cx="24%" cy="76%" r="54%"><stop offset="0%" stop-color="#FF8A4C" stop-opacity="0.62"/><stop offset="100%" stop-color="#140805" stop-opacity="0"/></radialGradient><linearGradient id="glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1C100C" stop-opacity="0.58"/><stop offset="100%" stop-color="#0B0808" stop-opacity="0.72"/></linearGradient></defs><rect width="800" height="480" fill="url(#g1)"/><rect width="800" height="480" fill="url(#g2)"/><ellipse cx="400" cy="248" rx="145" ry="190" fill="#120805" opacity="0.62"/><rect x="92" y="108" width="616" height="264" rx="44" fill="url(#glass)" stroke="rgba(255,220,196,0.34)" stroke-width="2"/></svg>`
    ),
  },
  {
    id: 'solar-obsidian-glass',
    label: 'Solar Obsidian',
    category: 'glass',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#EA580C"/><stop offset="52%" stop-color="#7C2D12"/><stop offset="100%" stop-color="#0F0908"/></linearGradient><radialGradient id="orb" cx="76%" cy="22%" r="45%"><stop offset="0%" stop-color="#FDBA74" stop-opacity="0.72"/><stop offset="100%" stop-color="#EA580C" stop-opacity="0"/></radialGradient></defs><rect width="800" height="480" fill="url(#bg)"/><rect width="800" height="480" fill="url(#orb)"/><path d="M0 360 Q220 270 430 330 T800 285 L800 480 L0 480 Z" fill="#120A08" opacity="0.58"/></svg>`
    ),
  },
  {
    id: 'obsidian-royal-minimal',
    label: 'Obsidian Royal',
    category: 'minimal',
    url: encodeSvgDataUri(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 480"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0B0F1A"/><stop offset="55%" stop-color="#172554"/><stop offset="100%" stop-color="#0A0A0A"/></linearGradient></defs><rect width="800" height="480" fill="url(#bg)"/><circle cx="630" cy="140" r="180" fill="#2554C6" opacity="0.24"/><circle cx="190" cy="360" r="160" fill="#60A5FA" opacity="0.1"/></svg>`
    ),
  },
];

export const DEFAULT_EMBER_COVER_URL = SPORT_POSTER_PRESETS[0].url;

export function getDefaultPosterForCategory(category?: EventCategory): string {
  const match = SPORT_POSTER_PRESETS.find((p) => p.category === category);
  return match?.url || SPORT_POSTER_PRESETS[0].url;
}

export const ALL_COVER_THEMES: CoverThemeItem[] = [
  ...SPORT_POSTER_PRESETS,
  ...EMBER_GLASS_COVER_THEMES,
];

export const EVENT_COVER_PRESETS = SPORT_POSTER_PRESETS;

export const DISTANCE_PRESETS = [
  { label: '3K', distance: 3 },
  { label: '5K', distance: 5 },
  { label: '10K', distance: 10 },
  { label: '21.1K', distance: 21.1 },
  { label: '42.2K', distance: 42.2 },
  { label: 'Open', distance: 0 },
];
