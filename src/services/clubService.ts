import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import type {
  ClubInvite,
  ClubItem,
  ClubJoinRequest,
  ClubMember,
  ClubPrivacy,
  ClubRole,
  ClubSportId,
} from '@/src/types/club';
import {
  CLUB_TAG_OPTIONS,
  deriveClubPrivacy,
  getClubSportMeta,
  getLocalTimezone,
} from '@/src/types/club';
import { DEFAULT_EMBER_COVER_URL } from '@/src/types/event';

export interface CreateClubInput {
  name: string;
  description: string;
  sport: ClubSportId;
  tags: string[];
  privacy: ClubPrivacy;
  discoverable?: boolean;
  isGlobal?: boolean;
  location: string;
  locationLat?: number | null;
  locationLng?: number | null;
  timezone?: string;
  category?: string;
  pace?: string;
  coverPhotoUrl: string;
}

function sanitizeTags(tags: unknown): string[] {
  if (!Array.isArray(tags)) return [];
  const allowed = new Set(CLUB_TAG_OPTIONS);
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, 32);
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    if (allowed.has(trimmed) || trimmed.length >= 2) {
      seen.add(trimmed.toLowerCase());
      clean.push(trimmed);
      if (clean.length >= 3) break;
    }
  }
  return clean;
}

