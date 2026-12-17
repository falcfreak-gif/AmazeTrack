import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { syncAccountPrivacyPosts, syncAuthorPrivatePostViewers } from '@/src/services/postService';
import {
  getFollowRequestId,
  normalizeFollowEdge,
  type FollowEdge,
  type FollowNotificationItem,
  type FollowRequestItem,
} from '@/src/utils/followLogic';

export type { FollowEdge, FollowNotificationItem, FollowRequestItem };

export interface FollowActorProfile {
  uid: string;
  name: string;
  photoUrl?: string;
}

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('You must be signed in to perform this action.');
  }
  return uid;
}

function sanitizeName(name?: string): string {
  const clean = typeof name === 'string' ? name.trim() : '';
  return (clean || 'Athlete').slice(0, 100);
}

function sanitizePhoto(photoUrl?: string): string {
  return typeof photoUrl === 'string' ? photoUrl.slice(0, 195_000) : '';
}

/**
 * Instagram-style Follow action:
 * - Public target accounts (isPrivateAccount !== true) follow immediately.
 * - Private target accounts receive a pending follow request unless already Crewmates.
 */
export async function followAthlete(
  target: FollowActorProfile & { isPrivateAccount?: boolean },
  currentUser: FollowActorProfile
): Promise<'following' | 'requested'> {
  const myUid = requireUid();
  if (!target?.uid || target.uid === myUid) {
    throw new Error('You cannot follow your own account.');
  }

  const now = Date.now();
  const [targetSnap, mySnap] = await Promise.all([
    getDoc(doc(db, 'users', target.uid)),
    getDoc(doc(db, 'users', myUid)),
  ]);

  const targetData = targetSnap.exists() ? (targetSnap.data() as any) : null;
  const myData = mySnap.exists() ? (mySnap.data() as any) : null;

  const targetIsPrivate = Boolean(
    targetData ? targetData.isPrivateAccount === true : target.isPrivateAccount === true
  );
  const targetName = sanitizeName(targetData?.name || target.name);
  const targetPhoto = sanitizePhoto(targetData?.photoUrl || target.photoUrl);
  const myName = sanitizeName(myData?.name || currentUser.name);
  const myPhoto = sanitizePhoto(myData?.photoUrl || currentUser.photoUrl);

  const myCrewmates: string[] = Array.isArray(myData?.crewmates) ? myData.crewmates : [];
  const targetCrewmates: string[] = Array.isArray(targetData?.crewmates) ? targetData.crewmates : [];
  const areCrewmates = myCrewmates.includes(target.uid) || targetCrewmates.includes(myUid);

  if (!targetIsPrivate || areCrewmates) {
    const notifId = `started_following_${myUid}_${now}`;
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', myUid, 'following', target.uid), {
      userId: target.uid,
      name: targetName,
      photoUrl: targetPhoto,
      status: 'active',
      followedAt: now,
    });
    batch.set(doc(db, 'users', target.uid, 'followers', myUid), {
      userId: myUid,
      name: myName,
      photoUrl: myPhoto,
      status: 'active',
      followedAt: now,
    });
    batch.set(doc(db, 'users', target.uid, 'notifications', notifId), {
      id: notifId,
      recipientId: target.uid,
      actorId: myUid,
      actorName: myName,
      actorPhotoUrl: myPhoto,
      type: 'started_following',
      message: `${myName} started following you`,
      read: false,
      createdAt: now,
    });

    try {
      await batch.commit();
      // Remove any lingering declined/old follow request silently if present
      deleteDoc(doc(db, 'followRequests', getFollowRequestId(myUid, target.uid))).catch(() => {});
      return 'following';
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${myUid}/following/${target.uid}`);
      throw err;
    }
  }

  const reqId = getFollowRequestId(myUid, target.uid);
  const reqRef = doc(db, 'followRequests', reqId);

  try {
    const existingSnap = await getDoc(reqRef).catch(() => null);
    if (existingSnap && existingSnap.exists()) {
      const existing = existingSnap.data() as any;
      if (existing.status === 'accepted') {
        const batch = writeBatch(db);
        batch.set(doc(db, 'users', myUid, 'following', target.uid), {
          userId: target.uid,
          name: targetName,
          photoUrl: targetPhoto,
          status: 'active',
          followedAt: now,
        });
        batch.set(doc(db, 'users', target.uid, 'followers', myUid), {
          userId: myUid,
          name: myName,
          photoUrl: myPhoto,
          status: 'active',
          followedAt: now,
        });
        await batch.commit();
        return 'following';
      }

      await updateDoc(reqRef, {
        fromUserName: myName,
        fromUserPhotoUrl: myPhoto,
        toUserName: targetName,
        toUserPhotoUrl: targetPhoto,
        status: 'pending',
        updatedAt: now,
      });
      return 'requested';
    }

    await setDoc(reqRef, {
      requestId: reqId,
      fromUserId: myUid,
      fromUserName: myName,
      fromUserPhotoUrl: myPhoto,
      toUserId: target.uid,
      toUserName: targetName,
      toUserPhotoUrl: targetPhoto,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    return 'requested';
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `followRequests/${reqId}`);
    throw err;
  }
}

export async function cancelFollowRequest(targetUid: string): Promise<void> {
  const myUid = requireUid();
  if (!targetUid) return;
  const reqId = getFollowRequestId(myUid, targetUid);
  try {
    await deleteDoc(doc(db, 'followRequests', reqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `followRequests/${reqId}`);
    throw err;
  }
}

export async function unfollowAthlete(targetUid: string): Promise<void> {
  const myUid = requireUid();
  if (!targetUid || targetUid === myUid) return;

  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', myUid, 'following', targetUid));
  batch.delete(doc(db, 'users', targetUid, 'followers', myUid));

  try {
    await batch.commit();
    deleteDoc(doc(db, 'followRequests', getFollowRequestId(myUid, targetUid))).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/following/${targetUid}`);
    throw err;
  }
}

