import {
  collection,
  doc,
  getDocs,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import type {
  ClubEvent,
  ClubEventLocationType,
  ClubEventRsvp,
  ClubEventRsvpStatus,
  WaitlistWindowHours,
} from '@/src/types/club';
import {
  formatDateTimeInTimezone,
  resolveClubEventStatus,
  wallClockToUtcMs,
} from '@/src/types/club';

export interface CreateClubEventInput {
  title: string;
  description: string;
  startDateStr: string; // YYYY-MM-DD
  startTimeStr: string; // HH:mm
  endDateStr: string; // YYYY-MM-DD
  endTimeStr: string; // HH:mm
  timezone: string;
  locationType: ClubEventLocationType;
  location: string;
  meetingPoint?: string;
  virtualMeetingUrl?: string;
  virtualMeetingDetails?: string;
  capacity: number | null;
  waitlistWindowHours: WaitlistWindowHours;
}

export function normalizeClubEvent(id: string, clubId: string, data: any): ClubEvent {
  const startAt = typeof data?.startAt === 'number' ? data.startAt : Date.now() + 3600000;
  const endAt = typeof data?.endAt === 'number' ? data.endAt : startAt + 3600000;
  const status =
    data?.status === 'cancelled'
      ? 'cancelled'
      : resolveClubEventStatus({ status: data?.status || 'upcoming', startAt, endAt });

  return {
    id,
    clubId: data?.clubId || clubId,
    clubName: data?.clubName || '',
    title: data?.title || 'Club Event',
    description: data?.description || '',
    hostUserId: data?.hostUserId || '',
    hostName: data?.hostName || 'Club Organizer',
    hostPhotoUrl: data?.hostPhotoUrl || '',
    startDateStr: data?.startDateStr || new Date(startAt).toISOString().slice(0, 10),
    startTimeStr: data?.startTimeStr || '07:00',
    endDateStr: data?.endDateStr || new Date(endAt).toISOString().slice(0, 10),
    endTimeStr: data?.endTimeStr || '08:30',
    startAt,
    endAt,
    timezone: data?.timezone || 'UTC',
    locationType: data?.locationType === 'virtual' ? 'virtual' : 'in_person',
    location: data?.location || (data?.locationType === 'virtual' ? 'Virtual Session' : 'Location TBA'),
    meetingPoint: data?.meetingPoint || '',
    virtualMeetingUrl: data?.virtualMeetingUrl || '',
    virtualMeetingDetails: data?.virtualMeetingDetails || '',
    capacity: typeof data?.capacity === 'number' && data.capacity > 0 ? data.capacity : null,
    waitlistWindowHours:
      data?.waitlistWindowHours === 1 || data?.waitlistWindowHours === 6 ? data.waitlistWindowHours : 24,
    goingCount: typeof data?.goingCount === 'number' ? data.goingCount : 0,
    interestedCount: typeof data?.interestedCount === 'number' ? data.interestedCount : 0,
    waitlistCount: typeof data?.waitlistCount === 'number' ? data.waitlistCount : 0,
    offeredCount: typeof data?.offeredCount === 'number' ? data.offeredCount : 0,
    status,
    changeNotice: data?.changeNotice || '',
    lastChangedAt: typeof data?.lastChangedAt === 'number' ? data.lastChangedAt : null,
    cancelledAt: typeof data?.cancelledAt === 'number' ? data.cancelledAt : null,
    cancelledByName: data?.cancelledByName || '',
    cancelReason: data?.cancelReason || '',
    createdAt: typeof data?.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
  };
}

export function normalizeClubEventRsvp(id: string, data: any): ClubEventRsvp {
  const validStatuses: ClubEventRsvpStatus[] = [
    'going',
    'interested',
    'not_going',
    'waitlisted',
    'waitlist_offered',
  ];
  const status: ClubEventRsvpStatus = validStatuses.includes(data?.status) ? data.status : 'not_going';
  return {
    id,
    userId: data?.userId || id,
    userName: data?.userName || 'Athlete',
    userPhotoUrl: data?.userPhotoUrl || '',
    status,
    waitlistedAt: typeof data?.waitlistedAt === 'number' ? data.waitlistedAt : null,
    offeredAt: typeof data?.offeredAt === 'number' ? data.offeredAt : null,
    offerExpiresAt: typeof data?.offerExpiresAt === 'number' ? data.offerExpiresAt : null,
    offerExpiredAt: typeof data?.offerExpiredAt === 'number' ? data.offerExpiredAt : null,
    updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : Date.now(),
  };
}

export async function createClubEvent(
  clubId: string,
  clubName: string,
  input: CreateClubEventInput,
  actor: User
): Promise<string> {
  const now = Date.now();
  const startAt = wallClockToUtcMs(input.startDateStr, `${input.startTimeStr}:00`, input.timezone, 0);
  const endAt = wallClockToUtcMs(input.endDateStr, `${input.endTimeStr}:00`, input.timezone, 0);

  if (endAt <= startAt) {
    throw new Error('Event end time must be after the start time.');
  }
  if (input.locationType === 'in_person' && !input.location.trim()) {
    throw new Error('Please enter a venue or location for an in-person event.');
  }
  if (input.locationType === 'virtual' && !input.virtualMeetingUrl?.trim() && !input.virtualMeetingDetails?.trim()) {
    throw new Error('Please enter a meeting link or virtual instructions.');
  }

  const ref = doc(collection(db, 'communities', clubId, 'clubEvents'));
  const status = resolveClubEventStatus({ status: 'upcoming', startAt, endAt }, now);

  const payload = {
    clubId,
    clubName: clubName.slice(0, 100),
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 1000),
    hostUserId: actor.uid,
    hostName: (actor.displayName || 'Club Organizer').slice(0, 100),
    hostPhotoUrl: actor.photoURL || '',
    startDateStr: input.startDateStr,
    startTimeStr: input.startTimeStr,
    endDateStr: input.endDateStr,
    endTimeStr: input.endTimeStr,
    startAt,
    endAt,
    timezone: input.timezone,
    locationType: input.locationType,
    location: (
      input.locationType === 'virtual'
        ? input.location.trim() || 'Online / Virtual'
        : input.location.trim()
    ).slice(0, 200),
    meetingPoint: (input.meetingPoint || '').trim().slice(0, 200),
    virtualMeetingUrl: (input.virtualMeetingUrl || '').trim().slice(0, 300),
    virtualMeetingDetails: (input.virtualMeetingDetails || '').trim().slice(0, 400),
    capacity: input.capacity && input.capacity > 0 ? Math.floor(input.capacity) : null,
    waitlistWindowHours: input.waitlistWindowHours,
    goingCount: 0,
    interestedCount: 0,
    waitlistCount: 0,
    offeredCount: 0,
    status,
    changeNotice: '',
    lastChangedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(ref, payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communities/${clubId}/clubEvents/${ref.id}`);
    throw err;
  }
}

export async function updateClubEvent(
  clubId: string,
  clubName: string,
  existing: ClubEvent,
  input: CreateClubEventInput,
  actor: User
): Promise<void> {
  if (existing.status === 'cancelled') {
    throw new Error('Cancelled events cannot be edited.');
  }

  const now = Date.now();
  const startAt = wallClockToUtcMs(input.startDateStr, `${input.startTimeStr}:00`, input.timezone, 0);
  const endAt = wallClockToUtcMs(input.endDateStr, `${input.endTimeStr}:00`, input.timezone, 0);

  if (endAt <= startAt) {
    throw new Error('Event end time must be after the start time.');
  }

  const timeChanged =
    existing.startAt !== startAt || existing.endAt !== endAt || existing.timezone !== input.timezone;
  const locationChanged =
    existing.locationType !== input.locationType ||
    existing.location !== input.location.trim() ||
    (existing.meetingPoint || '') !== (input.meetingPoint || '').trim() ||
    (existing.virtualMeetingUrl || '') !== (input.virtualMeetingUrl || '').trim();

  const changeParts: string[] = [];
  if (timeChanged) {
    changeParts.push(`Time updated to ${formatDateTimeInTimezone(startAt, input.timezone)} (${input.timezone})`);
  }
  if (locationChanged) {
    changeParts.push(
      input.locationType === 'virtual'
        ? 'Virtual meeting details updated'
        : `Location updated to ${input.location.trim()}`
    );
  }
  const changeNotice = changeParts.join(' · ').slice(0, 300);

  const nextCapacity = input.capacity && input.capacity > 0 ? Math.floor(input.capacity) : null;
  const nextStatus = resolveClubEventStatus({ status: 'upcoming', startAt, endAt }, now);

  const payload: Record<string, any> = {
    title: input.title.trim().slice(0, 120),
    description: input.description.trim().slice(0, 1000),
    startDateStr: input.startDateStr,
    startTimeStr: input.startTimeStr,
    endDateStr: input.endDateStr,
    endTimeStr: input.endTimeStr,
    startAt,
    endAt,
    timezone: input.timezone,
    locationType: input.locationType,
    location: (
      input.locationType === 'virtual'
        ? input.location.trim() || 'Online / Virtual'
        : input.location.trim()
    ).slice(0, 200),
    meetingPoint: (input.meetingPoint || '').trim().slice(0, 200),
    virtualMeetingUrl: (input.virtualMeetingUrl || '').trim().slice(0, 300),
    virtualMeetingDetails: (input.virtualMeetingDetails || '').trim().slice(0, 400),
    capacity: nextCapacity,
    waitlistWindowHours: input.waitlistWindowHours,
    status: nextStatus,
    updatedAt: now,
  };

  if (changeNotice) {
    payload.changeNotice = changeNotice;
    payload.lastChangedAt = now;
  }

  try {
    await updateDoc(doc(db, 'communities', clubId, 'clubEvents', existing.id), payload);

    // Notify everyone who RSVP'd (going, interested, waitlisted, waitlist_offered) about schedule/location changes
    if (changeNotice) {
      const rsvpsSnap = await getDocs(
        collection(db, 'communities', clubId, 'clubEvents', existing.id, 'rsvps')
      );
      const recipients = rsvpsSnap.docs
        .map((d) => normalizeClubEventRsvp(d.id, d.data()))
        .filter((r) => r.status !== 'not_going' && r.userId !== actor.uid)
        .slice(0, 80);

      if (recipients.length > 0) {
        const batch = writeBatch(db);
        for (const r of recipients) {
          const notifId = `cevt_upd_${existing.id}_${r.userId}_${now}`;
          batch.set(doc(db, 'requests', notifId), {
            id: notifId,
            type: 'club_event_updated',
            fromUserId: actor.uid,
            fromUserName: (actor.displayName || 'Club Organizer').slice(0, 100),
            toUserId: r.userId,
            communityId: clubId,
            communityName: clubName.slice(0, 100),
            clubEventId: existing.id,
            eventTitle: payload.title,
            status: 'pending',
            message: `${payload.title}: ${changeNotice}`,
            createdAt: now,
          });
        }
        await batch.commit().catch(() => {});
      }
    }

    // If capacity increased or became unlimited, automatically offer/promote open spots to waitlist
    const capacityExpanded =
      (existing.capacity !== null && nextCapacity === null) ||
      (existing.capacity !== null && nextCapacity !== null && nextCapacity > existing.capacity);
    if (capacityExpanded) {
      await reconcileEventWaitlist(clubId, clubName, existing.id, actor);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}/clubEvents/${existing.id}`);
    throw err;
  }
}

