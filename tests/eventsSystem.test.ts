import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVENT_SPORT_CATALOG,
  computeWaitlistReconciliation,
  doesAttendeeNeedWaiverAcceptance,
  findEventSportByNameOrId,
  formatEventDateInTimezone,
  formatEventTimeInTimezone,
  getEventSportsForCategory,
  haversineKm,
  inferClubDefaultEventCategory,
  inferClubDefaultEventSport,
  isAuthorizedAttendeeStatus,
  isSeatOccupyingStatus,
  isValidIanaTimezone,
  normalizeAttendeeDoc,
  normalizeAttendeeStatus,
  normalizeEventDoc,
  normalizeEventFormat,
  normalizeEventLifecycleStatus,
  normalizeEventMode,
  normalizeEventVisibility,
  parseTimeStringTo24h,
  resolveEventStartUtcMs,
  validateEventDraftInput,
} from '../src/utils/eventNormalization';
import type { EventAttendee } from '../src/types/event';

const FUTURE_NOW = Date.UTC(2026, 5, 1, 12, 0, 0);

test('1. Sports catalog covers all app sports across distance, non_track, and sports categories', () => {
  assert.ok(EVENT_SPORT_CATALOG.length >= 60, 'Should pull comprehensive sports catalog from MAP_ACTIVITY_OPTIONS');

  const distanceSports = getEventSportsForCategory('distance');
  const nonTrackSports = getEventSportsForCategory('non_track');
  const teamCourtSports = getEventSportsForCategory('sports');

  assert.ok(distanceSports.some((s) => s.id === 'running'));
  assert.ok(distanceSports.some((s) => s.id === 'marathon'));
  assert.ok(distanceSports.some((s) => s.id === 'trail_running'));
  assert.ok(distanceSports.some((s) => s.id === 'cycling'));

  assert.ok(nonTrackSports.some((s) => s.id === 'weightlifting'));
  assert.ok(nonTrackSports.some((s) => s.id === 'boxing'));
  assert.ok(nonTrackSports.some((s) => s.id === 'bodyweight'));
  assert.ok(nonTrackSports.some((s) => s.id === 'crossfit'));

  assert.ok(teamCourtSports.some((s) => s.id === 'football'));
  assert.ok(teamCourtSports.some((s) => s.id === 'badminton'));
  assert.ok(teamCourtSports.some((s) => s.id === 'table_tennis'));
  assert.ok(teamCourtSports.some((s) => s.id === 'tennis'));

  const wl = findEventSportByNameOrId('Weightlifting');
  assert.ok(wl);
  assert.equal(wl.eventCategory, 'non_track');
  assert.equal(wl.defaultEnvironment, 'indoor');
  assert.equal(wl.supportsDistance, false);
});

test('2. Club default category & sport inference respects club sport while allowing override', () => {
  assert.equal(inferClubDefaultEventCategory('running'), 'distance');
  assert.equal(inferClubDefaultEventCategory('cycling'), 'distance');
  assert.equal(inferClubDefaultEventCategory('weightlifting'), 'non_track');
  assert.equal(inferClubDefaultEventCategory('boxing'), 'non_track');
  assert.equal(inferClubDefaultEventCategory('badminton'), 'sports');
  assert.equal(inferClubDefaultEventCategory('football'), 'sports');

  const clubDefault = inferClubDefaultEventSport('badminton');
  assert.equal(clubDefault.category, 'sports');
  assert.equal(clubDefault.sportId, 'badminton');
  assert.equal(clubDefault.environment, 'indoor');
});