export async function respondToFollowRequest(
  req: FollowRequestItem,
  action: 'accept' | 'decline',
  currentUser: FollowActorProfile
): Promise<void> {
  const myUid = requireUid();
  const reqId = req.requestId || req.id || getFollowRequestId(req.fromUserId, myUid);
  const reqRef = doc(db, 'followRequests', reqId);
  const now = Date.now();

  if (action === 'decline') {
    try {
      await updateDoc(reqRef, {
        status: 'declined',
        updatedAt: now,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `followRequests/${reqId}`);
      throw err;
    }
    return;
  }

  const myName = sanitizeName(currentUser.name);
  const myPhoto = sanitizePhoto(currentUser.photoUrl);
  const followerName = sanitizeName(req.fromUserName);
  const followerPhoto = sanitizePhoto(req.fromUserPhotoUrl);

  const notifId = `follow_accepted_${myUid}_${now}`;
  const batch = writeBatch(db);
  batch.update(reqRef, {
    status: 'accepted',
    updatedAt: now,
  });
  batch.set(doc(db, 'users', myUid, 'followers', req.fromUserId), {
    userId: req.fromUserId,
    name: followerName,
    photoUrl: followerPhoto,
    status: 'active',
    followedAt: now,
  });
  batch.set(doc(db, 'users', req.fromUserId, 'following', myUid), {
    userId: myUid,
    name: myName,
    photoUrl: myPhoto,
    status: 'active',
    followedAt: now,
  });
  batch.set(doc(db, 'users', req.fromUserId, 'notifications', notifId), {
    id: notifId,
    recipientId: req.fromUserId,
    actorId: myUid,
    actorName: myName,
    actorPhotoUrl: myPhoto,
    type: 'follow_accepted',
    message: `${myName} accepted your follow request`,
    read: false,
    createdAt: now,
  });

  try {
    await batch.commit();
    // Immediately grant the newly accepted follower access to private/follower-only posts
    syncAuthorPrivatePostViewers(myUid).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `followRequests/${reqId}`);
    throw err;
  }
}

