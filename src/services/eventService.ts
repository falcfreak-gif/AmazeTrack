import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import {
  getEventCategoryMeta,
  type EventAttendee,
  type EventCategory,
  type EventEnvironment,
  type EventFormat,
  type EventMode,
  type EventPrivateVirtualDetails,
  type EventRaceResult,
  type EventRegistrationType,
  type EventVisibility,
  type EventWaitlistWindowHours,
  type RunningEvent,
} from '@/src/types/event';
import {
  computeWaitlistReconciliation,
  doesAttendeeNeedWaiverAcceptance,
  getWaitlistWindowMs,
  isSeatOccupyingStatus,
  isValidCoordinates,
  normalizeAttendeeDoc,
  normalizeAttendeeStatus,
  normalizeEventDoc,
  normalizeEventLifecycleStatus,
  validateEventDraftInput,
} from '@/src/utils/eventNormalization';

export type EventNotificationType =
  | 'event_registered'
  | 'event_started'
  | 'event_ended'
  | 'event_podium'
  | 'event_updated'
  | 'event_cancelled'
  | 'event_waitlist_offer'
  | 'event_approval_decision'
  | 'event_reminder_24h';

export interface CreateEventInput {
  title: string;
  description: string;
  posterUrl: string;
  eventCategory: EventCategory;
  sportId?: string | null;
  sportName: string;
  customSport?: string;
  formatDetails: string;
  environment: EventEnvironment;
  eventFormat: EventFormat;
  eventMode: EventMode;
  visibility: EventVisibility;
  registrationType: EventRegistrationType;
  hostType: 'community' | 'organization';
  communityId?: string | null;
  communityName?: string | null;
  clubPrivacy?: 'public' | 'private' | 'invite_only' | null;
  organizationName?: string | null;
  dateStr: string;
  timeInput: string;
  timezone: string;
  location: string;
  locationLat: number | null;
  locationLng: number | null;
  meetingPoint: string;
  virtualPlatform?: string;
  virtualMeetingUrl?: string;
  virtualMeetingDetails?: string;
  distanceKm: number;
  surface?: string;
  paceGroups?: string;
  routeSummary?: string;
  maxParticipantsRaw?: string | number;
  waitlistEnabled?: boolean;
  waitlistWindowHours?: EventWaitlistWindowHours;
  requiresApproval?: boolean;
  registrationDeadlineDateStr?: string;
  registrationDeadlineTimeInput?: string;
  hostIsParticipating: boolean;
  waiverText?: string;
  saveAsDraft?: boolean;
}

export async function sendEventNotification(
  recipientUserId: string,
  actorUser: User,
  payload: {
    type: EventNotificationType;
    eventId: string;
    eventTitle: string;
    sportName?: string;
    location?: string;
    communityId?: string | null;
    message: string;
    dedupeKey?: string;
    extra?: Record<string, any>;
  }
): Promise<void> {
  if (!recipientUserId) return;
  const now = Date.now();
  const baseId = payload.dedupeKey
    ? `${payload.dedupeKey}_${payload.eventId}_${recipientUserId}`
    : `${payload.type}_${now}_${payload.eventId}_${recipientUserId}`;
  const reqId = baseId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);

  try {
    await setDoc(doc(db, 'requests', reqId), {
      id: reqId,
      type: payload.type,
      eventId: payload.eventId,
      eventTitle: payload.eventTitle.slice(0, 120),
      sportName: (payload.sportName || '').slice(0, 60),
      location: (payload.location || '').slice(0, 200),
      communityId: payload.communityId || null,
      fromUserId: actorUser.uid,
      fromUserName: (actorUser.displayName || 'Event Host').slice(0, 100),
      toUserId: recipientUserId,
      status: 'pending',
      message: payload.message.slice(0, 450),
      createdAt: now,
      ...(payload.extra || {}),
    });
  } catch {
    // Non-fatal notification delivery
  }
}

export async function notifyEventUsers(
  recipientIds: string[],
  actorUser: User,
  payload: {
    type: EventNotificationType;
    eventId: string;
    eventTitle: string;
    sportName?: string;
    location?: string;
    communityId?: string | null;
    message: string;
    dedupeKey?: string;
    extra?: Record<string, any>;
  }
): Promise<number> {
  const uniqueIds = Array.from(new Set(recipientIds.filter((uid) => uid && uid !== actorUser.uid)));
  if (uniqueIds.length === 0) return 0;
  await Promise.allSettled(
    uniqueIds.map((uid) => sendEventNotification(uid, actorUser, payload))
  );
  return uniqueIds.length;
}

