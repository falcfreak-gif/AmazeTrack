import {
  arrayRemove,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  updateDoc,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '@/src/firebase/config';

export interface ActivityResetSummary {
  runsDeleted: number;
  foodLogsDeleted: number;
  communitiesDeleted: number;
  communitiesLeft: number;
  eventsDeleted: number;
  eventParticipationsRemoved: number;
  crewmatesRemoved: number;
}

export type ResetProgressCallback = (stepLabel: string, percent: number) => void;

async function deleteRefsInBatches(refs: DocumentReference[], chunkSize = 20): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < refs.length; i += chunkSize) {
    const chunk = refs.slice(i, i + chunkSize);
    const results = await Promise.allSettled(chunk.map((ref) => deleteDoc(ref)));
    results.forEach((res) => {
      if (res.status === 'fulfilled') deleted += 1;
    });
  }
  return deleted;
}

/**
 * Completely resets all user activity (runs, tasks, XP, streaks, completed level,
 * progress photos, connected crewmates & chats, groups/communities created, events
 * created, and event RSVPs/results) while strictly preserving personal information
 * (name, email, photo, country, age, height, weight, gender, weekly goal, and account settings).
 */
export async function resetAllUserActivity(
  uid: string,
  onProgress?: ResetProgressCallback
): Promise<ActivityResetSummary> {
  if (!uid) {
    throw new Error('You must be signed in to reset your activity.');
  }

  const summary: ActivityResetSummary = {
    runsDeleted: 0,
    foodLogsDeleted: 0,
    communitiesDeleted: 0,
    communitiesLeft: 0,
    eventsDeleted: 0,
    eventParticipationsRemoved: 0,
    crewmatesRemoved: 0,
  };

  // 1. Delete all logged runs in users/{uid}/runs
  onProgress?.('Clearing logged runs & distance history...', 12);
  try {
    const runsSnap = await getDocs(collection(db, 'users', uid, 'runs'));
    summary.runsDeleted = await deleteRefsInBatches(runsSnap.docs.map((d) => d.ref));
  } catch (err) {
    console.warn('Error clearing user runs:', err);
  }

  // Clean up any active/shared duo run docs the user participated in
  try {
    const [sharedRunsSnap, duoSessionsSnap] = await Promise.all([
      getDocs(query(collection(db, 'runs'), where('participants', 'array-contains', uid))).catch(() => null),
      getDocs(query(collection(db, 'duoSessions'), where('participants', 'array-contains', uid))).catch(() => null),
    ]);
    const duoRefs: DocumentReference[] = [];
    sharedRunsSnap?.docs.forEach((d) => duoRefs.push(d.ref));
    duoSessionsSnap?.docs.forEach((d) => duoRefs.push(d.ref));
    if (duoRefs.length > 0) {
      await deleteRefsInBatches(duoRefs);
    }
  } catch (err) {
    console.warn('Error clearing duo sessions:', err);
  }

  // 2. Delete all food scans and food logs in users/{uid}/foodScans & users/{uid}/foodLog
  onProgress?.('Clearing food scans & nutrition logs...', 26);
  try {
    const [scansSnap, logSnap] = await Promise.all([
      getDocs(collection(db, 'users', uid, 'foodScans')).catch(() => null),
      getDocs(collection(db, 'users', uid, 'foodLog')).catch(() => null),
    ]);
    const nutritionRefs: DocumentReference[] = [];
    scansSnap?.docs.forEach((d) => nutritionRefs.push(d.ref));
    logSnap?.docs.forEach((d) => nutritionRefs.push(d.ref));
    if (nutritionRefs.length > 0) {
      summary.foodLogsDeleted = await deleteRefsInBatches(nutritionRefs);
    }
  } catch (err) {
    console.warn('Error clearing food logs:', err);
  }

  // 3. Erase all connected crewmates, reciprocal links, connection requests & 1-on-1 duo chats
  onProgress?.('Removing connected crewmates & chats...', 44);
  try {
    const partnerIds = new Set<string>();
    const [userSnap, myCrewmatesSnap, myConnectionsSnap, topConnectionsSnap] = await Promise.all([
      getDoc(doc(db, 'users', uid)).catch(() => null),
      getDocs(collection(db, 'users', uid, 'crewmates')).catch(() => null),
      getDocs(collection(db, 'users', uid, 'connections')).catch(() => null),
      getDocs(query(collection(db, 'connections'), where('users', 'array-contains', uid))).catch(() => null),
    ]);

    if (userSnap?.exists()) {
      const userData = userSnap.data();
      if (Array.isArray(userData?.crewmates)) {
        userData.crewmates.forEach((id: any) => {
          if (typeof id === 'string' && id && id !== uid) partnerIds.add(id);
        });
      }
      if (Array.isArray(userData?.crewmateIds)) {
        userData.crewmateIds.forEach((id: any) => {
          if (typeof id === 'string' && id && id !== uid) partnerIds.add(id);
        });
      }
    }

    myCrewmatesSnap?.docs.forEach((d) => {
      const pid = d.data()?.userId || d.id;
      if (typeof pid === 'string' && pid && pid !== uid) partnerIds.add(pid);
    });

    myConnectionsSnap?.docs.forEach((d) => {
      const pid = d.data()?.userId || d.id;
      if (typeof pid === 'string' && pid && pid !== uid) partnerIds.add(pid);
    });

    topConnectionsSnap?.docs.forEach((d) => {
      const usersList = d.data()?.users;
      if (Array.isArray(usersList)) {
        usersList.forEach((id: any) => {
          if (typeof id === 'string' && id && id !== uid) partnerIds.add(id);
        });
      }
    });

    // Reciprocally unlink each connected crewmate & delete both sides' subcollection + connection records
    for (const partnerId of partnerIds) {
      try {
        const canonicalId = [partnerId, uid].sort().join('_');
        const linkForwardId = `${uid}_${partnerId}`;
        const linkBackwardId = `${partnerId}_${uid}`;

        await Promise.allSettled([
          updateDoc(doc(db, 'users', partnerId), {
            crewmates: arrayRemove(uid),
            crewmateIds: arrayRemove(uid),
          }),
          deleteDoc(doc(db, 'users', uid, 'crewmates', partnerId)),
          deleteDoc(doc(db, 'users', partnerId, 'crewmates', uid)),
          deleteDoc(doc(db, 'users', uid, 'connections', partnerId)),
          deleteDoc(doc(db, 'users', partnerId, 'connections', uid)),
          deleteDoc(doc(db, 'connections', canonicalId)),
          deleteDoc(doc(db, 'connections', linkForwardId)),
          deleteDoc(doc(db, 'connections', linkBackwardId)),
        ]);

        // Clear 1-on-1 duo chat messages and parent chat doc with this partner
        try {
          const msgsSnap = await getDocs(collection(db, 'duoChats', canonicalId, 'messages'));
          if (!msgsSnap.empty) {
            await deleteRefsInBatches(msgsSnap.docs.map((d) => d.ref));
          }
          await deleteDoc(doc(db, 'duoChats', canonicalId)).catch(() => {});
        } catch {
          // Ignore if no chat existed
        }

        summary.crewmatesRemoved += 1;
      } catch (partnerErr) {
        console.warn(`Could not unlink crewmate ${partnerId}:`, partnerErr);
      }
    }

    // Delete any leftover subcollection/top-level connection docs
    const leftoverConnRefs: DocumentReference[] = [];
    myCrewmatesSnap?.docs.forEach((d) => leftoverConnRefs.push(d.ref));
    myConnectionsSnap?.docs.forEach((d) => leftoverConnRefs.push(d.ref));
    topConnectionsSnap?.docs.forEach((d) => leftoverConnRefs.push(d.ref));
    if (leftoverConnRefs.length > 0) {
      await deleteRefsInBatches(leftoverConnRefs);
    }

    // Delete any remaining duoChats where the user is a participant
    try {
      const chatsSnap = await getDocs(
        query(collection(db, 'duoChats'), where('participants', 'array-contains', uid))
      );
      for (const chatDoc of chatsSnap.docs) {
        try {
          const msgsSnap = await getDocs(collection(db, 'duoChats', chatDoc.id, 'messages'));
          if (!msgsSnap.empty) {
            await deleteRefsInBatches(msgsSnap.docs.map((d) => d.ref));
          }
          await deleteDoc(chatDoc.ref);
        } catch {
          // Non-blocking chat cleanup
        }
      }
    } catch {
      // Non-blocking chat cleanup
    }

    // Clean up all pending/accepted connection & duo requests sent or received by this user
    try {
      const [sentConnReqs, recvConnReqs, sentReqs, recvReqs] = await Promise.all([
        getDocs(query(collection(db, 'connectionRequests'), where('fromUserId', '==', uid))).catch(() => null),
        getDocs(query(collection(db, 'connectionRequests'), where('toUserId', '==', uid))).catch(() => null),
        getDocs(query(collection(db, 'requests'), where('fromUserId', '==', uid))).catch(() => null),
        getDocs(query(collection(db, 'requests'), where('toUserId', '==', uid))).catch(() => null),
      ]);
      const reqRefs: DocumentReference[] = [];
      sentConnReqs?.docs.forEach((d) => reqRefs.push(d.ref));
      recvConnReqs?.docs.forEach((d) => reqRefs.push(d.ref));
      sentReqs?.docs.forEach((d) => {
        if (d.data()?.type !== 'community_join_request') reqRefs.push(d.ref);
      });
      recvReqs?.docs.forEach((d) => {
        if (d.data()?.type !== 'community_join_request') reqRefs.push(d.ref);
      });
      if (reqRefs.length > 0) {
        await deleteRefsInBatches(reqRefs);
      }
    } catch {
      // Non-blocking request cleanup
    }
  } catch (err) {
    console.warn('Error clearing connected crewmates:', err);
  }

  // 4. Delete all groups/communities created by this user & leave communities joined
  onProgress?.('Removing created groups & memberships...', 60);
  try {
    const ownedCommunitiesSnap = await getDocs(
      query(collection(db, 'communities'), where('ownerId', '==', uid))
    );
    const ownedCommunityIds = new Set<string>();

    for (const commDoc of ownedCommunitiesSnap.docs) {
      const communityId = commDoc.id;
      ownedCommunityIds.add(communityId);
      try {
        // Delete subcollections BEFORE parent doc so ownerId security rule lookup succeeds
        const [membersSnap, messagesSnap] = await Promise.all([
          getDocs(collection(db, 'communities', communityId, 'members')),
          getDocs(collection(db, 'communities', communityId, 'messages')),
        ]);
        await deleteRefsInBatches([
          ...membersSnap.docs.map((d) => d.ref),
          ...messagesSnap.docs.map((d) => d.ref),
        ]);
        await deleteDoc(commDoc.ref);
        summary.communitiesDeleted += 1;
      } catch (commErr) {
        console.warn(`Could not delete community ${communityId}:`, commErr);
      }
    }

    // Leave any other communities the user joined (not owned)
    const allCommunitiesSnap = await getDocs(collection(db, 'communities'));
    for (const commDoc of allCommunitiesSnap.docs) {
      if (ownedCommunityIds.has(commDoc.id)) continue;
      try {
        const myMemberRef = doc(db, 'communities', commDoc.id, 'members', uid);
        const myMemberSnap = await getDoc(myMemberRef);
        if (myMemberSnap.exists()) {
          await deleteDoc(myMemberRef);
          const currentCount = Number(commDoc.data()?.memberCount || 0);
          if (currentCount > 0) {
            await updateDoc(commDoc.ref, { memberCount: increment(-1) }).catch(() => {});
          }
          summary.communitiesLeft += 1;
        }
      } catch {
        // Ignore individual community membership cleanup failures
      }
    }

    // Clean up community join requests sent/received for deleted communities
    try {
      const [sentReqs, receivedReqs] = await Promise.all([
        getDocs(query(collection(db, 'requests'), where('fromUserId', '==', uid))),
        getDocs(query(collection(db, 'requests'), where('toUserId', '==', uid))),
      ]);
      const reqRefsToDelete: DocumentReference[] = [];
      sentReqs.docs.forEach((d) => {
        if (d.data()?.type === 'community_join_request') reqRefsToDelete.push(d.ref);
      });
      receivedReqs.docs.forEach((d) => {
        const data = d.data();
        if (data?.type === 'community_join_request' && ownedCommunityIds.has(data?.communityId)) {
          reqRefsToDelete.push(d.ref);
        }
      });
      if (reqRefsToDelete.length > 0) {
        await deleteRefsInBatches(reqRefsToDelete);
      }
    } catch {
      // Non-blocking cleanup
    }
  } catch (err) {
    console.warn('Error resetting communities:', err);
  }

  // 5. Delete all events created by this user & remove user RSVPs/results from other events
  onProgress?.('Removing created events & race results...', 76);
  try {
    const ownedEventsSnap = await getDocs(
      query(collection(db, 'events'), where('hostUserId', '==', uid))
    );
    const ownedEventIds = new Set<string>();

    for (const eventDoc of ownedEventsSnap.docs) {
      const eventId = eventDoc.id;
      ownedEventIds.add(eventId);
      try {
        // Delete subcollections BEFORE parent event doc so hostUserId security rule lookup succeeds
        const [attendeesSnap, resultsSnap] = await Promise.all([
          getDocs(collection(db, 'events', eventId, 'attendees')),
          getDocs(collection(db, 'events', eventId, 'results')),
        ]);
        await deleteRefsInBatches([
          ...attendeesSnap.docs.map((d) => d.ref),
          ...resultsSnap.docs.map((d) => d.ref),
        ]);
        await deleteDoc(eventDoc.ref);
        summary.eventsDeleted += 1;
      } catch (evErr) {
        console.warn(`Could not delete event ${eventId}:`, evErr);
      }
    }

    // Remove user's own attendee RSVP & race results from other events
    const allEventsSnap = await getDocs(collection(db, 'events'));
    for (const eventDoc of allEventsSnap.docs) {
      if (ownedEventIds.has(eventDoc.id)) continue;
      try {
        const attendeeRef = doc(db, 'events', eventDoc.id, 'attendees', uid);
        const resultRef = doc(db, 'events', eventDoc.id, 'results', uid);
        const [attSnap, resSnap] = await Promise.all([getDoc(attendeeRef), getDoc(resultRef)]);
        let touched = false;
        if (attSnap.exists()) {
          await deleteDoc(attendeeRef);
          const count = Number(eventDoc.data()?.attendeeCount || 0);
          if (count > 0) {
            await updateDoc(eventDoc.ref, { attendeeCount: increment(-1) }).catch(() => {});
          }
          touched = true;
        }
        if (resSnap.exists()) {
          await deleteDoc(resultRef);
          const finCount = Number(eventDoc.data()?.finisherCount || 0);
          if (finCount > 0) {
            await updateDoc(eventDoc.ref, { finisherCount: increment(-1) }).catch(() => {});
          }
          touched = true;
        }
        if (touched) summary.eventParticipationsRemoved += 1;
      } catch {
        // Ignore individual event participation cleanup errors
      }
    }
  } catch (err) {
    console.warn('Error resetting events:', err);
  }

  // 6. Reset all activity, crewmates, tasks, XP, streak & level fields on users/{uid}
  // Strictly preserves personal details: name, email, photoUrl, country, age, height, weight, gender, weeklyGoalKm, units, onboardingCompleted
  onProgress?.('Resetting tasks, XP, streaks & athlete level...', 88);
  await updateDoc(doc(db, 'users', uid), {
    totalDistance: 0,
    runsCount: 0,
    soloRunsCount: 0,
    duoRunsCount: 0,
    soloDistance: 0,
    duoDistance: 0,
    totalDuration: 0,
    totalSteps: 0,
    eventFinishesCount: 0,
    totalXp: 0,
    totalTasksCompleted: 0,
    taskStreak: 0,
    lastTaskDate: '',
    todayCompletedCount: 0,
    todayTotalTasks: 0,
    todayCompletedAll: false,
    todayKey: '',
    todayCompletedIds: [],
    crewmates: [],
    crewmateIds: [],
    runningLevel: 'beginner',
    updatedAt: Date.now(),
  });

  // 7. Clear activity-related localStorage caches while preserving personal profile storage
  onProgress?.('Finalizing fresh start...', 96);
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith('rt_completed_tasks_') ||
        key.startsWith('rt_daily_tasks_') ||
        key.startsWith('rt_daily_vibe_') ||
        key.startsWith('rt_daily_seed_') ||
        key.startsWith('rt_recent_task_history') ||
        key.startsWith('rt_daily_quotes_') ||
        key.startsWith('rt_chat_seen_') ||
        key === 'rt_liked_quotes' ||
        key === 'rt_scheduled_crew_runs'
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem('rt_user_level', 'beginner');
  } catch {
    // Ignore restricted storage errors
  }

  onProgress?.('Reset complete!', 100);
  return summary;
}