export async function removeFollower(followerUid: string): Promise<void> {
  const myUid = requireUid();
  if (!followerUid || followerUid === myUid) return;

  const batch = writeBatch(db);
  batch.delete(doc(db, 'users', myUid, 'followers', followerUid));
  batch.delete(doc(db, 'users', followerUid, 'following', myUid));

  try {
    await batch.commit();
    deleteDoc(doc(db, 'followRequests', getFollowRequestId(followerUid, myUid))).catch(() => {});
    // Immediately revoke removed follower's access to private posts
    syncAuthorPrivatePostViewers(myUid).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${myUid}/followers/${followerUid}`);
    throw err;
  }
}

/**
 * Automatically establishes mutual follow relationships when two athletes connect as Duo Crewmates.
 */
export async function ensureMutualFollowForCrewmates(
  myProfile: FollowActorProfile,
  partnerProfile: FollowActorProfile
): Promise<void> {
  const myUid = requireUid();
  if (!partnerProfile?.uid || partnerProfile.uid === myUid) return;

  const now = Date.now();
  const myName = sanitizeName(myProfile.name);
  const myPhoto = sanitizePhoto(myProfile.photoUrl);
  const partnerName = sanitizeName(partnerProfile.name);
  const partnerPhoto = sanitizePhoto(partnerProfile.photoUrl);

  const batch = writeBatch(db);
  batch.set(doc(db, 'users', myUid, 'following', partnerProfile.uid), {
    userId: partnerProfile.uid,
    name: partnerName,
    photoUrl: partnerPhoto,
    status: 'active',
    followedAt: now,
  });
  batch.set(doc(db, 'users', myUid, 'followers', partnerProfile.uid), {
    userId: partnerProfile.uid,
    name: partnerName,
    photoUrl: partnerPhoto,
    status: 'active',
    followedAt: now,
  });
  batch.set(doc(db, 'users', partnerProfile.uid, 'following', myUid), {
    userId: myUid,
    name: myName,
    photoUrl: myPhoto,
    status: 'active',
    followedAt: now,
  });
  batch.set(doc(db, 'users', partnerProfile.uid, 'followers', myUid), {
    userId: myUid,
    name: myName,
    photoUrl: myPhoto,
    status: 'active',
    followedAt: now,
  });

  try {
    await batch.commit();
    syncAuthorPrivatePostViewers(myUid).catch(() => {});
  } catch (err) {
    console.warn('Notice ensuring mutual follow for crewmates:', err);
  }
}

export async function updateAccountPrivacy(uid: string, isPrivateAccount: boolean): Promise<void> {
  const myUid = requireUid();
  if (myUid !== uid) {
    throw new Error('You can only update privacy on your own account.');
  }
  const now = Date.now();
  try {
    await setDoc(
      doc(db, 'users', myUid),
      {
        isPrivateAccount: Boolean(isPrivateAccount),
        updatedAt: now,
      },
      { merge: true }
    );
    await syncAccountPrivacyPosts(myUid, Boolean(isPrivateAccount));
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${myUid}`);
    throw err;
  }
}

export function subscribeToFollowing(
  uid: string,
  onUpdate: (list: FollowEdge[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'users', uid, 'following'), limit(250)),
    (snap) => {
      const list: FollowEdge[] = [];
      snap.forEach((d) => {
        const edge = normalizeFollowEdge(d.id, d.data());
        if (edge.userId && edge.userId !== uid) list.push(edge);
      });
      list.sort((a, b) => b.followedAt - a.followedAt);
      onUpdate(list);
    },
    (err) => {
      console.warn('Following listener notice:', err);
      onError?.(err);
    }
  );
}

export function subscribeToFollowers(
  uid: string,
  onUpdate: (list: FollowEdge[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'users', uid, 'followers'), limit(250)),
    (snap) => {
      const list: FollowEdge[] = [];
      snap.forEach((d) => {
        const edge = normalizeFollowEdge(d.id, d.data());
        if (edge.userId && edge.userId !== uid) list.push(edge);
      });
      list.sort((a, b) => b.followedAt - a.followedAt);
      onUpdate(list);
    },
    (err) => {
      console.warn('Followers listener notice:', err);
      onError?.(err);
    }
  );
}