export async function createEventWithOptionalHostParticipation(
  input: CreateEventInput,
  currentUser: User
): Promise<{ eventId: string; status: 'draft' | 'upcoming' }> {
  const validation = validateEventDraftInput({
    title: input.title,
    eventCategory: input.eventCategory,
    sportName: input.sportName,
    customSport: input.customSport,
    eventFormat: input.eventFormat,
    eventMode: input.eventMode,
    visibility: input.visibility,
    environment: input.environment,
    registrationType: input.registrationType,
    hostType: input.hostType,
    communityId: input.communityId,
    dateStr: input.dateStr,
    timeInput: input.timeInput,
    timezone: input.timezone,
    location: input.location,
    locationLat: input.locationLat,
    locationLng: input.locationLng,
    virtualPlatform: input.virtualPlatform,
    virtualMeetingUrl: input.virtualMeetingUrl,
    maxParticipantsRaw: input.maxParticipantsRaw,
    registrationDeadlineDateStr: input.registrationDeadlineDateStr,
    registrationDeadlineTimeInput: input.registrationDeadlineTimeInput,
    waiverText: input.waiverText,
    isDraft: Boolean(input.saveAsDraft),
  });

  if (!validation.valid || !validation.resolvedStartUtc || !validation.resolvedTime12 || !validation.resolvedTime24) {
    throw new Error(validation.error || 'Please check the event details and try again.');
  }

  const isClubHost = input.hostType === 'community' && Boolean(input.communityId?.trim());
  const commId = isClubHost ? input.communityId!.trim() : null;

  // Verify club admin/owner authority before writing (Firestore rules also enforce this server-side)
  if (isClubHost && commId) {
    const [clubSnap, memberSnap] = await Promise.all([
      getDoc(doc(db, 'communities', commId)),
      getDoc(doc(db, 'communities', commId, 'members', currentUser.uid)),
    ]);
    if (!clubSnap.exists()) {
      throw new Error('The selected host club no longer exists.');
    }
    const isOwner = clubSnap.data()?.ownerId === currentUser.uid;
    const role = memberSnap.exists() ? memberSnap.data()?.role : null;
    if (!isOwner && role !== 'owner' && role !== 'admin') {
      throw new Error('Only a club owner or admin can publish events for this club.');
    }
  }

  const categoryMeta = getEventCategoryMeta(input.eventCategory);
  const resolvedSport = validation.resolvedSportName || categoryMeta.sports[0];
  const resolvedDistance =
    input.eventCategory === 'distance' && Number.isFinite(input.distanceKm) && input.distanceKm > 0
      ? Math.round(input.distanceKm * 10) / 10
      : 0;

  const hasPin = isValidCoordinates(input.locationLat, input.locationLng);
  const safeLocation =
    input.eventMode === 'virtual'
      ? (input.virtualPlatform || '').trim() || 'Virtual Event'
      : input.location.trim() ||
        (hasPin
          ? `Pinned (${input.locationLat!.toFixed(4)}, ${input.locationLng!.toFixed(4)})`
          : 'Venue TBA');

  const trimmedVirtualUrl = (input.virtualMeetingUrl || '').trim().slice(0, 300);
  const trimmedVirtualDetails = (input.virtualMeetingDetails || '').trim().slice(0, 600);
  const hasVirtualDetails =
    input.eventMode !== 'in_person' && Boolean(trimmedVirtualUrl || trimmedVirtualDetails);

  const trimmedWaiver = (input.waiverText || '').trim().slice(0, 1500);
  const waiverVersion = trimmedWaiver ? 1 : null;

  const isDraft = Boolean(input.saveAsDraft);
  const createHostAttendee = !isDraft && Boolean(input.hostIsParticipating);
  const visibility: EventVisibility = isClubHost
    ? input.visibility
    : input.visibility === 'members_only'
    ? 'unlisted'
    : input.visibility;

  const eventRef = doc(collection(db, 'events'));
  const now = Date.now();

  const eventPayload: Record<string, any> = {
    title: input.title.trim().slice(0, 120),
    description:
      input.description.trim().slice(0, 1000) ||
      `Join our ${input.eventFormat} ${resolvedSport.toLowerCase()} event.`,
    coverPhotoUrl: input.posterUrl,
    posterUrl: input.posterUrl,
    eventCategory: input.eventCategory,
    sportId: input.customSport?.trim() ? 'custom' : input.sportId || null,
    sportName: resolvedSport.slice(0, 60),
    formatDetails: (input.formatDetails.trim() || categoryMeta.formatPresets[0]).slice(0, 120),
    environment: input.environment,
    eventFormat: input.eventFormat,
    eventMode: input.eventMode,
    visibility,
    registrationType: 'free' as const,
    hostType: isClubHost ? 'community' : 'organization',
    communityId: commId,
    communityName: isClubHost ? (input.communityName || '').trim().slice(0, 100) || null : null,
    clubPrivacy: isClubHost ? input.clubPrivacy || 'public' : null,
    clubEventKind: isClubHost ? input.eventFormat : null,
    organizationName: !isClubHost
      ? (input.organizationName || '').trim().slice(0, 100) || currentUser.displayName || 'Independent Organizer'
      : null,
    hostUserId: currentUser.uid,
    hostName: (currentUser.displayName || 'Event Host').slice(0, 100),
    hostPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
    hostIsParticipating: Boolean(input.hostIsParticipating),
    eventType: input.eventMode,
    isPublic: !isDraft && visibility === 'public',
    date: validation.resolvedStartUtc,
    startAtUtc: validation.resolvedStartUtc,
    startDateStr: input.dateStr.trim(),
    startTime24: validation.resolvedTime24,
    time: validation.resolvedTime12,
    timezone: input.timezone.trim(),
    location: safeLocation.slice(0, 200),
    locationLat: input.eventMode === 'virtual' ? null : hasPin ? input.locationLat : null,
    locationLng: input.eventMode === 'virtual' ? null : hasPin ? input.locationLng : null,
    meetingPoint: input.eventMode === 'virtual' ? '' : input.meetingPoint.trim().slice(0, 200),
    virtualPlatform:
      input.eventMode === 'in_person' ? '' : (input.virtualPlatform || '').trim().slice(0, 80),
    hasVirtualDetails,
    distance: resolvedDistance,
    distanceLabel:
      input.eventCategory === 'distance'
        ? resolvedDistance > 0
          ? `${resolvedDistance}K ${resolvedSport}`
          : `Open ${resolvedSport}`
        : resolvedSport,
    targetPace: input.eventCategory === 'distance' ? (input.formatDetails.trim() || 'All Levels').slice(0, 80) : '',
    surface: (input.surface || '').trim().slice(0, 60),
    paceGroups: (input.paceGroups || '').trim().slice(0, 160),
    routeSummary: (input.routeSummary || '').trim().slice(0, 200),
    requiresApproval: Boolean(input.requiresApproval),
    registrationDeadline: validation.resolvedDeadlineUtc ?? null,
    registrationClosed: false,
    maxParticipants: validation.resolvedCapacity ?? 0,
    waitlistEnabled: Boolean(input.waitlistEnabled && (validation.resolvedCapacity ?? 0) > 0),
    waitlistWindowHours: input.waitlistWindowHours || 6,
    attendeeCount: createHostAttendee ? 1 : 0,
    interestedCount: 0,
    waitlistCount: 0,
    offeredCount: 0,
    pendingRequestCount: 0,
    checkedInCount: 0,
    waiverText: trimmedWaiver,
    waiverVersion,
    status: isDraft ? ('draft' as const) : ('upcoming' as const),
    podiumWinners: [],
    createdAt: now,
    updatedAt: now,
    createdAtServer: serverTimestamp(),
    updatedAtServer: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(eventRef, eventPayload);

    if (createHostAttendee) {
      batch.set(doc(db, 'events', eventRef.id, 'attendees', currentUser.uid), {
        userId: currentUser.uid,
        userName: (currentUser.displayName || 'Event Host').slice(0, 100),
        userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
        status: 'registered',
        rsvpAt: now,
        updatedAt: now,
        waiverAcceptedVersion: waiverVersion,
        waiverAcceptedAt: waiverVersion ? now : null,
      });
    }

    if (hasVirtualDetails) {
      batch.set(doc(db, 'events', eventRef.id, 'privateDetails', 'virtual'), {
        virtualMeetingUrl: trimmedVirtualUrl,
        virtualMeetingDetails: trimmedVirtualDetails,
        updatedAt: now,
        updatedByUserId: currentUser.uid,
      });
    }

    await batch.commit();
    return { eventId: eventRef.id, status: isDraft ? 'draft' : 'upcoming' };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'events');
    throw err;
  }
}