export function normalizeClubDoc(id: string, data: any): ClubItem {
  const privacy = deriveClubPrivacy(data || {});
  const sportMeta = getClubSportMeta(data?.sport);
  const isGlobal =
    typeof data?.isGlobal === 'boolean'
      ? data.isGlobal
      : !data?.location || String(data.location).trim().toLowerCase() === 'global';
  const tags = sanitizeTags(data?.tags);

  return {
    id,
    name: data?.name || 'Unnamed Club',
    description: data?.description || '',
    coverPhotoUrl: data?.coverPhotoUrl || DEFAULT_EMBER_COVER_URL,
    sport: sportMeta.id,
    acceptedActivityTypes: Array.isArray(data?.acceptedActivityTypes) && data.acceptedActivityTypes.length > 0
      ? data.acceptedActivityTypes
      : sportMeta.acceptedActivityTypes,
    tags,
    privacy,
    isPublic: privacy === 'public',
    discoverable:
      typeof data?.discoverable === 'boolean'
        ? data.discoverable
        : privacy !== 'invite_only',
    memberCount: typeof data?.memberCount === 'number' && data.memberCount >= 0 ? data.memberCount : 1,
    ownerId: data?.ownerId || '',
    category: data?.category || sportMeta.label,
    location: isGlobal ? 'Global' : String(data?.location || 'Global'),
    isGlobal,
    locationLat: typeof data?.locationLat === 'number' ? data.locationLat : null,
    locationLng: typeof data?.locationLng === 'number' ? data.locationLng : null,
    timezone: typeof data?.timezone === 'string' && data.timezone ? data.timezone : 'UTC',
    pace: data?.pace || 'All Levels',
    showActivityFeed: data?.showActivityFeed !== false,
    showLeaderboardStats: data?.showLeaderboardStats !== false,
    onlyAdminsCanPost: Boolean(data?.onlyAdminsCanPost),
    createdAt: typeof data?.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data?.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

export async function createClub(input: CreateClubInput, owner: User): Promise<string> {
  const now = Date.now();
  const clubRef = doc(collection(db, 'communities'));
  const clubId = clubRef.id;
  const sportMeta = getClubSportMeta(input.sport);
  const tags = sanitizeTags(input.tags);
  const isPublic = input.privacy === 'public';
  const discoverable =
    typeof input.discoverable === 'boolean'
      ? input.privacy === 'public'
        ? true
        : input.discoverable
      : input.privacy !== 'invite_only';
  const isGlobal = input.isGlobal !== false && (!input.location || input.location.trim().toLowerCase() === 'global');
  const location = isGlobal ? 'Global' : input.location.trim().slice(0, 120);
  const timezone = (input.timezone || getLocalTimezone() || 'UTC').slice(0, 64);

  const clubPayload = {
    name: input.name.trim().slice(0, 100),
    description: input.description.trim().slice(0, 500),
    sport: sportMeta.id,
    acceptedActivityTypes: sportMeta.acceptedActivityTypes,
    tags,
    privacy: input.privacy,
    isPublic,
    discoverable,
    category: (input.category || sportMeta.label).slice(0, 50),
    pace: (input.pace || 'All Levels').slice(0, 50),
    location,
    isGlobal,
    locationLat: !isGlobal && typeof input.locationLat === 'number' ? input.locationLat : null,
    locationLng: !isGlobal && typeof input.locationLng === 'number' ? input.locationLng : null,
    timezone,
    coverPhotoUrl: input.coverPhotoUrl || DEFAULT_EMBER_COVER_URL,
    showActivityFeed: true,
    showLeaderboardStats: true,
    onlyAdminsCanPost: false,
    memberCount: 1,
    ownerId: owner.uid,
    createdAt: now,
    updatedAt: now,
  };

  const memberPayload = {
    userId: owner.uid,
    userName: (owner.displayName || 'Athlete').slice(0, 100),
    userPhotoUrl: owner.photoURL || '',
    role: 'owner' as ClubRole,
    joinedAt: now,
  };

  const indexPayload = {
    clubId,
    clubName: clubPayload.name,
    privacy: input.privacy,
    role: 'owner' as ClubRole,
    joinedAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(clubRef, clubPayload);
    batch.set(doc(db, 'communities', clubId, 'members', owner.uid), memberPayload);
    batch.set(doc(db, 'users', owner.uid, 'clubMemberships', clubId), indexPayload);
    await batch.commit();
    return clubId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `communities/${clubId}`);
    throw err;
  }
}

export async function updateClubSettings(
  clubId: string,
  updates: Partial<{
    name: string;
    description: string;
    sport: ClubSportId;
    tags: string[];
    privacy: ClubPrivacy;
    discoverable: boolean;
    category: string;
    pace: string;
    location: string;
    isGlobal: boolean;
    locationLat: number | null;
    locationLng: number | null;
    timezone: string;
    coverPhotoUrl: string;
    showActivityFeed: boolean;
    showLeaderboardStats: boolean;
    onlyAdminsCanPost: boolean;
  }>
): Promise<void> {
  const payload: Record<string, any> = {
    updatedAt: Date.now(),
  };

  if (typeof updates.name === 'string') payload.name = updates.name.trim().slice(0, 100);
  if (typeof updates.description === 'string') payload.description = updates.description.trim().slice(0, 500);
  if (updates.sport) {
    const meta = getClubSportMeta(updates.sport);
    payload.sport = meta.id;
    payload.acceptedActivityTypes = meta.acceptedActivityTypes;
    payload.category = meta.label;
  }
  if (Array.isArray(updates.tags)) {
    payload.tags = sanitizeTags(updates.tags);
  }
  if (typeof updates.category === 'string') payload.category = updates.category.slice(0, 50);
  if (typeof updates.pace === 'string') payload.pace = updates.pace.slice(0, 50);
  if (typeof updates.isGlobal === 'boolean') {
    payload.isGlobal = updates.isGlobal;
    if (updates.isGlobal) {
      payload.location = 'Global';
      payload.locationLat = null;
      payload.locationLng = null;
    }
  }
  if (typeof updates.location === 'string' && !updates.isGlobal) {
    payload.location = (updates.location.trim() || 'Global').slice(0, 120);
  }
  if (updates.locationLat !== undefined && !updates.isGlobal) {
    payload.locationLat = updates.locationLat;
  }
  if (updates.locationLng !== undefined && !updates.isGlobal) {
    payload.locationLng = updates.locationLng;
  }
  if (typeof updates.timezone === 'string' && updates.timezone.trim()) {
    payload.timezone = updates.timezone.trim().slice(0, 64);
  }
  if (typeof updates.coverPhotoUrl === 'string') payload.coverPhotoUrl = updates.coverPhotoUrl;
  if (typeof updates.showActivityFeed === 'boolean') payload.showActivityFeed = updates.showActivityFeed;
  if (typeof updates.showLeaderboardStats === 'boolean') payload.showLeaderboardStats = updates.showLeaderboardStats;
  if (typeof updates.onlyAdminsCanPost === 'boolean') payload.onlyAdminsCanPost = updates.onlyAdminsCanPost;
  if (updates.privacy) {
    payload.privacy = updates.privacy;
    payload.isPublic = updates.privacy === 'public';
    payload.discoverable =
      typeof updates.discoverable === 'boolean'
        ? updates.privacy === 'public'
          ? true
          : updates.discoverable
        : updates.privacy !== 'invite_only';
  } else if (typeof updates.discoverable === 'boolean') {
    payload.discoverable = updates.discoverable;
  }

  try {
    await updateDoc(doc(db, 'communities', clubId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}`);
    throw err;
  }
}

export async function shareClub(club: Pick<ClubItem, 'id' | 'name' | 'description' | 'sport'>): Promise<'shared' | 'copied'> {
  const url = `${window.location.origin}/community/${club.id}`;
  const sportLabel = getClubSportMeta(club.sport).label;
  const text = `${club.name} (${sportLabel}) on AmazeTrack — ${club.description || 'Train together with the club.'}`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `${club.name} · AmazeTrack Club`,
        text,
        url,
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw err;
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return 'copied';
  }

  throw new Error('Sharing is not supported on this device.');
}

/**
 * Join a Public club immediately.
 */
export async function joinPublicClub(club: ClubItem, user: User): Promise<void> {
  if (club.privacy !== 'public') {
    throw new Error('This club requires approval or an invitation to join.');
  }
  const now = Date.now();
  try {
    const existingMember = await getDoc(doc(db, 'communities', club.id, 'members', user.uid));
    if (existingMember.exists()) return;

    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', club.id, 'members', user.uid), {
      userId: user.uid,
      userName: (user.displayName || 'Athlete').slice(0, 100),
      userPhotoUrl: user.photoURL || '',
      role: 'member' as ClubRole,
      joinedAt: now,
    });
    batch.update(doc(db, 'communities', club.id), {
      memberCount: increment(1),
    });
    batch.set(doc(db, 'users', user.uid, 'clubMemberships', club.id), {
      clubId: club.id,
      clubName: club.name.slice(0, 100),
      privacy: club.privacy,
      role: 'member' as ClubRole,
      joinedAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${club.id}/members/${user.uid}`);
    throw err;
  }
}

/**
 * Request to join a Private club.
 */
export async function requestToJoinPrivateClub(
  club: ClubItem,
  user: User,
  message?: string
): Promise<void> {
  if (club.privacy === 'invite_only') {
    throw new Error('Invite-only clubs cannot be requested. Ask an owner or admin for an invite.');
  }
  const now = Date.now();
  const reqId = `join_${club.id}_${user.uid}`;
  const note = (message || `${user.displayName || 'Athlete'} requested to join ${club.name}`).slice(0, 300);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', club.id, 'joinRequests', user.uid), {
      clubId: club.id,
      clubName: club.name.slice(0, 100),
      userId: user.uid,
      userName: (user.displayName || 'Athlete').slice(0, 100),
      userPhotoUrl: user.photoURL || '',
      status: 'pending',
      message: note,
      createdAt: now,
    });

    // Notify club owner via existing /requests alert channel
    if (club.ownerId && club.ownerId !== user.uid) {
      batch.set(doc(db, 'requests', reqId), {
        id: reqId,
        requestId: reqId,
        type: 'community_join_request',
        fromUserId: user.uid,
        fromUserName: (user.displayName || 'Athlete').slice(0, 100),
        fromUserPhotoUrl: user.photoURL || '',
        toUserId: club.ownerId,
        communityId: club.id,
        communityName: club.name.slice(0, 100),
        communityCoverUrl: club.coverPhotoUrl || '',
        status: 'pending',
        message: note,
        createdAt: now,
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${club.id}/joinRequests/${user.uid}`);
    throw err;
  }
}

export async function cancelJoinRequest(clubId: string, userId: string): Promise<void> {
  const reqId = `join_${clubId}_${userId}`;
  try {
    await deleteDoc(doc(db, 'communities', clubId, 'joinRequests', userId)).catch(() => {});
    await deleteDoc(doc(db, 'requests', reqId)).catch(() => {});
  } catch (err) {
    console.warn('Cancel join request notice:', err);
  }
}

/**
 * Owner or Admin approves a Private club join request.
 */
export async function approveClubJoinRequest(
  club: ClubItem,
  req: ClubJoinRequest,
  reviewer: User
): Promise<void> {
  const now = Date.now();
  const existingMember = await getDoc(doc(db, 'communities', club.id, 'members', req.userId));

  try {
    const batch = writeBatch(db);
    if (!existingMember.exists()) {
      batch.set(doc(db, 'communities', club.id, 'members', req.userId), {
        userId: req.userId,
        userName: (req.userName || 'Athlete').slice(0, 100),
        userPhotoUrl: req.userPhotoUrl || '',
        role: 'member' as ClubRole,
        joinedAt: now,
      });
      batch.update(doc(db, 'communities', club.id), {
        memberCount: increment(1),
      });
    }
    batch.update(doc(db, 'communities', club.id, 'joinRequests', req.userId), {
      status: 'approved',
      reviewedAt: now,
      reviewedByUserId: reviewer.uid,
      reviewedByName: (reviewer.displayName || 'Admin').slice(0, 100),
    });

    // Send decision notification to applicant
    const decisionId = `club_req_ok_${club.id}_${req.userId}_${now}`;
    batch.set(doc(db, 'requests', decisionId), {
      id: decisionId,
      type: 'club_request_decision',
      decision: 'approved',
      fromUserId: reviewer.uid,
      fromUserName: (reviewer.displayName || 'Club Admin').slice(0, 100),
      toUserId: req.userId,
      communityId: club.id,
      communityName: club.name.slice(0, 100),
      status: 'pending',
      message: `Your request to join ${club.name} was approved!`,
      createdAt: now,
    });
    await batch.commit();

    // Also update legacy owner request doc if it exists
    await updateDoc(doc(db, 'requests', `join_${club.id}_${req.userId}`), {
      status: 'accepted',
      acceptedAt: now,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${club.id}/members/${req.userId}`);
    throw err;
  }
}