export function subscribeToOutgoingFollowRequests(
  uid: string,
  onUpdate: (pendingTargetIds: Set<string>) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onUpdate(new Set());
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'followRequests'), where('fromUserId', '==', uid), limit(150)),
    (snap) => {
      const pendingTargets = new Set<string>();
      snap.forEach((d) => {
        const data = d.data() as any;
        if (data.status === 'pending' && typeof data.toUserId === 'string' && data.toUserId) {
          pendingTargets.add(data.toUserId);
        }
      });
      onUpdate(pendingTargets);
    },
    (err) => {
      console.warn('Outgoing follow requests listener notice:', err);
      onError?.(err);
    }
  );
}

export function subscribeToIncomingFollowRequests(
  uid: string,
  onUpdate: (requests: FollowRequestItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'followRequests'), where('toUserId', '==', uid), limit(150)),
    (snap) => {
      const list: FollowRequestItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as any;
        if (data.status === 'pending' && typeof data.fromUserId === 'string' && data.fromUserId) {
          list.push({
            id: d.id,
            requestId: data.requestId || d.id,
            fromUserId: data.fromUserId,
            fromUserName: sanitizeName(data.fromUserName),
            fromUserPhotoUrl: sanitizePhoto(data.fromUserPhotoUrl),
            toUserId: data.toUserId || uid,
            toUserName: typeof data.toUserName === 'string' ? data.toUserName : undefined,
            toUserPhotoUrl: typeof data.toUserPhotoUrl === 'string' ? data.toUserPhotoUrl : undefined,
            status: 'pending',
            createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
            updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
          });
        }
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      console.warn('Incoming follow requests listener notice:', err);
      onError?.(err);
    }
  );
}

export function subscribeToAccountPrivacy(
  uid: string,
  onUpdate: (isPrivateAccount: boolean) => void
): () => void {
  if (!uid) {
    onUpdate(false);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (snap.exists()) {
        onUpdate(Boolean((snap.data() as any)?.isPrivateAccount));
      } else {
        onUpdate(false);
      }
    },
    (err) => {
      console.warn('Account privacy listener notice:', err);
    }
  );
}

export function subscribeToFollowNotifications(
  uid: string,
  onUpdate: (items: FollowNotificationItem[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!uid) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'users', uid, 'notifications'), limit(60)),
    (snap) => {
      const list: FollowNotificationItem[] = [];
      snap.forEach((d) => {
        const data = d.data() as any;
        if (!data.actorId || data.actorId === uid) return;
        list.push({
          id: data.id || d.id,
          recipientId: data.recipientId || uid,
          actorId: data.actorId,
          actorName: sanitizeName(data.actorName),
          actorPhotoUrl: sanitizePhoto(data.actorPhotoUrl),
          type: data.type === 'follow_accepted' ? 'follow_accepted' : 'started_following',
          message:
            typeof data.message === 'string' && data.message.trim()
              ? data.message
              : data.type === 'follow_accepted'
                ? `${sanitizeName(data.actorName)} accepted your follow request`
                : `${sanitizeName(data.actorName)} started following you`,
          read: Boolean(data.read),
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
        });
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      console.warn('Follow notifications listener notice:', err);
      onError?.(err);
    }
  );
}

export async function markFollowNotificationsRead(
  uid: string,
  notificationIds: string[]
): Promise<void> {
  const myUid = auth.currentUser?.uid;
  if (!myUid || myUid !== uid || notificationIds.length === 0) return;

  const batch = writeBatch(db);
  notificationIds.slice(0, 60).forEach((id) => {
    if (id) {
      batch.update(doc(db, 'users', myUid, 'notifications', id), { read: true });
    }
  });

  try {
    await batch.commit();
  } catch (err) {
    console.warn('Notice marking follow notifications read:', err);
  }
}