export async function publishDraftEvent(event: RunningEvent, currentUser: User): Promise<void> {
  if (event.status !== 'draft') return;
  const now = Date.now();
  if (event.date <= now) {
    throw new Error('Update the event start time to a future date/time before publishing.');
  }

  const eventRef = doc(db, 'events', event.id);
  const hostAttendeeRef = doc(db, 'events', event.id, 'attendees', currentUser.uid);

  await runTransaction(db, async (tx) => {
    const [evtSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(hostAttendeeRef)]);
    if (!evtSnap.exists()) throw new Error('Draft event no longer exists.');
    const raw = evtSnap.data() as any;
    const norm = normalizeEventDoc(evtSnap.id, raw);
    const shouldCreateHostAtt = Boolean(norm.hostIsParticipating) && !attSnap.exists();

    tx.update(eventRef, {
      status: 'upcoming',
      isPublic: norm.visibility === 'public',
      attendeeCount: shouldCreateHostAtt ? (norm.attendeeCount || 0) + 1 : norm.attendeeCount || 0,
      updatedAt: now,
      updatedAtServer: serverTimestamp(),
    });

    if (shouldCreateHostAtt) {
      tx.set(hostAttendeeRef, {
        userId: currentUser.uid,
        userName: (currentUser.displayName || norm.hostName || 'Event Host').slice(0, 100),
        userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
        status: 'registered',
        rsvpAt: now,
        updatedAt: now,
        waiverAcceptedVersion: norm.waiverVersion ?? null,
        waiverAcceptedAt: norm.waiverVersion ? now : null,
      });
    }
  });
}

export async function fetchPrivateVirtualDetails(
  eventId: string
): Promise<EventPrivateVirtualDetails | null> {
  try {
    const snap = await getDoc(doc(db, 'events', eventId, 'privateDetails', 'virtual'));
    if (!snap.exists()) return null;
    const data = snap.data() as any;
    return {
      virtualMeetingUrl: typeof data.virtualMeetingUrl === 'string' ? data.virtualMeetingUrl : '',
      virtualMeetingDetails: typeof data.virtualMeetingDetails === 'string' ? data.virtualMeetingDetails : '',
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
      updatedByUserId: typeof data.updatedByUserId === 'string' ? data.updatedByUserId : '',
    };
  } catch {
    return null;
  }
}

export interface RegistrationActionResult {
  nextStatus: EventAttendee['status'];
  message: string;
}

/**
 * Transactional user registration / interest / waitlist claim / cancel with zero race-condition overbooking.
 */