/**
 * Owner or Admin rejects a Private club join request.
 */
export async function rejectClubJoinRequest(
  club: ClubItem,
  req: ClubJoinRequest,
  reviewer: User
): Promise<void> {
  const now = Date.now();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'communities', club.id, 'joinRequests', req.userId), {
      status: 'rejected',
      reviewedAt: now,
      reviewedByUserId: reviewer.uid,
      reviewedByName: (reviewer.displayName || 'Admin').slice(0, 100),
    });

    const decisionId = `club_req_no_${club.id}_${req.userId}_${now}`;
    batch.set(doc(db, 'requests', decisionId), {
      id: decisionId,
      type: 'club_request_decision',
      decision: 'rejected',
      fromUserId: reviewer.uid,
      fromUserName: (reviewer.displayName || 'Club Admin').slice(0, 100),
      toUserId: req.userId,
      communityId: club.id,
      communityName: club.name.slice(0, 100),
      status: 'pending',
      message: `Your request to join ${club.name} was not approved.`,
      createdAt: now,
    });
    await batch.commit();

    await updateDoc(doc(db, 'requests', `join_${club.id}_${req.userId}`), {
      status: 'declined',
      declinedAt: now,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${club.id}/joinRequests/${req.userId}`);
    throw err;
  }
}

/**
 * Owner or Admin invites a verified user to join any club (essential for Invite-only clubs).
 */
export async function sendClubInvite(
  club: ClubItem,
  targetUser: { uid: string; name: string; photoUrl?: string },
  inviter: User
): Promise<void> {
  const now = Date.now();
  const inviteNotifId = `invite_${club.id}_${targetUser.uid}`;

  try {
    const existingMember = await getDoc(doc(db, 'communities', club.id, 'members', targetUser.uid));
    if (existingMember.exists()) {
      throw new Error(`${targetUser.name} is already a member of this club.`);
    }

    const batch = writeBatch(db);
    batch.set(doc(db, 'communities', club.id, 'invitations', targetUser.uid), {
      clubId: club.id,
      clubName: club.name.slice(0, 100),
      clubPrivacy: club.privacy,
      clubCoverUrl: club.coverPhotoUrl || '',
      invitedUserId: targetUser.uid,
      invitedUserName: (targetUser.name || 'Athlete').slice(0, 100),
      invitedUserPhotoUrl: targetUser.photoUrl || '',
      invitedByUserId: inviter.uid,
      invitedByName: (inviter.displayName || 'Club Admin').slice(0, 100),
      status: 'pending',
      createdAt: now,
    });

    batch.set(doc(db, 'requests', inviteNotifId), {
      id: inviteNotifId,
      requestId: inviteNotifId,
      type: 'club_invite',
      fromUserId: inviter.uid,
      fromUserName: (inviter.displayName || 'Club Admin').slice(0, 100),
      fromUserPhotoUrl: inviter.photoURL || '',
      toUserId: targetUser.uid,
      toUserName: (targetUser.name || 'Athlete').slice(0, 100),
      communityId: club.id,
      communityName: club.name.slice(0, 100),
      communityCoverUrl: club.coverPhotoUrl || '',
      clubPrivacy: club.privacy,
      status: 'pending',
      message: `${inviter.displayName || 'A club admin'} invited you to join ${club.name}`,
      createdAt: now,
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${club.id}/invitations/${targetUser.uid}`);
    throw err;
  }
}