export async function cancelClubEvent(
  clubId: string,
  clubName: string,
  evt: ClubEvent,
  reason: string,
  actor: User
): Promise<void> {
  const now = Date.now();
  const cleanReason = (reason.trim() || 'Cancelled by club organizer.').slice(0, 300);
  try {
    await updateDoc(doc(db, 'communities', clubId, 'clubEvents', evt.id), {
      status: 'cancelled',
      cancelledAt: now,
      cancelledByName: (actor.displayName || 'Club Organizer').slice(0, 100),
      cancelReason: cleanReason,
      changeNotice: `Cancelled: ${cleanReason}`.slice(0, 300),
      lastChangedAt: now,
      updatedAt: now,
    });

    const rsvpsSnap = await getDocs(collection(db, 'communities', clubId, 'clubEvents', evt.id, 'rsvps'));
    const recipients = rsvpsSnap.docs
      .map((d) => normalizeClubEventRsvp(d.id, d.data()))
      .filter((r) => r.status !== 'not_going' && r.userId !== actor.uid)
      .slice(0, 80);

    if (recipients.length > 0) {
      const batch = writeBatch(db);
      for (const r of recipients) {
        const notifId = `cevt_can_${evt.id}_${r.userId}_${now}`;
        batch.set(doc(db, 'requests', notifId), {
          id: notifId,
          type: 'club_event_updated',
          fromUserId: actor.uid,
          fromUserName: (actor.displayName || 'Club Organizer').slice(0, 100),
          toUserId: r.userId,
          communityId: clubId,
          communityName: clubName.slice(0, 100),
          clubEventId: evt.id,
          eventTitle: evt.title,
          status: 'pending',
          message: `"${evt.title}" was cancelled: ${cleanReason}`,
          createdAt: now,
        });
      }
      await batch.commit().catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}/clubEvents/${evt.id}`);
    throw err;
  }
}

export type RsvpActionType = 'going' | 'interested' | 'not_going' | 'accept_offer' | 'decline_offer';

export interface RsvpTransactionResult {
  resultingStatus: ClubEventRsvpStatus;
  waitlistPosition?: number;
  promotedUserIds: string[];
}

/**
 * Atomic transactional RSVP + Capacity + Ordered FIFO Waitlist engine.
 * - Prevents duplicate RSVPs (strictly 1 document per userId).
 * - Expires stale waitlist offers whose offerExpiresAt <= now.
 * - Enforces optional capacity strictly; queues overflow into FIFO waitlist.
 * - Offers open spots to next waitlisted member with configurable response window (1h / 6h / 24h).
 * - NEVER writes to workout/run collections.
 */
export async function submitClubEventRsvp(
  clubId: string,
  clubName: string,
  eventId: string,
  user: User,
  action: RsvpActionType
): Promise<RsvpTransactionResult> {
  const eventRef = doc(db, 'communities', clubId, 'clubEvents', eventId);
  const rsvpsCol = collection(db, 'communities', clubId, 'clubEvents', eventId, 'rsvps');

  // Pre-fetch RSVP IDs so the transaction can read and lock all active/waitlist docs atomically
  const preSnap = await getDocs(rsvpsCol);
  const trackedIds = new Set<string>(preSnap.docs.map((d) => d.id));
  trackedIds.add(user.uid);
  const idList = Array.from(trackedIds);

  const newlyOffered: { userId: string; userName: string; offerExpiresAt: number; eventTitle: string }[] = [];
  let resultingStatus: ClubEventRsvpStatus = 'not_going';
  let waitlistPosition: number | undefined;

  try {
    await runTransaction(db, async (tx) => {
      const now = Date.now();
      const evtSnap = await tx.get(eventRef);
      if (!evtSnap.exists()) {
        throw new Error('This club event no longer exists.');
      }
      const evt = normalizeClubEvent(evtSnap.id, clubId, evtSnap.data());
      const liveStatus = resolveClubEventStatus(evt, now);
      if (liveStatus === 'cancelled') {
        throw new Error('This event has been cancelled.');
      }
      if (liveStatus === 'completed') {
        throw new Error('This event has already ended.');
      }

      // Read all RSVP docs inside transaction for strict consistency
      const rsvpMap = new Map<string, ClubEventRsvp>();
      for (const uid of idList) {
        const snap = await tx.get(doc(rsvpsCol, uid));
        if (snap.exists()) {
          rsvpMap.set(uid, normalizeClubEventRsvp(snap.id, snap.data()));
        }
      }

      // 1. Expire any overdue waitlist offers first
      for (const [uid, r] of rsvpMap.entries()) {
        if (r.status === 'waitlist_offered' && r.offerExpiresAt && r.offerExpiresAt <= now) {
          const expired: ClubEventRsvp = {
            ...r,
            status: 'not_going',
            waitlistedAt: null,
            offeredAt: null,
            offerExpiresAt: null,
            offerExpiredAt: now,
            updatedAt: now,
          };
          rsvpMap.set(uid, expired);
          tx.set(doc(rsvpsCol, uid), expired);
        }
      }

      const currentMine = rsvpMap.get(user.uid);
      const computeOccupied = () => {
        let count = 0;
        for (const r of rsvpMap.values()) {
          if (r.status === 'going' || r.status === 'waitlist_offered') count += 1;
        }
        return count;
      };

      const baseMine: ClubEventRsvp = {
        id: user.uid,
        userId: user.uid,
        userName: (user.displayName || currentMine?.userName || 'Athlete').slice(0, 100),
        userPhotoUrl: user.photoURL || currentMine?.userPhotoUrl || '',
        status: currentMine?.status || 'not_going',
        waitlistedAt: currentMine?.waitlistedAt ?? null,
        offeredAt: currentMine?.offeredAt ?? null,
        offerExpiresAt: currentMine?.offerExpiresAt ?? null,
        offerExpiredAt: currentMine?.offerExpiredAt ?? null,
        updatedAt: now,
      };

      // 2. Apply user's desired RSVP transition
      if (action === 'accept_offer') {
        if (currentMine?.status !== 'waitlist_offered') {
          throw new Error('Your waitlist spot offer has expired or is no longer available.');
        }
        baseMine.status = 'going';
        baseMine.waitlistedAt = null;
        baseMine.offeredAt = null;
        baseMine.offerExpiresAt = null;
      } else if (action === 'decline_offer') {
        baseMine.status = 'not_going';
        baseMine.waitlistedAt = null;
        baseMine.offeredAt = null;
        baseMine.offerExpiresAt = null;
      } else if (action === 'going') {
        if (currentMine?.status === 'going') {
          baseMine.status = 'going';
        } else if (currentMine?.status === 'waitlist_offered') {
          // Accepting their active offer directly
          baseMine.status = 'going';
          baseMine.waitlistedAt = null;
          baseMine.offeredAt = null;
          baseMine.offerExpiresAt = null;
        } else {
          const occupied = computeOccupied();
          if (evt.capacity === null || occupied < evt.capacity) {
            baseMine.status = 'going';
            baseMine.waitlistedAt = null;
            baseMine.offeredAt = null;
            baseMine.offerExpiresAt = null;
          } else {
            // Event is at capacity -> place on ordered waitlist
            baseMine.status = 'waitlisted';
            baseMine.waitlistedAt = currentMine?.waitlistedAt || now;
            baseMine.offeredAt = null;
            baseMine.offerExpiresAt = null;
          }
        }
      } else if (action === 'interested') {
        baseMine.status = 'interested';
        baseMine.waitlistedAt = null;
        baseMine.offeredAt = null;
        baseMine.offerExpiresAt = null;
      } else {
        baseMine.status = 'not_going';
        baseMine.waitlistedAt = null;
        baseMine.offeredAt = null;
        baseMine.offerExpiresAt = null;
      }

      rsvpMap.set(user.uid, baseMine);
      tx.set(doc(rsvpsCol, user.uid), {
        userId: baseMine.userId,
        userName: baseMine.userName,
        userPhotoUrl: baseMine.userPhotoUrl,
        status: baseMine.status,
        waitlistedAt: baseMine.waitlistedAt,
        offeredAt: baseMine.offeredAt,
        offerExpiresAt: baseMine.offerExpiresAt,
        offerExpiredAt: baseMine.offerExpiredAt,
        updatedAt: now,
      });

      resultingStatus = baseMine.status;

      // 3. Waitlist Promotion: if spots are open and people are waiting, offer to next in FIFO order
      const waitlistedQueue = Array.from(rsvpMap.values())
        .filter((r) => r.status === 'waitlisted')
        .sort((a, b) => (a.waitlistedAt || a.updatedAt) - (b.waitlistedAt || b.updatedAt));

      let occupied = computeOccupied();
      const windowMs = (evt.waitlistWindowHours || 24) * 3600000;

      for (const candidate of waitlistedQueue) {
        if (evt.capacity !== null && occupied >= evt.capacity) break;
        const offerExpiresAt = now + windowMs;
        const promoted: ClubEventRsvp = {
          ...candidate,
          status: 'waitlist_offered',
          offeredAt: now,
          offerExpiresAt,
          updatedAt: now,
        };
        rsvpMap.set(candidate.userId, promoted);
        tx.set(doc(rsvpsCol, candidate.userId), {
          userId: promoted.userId,
          userName: promoted.userName,
          userPhotoUrl: promoted.userPhotoUrl,
          status: promoted.status,
          waitlistedAt: promoted.waitlistedAt,
          offeredAt: promoted.offeredAt,
          offerExpiresAt: promoted.offerExpiresAt,
          offerExpiredAt: promoted.offerExpiredAt,
          updatedAt: now,
        });
        occupied += 1;
        newlyOffered.push({
          userId: candidate.userId,
          userName: candidate.userName,
          offerExpiresAt,
          eventTitle: evt.title,
        });
      }

      // Compute waitlist position if user ended up waitlisted
      if (resultingStatus === 'waitlisted') {
        const remainingWaitlist = Array.from(rsvpMap.values())
          .filter((r) => r.status === 'waitlisted')
          .sort((a, b) => (a.waitlistedAt || a.updatedAt) - (b.waitlistedAt || b.updatedAt));
        const idx = remainingWaitlist.findIndex((r) => r.userId === user.uid);
        waitlistPosition = idx >= 0 ? idx + 1 : undefined;
      }

      // 4. Recompute exact event counts
      let goingCount = 0;
      let interestedCount = 0;
      let waitlistCount = 0;
      let offeredCount = 0;
      for (const r of rsvpMap.values()) {
        if (r.status === 'going') goingCount += 1;
        else if (r.status === 'interested') interestedCount += 1;
        else if (r.status === 'waitlisted') waitlistCount += 1;
        else if (r.status === 'waitlist_offered') offeredCount += 1;
      }

      tx.update(eventRef, {
        goingCount,
        interestedCount,
        waitlistCount: waitlistCount + offeredCount,
        offeredCount,
        updatedAt: now,
      });
    });

    // Notify newly offered waitlisted members
    if (newlyOffered.length > 0) {
      const now = Date.now();
      const batch = writeBatch(db);
      for (const offer of newlyOffered) {
        const notifId = `cevt_offer_${eventId}_${offer.userId}_${now}`;
        batch.set(doc(db, 'requests', notifId), {
          id: notifId,
          type: 'club_event_waitlist_offer',
          fromUserId: user.uid,
          fromUserName: clubName.slice(0, 100),
          toUserId: offer.userId,
          communityId: clubId,
          communityName: clubName.slice(0, 100),
          clubEventId: eventId,
          eventTitle: offer.eventTitle,
          offerExpiresAt: offer.offerExpiresAt,
          status: 'pending',
          message: `A spot opened for "${offer.eventTitle}"! Claim your spot before the response window expires.`,
          createdAt: now,
        });
      }
      await batch.commit().catch(() => {});
    }

    return {
      resultingStatus,
      waitlistPosition,
      promotedUserIds: newlyOffered.map((o) => o.userId),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${clubId}/clubEvents/${eventId}/rsvps/${user.uid}`);
    throw err;
  }
}