export async function performUserRegistrationAction(
  eventId: string,
  action: 'register' | 'interested' | 'claim_waitlist_offer' | 'cancel',
  currentUser: User,
  options?: { acceptedWaiverVersion?: number | null }
): Promise<RegistrationActionResult> {
  const eventRef = doc(db, 'events', eventId);
  const attendeeRef = doc(db, 'events', eventId, 'attendees', currentUser.uid);
  const now = Date.now();

  let eventSnapshotForPost: RunningEvent | null = null;
  let resultStatus: EventAttendee['status'] = 'registered';
  let resultMessage = 'Registration updated.';
  let freedSeat = false;

  await runTransaction(db, async (tx) => {
    const [evtSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(attendeeRef)]);
    if (!evtSnap.exists()) {
      throw new Error('This event is no longer available.');
    }

    const evt = normalizeEventDoc(evtSnap.id, evtSnap.data() as any);
    eventSnapshotForPost = evt;
    const lifecycle = normalizeEventLifecycleStatus(evt.status, {
      registrationClosed: evt.registrationClosed,
      registrationDeadline: evt.registrationDeadline,
      now,
    });

    const prevAtt = attSnap.exists() ? normalizeAttendeeDoc(attSnap.id, attSnap.data() as any) : null;
    const prevNorm = prevAtt ? normalizeAttendeeStatus(prevAtt.status) : null;
    const wasSeated = prevAtt ? isSeatOccupyingStatus(prevAtt.status, prevAtt.offerExpiresAt, now) : false;
    const wasInterested = prevNorm === 'interested';
    const wasWaitlisted = prevNorm === 'waitlisted';
    const wasOfferedActive =
      prevNorm === 'waitlist_offered' &&
      typeof prevAtt?.offerExpiresAt === 'number' &&
      prevAtt.offerExpiresAt > now;
    const wasPending = prevNorm === 'awaiting_approval';

    let nextAttendeeCount = evt.attendeeCount || 0;
    let nextInterestedCount = evt.interestedCount || 0;
    let nextWaitlistCount = evt.waitlistCount || 0;
    let nextOfferedCount = evt.offeredCount || 0;
    let nextPendingCount = evt.pendingRequestCount || 0;

    if (action === 'cancel') {
      if (!prevAtt || prevNorm === 'cancelled') {
        resultStatus = 'cancelled';
        resultMessage = 'Registration is already cancelled.';
        return;
      }
      if (wasSeated) {
        nextAttendeeCount = Math.max(0, nextAttendeeCount - 1);
        freedSeat = true;
      }
      if (wasInterested) nextInterestedCount = Math.max(0, nextInterestedCount - 1);
      if (wasWaitlisted) nextWaitlistCount = Math.max(0, nextWaitlistCount - 1);
      if (wasOfferedActive) nextOfferedCount = Math.max(0, nextOfferedCount - 1);
      if (wasPending) nextPendingCount = Math.max(0, nextPendingCount - 1);

      tx.set(
        attendeeRef,
        {
          ...(attSnap.data() || {}),
          userId: currentUser.uid,
          userName: (currentUser.displayName || prevAtt.userName || 'Athlete').slice(0, 100),
          userPhotoUrl: (currentUser.photoURL || prevAtt.userPhotoUrl || '').slice(0, 200000),
          status: 'cancelled',
          waitlistedAt: null,
          offeredAt: null,
          offerExpiresAt: null,
          updatedAt: now,
        },
        { merge: true }
      );
      tx.update(eventRef, {
        attendeeCount: nextAttendeeCount,
        interestedCount: nextInterestedCount,
        waitlistCount: nextWaitlistCount,
        offeredCount: nextOfferedCount,
        pendingRequestCount: nextPendingCount,
      });

      resultStatus = 'cancelled';
      resultMessage = 'Your registration was cancelled.';
      return;
    }

    if (lifecycle === 'draft' || lifecycle === 'completed' || lifecycle === 'cancelled') {
      throw new Error(
        lifecycle === 'cancelled'
          ? 'This event has been cancelled.'
          : lifecycle === 'completed'
          ? 'This event has already ended.'
          : 'This event is still a draft and not open for registration.'
      );
    }

    if (action === 'interested') {
      if (wasInterested) {
        resultStatus = 'interested';
        resultMessage = 'Already marked as interested.';
        return;
      }
      if (wasSeated) {
        nextAttendeeCount = Math.max(0, nextAttendeeCount - 1);
        freedSeat = true;
      }
      if (wasWaitlisted) nextWaitlistCount = Math.max(0, nextWaitlistCount - 1);
      if (wasOfferedActive) nextOfferedCount = Math.max(0, nextOfferedCount - 1);
      if (wasPending) nextPendingCount = Math.max(0, nextPendingCount - 1);
      nextInterestedCount += 1;

      tx.set(attendeeRef, {
        userId: currentUser.uid,
        userName: (currentUser.displayName || 'Athlete').slice(0, 100),
        userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
        status: 'interested',
        rsvpAt: prevAtt?.rsvpAt || now,
        waitlistedAt: null,
        offeredAt: null,
        offerExpiresAt: null,
        updatedAt: now,
      });
      tx.update(eventRef, {
        attendeeCount: nextAttendeeCount,
        interestedCount: nextInterestedCount,
        waitlistCount: nextWaitlistCount,
        offeredCount: nextOfferedCount,
        pendingRequestCount: nextPendingCount,
      });

      resultStatus = 'interested';
      resultMessage = 'Saved as Interested (does not reserve a seat).';
      return;
    }

    // Check registration closed / deadline for register & waitlist claim
    if (lifecycle === 'registration_closed') {
      throw new Error('Registration is closed for this event.');
    }

    // Check organizer waiver acceptance if configured
    if (
      doesAttendeeNeedWaiverAcceptance(evt, {
        waiverAcceptedVersion: options?.acceptedWaiverVersion ?? prevAtt?.waiverAcceptedVersion ?? null,
      })
    ) {
      throw new Error('Please review and accept the event waiver/consent before registering.');
    }

    const waiverVersionToStore = evt.waiverVersion ?? null;

    if (action === 'claim_waitlist_offer') {
      if (prevNorm !== 'waitlist_offered') {
        throw new Error('No active waitlist offer found for your account.');
      }
      if (!prevAtt?.offerExpiresAt || prevAtt.offerExpiresAt <= now) {
        throw new Error('This waitlist offer has expired.');
      }
      // Seat is already reserved in attendeeCount; move from offered -> registered
      nextOfferedCount = Math.max(0, nextOfferedCount - 1);

      tx.set(
        attendeeRef,
        {
          ...(attSnap.data() || {}),
          userId: currentUser.uid,
          userName: (currentUser.displayName || 'Athlete').slice(0, 100),
          userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
          status: 'registered',
          offeredAt: null,
          offerExpiresAt: null,
          rsvpAt: now,
          updatedAt: now,
          waiverAcceptedVersion: waiverVersionToStore,
          waiverAcceptedAt: waiverVersionToStore ? now : null,
        },
        { merge: true }
      );
      tx.update(eventRef, {
        offeredCount: nextOfferedCount,
      });

      resultStatus = 'registered';
      resultMessage = 'Spot claimed — you are now registered!';
      return;
    }

    // action === 'register'
    if (prevNorm === 'registered' || prevNorm === 'checked_in' || prevNorm === 'attended') {
      // Allow re-accepting an updated waiver without duplicating seat
      if (waiverVersionToStore && prevAtt?.waiverAcceptedVersion !== waiverVersionToStore) {
        tx.update(attendeeRef, {
          waiverAcceptedVersion: waiverVersionToStore,
          waiverAcceptedAt: now,
          updatedAt: now,
        });
        resultStatus = prevNorm;
        resultMessage = 'Updated waiver accepted.';
        return;
      }
      resultStatus = prevNorm;
      resultMessage = 'You are already registered for this event.';
      return;
    }

    if (wasOfferedActive) {
      // Claiming active waitlist offer
      nextOfferedCount = Math.max(0, nextOfferedCount - 1);
      tx.set(
        attendeeRef,
        {
          ...(attSnap.data() || {}),
          userId: currentUser.uid,
          userName: (currentUser.displayName || 'Athlete').slice(0, 100),
          userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
          status: 'registered',
          offeredAt: null,
          offerExpiresAt: null,
          rsvpAt: now,
          updatedAt: now,
          waiverAcceptedVersion: waiverVersionToStore,
          waiverAcceptedAt: waiverVersionToStore ? now : null,
        },
        { merge: true }
      );
      tx.update(eventRef, { offeredCount: nextOfferedCount });
      resultStatus = 'registered';
      resultMessage = 'Waitlist offer claimed — you are registered!';
      return;
    }

    if (wasInterested) nextInterestedCount = Math.max(0, nextInterestedCount - 1);
    if (wasWaitlisted) nextWaitlistCount = Math.max(0, nextWaitlistCount - 1);
    if (wasPending) nextPendingCount = Math.max(0, nextPendingCount - 1);

    const maxCap = evt.maxParticipants || 0;
    const isAtCapacity = maxCap > 0 && nextAttendeeCount >= maxCap;

    if (evt.requiresApproval && evt.hostUserId !== currentUser.uid) {
      nextPendingCount += 1;
      tx.set(attendeeRef, {
        userId: currentUser.uid,
        userName: (currentUser.displayName || 'Athlete').slice(0, 100),
        userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
        status: 'awaiting_approval',
        requestedAt: now,
        rsvpAt: now,
        updatedAt: now,
        waiverAcceptedVersion: waiverVersionToStore,
        waiverAcceptedAt: waiverVersionToStore ? now : null,
      });
      tx.update(eventRef, {
        interestedCount: nextInterestedCount,
        waitlistCount: nextWaitlistCount,
        pendingRequestCount: nextPendingCount,
      });
      resultStatus = 'awaiting_approval';
      resultMessage = 'Request sent — awaiting organizer approval.';
      return;
    }

    if (isAtCapacity) {
      if (evt.waitlistEnabled) {
        nextWaitlistCount += 1;
        tx.set(attendeeRef, {
          userId: currentUser.uid,
          userName: (currentUser.displayName || 'Athlete').slice(0, 100),
          userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
          status: 'waitlisted',
          waitlistedAt: now,
          rsvpAt: now,
          updatedAt: now,
          waiverAcceptedVersion: waiverVersionToStore,
          waiverAcceptedAt: waiverVersionToStore ? now : null,
        });
        tx.update(eventRef, {
          interestedCount: nextInterestedCount,
          waitlistCount: nextWaitlistCount,
          pendingRequestCount: nextPendingCount,
        });
        resultStatus = 'waitlisted';
        resultMessage = 'Event is full — you joined the ordered waitlist.';
        return;
      }
      throw new Error('This event is full.');
    }

    nextAttendeeCount += 1;
    tx.set(attendeeRef, {
      userId: currentUser.uid,
      userName: (currentUser.displayName || 'Athlete').slice(0, 100),
      userPhotoUrl: (currentUser.photoURL || '').slice(0, 200000),
      status: 'registered',
      rsvpAt: now,
      updatedAt: now,
      waiverAcceptedVersion: waiverVersionToStore,
      waiverAcceptedAt: waiverVersionToStore ? now : null,
    });
    tx.update(eventRef, {
      attendeeCount: nextAttendeeCount,
      interestedCount: nextInterestedCount,
      waitlistCount: nextWaitlistCount,
      pendingRequestCount: nextPendingCount,
    });
    resultStatus = 'registered';
    resultMessage = 'Registered! Your spot is confirmed.';
  });

  // Post-transaction notifications & FIFO waitlist reconciliation
  if (eventSnapshotForPost) {
    const evt = eventSnapshotForPost as RunningEvent;
    if (resultStatus === 'registered') {
      await sendEventNotification(currentUser.uid, currentUser, {
        type: 'event_registered',
        eventId: evt.id,
        eventTitle: evt.title,
        sportName: evt.sportName,
        location: evt.location,
        communityId: evt.communityId,
        dedupeKey: `evt_reg_${now}`,
        message: `You are registered for ${evt.title} (${evt.time} · ${evt.location}).`,
      });
    }
    if (freedSeat && evt.waitlistEnabled) {
      await reconcileEventWaitlist(evt.id, currentUser).catch(() => {});
    }
  }

  return { nextStatus: resultStatus, message: resultMessage };
}