export async function revokeClubInvite(clubId: string, targetUserId: string): Promise<void> {
  const inviteNotifId = `invite_${clubId}_${targetUserId}`;
  try {
    await updateDoc(doc(db, 'communities', clubId, 'invitations', targetUserId), {
      status: 'revoked',
      respondedAt: Date.now(),
    });
    await deleteDoc(doc(db, 'requests', inviteNotifId)).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}/invitations/${targetUserId}`);
    throw err;
  }
}

/**
 * Invited user accepts a Club invitation.
 */
export async function acceptClubInvite(
  invite: Pick<ClubInvite, 'clubId' | 'clubName' | 'clubPrivacy' | 'invitedByUserId'>,
  user: User
): Promise<void> {
  const now = Date.now();
  const inviteNotifId = `invite_${invite.clubId}_${user.uid}`;

  try {
    const existingMember = await getDoc(doc(db, 'communities', invite.clubId, 'members', user.uid));
    const batch = writeBatch(db);

    if (!existingMember.exists()) {
      batch.set(doc(db, 'communities', invite.clubId, 'members', user.uid), {
        userId: user.uid,
        userName: (user.displayName || 'Athlete').slice(0, 100),
        userPhotoUrl: user.photoURL || '',
        role: 'member' as ClubRole,
        joinedAt: now,
        invitedBy: invite.invitedByUserId || '',
      });
      batch.update(doc(db, 'communities', invite.clubId), {
        memberCount: increment(1),
      });
    }

    batch.set(
      doc(db, 'communities', invite.clubId, 'invitations', user.uid),
      {
        status: 'accepted',
        respondedAt: now,
      },
      { merge: true }
    );

    batch.set(doc(db, 'users', user.uid, 'clubMemberships', invite.clubId), {
      clubId: invite.clubId,
      clubName: invite.clubName.slice(0, 100),
      privacy: invite.clubPrivacy || 'invite_only',
      role: 'member' as ClubRole,
      joinedAt: now,
    });

    await batch.commit();

    await updateDoc(doc(db, 'requests', inviteNotifId), {
      status: 'accepted',
      acceptedAt: now,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `communities/${invite.clubId}/members/${user.uid}`);
    throw err;
  }
}

export async function declineClubInvite(clubId: string, userId: string): Promise<void> {
  const now = Date.now();
  const inviteNotifId = `invite_${clubId}_${userId}`;
  try {
    await updateDoc(doc(db, 'communities', clubId, 'invitations', userId), {
      status: 'declined',
      respondedAt: now,
    }).catch(() => {});
    await updateDoc(doc(db, 'requests', inviteNotifId), {
      status: 'declined',
      declinedAt: now,
    }).catch(() => {});
  } catch (err) {
    console.warn('Decline invite notice:', err);
  }
}

/**
 * Owner promotes a Member to Admin or demotes an Admin to Member.
 */
export async function setClubMemberRole(
  clubId: string,
  targetUserId: string,
  newRole: 'admin' | 'member'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'communities', clubId, 'members', targetUserId), {
      role: newRole,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${clubId}/members/${targetUserId}`);
    throw err;
  }
}