test('3. Exact time parsing handles 24h and 12h AM/PM accurately without approximation', () => {
  assert.deepEqual(parseTimeStringTo24h('06:30'), { hour: 6, minute: 30, time24: '06:30', time12: '06:30 AM' });
  assert.deepEqual(parseTimeStringTo24h('18:45'), { hour: 18, minute: 45, time24: '18:45', time12: '06:45 PM' });
  assert.deepEqual(parseTimeStringTo24h('12:00 AM'), { hour: 0, minute: 0, time24: '00:00', time12: '12:00 AM' });
  assert.deepEqual(parseTimeStringTo24h('12:30 PM'), { hour: 12, minute: 30, time24: '12:30', time12: '12:30 PM' });
  assert.deepEqual(parseTimeStringTo24h('7:15 pm'), { hour: 19, minute: 15, time24: '19:15', time12: '07:15 PM' });
  assert.equal(parseTimeStringTo24h('25:99'), null);
  assert.equal(parseTimeStringTo24h('invalid'), null);
});

test('4. Timezone & DST resolution produces exact UTC timestamps and formats correctly', () => {
  assert.equal(isValidIanaTimezone('America/New_York'), true);
  assert.equal(isValidIanaTimezone('Asia/Kolkata'), true);
  assert.equal(isValidIanaTimezone('Invalid/Zone'), false);

  // Winter (EST = UTC-5): 2026-01-15 06:30 -> 11:30 UTC
  const winter = resolveEventStartUtcMs('2026-01-15', '06:30', 'America/New_York');
  assert.ok(winter);
  assert.equal(new Date(winter.startAtUtc).toISOString(), '2026-01-15T11:30:00.000Z');

  // Summer (EDT = UTC-4): 2026-07-15 06:30 -> 10:30 UTC
  const summer = resolveEventStartUtcMs('2026-07-15', '06:30', 'America/New_York');
  assert.ok(summer);
  assert.equal(new Date(summer.startAtUtc).toISOString(), '2026-07-15T10:30:00.000Z');

  // IST (+05:30): 2026-07-15 06:30 -> 01:00 UTC
  const ist = resolveEventStartUtcMs('2026-07-15', '06:30', 'Asia/Kolkata');
  assert.ok(ist);
  assert.equal(new Date(ist.startAtUtc).toISOString(), '2026-07-15T01:00:00.000Z');

  assert.match(formatEventDateInTimezone(summer.startAtUtc, 'America/New_York'), /Jul 15, 2026/);
  assert.match(formatEventTimeInTimezone(summer.startAtUtc, 'America/New_York'), /6:30 AM/);
});

test('5. Validation enforces format/mode/location, custom sport <= 40 chars, capacity, deadline, and blocks paid', () => {
  const baseValid = {
    title: 'City Sunrise 10K',
    eventCategory: 'distance' as const,
    sportName: 'Running',
    eventFormat: 'competition' as const,
    eventMode: 'in_person' as const,
    visibility: 'public' as const,
    environment: 'outdoor' as const,
    registrationType: 'free' as const,
    hostType: 'organization' as const,
    dateStr: '2026-07-15',
    timeInput: '06:15',
    timezone: 'UTC',
    location: 'Marina Pier',
    locationLat: 13.05,
    locationLng: 80.28,
    maxParticipantsRaw: '100',
    now: FUTURE_NOW,
  };

  assert.equal(validateEventDraftInput(baseValid).valid, true);

  // Paid registration must be rejected while disabled
  const paidRes = validateEventDraftInput({ ...baseValid, registrationType: 'paid' });
  assert.equal(paidRes.valid, false);
  assert.match(paidRes.error || '', /updated soon/i);

  // Custom sport > 40 chars rejected
  const longCustom = validateEventDraftInput({ ...baseValid, customSport: 'A'.repeat(41) });
  assert.equal(longCustom.valid, false);

  // In-person event with no venue text and no pin rejected
  const noVenue = validateEventDraftInput({
    ...baseValid,
    eventMode: 'in_person',
    location: '',
    locationLat: null,
    locationLng: null,
  });
  assert.equal(noVenue.valid, false);

  // Virtual event does NOT require map pin or physical venue
  const virtualOk = validateEventDraftInput({
    ...baseValid,
    eventMode: 'virtual',
    location: '',
    locationLat: null,
    locationLng: null,
    virtualPlatform: 'Zoom',
    virtualMeetingUrl: 'https://zoom.us/j/123456',
  });
  assert.equal(virtualOk.valid, true);

  // Independent organizer cannot pick members_only
  const indMembersOnly = validateEventDraftInput({
    ...baseValid,
    hostType: 'organization',
    visibility: 'members_only',
  });
  assert.equal(indMembersOnly.valid, false);

  // Past start time rejected for publish, allowed for draft
  const pastPublish = validateEventDraftInput({ ...baseValid, dateStr: '2026-05-01', isDraft: false });
  assert.equal(pastPublish.valid, false);
  const pastDraft = validateEventDraftInput({ ...baseValid, dateStr: '2026-05-01', isDraft: true });
  assert.equal(pastDraft.valid, true);

  // Registration deadline after start rejected
  const badDeadline = validateEventDraftInput({
    ...baseValid,
    registrationDeadlineDateStr: '2026-07-16',
    registrationDeadlineTimeInput: '10:00',
  });
  assert.equal(badDeadline.valid, false);

  // Invalid capacity (1 or 9999) rejected
  assert.equal(validateEventDraftInput({ ...baseValid, maxParticipantsRaw: '1' }).valid, false);
  assert.equal(validateEventDraftInput({ ...baseValid, maxParticipantsRaw: '5001' }).valid, false);
  assert.equal(validateEventDraftInput({ ...baseValid, maxParticipantsRaw: '0' }).valid, true);
});