/**
 * Reconciles expired waitlist offers and promotes next FIFO waitlisted users when capacity allows.
 * Intended to be called by an authorized host/admin (or after cancellation / capacity increase).
 */
export async function reconcileEventWaitlist(
  eventId: string,
  actorUser: User
): Promise<{ promotedCount: number; expiredCount: number }> {
  const eventRef = doc(db, 'events', eventId);
  const evtSnap = await getDoc(eventRef);
  if (!evtSnap.exists()) return { promotedCount: 0, expiredCount: 0 };

  const evt = normalizeEventDoc(evtSnap.id, evtSnap.data() as any);
  if (!evt.waitlistEnabled) return { promotedCount: 0, expiredCount: 0 };

  const attSnap = await getDocs(collection(db, 'events', eventId, 'attendees'));
  const attendees: EventAttendee[] = attSnap.docs.map((d) => normalizeAttendeeDoc(d.id, d.data() as any));

  const now = Date.now();
  const plan = computeWaitlistReconciliation(
    attendees,
    evt.maxParticipants || 0,
    Boolean(evt.waitlistEnabled),
    now
  );

  if (plan.expiredUserIds.length === 0 && plan.promoteUserIds.length === 0) {
    return { promotedCount: 0, expiredCount: 0 };
  }

  const windowMs = getWaitlistWindowMs(evt.waitlistWindowHours);
  const offerExpiresAt = now + windowMs;
  const batch = writeBatch(db);

  for (const expiredUid of plan.expiredUserIds) {
    batch.update(doc(db, 'events', eventId, 'attendees', expiredUid), {
      status: 'cancelled',
      offerExpiredAt: now,
      offeredAt: null,
      offerExpiresAt: null,
      updatedAt: now,
    });
  }

  for (const promoteUid of plan.promoteUserIds) {
    batch.update(doc(db, 'events', eventId, 'attendees', promoteUid), {
      status: 'waitlist_offered',
      offeredAt: now,
      offerExpiresAt,
      updatedAt: now,
    });
  }

  batch.update(eventRef, {
    attendeeCount: plan.nextSeatCount,
    waitlistCount: plan.nextWaitlistCount,
    offeredCount: plan.nextOfferedCount,
    updatedAt: now,
  });

  await batch.commit();

  if (plan.promoteUserIds.length > 0) {
    await notifyEventUsers(plan.promoteUserIds, actorUser, {
      type: 'event_waitlist_offer',
      eventId: evt.id,
      eventTitle: evt.title,
      sportName: evt.sportName,
      location: evt.location,
      communityId: evt.communityId,
      message: `A spot opened for ${evt.title}! Claim your waitlist offer within ${evt.waitlistWindowHours || 6}h.`,
      extra: { offerExpiresAt },
    });
  }

  return {
    promotedCount: plan.promoteUserIds.length,
    expiredCount: plan.expiredUserIds.length,
  };
}