/**
 * Owner or Admin removes a member (Admin cannot remove Owner or another Admin; Owner cannot remove themselves).
 */
export async function removeClubMember(
  clubId: string,
  targetMember: ClubMember,
  actorRole: ClubRole
): Promise<void> {
  if (targetMember.role === 'owner') {
    throw new Error('The club owner cannot be removed.');
  }
  if (actorRole === 'admin' && targetMember.role === 'admin') {
    throw new Error('Only the club owner can remove an admin.');
  }
  if (actorRole !== 'owner' && actorRole !== 'admin') {
    throw new Error('Only club owners and admins can remove members.');
  }

  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communities', clubId, 'members', targetMember.userId));
    batch.update(doc(db, 'communities', clubId), {
      memberCount: increment(-1),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communities/${clubId}/members/${targetMember.userId}`);
    throw err;
  }
}

/**
 * Member or Admin leaves a club. Owners MUST transfer ownership first (or delete the club).
 */
export async function leaveClub(clubId: string, userId: string, userRole: ClubRole): Promise<void> {
  if (userRole === 'owner') {
    throw new Error('Transfer ownership to another member before leaving, or delete the club.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'communities', clubId, 'members', userId));
    batch.update(doc(db, 'communities', clubId), {
      memberCount: increment(-1),
    });
    batch.delete(doc(db, 'users', userId, 'clubMemberships', clubId));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communities/${clubId}/members/${userId}`);
    throw err;
  }
}