test('6. Capacity & FIFO waitlist reconciliation expires stale offers and promotes in strict order', () => {
  const now = 1_700_000_000_000;
  const makeAtt = (overrides: Partial<EventAttendee>): EventAttendee => ({
    id: overrides.userId || 'u',
    userId: overrides.userId || 'u',
    userName: overrides.userName || 'Athlete',
    status: overrides.status || 'registered',
    rsvpAt: overrides.rsvpAt ?? now - 10000,
    ...overrides,
  });

  // Capacity = 3:
  // u1: registered (seat 1)
  // u2: waitlist_offered (EXPIRED -> should be cancelled & freed)
  // u3: interested (does NOT occupy a seat!)
  // u4: waitlisted at t=200 (2nd in queue)
  // u5: waitlisted at t=100 (1st in queue -> must be promoted first!)
  // u6: waitlisted at t=300 (3rd in queue -> stays waitlisted since only 2 seats open: 3 - 1 = 2)
  const attendees: EventAttendee[] = [
    makeAtt({ userId: 'u1', status: 'registered' }),
    makeAtt({ userId: 'u2', status: 'waitlist_offered', offerExpiresAt: now - 1000 }),
    makeAtt({ userId: 'u3', status: 'interested' }),
    makeAtt({ userId: 'u4', status: 'waitlisted', waitlistedAt: 200 }),
    makeAtt({ userId: 'u5', status: 'waitlisted', waitlistedAt: 100 }),
    makeAtt({ userId: 'u6', status: 'waitlisted', waitlistedAt: 300 }),
  ];

  const plan = computeWaitlistReconciliation(attendees, 3, true, now);
  assert.deepEqual(plan.expiredUserIds, ['u2']);
  assert.deepEqual(plan.promoteUserIds, ['u5', 'u4']);
  assert.equal(plan.nextSeatCount, 3);
  assert.equal(plan.nextWaitlistCount, 1);
  assert.equal(plan.nextOfferedCount, 2);

  // Seat occupation rules
  assert.equal(isSeatOccupyingStatus('registered', null, now), true);
  assert.equal(isSeatOccupyingStatus('checked_in', null, now), true);
  assert.equal(isSeatOccupyingStatus('interested', null, now), false);
  assert.equal(isSeatOccupyingStatus('waitlisted', null, now), false);
  assert.equal(isSeatOccupyingStatus('waitlist_offered', now + 60000, now), true);
  assert.equal(isSeatOccupyingStatus('waitlist_offered', now - 1, now), false);

  // Authorized attendee status for virtual details
  assert.equal(isAuthorizedAttendeeStatus('registered'), true);
  assert.equal(isAuthorizedAttendeeStatus('checked_in'), true);
  assert.equal(isAuthorizedAttendeeStatus('attended'), true);
  assert.equal(isAuthorizedAttendeeStatus('interested'), false);
  assert.equal(isAuthorizedAttendeeStatus('waitlisted'), false);
  assert.equal(isAuthorizedAttendeeStatus('awaiting_approval'), false);
});