export async function reviewAttendeeApproval(
  event: RunningEvent,
  attendeeUserId: string,
  decision: 'approve' | 'reject',
  actorUser: User
): Promise<void> {
  const eventRef = doc(db, 'events', event.id);
  const attendeeRef = doc(db, 'events', event.id, 'attendees', attendeeUserId);
  const now = Date.now();

  await runTransaction(db, async (tx) => {
    const [evtSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(attendeeRef)]);
    if (!evtSnap.exists() || !attSnap.exists()) throw new Error('Registration record not found.');
    const evt = normalizeEventDoc(evtSnap.id, evtSnap.data() as any);
    const att = normalizeAttendeeDoc(attSnap.id, attSnap.data() as any);
    if (normalizeAttendeeStatus(att.status) !== 'awaiting_approval') {
      throw new Error('This registration is no longer awaiting approval.');
    }

    const nextPending = Math.max(0, (evt.pendingRequestCount || 1) - 1);
    if (decision === 'approve') {
      if (evt.maxParticipants && evt.maxParticipants > 0 && evt.attendeeCount >= evt.maxParticipants) {
        throw new Error('Event is at full capacity. Increase capacity before approving more attendees.');
      }
      tx.update(attendeeRef, {
        status: 'registered',
        respondedAt: now,
        respondedByName: (actorUser.displayName || 'Organizer').slice(0, 100),
        updatedAt: now,
      });
      tx.update(eventRef, {
        attendeeCount: (evt.attendeeCount || 0) + 1,
        pendingRequestCount: nextPending,
        updatedAt: now,
      });
    } else {
      tx.update(attendeeRef, {
        status: 'cancelled',
        respondedAt: now,
        respondedByName: (actorUser.displayName || 'Organizer').slice(0, 100),
        updatedAt: now,
      });
      tx.update(eventRef, {
        pendingRequestCount: nextPending,
        updatedAt: now,
      });
    }
  });

  await sendEventNotification(attendeeUserId, actorUser, {
    type: 'event_approval_decision',
    eventId: event.id,
    eventTitle: event.title,
    sportName: event.sportName,
    location: event.location,
    communityId: event.communityId,
    message:
      decision === 'approve'
        ? `Your registration for ${event.title} was approved!`
        : `Your registration request for ${event.title} was not approved.`,
    extra: { decision: decision === 'approve' ? 'approved' : 'rejected' },
  });
}

export async function checkInAttendee(
  event: RunningEvent,
  attendeeUserId: string,
  checkedIn: boolean,
  actorUser: User
): Promise<void> {
  const eventRef = doc(db, 'events', event.id);
  const attendeeRef = doc(db, 'events', event.id, 'attendees', attendeeUserId);
  const now = Date.now();

  await runTransaction(db, async (tx) => {
    const [evtSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(attendeeRef)]);
    if (!evtSnap.exists() || !attSnap.exists()) throw new Error('Attendee record not found.');
    const evt = normalizeEventDoc(evtSnap.id, evtSnap.data() as any);
    const att = normalizeAttendeeDoc(attSnap.id, attSnap.data() as any);
    const curr = normalizeAttendeeStatus(att.status);

    if (checkedIn) {
      if (curr !== 'registered' && curr !== 'checked_in') {
        throw new Error('Only registered attendees can be checked in.');
      }
      tx.update(attendeeRef, {
        status: 'checked_in',
        checkedInAt: now,
        checkedInByUserId: actorUser.uid,
        checkedInByName: (actorUser.displayName || 'Organizer').slice(0, 100),
        updatedAt: now,
      });
      if (curr !== 'checked_in') {
        tx.update(eventRef, {
          checkedInCount: (evt.checkedInCount || 0) + 1,
          updatedAt: now,
        });
      }
    } else {
      tx.update(attendeeRef, {
        status: 'registered',
        checkedInAt: null,
        checkedInByUserId: null,
        checkedInByName: null,
        updatedAt: now,
      });
      if (curr === 'checked_in') {
        tx.update(eventRef, {
          checkedInCount: Math.max(0, (evt.checkedInCount || 0) - 1),
          updatedAt: now,
        });
      }
    }
  });
}

export async function markAttendeePostEventStatus(
  event: RunningEvent,
  attendeeUserId: string,
  outcome: 'attended' | 'no_show',
  actorUser: User
): Promise<void> {
  const attendeeRef = doc(db, 'events', event.id, 'attendees', attendeeUserId);
  const now = Date.now();
  await updateDoc(attendeeRef, {
    status: outcome,
    attendanceMarkedAt: now,
    attendanceMarkedByName: (actorUser.displayName || 'Organizer').slice(0, 100),
    updatedAt: now,
  });
}

export interface UpdateEventBeforeStartInput {
  dateStr: string;
  timeInput: string;
  timezone: string;
  eventFormat: EventFormat;
  eventMode: EventMode;
  visibility: EventVisibility;
  environment: EventEnvironment;
  location: string;
  locationLat: number | null;
  locationLng: number | null;
  meetingPoint: string;
  virtualPlatform?: string;
  virtualMeetingUrl?: string;
  virtualMeetingDetails?: string;
  formatDetails: string;
  surface?: string;
  paceGroups?: string;
  routeSummary?: string;
  description: string;
  maxParticipantsRaw: string | number;
  waitlistEnabled: boolean;
  waitlistWindowHours: EventWaitlistWindowHours;
  registrationDeadlineDateStr?: string;
  registrationDeadlineTimeInput?: string;
  waiverText?: string;
}