/**
 * Owner transfers ownership atomically to an existing club member/admin.
 * Ensures the club ALWAYS has an active owner.
 */
export async function transferClubOwnership(
  club: ClubItem,
  currentOwnerId: string,
  newOwner: ClubMember
): Promise<void> {
  if (newOwner.userId === currentOwnerId) {
    throw new Error('You are already the owner of this club.');
  }
  const now = Date.now();
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'communities', club.id), {
      ownerId: newOwner.userId,
      updatedAt: now,
    });
    batch.update(doc(db, 'communities', club.id, 'members', newOwner.userId), {
      role: 'owner' as ClubRole,
    });
    batch.update(doc(db, 'communities', club.id, 'members', currentOwnerId), {
      role: 'admin' as ClubRole,
    });
    batch.set(
      doc(db, 'users', currentOwnerId, 'clubMemberships', club.id),
      { role: 'admin' as ClubRole },
      { merge: true }
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `communities/${club.id}`);
    throw err;
  }
}

/**
 * Owner deletes the club and cleans up its subcollections and club-linked events.
 */
export async function deleteClubCompletely(clubId: string, ownerId: string): Promise<void> {
  try {
    const subcollections = ['messages', 'activities', 'joinRequests', 'invitations'];
    for (const sub of subcollections) {
      const snap = await getDocs(collection(db, 'communities', clubId, sub));
      await Promise.allSettled(snap.docs.map((d) => deleteDoc(d.ref)));
    }

    // Clean up legacy challenges & their entries if present
    const chalSnap = await getDocs(collection(db, 'communities', clubId, 'challenges'));
    for (const cDoc of chalSnap.docs) {
      const entrySnap = await getDocs(collection(db, 'communities', clubId, 'challenges', cDoc.id, 'entries'));
      await Promise.allSettled(entrySnap.docs.map((e) => deleteDoc(e.ref)));
      await deleteDoc(cDoc.ref);
    }

    // Clean up legacy clubEvents if present
    const evtSnap = await getDocs(collection(db, 'communities', clubId, 'clubEvents'));
    for (const eDoc of evtSnap.docs) {
      const rsvpSnap = await getDocs(collection(db, 'communities', clubId, 'clubEvents', eDoc.id, 'rsvps'));
      await Promise.allSettled(rsvpSnap.docs.map((r) => deleteDoc(r.ref)));
      await deleteDoc(eDoc.ref);
    }

    // Clean up top-level club-associated events from /events
    const linkedEventsSnap = await getDocs(
      query(collection(db, 'events'), where('communityId', '==', clubId))
    ).catch(() => null);
    if (linkedEventsSnap) {
      for (const eDoc of linkedEventsSnap.docs) {
        const attSnap = await getDocs(collection(db, 'events', eDoc.id, 'attendees')).catch(() => null);
        if (attSnap) {
          await Promise.allSettled(attSnap.docs.map((a) => deleteDoc(a.ref)));
        }
        await deleteDoc(eDoc.ref).catch(() => {});
      }
    }

    // Clean up members last so owner authorization stays valid while cleaning up subcollections
    const membersSnap = await getDocs(collection(db, 'communities', clubId, 'members'));
    await Promise.allSettled(membersSnap.docs.map((d) => deleteDoc(d.ref)));

    await deleteDoc(doc(db, 'communities', clubId));
    await deleteDoc(doc(db, 'users', ownerId, 'clubMemberships', clubId)).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `communities/${clubId}`);
    throw err;
  }
}

/**
 * Ensures the user's lightweight membership index mirrors active memberships (for invite-only club lookup).
 */
export async function ensureMembershipIndex(
  userId: string,
  club: ClubItem,
  role: ClubRole
): Promise<void> {
  try {
    await setDoc(
      doc(db, 'users', userId, 'clubMemberships', club.id),
      {
        clubId: club.id,
        clubName: club.name.slice(0, 100),
        privacy: club.privacy,
        role,
        joinedAt: Date.now(),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking index sync
  }
}