test('7. Waiver versioning requires initial acceptance and re-acceptance when version increments', () => {
  const evtV1 = { waiverText: 'Run safely at your own risk.', waiverVersion: 1 };
  const evtV2 = { waiverText: 'Updated safety waiver.', waiverVersion: 2 };
  const evtNone = { waiverText: '', waiverVersion: null };

  assert.equal(doesAttendeeNeedWaiverAcceptance(evtNone, null), false);
  assert.equal(doesAttendeeNeedWaiverAcceptance(evtV1, null), true);
  assert.equal(doesAttendeeNeedWaiverAcceptance(evtV1, { waiverAcceptedVersion: 1 }), false);
  assert.equal(doesAttendeeNeedWaiverAcceptance(evtV2, { waiverAcceptedVersion: 1 }), true);
  assert.equal(doesAttendeeNeedWaiverAcceptance(evtV2, { waiverAcceptedVersion: 2 }), false);
});

test('8. Legacy event & attendee records migrate cleanly into separated canonical fields', () => {
  // Legacy club race with old enums ('race', 'race_challenge', 'advertised', 'accepted', 'going')
  assert.equal(normalizeEventFormat(undefined, 'group_run'), 'social');
  assert.equal(normalizeEventFormat(undefined, 'training'), 'workout');
  assert.equal(normalizeEventFormat(undefined, 'race'), 'competition');
  assert.equal(normalizeEventMode(undefined, 'race_challenge', true), 'hybrid');
  assert.equal(normalizeEventMode(undefined, 'race_challenge', false), 'virtual');
  assert.equal(normalizeEventVisibility(undefined, false, 'club_1'), 'members_only');
  assert.equal(normalizeEventVisibility(undefined, false, null), 'unlisted');
  assert.equal(normalizeEventVisibility(undefined, true, 'club_1'), 'public');
  assert.equal(normalizeEventLifecycleStatus('advertised'), 'upcoming');
  assert.equal(normalizeEventLifecycleStatus('happening_today'), 'upcoming');
  assert.equal(normalizeAttendeeStatus('accepted'), 'registered');
  assert.equal(normalizeAttendeeStatus('going'), 'registered');
  assert.equal(normalizeAttendeeStatus('pending'), 'awaiting_approval');
  assert.equal(normalizeAttendeeStatus('rejected'), 'cancelled');

  // Full document migration for a non-track weightlifting event must zero out distance
  const normalized = normalizeEventDoc('legacy_1', {
    title: 'Iron Classic Open',
    eventCategory: 'non_track',
    sportName: 'Weightlifting',
    clubEventKind: 'race',
    eventType: 'in_person',
    isPublic: false,
    communityId: 'club_iron',
    distance: 5, // legacy bogus distance on non_track should be zeroed
    status: 'advertised',
    date: FUTURE_NOW + 86400000,
    createdAt: FUTURE_NOW,
  });

  assert.equal(normalized.eventFormat, 'competition');
  assert.equal(normalized.eventMode, 'in_person');
  assert.equal(normalized.visibility, 'members_only');
  assert.equal(normalized.environment, 'indoor');
  assert.equal(normalized.distance, 0);
  assert.equal(normalized.registrationType, 'free');

  const att = normalizeAttendeeDoc('u1', { userId: 'u1', userName: 'Sam', status: 'going', rsvpAt: FUTURE_NOW });
  assert.equal(att.status, 'registered');
});

test('9. Haversine distance calculation works accurately for location radius filtering', () => {
  // Approx distance between Chennai Central and Marina Beach (~4 km)
  const km = haversineKm(13.0827, 80.2707, 13.05, 80.2824);
  assert.ok(km > 3 && km < 5, `Expected ~3.8 km, got ${km}`);
});