export async function updateEventDetailsBeforeStart(
  event: RunningEvent,
  updates: UpdateEventBeforeStartInput,
  attendeeIdsToNotify: string[],
  actorUser: User
): Promise<{ notifiedCount: number; promotedFromWaitlist: number }> {
  const lifecycle = normalizeEventLifecycleStatus(event.status);
  if (lifecycle === 'in_progress' || lifecycle === 'completed' || lifecycle === 'cancelled') {
    throw new Error('Core event details cannot be edited once the event has started, ended, or been cancelled.');
  }

  const validation = validateEventDraftInput({
    title: event.title,
    eventCategory: event.eventCategory,
    sportName: event.sportName,
    eventFormat: updates.eventFormat,
    eventMode: updates.eventMode,
    visibility: updates.visibility,
    environment: updates.environment,
    registrationType: 'free',
    hostType: event.hostType,
    communityId: event.communityId,
    dateStr: updates.dateStr,
    timeInput: updates.timeInput,
    timezone: updates.timezone,
    location: updates.location,
    locationLat: updates.locationLat,
    locationLng: updates.locationLng,
    virtualPlatform: updates.virtualPlatform,
    virtualMeetingUrl: updates.virtualMeetingUrl,
    maxParticipantsRaw: updates.maxParticipantsRaw,
    registrationDeadlineDateStr: updates.registrationDeadlineDateStr,
    registrationDeadlineTimeInput: updates.registrationDeadlineTimeInput,
    waiverText: updates.waiverText,
    isDraft: lifecycle === 'draft',
  });

  if (!validation.valid || !validation.resolvedStartUtc || !validation.resolvedTime12 || !validation.resolvedTime24) {
    throw new Error(validation.error || 'Please check updated event details.');
  }

  const now = Date.now();
  const nextCap = validation.resolvedCapacity ?? 0;
  if (nextCap > 0 && nextCap < (event.attendeeCount || 0)) {
    throw new Error(`Capacity cannot be lower than the ${event.attendeeCount} already confirmed seats.`);
  }

  const hasPin = isValidCoordinates(updates.locationLat, updates.locationLng);
  const safeLocation =
    updates.eventMode === 'virtual'
      ? (updates.virtualPlatform || '').trim() || 'Virtual Event'
      : updates.location.trim() ||
        (hasPin ? `Pinned (${updates.locationLat!.toFixed(4)}, ${updates.locationLng!.toFixed(4)})` : event.location);

  const trimmedVirtualUrl = (updates.virtualMeetingUrl || '').trim().slice(0, 300);
  const trimmedVirtualDetails = (updates.virtualMeetingDetails || '').trim().slice(0, 600);
  const hasVirtualDetails =
    updates.eventMode !== 'in_person' && Boolean(trimmedVirtualUrl || trimmedVirtualDetails);

  const prevWaiver = (event.waiverText || '').trim();
  const nextWaiver = (updates.waiverText || '').trim().slice(0, 1500);
  const waiverChanged = nextWaiver !== prevWaiver;
  const nextWaiverVersion = nextWaiver
    ? waiverChanged
      ? (event.waiverVersion || 0) + 1
      : event.waiverVersion || 1
    : null;

  const changedSummaryParts: string[] = [];
  if (validation.resolvedStartUtc !== event.date || updates.timezone !== event.timezone) {
    changedSummaryParts.push(`schedule (${updates.dateStr} ${validation.resolvedTime12} ${updates.timezone})`);
  }
  if (safeLocation !== event.location || updates.meetingPoint.trim() !== (event.meetingPoint || '')) {
    changedSummaryParts.push(`location (${safeLocation})`);
  }
  if (updates.eventMode !== event.eventMode || updates.eventFormat !== event.eventFormat) {
    changedSummaryParts.push(`format/mode (${updates.eventFormat} · ${updates.eventMode.replace('_', '-')})`);
  }
  if ((updates.routeSummary || '').trim() !== (event.routeSummary || '')) {
    changedSummaryParts.push('route notes');
  }
  if (waiverChanged && nextWaiver) {
    changedSummaryParts.push(`waiver v${nextWaiverVersion} (re-acceptance required)`);
  }

  const changeNotice =
    changedSummaryParts.length > 0
      ? `Updated ${changedSummaryParts.join(', ')}`
      : 'Event details updated by organizer';

  const visibility: EventVisibility =
    event.hostType === 'community' && event.communityId
      ? updates.visibility
      : updates.visibility === 'members_only'
      ? 'unlisted'
      : updates.visibility;

  const batch = writeBatch(db);
  batch.update(doc(db, 'events', event.id), {
    date: validation.resolvedStartUtc,
    startAtUtc: validation.resolvedStartUtc,
    startDateStr: updates.dateStr.trim(),
    startTime24: validation.resolvedTime24,
    time: validation.resolvedTime12,
    timezone: updates.timezone.trim(),
    eventFormat: updates.eventFormat,
    clubEventKind: event.communityId ? updates.eventFormat : null,
    eventMode: updates.eventMode,
    eventType: updates.eventMode,
    visibility,
    isPublic: lifecycle !== 'draft' && visibility === 'public',
    environment: updates.environment,
    location: safeLocation.slice(0, 200),
    locationLat: updates.eventMode === 'virtual' ? null : hasPin ? updates.locationLat : null,
    locationLng: updates.eventMode === 'virtual' ? null : hasPin ? updates.locationLng : null,
    meetingPoint: updates.eventMode === 'virtual' ? '' : updates.meetingPoint.trim().slice(0, 200),
    virtualPlatform: updates.eventMode === 'in_person' ? '' : (updates.virtualPlatform || '').trim().slice(0, 80),
    hasVirtualDetails,
    formatDetails: updates.formatDetails.trim().slice(0, 120),
    surface: (updates.surface || '').trim().slice(0, 60),
    paceGroups: (updates.paceGroups || '').trim().slice(0, 160),
    routeSummary: (updates.routeSummary || '').trim().slice(0, 200),
    description: updates.description.trim().slice(0, 1000),
    maxParticipants: nextCap,
    waitlistEnabled: Boolean(updates.waitlistEnabled && nextCap > 0),
    waitlistWindowHours: updates.waitlistWindowHours,
    registrationDeadline: validation.resolvedDeadlineUtc ?? null,
    waiverText: nextWaiver,
    waiverVersion: nextWaiverVersion,
    changeNotice: changeNotice.slice(0, 300),
    lastChangedAt: now,
    updatedAt: now,
    updatedAtServer: serverTimestamp(),
  });

  if (hasVirtualDetails) {
    batch.set(doc(db, 'events', event.id, 'privateDetails', 'virtual'), {
      virtualMeetingUrl: trimmedVirtualUrl,
      virtualMeetingDetails: trimmedVirtualDetails,
      updatedAt: now,
      updatedByUserId: actorUser.uid,
    });
  }

  await batch.commit();

  let promotedFromWaitlist = 0;
  const capacityIncreased = nextCap === 0 || (event.maxParticipants && nextCap > event.maxParticipants);
  if (capacityIncreased && updates.waitlistEnabled) {
    const rec = await reconcileEventWaitlist(event.id, actorUser).catch(() => ({
      promotedCount: 0,
      expiredCount: 0,
    }));
    promotedFromWaitlist = rec.promotedCount;
  }

  let notifiedCount = 0;
  if (lifecycle !== 'draft' && changedSummaryParts.length > 0 && attendeeIdsToNotify.length > 0) {
    notifiedCount = await notifyEventUsers(attendeeIdsToNotify, actorUser, {
      type: 'event_updated',
      eventId: event.id,
      eventTitle: event.title,
      sportName: event.sportName,
      location: safeLocation,
      communityId: event.communityId,
      message: `${event.title}: ${changeNotice}`,
    });
  }

  return { notifiedCount, promotedFromWaitlist };
}

export async function toggleEventRegistrationClosed(
  event: RunningEvent,
  closed: boolean
): Promise<void> {
  const lifecycle = normalizeEventLifecycleStatus(event.status);
  if (lifecycle === 'in_progress' || lifecycle === 'completed' || lifecycle === 'cancelled' || lifecycle === 'draft') {
    throw new Error('Registration status can only be toggled on upcoming events.');
  }
  await updateDoc(doc(db, 'events', event.id), {
    registrationClosed: closed,
    status: closed ? 'registration_closed' : 'upcoming',
    updatedAt: Date.now(),
    updatedAtServer: serverTimestamp(),
  });
}