/**
 * Lazy expiry & promotion check (called when opening an event with expired offers or after capacity increase).
 */
export async function reconcileEventWaitlist(
  clubId: string,
  clubName: string,
  eventId: string,
  actor: User
): Promise<number> {
  const eventRef = doc(db, 'communities', clubId, 'clubEvents', eventId);
  const rsvpsCol = collection(db, 'communities', clubId, 'clubEvents', eventId, 'rsvps');
  const preSnap = await getDocs(rsvpsCol);
  if (preSnap.empty) return 0;

  const idList = preSnap.docs.map((d) => d.id);
  const newlyOffered: { userId: string; offerExpiresAt: number; eventTitle: string }[] = [];

  try {
    await runTransaction(db, async (tx) => {
      const now = Date.now();
      const evtSnap = await tx.get(eventRef);
      if (!evtSnap.exists()) return;
      const evt = normalizeClubEvent(evtSnap.id, clubId, evtSnap.data());
      if (resolveClubEventStatus(evt, now) === 'cancelled' || resolveClubEventStatus(evt, now) === 'completed') {
        return;
      }

      const rsvpMap = new Map<string, ClubEventRsvp>();
      for (const uid of idList) {
        const snap = await tx.get(doc(rsvpsCol, uid));
        if (snap.exists()) {
          rsvpMap.set(uid, normalizeClubEventRsvp(snap.id, snap.data()));
        }
      }

      let changed = false;
      for (const [uid, r] of rsvpMap.entries()) {
        if (r.status === 'waitlist_offered' && r.offerExpiresAt && r.offerExpiresAt <= now) {
          const expired: ClubEventRsvp = {
            ...r,
            status: 'not_going',
            waitlistedAt: null,
            offeredAt: null,
            offerExpiresAt: null,
            offerExpiredAt: now,
            updatedAt: now,
          };
          rsvpMap.set(uid, expired);
          tx.set(doc(rsvpsCol, uid), expired);
          changed = true;
        }
      }

      let occupied = 0;
      for (const r of rsvpMap.values()) {
        if (r.status === 'going' || r.status === 'waitlist_offered') occupied += 1;
      }

      const queue = Array.from(rsvpMap.values())
        .filter((r) => r.status === 'waitlisted')
        .sort((a, b) => (a.waitlistedAt || a.updatedAt) - (b.waitlistedAt || b.updatedAt));

      const windowMs = (evt.waitlistWindowHours || 24) * 3600000;
      for (const candidate of queue) {
        if (evt.capacity !== null && occupied >= evt.capacity) break;
        const offerExpiresAt = now + windowMs;
        const promoted: ClubEventRsvp = {
          ...candidate,
          status: 'waitlist_offered',
          offeredAt: now,
          offerExpiresAt,
          updatedAt: now,
        };
        rsvpMap.set(candidate.userId, promoted);
        tx.set(doc(rsvpsCol, candidate.userId), {
          userId: promoted.userId,
          userName: promoted.userName,
          userPhotoUrl: promoted.userPhotoUrl,
          status: promoted.status,
          waitlistedAt: promoted.waitlistedAt,
          offeredAt: promoted.offeredAt,
          offerExpiresAt: promoted.offerExpiresAt,
          offerExpiredAt: promoted.offerExpiredAt,
          updatedAt: now,
        });
        occupied += 1;
        changed = true;
        newlyOffered.push({ userId: candidate.userId, offerExpiresAt, eventTitle: evt.title });
      }

      if (!changed) return;

      let goingCount = 0;
      let interestedCount = 0;
      let waitlistCount = 0;
      let offeredCount = 0;
      for (const r of rsvpMap.values()) {
        if (r.status === 'going') goingCount += 1;
        else if (r.status === 'interested') interestedCount += 1;
        else if (r.status === 'waitlisted') waitlistCount += 1;
        else if (r.status === 'waitlist_offered') offeredCount += 1;
      }

      tx.update(eventRef, {
        goingCount,
        interestedCount,
        waitlistCount: waitlistCount + offeredCount,
        offeredCount,
        updatedAt: now,
      });
    });

    if (newlyOffered.length > 0) {
      const now = Date.now();
      const batch = writeBatch(db);
      for (const offer of newlyOffered) {
        const notifId = `cevt_offer_${eventId}_${offer.userId}_${now}`;
        batch.set(doc(db, 'requests', notifId), {
          id: notifId,
          type: 'club_event_waitlist_offer',
          fromUserId: actor.uid,
          fromUserName: clubName.slice(0, 100),
          toUserId: offer.userId,
          communityId: clubId,
          communityName: clubName.slice(0, 100),
          clubEventId: eventId,
          eventTitle: offer.eventTitle,
          offerExpiresAt: offer.offerExpiresAt,
          status: 'pending',
          message: `A spot opened for "${offer.eventTitle}"! Claim your spot before the response window expires.`,
          createdAt: now,
        });
      }
      await batch.commit().catch(() => {});
    }

    return newlyOffered.length;
  } catch (err) {
    console.warn('Waitlist reconciliation notice:', err);
    return 0;
  }
}