export async function cancelEventWithNotice(
  event: RunningEvent,
  reason: string,
  attendeeIdsToNotify: string[],
  actorUser: User
): Promise<number> {
  const now = Date.now();
  const safeReason = reason.trim().slice(0, 260) || 'Cancelled by event organizer.';

  await updateDoc(doc(db, 'events', event.id), {
    status: 'cancelled',
    isPublic: false,
    cancelledAt: now,
    cancelledByName: (actorUser.displayName || event.hostName || 'Event Host').slice(0, 120),
    cancelReason: safeReason,
    changeNotice: `Cancelled: ${safeReason}`.slice(0, 300),
    lastChangedAt: now,
    updatedAt: now,
    updatedAtServer: serverTimestamp(),
  });

  return notifyEventUsers(attendeeIdsToNotify, actorUser, {
    type: 'event_cancelled',
    eventId: event.id,
    eventTitle: event.title,
    sportName: event.sportName,
    location: event.location,
    communityId: event.communityId,
    dedupeKey: 'evt_cancel',
    message: `${event.title} has been cancelled. ${safeReason}`,
  });
}

export interface CompetitionResultInput {
  userId: string;
  userName: string;
  userPhotoUrl?: string;
  eventCategory: EventCategory;
  distance?: number;
  duration?: number;
  pace?: number;
  score?: number;
  weightKg?: number | null;
  reps?: number | null;
  matchScore?: string;
  division?: string;
  resultNote?: string;
}

export async function saveEventCompetitionResult(
  event: RunningEvent,
  input: CompetitionResultInput
): Promise<void> {
  const resultRef = doc(db, 'events', event.id, 'results', input.userId);
  const now = Date.now();
  const isDistance = input.eventCategory === 'distance';

  const payload: Omit<EventRaceResult, 'id'> = {
    userId: input.userId,
    userName: input.userName.slice(0, 100),
    userPhotoUrl: (input.userPhotoUrl || '').slice(0, 500),
    eventCategory: input.eventCategory,
    distance: isDistance && typeof input.distance === 'number' && Number.isFinite(input.distance) ? Math.max(0, input.distance) : 0,
    duration: typeof input.duration === 'number' && Number.isFinite(input.duration) ? Math.max(0, Math.round(input.duration)) : 0,
    pace: isDistance && typeof input.pace === 'number' && Number.isFinite(input.pace) ? Math.max(0, input.pace) : 0,
    score: typeof input.score === 'number' && Number.isFinite(input.score) ? input.score : 0,
    weightKg: typeof input.weightKg === 'number' && Number.isFinite(input.weightKg) ? input.weightKg : null,
    reps: typeof input.reps === 'number' && Number.isFinite(input.reps) ? Math.round(input.reps) : null,
    matchScore: (input.matchScore || '').trim().slice(0, 60),
    division: (input.division || '').trim().slice(0, 60),
    resultNote: (input.resultNote || '').trim().slice(0, 120),
    completedAt: now,
    hasCompletedTarget: true,
  };

  await setDoc(resultRef, payload, { merge: true });
}

export interface CandidateMemberActivity {
  id: string;
  type: 'run' | 'training';
  title: string;
  summary: string;
  date: number;
  isPublicVisibility: boolean;
}

/**
 * Fetches the signed-in member's own recent recorded activities around the event window
 * so the member can explicitly choose whether to associate one with the event.
 */
export async function fetchMemberCandidateActivities(
  userId: string,
  event: RunningEvent
): Promise<CandidateMemberActivity[]> {
  const candidates: CandidateMemberActivity[] = [];
  const windowStart = (event.startedAt || event.date) - 24 * 60 * 60 * 1000;
  const windowEnd = (event.endedAt || event.date) + 48 * 60 * 60 * 1000;

  try {
    const [runsSnap, trainingsSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', userId, 'runs'), orderBy('date', 'desc'), limit(15))).catch(() => null),
      getDocs(query(collection(db, 'users', userId, 'trainings'), orderBy('date', 'desc'), limit(15))).catch(() => null),
    ]);

    runsSnap?.forEach((d) => {
      const data = d.data() as any;
      const dt = typeof data.date === 'number' ? data.date : 0;
      if (dt < windowStart || dt > windowEnd) return;
      const dist = typeof data.distance === 'number' ? data.distance : 0;
      const durMin = typeof data.duration === 'number' ? Math.max(1, Math.round(data.duration / 60)) : 0;
      candidates.push({
        id: d.id,
        type: 'run',
        title: data.title || `${data.activityType || 'Run'} Session`,
        summary: dist > 0 ? `${dist.toFixed(2)} km · ${durMin} min` : `${durMin} min`,
        date: dt,
        isPublicVisibility: data.visibility !== 'private',
      });
    });

    trainingsSnap?.forEach((d) => {
      const data = d.data() as any;
      const dt = typeof data.date === 'number' ? data.date : 0;
      if (dt < windowStart || dt > windowEnd) return;
      const sets = typeof data.totalSets === 'number' ? data.totalSets : 0;
      const reps = typeof data.totalReps === 'number' ? data.totalReps : 0;
      const durMin = typeof data.durationSec === 'number' ? Math.max(1, Math.round(data.durationSec / 60)) : 0;
      candidates.push({
        id: d.id,
        type: 'training',
        title: data.exerciseName || 'Training Session',
        summary: reps > 0 ? `${sets} sets · ${reps} reps · ${durMin} min` : `${sets} sets · ${durMin} min`,
        date: dt,
        isPublicVisibility: data.visibility !== 'private',
      });
    });
  } catch {
    // ignore fetch error
  }

  candidates.sort((a, b) => b.date - a.date);
  return candidates;
}

export async function linkMemberActivityToEvent(
  eventId: string,
  userId: string,
  activity: CandidateMemberActivity | null,
  showOnRoster: boolean
): Promise<void> {
  const attendeeRef = doc(db, 'events', eventId, 'attendees', userId);
  await updateDoc(attendeeRef, {
    linkedActivityId: activity ? activity.id : null,
    linkedActivityType: activity ? activity.type : null,
    linkedActivityTitle: activity ? activity.title.slice(0, 100) : null,
    linkedActivitySummary: activity ? activity.summary.slice(0, 100) : null,
    showLinkedActivity: activity ? showOnRoster : false,
    updatedAt: Date.now(),
  });
}
