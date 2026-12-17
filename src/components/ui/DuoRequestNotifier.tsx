import { useEffect, useState, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { collection, query, where, onSnapshot, doc, updateDoc, setDoc, increment, limit, runTransaction, serverTimestamp } from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '@/src/firebase/config';
import { buildDuoLobbyConnectUpdate, getCanonicalDuoSessionId } from '@/src/utils/duoSessionSync';
import { Zap, X, Play, UserX, Clock, MessageSquare, Bell, UserPlus, Check } from 'lucide-react';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { sendMobileNotification } from '@/src/utils/mobileNotifications';
import { RunScheduleData } from '@/src/components/chat/ScheduleProposalCard';
import { getScheduleTimeState, playScheduleAlertChime } from '@/src/utils/scheduleTiming';
import { getActiveChatState, subscribeActiveChatState } from '@/src/utils/activeChatState';
import {
  followAthlete,
  markFollowNotificationsRead,
  subscribeToFollowNotifications,
  subscribeToFollowing,
  subscribeToOutgoingFollowRequests,
  type FollowNotificationItem,
} from '@/src/services/followService';

interface DuoRequest {
  id: string;
  type?: 'come_online_request' | 'duo_run_invite' | 'connection' | 'community_join_request';
  fromUserId: string;
  fromUserName?: string;
  fromUserPhotoUrl?: string;
  message?: string;
  status: 'pending' | 'accepted' | 'declined' | 'ignored';
  createdAt: number;
  communityId?: string;
  communityName?: string;
  communityCoverUrl?: string;
}

interface NoticeItem {
  id: string;
  targetName: string;
  targetPhotoUrl?: string;
  message: string;
  timestamp: number;
  type?: string;
  status?: string;
  communityId?: string;
  communityName?: string;
  partnerId?: string;
}

interface IncomingMessageNotice {
  chatId: string;
  partnerId: string;
  partnerName: string;
  partnerPhotoUrl?: string;
  messageText: string;
  timestamp: number;
}

interface TrackedFixedSchedule {
  chatId: string;
  partnerId: string;
  partnerName: string;
  partnerPhotoUrl?: string;
  schedule: RunScheduleData;
}

const SEEN_NOTICES_STORAGE_KEY = 'run8_notified_request_ids';
const NOTIFIED_SCHEDULES_STORAGE_KEY = 'rt_notified_schedule_ids';
const DISMISSED_SCHEDULES_STORAGE_KEY = 'rt_dismissed_schedule_ids';

function getPersistedIdSet(storageKey: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return new Set(parsed);
      }
    }
  } catch {
    // Ignore storage parse errors
  }
  return new Set();
}

function persistIdToSet(storageKey: string, id: string) {
  try {
    const current = getPersistedIdSet(storageKey);
    current.add(id);
    const trimmed = Array.from(current).slice(-100);
    localStorage.setItem(storageKey, JSON.stringify(trimmed));
  } catch {
    // Ignore storage write errors
  }
}

function getPersistedSeenNoticeIds(): Set<string> {
  return getPersistedIdSet(SEEN_NOTICES_STORAGE_KEY);
}

function persistSeenNoticeId(id: string) {
  persistIdToSet(SEEN_NOTICES_STORAGE_KEY, id);
}

export function DuoRequestNotifier() {
  const navigate = useNavigate();
  const location = useLocation();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [activeRequest, setActiveRequest] = useState<DuoRequest | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(45);
  const [outgoingNotice, setOutgoingNotice] = useState<NoticeItem | null>(null);
  const [messageNotice, setMessageNotice] = useState<IncomingMessageNotice | null>(null);
  const [followNotice, setFollowNotice] = useState<FollowNotificationItem | null>(null);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [outgoingFollowRequestedIds, setOutgoingFollowRequestedIds] = useState<Set<string>>(new Set());
  const [followBackBusy, setFollowBackBusy] = useState(false);

  // Live timed schedule tracking for BOTH runners
  const [trackedSchedules, setTrackedSchedules] = useState<TrackedFixedSchedule[]>([]);
  const [dueScheduleAlert, setDueScheduleAlert] = useState<TrackedFixedSchedule | null>(null);

  // Track notified IDs across renders and sessions
  const notifiedIdsRef = useRef<Set<string>>(getPersistedSeenNoticeIds());
  const notifiedSchedulesRef = useRef<Set<string>>(getPersistedIdSet(NOTIFIED_SCHEDULES_STORAGE_KEY));
  const dismissedSchedulesRef = useRef<Set<string>>(getPersistedIdSet(DISMISSED_SCHEDULES_STORAGE_KEY));
  // Track per-chat timestamp of incoming messages so parallel chats don't mask each other
  const notifierMountTimeRef = useRef<number>(Date.now());
  const lastNotifiedMsgTimeByChatRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setCurrentUser(u));
    return () => unsub();
  }, []);

  // Immediately dismiss any floating message banner when user navigates into that chat or chat inbox
  useEffect(() => {
    const syncNoticeVisibility = () => {
      const chatState = getActiveChatState();
      const inChat = location.pathname === '/chat' || chatState.inChatPage;
      if (!inChat) return;

      const urlPartnerId = new URLSearchParams(location.search).get('partnerId');
      const activePartnerId = chatState.partnerId || urlPartnerId;

      setMessageNotice((prev) => {
        if (!prev) return null;
        if (!activePartnerId || activePartnerId === prev.partnerId) {
          return null;
        }
        return prev;
      });
    };

    syncNoticeVisibility();
    const unsubActiveChat = subscribeActiveChatState(syncNoticeVisibility);
    return () => unsubActiveChat();
  }, [location.pathname, location.search]);

  // 1. Listen for incoming one-to-one chat messages AND accepted schedules across duoChats
  useEffect(() => {
    if (!currentUser) {
      setMessageNotice(null);
      setTrackedSchedules([]);
      setDueScheduleAlert(null);
      return;
    }

    try {
      const qChats = query(
        collection(db, 'duoChats'),
        where('participants', 'array-contains', currentUser.uid),
        limit(25)
      );

      const unsubChats = onSnapshot(qChats, (snap) => {
        const nextSchedules: TrackedFixedSchedule[] = [];

        snap.forEach((d) => {
          const data = d.data() as any;

          // Resolve partner info accurately for BOTH participants
          let partnerId = '';
          let partnerName = 'Your Crewmate';
          let partnerPhoto = '';

          if (data.user1Id && data.user1Id !== currentUser.uid) {
            partnerId = data.user1Id;
            partnerName = data.user1Name || partnerName;
            partnerPhoto = data.user1PhotoUrl || '';
          } else if (data.user2Id && data.user2Id !== currentUser.uid) {
            partnerId = data.user2Id;
            partnerName = data.user2Name || partnerName;
            partnerPhoto = data.user2PhotoUrl || '';
          } else if (Array.isArray(data.participants)) {
            const other = data.participants.find((uid: string) => uid && uid !== currentUser.uid);
            if (other) partnerId = other;
          }

          // Collect accepted active schedules for timed alerts
          if (data.activeSchedule && data.activeSchedule.status === 'accepted' && partnerId) {
            const sched = data.activeSchedule as RunScheduleData;
            const resolvedName =
              partnerName !== 'Your Crewmate'
                ? partnerName
                : sched.proposedBy !== currentUser.uid && sched.proposedByName
                  ? sched.proposedByName
                  : 'Your Crewmate';

            nextSchedules.push({
              chatId: d.id,
              partnerId,
              partnerName: resolvedName,
              partnerPhotoUrl: partnerPhoto,
              schedule: sched,
            });
          }

          const lastSenderId = data.lastSenderId;
          const lastMessageTime = typeof data.lastMessageTime === 'number' ? data.lastMessageTime : 0;
          const lastMessage = typeof data.lastMessage === 'string' ? data.lastMessage : '';

          // Only notify if non-empty message was sent by partner (not me)
          if (!lastSenderId || lastSenderId === currentUser.uid || !lastMessage.trim()) return;

          // Only notify for new messages arriving after this session mounted (tracked per chatId)
          const prevChatWaterline = Math.max(
            notifierMountTimeRef.current,
            lastNotifiedMsgTimeByChatRef.current[d.id] || 0
          );
          if (lastMessageTime <= prevChatWaterline) return;

          // Check if user is actively inside the messaging page / conversation (WhatsApp behavior)
          const currentPath = window.location.pathname;
          const searchParams = new URLSearchParams(window.location.search);
          const activeChat = getActiveChatState();
          const isOnChatRoute = currentPath === '/chat' || activeChat.inChatPage;
          const activePartnerId = activeChat.partnerId || searchParams.get('partnerId');
          const isViewingThisConversation = isOnChatRoute && activePartnerId === lastSenderId;
          const isViewingChatInbox = isOnChatRoute && !activePartnerId;
          const isAppVisible =
            typeof document === 'undefined' || document.visibilityState === 'visible';

          if ((isViewingThisConversation || isViewingChatInbox) && isAppVisible) {
            lastNotifiedMsgTimeByChatRef.current[d.id] = lastMessageTime;
            localStorage.setItem(`rt_chat_seen_${d.id}`, String(lastMessageTime));
            return;
          }

          // Check if already seen recently
          const lastSeenKey = `rt_chat_seen_${d.id}`;
          const lastSeen = Number(localStorage.getItem(lastSeenKey) || '0');
          if (lastSeen >= lastMessageTime) return;

          // Determine sender display name/photo
          let senderName = data.lastSenderName || partnerName;
          let senderPhoto = partnerPhoto;
          if (data.user1Id === lastSenderId) {
            senderName = data.user1Name || senderName;
            senderPhoto = data.user1PhotoUrl || senderPhoto;
          } else if (data.user2Id === lastSenderId) {
            senderName = data.user2Name || senderName;
            senderPhoto = data.user2PhotoUrl || senderPhoto;
          }

          lastNotifiedMsgTimeByChatRef.current[d.id] = lastMessageTime;

          // Suppress in-app banner if that exact chat or inbox is open in a backgrounded tab
          if (!isViewingThisConversation && !isViewingChatInbox) {
            setMessageNotice({
              chatId: d.id,
              partnerId: lastSenderId,
              partnerName: senderName,
              partnerPhotoUrl: senderPhoto,
              messageText: lastMessage,
              timestamp: lastMessageTime,
            });
          }

          // Dispatch mobile system notification outside the app / when tab is backgrounded
          sendMobileNotification(`💬 ${senderName}`, {
            body: lastMessage,
            url: `/chat?partnerId=${lastSenderId}`,
            tag: `chat-${d.id}`
          });

          // Haptic alert only when outside that conversation
          if (!isViewingThisConversation && !isViewingChatInbox) {
            try {
              if (navigator.vibrate) {
                navigator.vibrate([100, 50, 100]);
              }
            } catch {
              // ignore
            }
          }
        });

        setTrackedSchedules(nextSchedules);
      }, (err) => {
        console.warn('Could not listen for incoming chat notices:', err);
      });

      return () => unsubChats();
    } catch {
      // ignore
    }
  }, [currentUser]);

  // 1b. Live 1-second timer checking when any fixed schedule reaches its exact start time (e.g. 7:00)
  // Triggers a timed "Start Now" notification for BOTH runners right when the fixed time arrives!
  useEffect(() => {
    if (!currentUser || trackedSchedules.length === 0) {
      setDueScheduleAlert(null);
      return;
    }

    const evaluateDueSchedules = () => {
      const now = Date.now();
      const readyItems = trackedSchedules.filter((item) => {
        const state = getScheduleTimeState(item.schedule, now);
        return state.canStartNow;
      });

      if (readyItems.length === 0) {
        setDueScheduleAlert(null);
        return;
      }

      // Sort by most recently triggered schedule
      readyItems.sort((a, b) => {
        const aTime = getScheduleTimeState(a.schedule, now).scheduledAtMs || 0;
        const bTime = getScheduleTimeState(b.schedule, now).scheduledAtMs || 0;
        return bTime - aTime;
      });

      // Fire one-time OS push, chime, and vibration for any newly due schedule
      readyItems.forEach((item) => {
        const schedId = item.schedule.id;
        if (!notifiedSchedulesRef.current.has(schedId)) {
          notifiedSchedulesRef.current.add(schedId);
          persistIdToSet(NOTIFIED_SCHEDULES_STORAGE_KEY, schedId);

          const timeState = getScheduleTimeState(item.schedule, now);
          sendMobileNotification(`⏰ Run Time! Start Now 🏃`, {
            body: `${item.schedule.title} (${item.schedule.distanceKm} km) with ${item.partnerName} at ${timeState.formattedTime} is starting now!`,
            url: `/run?mode=duo&partnerId=${item.partnerId}&targetDist=${item.schedule.distanceKm}`,
            tag: `schedule-due-${schedId}`
          });

          playScheduleAlertChime();

          try {
            if (navigator.vibrate) {
              navigator.vibrate([200, 100, 200, 100, 250]);
            }
          } catch {
            // ignore
          }
        }
      });

      // Suppress global floating popup if user is already on the active GPS run screen
      if (window.location.pathname === '/run') {
        setDueScheduleAlert(null);
        return;
      }

      const activeAlert = readyItems.find((item) => !dismissedSchedulesRef.current.has(item.schedule.id)) || null;
      setDueScheduleAlert((prev) => {
        if (prev?.schedule.id === activeAlert?.schedule.id) return prev;
        return activeAlert;
      });
    };

    evaluateDueSchedules();
    const timer = window.setInterval(evaluateDueSchedules, 1000);
    return () => window.clearInterval(timer);
  }, [currentUser, trackedSchedules]);

  // Auto-dismiss chat message notification banner after 6 seconds
  useEffect(() => {
    if (!messageNotice) return;
    const timer = setTimeout(() => {
      setMessageNotice(null);
    }, 6000);
    return () => clearTimeout(timer);
  }, [messageNotice]);

  // 1c. Listen for real-time Follow Notifications (public immediate follows + private request approvals)
  useEffect(() => {
    if (!currentUser?.uid) {
      setFollowNotice(null);
      setFollowingIds(new Set());
      setOutgoingFollowRequestedIds(new Set());
      return;
    }

    const unsubFollowing = subscribeToFollowing(currentUser.uid, (edges) => {
      setFollowingIds(new Set(edges.map((e) => e.userId)));
    });
    const unsubOutgoing = subscribeToOutgoingFollowRequests(currentUser.uid, (ids) => {
      setOutgoingFollowRequestedIds(ids);
    });
    const unsubFollowNotifs = subscribeToFollowNotifications(currentUser.uid, (items) => {
      const now = Date.now();
      const fresh = items.find((item) => {
        if (item.read) return false;
        const notifKey = `follow_notif_${item.id}`;
        if (notifiedIdsRef.current.has(notifKey)) return false;
        // Surface recent unread notifications created within last 30 mins
        return item.createdAt > now - 30 * 60 * 1000;
      });
      if (!fresh) return;

      const notifKey = `follow_notif_${fresh.id}`;
      notifiedIdsRef.current.add(notifKey);
      persistSeenNoticeId(notifKey);
      setFollowNotice(fresh);

      sendMobileNotification(
        fresh.type === 'follow_accepted' ? 'Follow Request Accepted' : 'New Follower',
        {
          body: fresh.message,
          url: '/profile',
          tag: `follow-${fresh.id}`,
        }
      );
    });

    return () => {
      unsubFollowing();
      unsubOutgoing();
      unsubFollowNotifs();
    };
  }, [currentUser?.uid]);

  useEffect(() => {
    if (!followNotice) return;
    const timer = setTimeout(() => {
      setFollowNotice((curr) => (curr?.id === followNotice.id ? null : curr));
    }, 7000);
    return () => clearTimeout(timer);
  }, [followNotice?.id]);

  // 1. Listen for INCOMING pending requests sent TO current user
  useEffect(() => {
    if (!currentUser) {
      setActiveRequest(null);
      return;
    }

    const q = query(
      collection(db, 'requests'),
      where('toUserId', '==', currentUser.uid),
      where('status', '==', 'pending')
    );

    const unsub = onSnapshot(q, (snap) => {
      const pendingRequests: DuoRequest[] = [];
      snap.forEach((d) => {
        const data = d.data() as DuoRequest;
        if (
          data.type === 'come_online_request' ||
          data.type === 'community_join_request' ||
          data.type === 'duo_run_invite'
        ) {
          pendingRequests.push({ ...data, id: d.id });
        }
      });

      // Sort by newest
      pendingRequests.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      if (pendingRequests.length > 0) {
        // Show newest request that hasn't expired (within last 7 days for community requests, 3 hours for runs)
        const newest = pendingRequests[0];
        const maxAge = newest.type === 'community_join_request' ? 7 * 24 * 3600 * 1000 : 3 * 3600 * 1000;
        if (Date.now() - (newest.createdAt || 0) < maxAge) {
          setActiveRequest(newest);

          const reqNotifKey = `req_${newest.id}`;
          if (!notifiedIdsRef.current.has(reqNotifKey)) {
            notifiedIdsRef.current.add(reqNotifKey);
            persistSeenNoticeId(reqNotifKey);

            let title = `🏃 Duo Run Invite from ${newest.fromUserName || 'Athlete'}`;
            let body = `Tap to accept and start running together!`;
            if (newest.type === 'come_online_request') {
              title = `⚡ Running Nudge from ${newest.fromUserName || 'Athlete'}`;
              body = `${newest.fromUserName || 'Athlete'} is ready to run and waiting for you!`;
            } else if (newest.type === 'community_join_request') {
              title = `👥 Club Join Request: ${newest.communityName || 'Running Club'}`;
              body = `${newest.fromUserName || 'Runner'} requested to join your running community.`;
            }

            sendMobileNotification(title, {
              body,
              url: '/connections',
              tag: `invite-${newest.id}`
            });
          }
          return;
        }
      }
      setActiveRequest(null);
    }, (err) => {
      console.warn('Incoming requests listener notice:', err);
    });

    return () => unsub();
  }, [currentUser]);

  // 2. Listen for OUTGOING requests sent BY current user (accepted/declined/ignored)
  // Ensures approved/declined notices are only delivered EXACTLY ONCE
  useEffect(() => {
    if (!currentUser) {
      setOutgoingNotice(null);
      return;
    }

    const qSent = query(
      collection(db, 'requests'),
      where('fromUserId', '==', currentUser.uid)
    );

    const unsubSent = onSnapshot(qSent, (snap) => {
      const now = Date.now();
      const list: NoticeItem[] = [];

      snap.forEach((d) => {
        const data = d.data() as any;

        // Skip if already marked as notified/seen in Firestore
        if (data.notified === true || data.requesterSeen === true || data.seen === true) {
          return;
        }

        // Skip if already marked as seen/notified in this client or session
        if (notifiedIdsRef.current.has(d.id)) {
          return;
        }

        const isUnavailable = data.status === 'ignored' || data.status === 'declined' || Boolean(data.unavailable);
        const isCommunityAccepted = data.type === 'community_join_request' && data.status === 'accepted';
        const isCommunityDeclined = data.type === 'community_join_request' && data.status === 'declined';
        const isRunAccepted = (data.type === 'duo_run_invite' || data.type === 'come_online_request') && data.status === 'accepted';
        const eventTime = data.acceptedAt || data.ignoredAt || data.declinedAt || data.lastUpdated || data.createdAt || 0;

        // Show if event happened recently (within 2 hours for community, 10 min for runs)
        const maxAge = data.type === 'community_join_request' ? 2 * 3600 * 1000 : 10 * 60 * 1000;
        if ((isUnavailable || isCommunityAccepted || isCommunityDeclined || isRunAccepted) && eventTime > now - maxAge) {
          let message = data.unavailableMessage || `${data.toUserName || 'User'} is not available right now`;
          if (isCommunityAccepted) {
            message = `Your request to join ${data.communityName || 'the community'} was approved by the owner!`;
          } else if (isCommunityDeclined) {
            message = `Your request to join ${data.communityName || 'the community'} was declined by the owner.`;
          } else if (isRunAccepted) {
            message = `${data.toUserName || 'Partner'} accepted your Duo Run invitation! Ready to run.`;
          }

          list.push({
            id: d.id,
            targetName: data.communityName || data.toUserName || 'Community',
            targetPhotoUrl: data.communityCoverUrl || data.toUserPhotoUrl || '',
            message,
            timestamp: eventTime,
            type: data.type,
            status: data.status,
            communityId: data.communityId,
            communityName: data.communityName,
            partnerId: data.toUserId,
          });
        }
      });

      list.sort((a, b) => b.timestamp - a.timestamp);
      if (list.length > 0) {
        const noticeToShow = list[0];

        // Mark as seen immediately in memory & localStorage so it is NEVER shown again
        notifiedIdsRef.current.add(noticeToShow.id);
        persistSeenNoticeId(noticeToShow.id);

        // Also update Firestore to mark as notified/seen persistently for all devices
        updateDoc(doc(db, 'requests', noticeToShow.id), {
          notified: true,
          requesterSeen: true,
          notifiedAt: Date.now(),
        }).catch((err) => {
          console.warn('Could not update request notified status:', err);
        });

        setOutgoingNotice(noticeToShow);

        // Dispatch mobile notification outside the app
        sendMobileNotification('AmazeTrack Update 🏃', {
          body: noticeToShow.message,
          url: noticeToShow.partnerId ? `/chat?partnerId=${noticeToShow.partnerId}` : '/home',
          tag: `notice-${noticeToShow.id}`
        });

        // Trigger haptic alert once
        try {
          if (navigator.vibrate) {
            navigator.vibrate([100, 60, 100]);
          }
        } catch {
          // ignore
        }
      }
    }, (err) => {
      console.warn('Outgoing requests listener notice:', err);
    });

    return () => unsubSent();
  }, [currentUser]);

  // Auto-dismiss outgoing notification banner after 7 seconds so it doesn't linger forever
  useEffect(() => {
    if (!outgoingNotice) return;
    const timer = setTimeout(() => {
      setOutgoingNotice((curr) => (curr?.id === outgoingNotice.id ? null : curr));
    }, 7000);
    return () => clearTimeout(timer);
  }, [outgoingNotice?.id]);

  // 3. Auto-ignore timer when incoming DUO/RUN request is displayed (not for community requests)
  useEffect(() => {
    if (!activeRequest || activeRequest.type === 'community_join_request') {
      setRemainingSeconds(45);
      return;
    }

    setRemainingSeconds(45);
    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleIgnore(activeRequest);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [activeRequest?.id]);

  const handleAccept = async () => {
    if (!activeRequest) return;
    try {
      if (activeRequest.type === 'community_join_request') {
        const commId = activeRequest.communityId;
        const applicantId = activeRequest.fromUserId;
        if (commId && applicantId) {
          // 1. Add applicant to community members
          await setDoc(doc(db, 'communities', commId, 'members', applicantId), {
            userId: applicantId,
            userName: activeRequest.fromUserName || 'Runner',
            userPhotoUrl: activeRequest.fromUserPhotoUrl || '',
            role: 'member',
            joinedAt: Date.now(),
          }, { merge: true });

          // 2. Increment community member count properly with Firestore increment(1)
          await updateDoc(doc(db, 'communities', commId), {
            memberCount: increment(1)
          }).catch(async () => {
            // fallback
          });
        }

        // 3. Update request status
        await updateDoc(doc(db, 'requests', activeRequest.id), {
          status: 'accepted',
          acceptedAt: Date.now()
        });

        setActiveRequest(null);
        if (commId) {
          navigate(`/community/${commId}`);
        }
        return;
      }

      // Duo Run Invite Acceptance
      await updateDoc(doc(db, 'requests', activeRequest.id), {
        status: 'accepted',
        acceptedAt: Date.now()
      });
      const myUid = auth.currentUser?.uid;
      const partnerUid = activeRequest.fromUserId;
      if (myUid && partnerUid) {
        const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
        const now = Date.now();
        const sessionRef = doc(db, 'duoSessions', duoRunId);
        const headerPayload = await runTransaction(db, async (tx) => {
          const snap = await tx.get(sessionRef);
          const nextPayload = buildDuoLobbyConnectUpdate({
            myUid,
            partnerUid,
            duoRunId,
            existing: snap.exists() ? (snap.data() as Record<string, any>) : null,
            inviteAccepted: true,
            preserveFreshPartnerReady: true,
            nowMs: now,
          });
          tx.set(
            sessionRef,
            {
              ...nextPayload,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          return nextPayload;
        }).catch(() => null);

        const writes: Promise<unknown>[] = [
          setDoc(
            doc(db, 'duoSessions', duoRunId, 'participants', myUid),
            {
              uid: myUid,
              name: auth.currentUser?.displayName || 'Runner',
              photoUrl: auth.currentUser?.photoURL || '',
              status: 'ready',
              isAppOpen: true,
              readyToStart: false,
              clientUpdatedAt: now,
              serverUpdatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch(() => {}),
        ];
        if (headerPayload) {
          writes.push(setDoc(doc(db, 'runs', duoRunId), headerPayload, { merge: true }).catch(() => {}));
        }
        await Promise.all(writes);
      }
      setActiveRequest(null);
      navigate(`/run?mode=duo&partnerId=${partnerUid}`);
    } catch (e) {
      console.warn("Could not accept request:", e);
      setActiveRequest(null);
    }
  };

  const handleDeclineCommunity = async () => {
    if (!activeRequest) return;
    try {
      await updateDoc(doc(db, 'requests', activeRequest.id), {
        status: 'declined',
        declinedAt: Date.now()
      });
    } catch (e) {
      console.warn("Could not decline request:", e);
    }
    setActiveRequest(null);
  };

  const handleIgnore = async (reqToIgnore?: DuoRequest | null) => {
    const target = reqToIgnore || activeRequest;
    if (!target || !currentUser) return;
    if (target.type === 'community_join_request') {
      return handleDeclineCommunity();
    }
    try {
      const myName = currentUser.displayName || 'Runner';
      const myUid = currentUser.uid;
      const partnerUid = target.fromUserId;
      const duoRunId = ['duo', myUid, partnerUid].sort().join('_');
      const participants = [myUid, partnerUid].sort();

      await updateDoc(doc(db, 'requests', target.id), {
        status: 'ignored',
        ignoredAt: Date.now(),
        declinedAt: Date.now(),
        unavailable: true,
        unavailableNoticeTo: target.fromUserId,
        unavailableMessage: `${myName} is not available right now`
      });

      const ignorePayload = {
        id: duoRunId,
        type: 'duo',
        participants,
        state: 'ready',
        status: 'ready',
        inviteAccepted: false,
        bothConfirmed: false,
        bothStarted: false,
        unavailableNotice: {
          fromUserId: myUid,
          fromUserName: myName,
          toUserId: partnerUid,
          message: `${myName} is not available right now`,
          time: Date.now()
        },
        lastUpdated: Date.now()
      };
      await Promise.all([
        setDoc(doc(db, 'duoSessions', duoRunId), ignorePayload, { merge: true }).catch(() => {}),
        setDoc(doc(db, 'runs', duoRunId), ignorePayload, { merge: true }).catch(() => {})
      ]);
    } catch (e) {
      console.warn("Could not ignore request:", e);
    }
    setActiveRequest(null);
  };

  const dismissNotice = (id: string) => {
    notifiedIdsRef.current.add(id);
    persistSeenNoticeId(id);
    setOutgoingNotice((curr) => (curr?.id === id ? null : curr));

    // Ensure Firestore document is persistently marked as notified so it never re-appears
    updateDoc(doc(db, 'requests', id), {
      notified: true,
      requesterSeen: true,
      notifiedAt: Date.now(),
    }).catch(() => {});
  };

  const dismissScheduledAlert = (scheduleId: string) => {
    dismissedSchedulesRef.current.add(scheduleId);
    persistIdToSet(DISMISSED_SCHEDULES_STORAGE_KEY, scheduleId);
    setDueScheduleAlert((curr) => (curr?.schedule.id === scheduleId ? null : curr));
  };

  // 0. HIGHEST PRIORITY: Fixed Run Schedule has reached its exact scheduled time!
  // Both runners receive this Start Now notification right on time.
  if (dueScheduleAlert) {
    const sched = dueScheduleAlert.schedule;
    const timeState = getScheduleTimeState(sched);
    return (
      <div className="fixed top-[calc(0.75rem+var(--safe-top))] left-3.5 right-3.5 z-50 max-w-md mx-auto pointer-events-auto animate-in slide-in-from-top-4 duration-300 flex items-center gap-2">
        <div className="flex-1 min-w-0 relative overflow-hidden px-3.5 py-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-between space-x-3 text-white">
          <div className="flex items-center space-x-3 min-w-0 relative z-10">
            <div className="relative shrink-0">
              <RtAvatar src={dueScheduleAlert.partnerPhotoUrl} size={40} className="ring-1 ring-white/40" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-white text-[#0A0A0A] border border-[#0A0A0A] flex items-center justify-center">
                <Bell size={10} strokeWidth={2} />
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2 text-[10.5px] font-semibold">
                <span className="text-white tracking-tight whitespace-nowrap">
                  Run Time
                </span>
                <span className="text-[#71717A]" aria-hidden="true">·</span>
                <span className="font-dotted text-[12px] text-[#A1A1AA] truncate">
                  {timeState.formattedTime}
                </span>
              </div>
              <p className="text-[13px] font-bold text-white truncate mt-0.5">
                {sched.title || 'Scheduled Duo Run'}
              </p>
              <p className="text-[11px] text-[#A1A1AA] truncate">
                <span className="font-dotted font-bold text-white">{sched.distanceKm}</span> km with {dueScheduleAlert.partnerName}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-haptic="heavy"
            onClick={() => {
              const { partnerId } = dueScheduleAlert;
              const dist = sched.distanceKm;
              dismissScheduledAlert(sched.id);
              navigate(`/run?mode=duo&partnerId=${partnerId}&targetDist=${dist}`);
            }}
            className="shrink-0 relative z-10 px-3.5 py-2 rounded-full font-bold text-[11.5px] bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1"
          >
            <Play size={11} className="fill-current" />
            <span>Start Now</span>
          </button>
        </div>
        <button
          type="button"
          data-haptic="light"
          onClick={() => dismissScheduledAlert(sched.id)}
          className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
          title="Dismiss alert"
          aria-label="Dismiss alert"
        >
          <X size={15} strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  // 1. If user received an incoming one-to-one chat message
  if (messageNotice) {
    return (
      <div className="fixed top-[calc(0.75rem+var(--safe-top))] left-3.5 right-3.5 z-50 max-w-md mx-auto pointer-events-auto animate-in slide-in-from-top-4 duration-300 flex items-center gap-2">
        <div className="flex-1 min-w-0 relative overflow-hidden px-3.5 py-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-between space-x-3 text-white">
          <div className="flex items-center space-x-3 min-w-0 relative z-10">
            <div className="relative shrink-0">
              <RtAvatar src={messageNotice.partnerPhotoUrl} size={38} className="ring-1 ring-[#3F3F46]" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center">
                <MessageSquare size={8} strokeWidth={2.2} />
              </span>
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <span className="text-[12.5px] font-bold truncate text-white">
                  {messageNotice.partnerName}
                </span>
                <span className="text-[#71717A] text-[10px]" aria-hidden="true">·</span>
                <span className="text-[10px] font-semibold text-[#A1A1AA] whitespace-nowrap">
                  New Message
                </span>
              </div>
              <p className="text-[11.5px] text-[#A1A1AA] truncate mt-0.5 font-medium">
                {messageNotice.messageText}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-haptic="medium"
            onClick={() => {
              const partnerId = messageNotice.partnerId;
              setMessageNotice(null);
              navigate(`/chat?partnerId=${partnerId}`);
            }}
            className="shrink-0 relative z-10 px-3.5 py-1.5 rounded-full font-bold text-[11px] bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1"
          >
            <MessageSquare size={11} strokeWidth={2} />
            <span>Reply</span>
          </button>
        </div>
        <button
          type="button"
          data-haptic="light"
          onClick={() => setMessageNotice(null)}
          className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
          title="Dismiss notification"
          aria-label="Dismiss notification"
        >
          <X size={15} strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  // 2. If user received an outgoing notice (approved, declined, or unavailable)
  if (outgoingNotice) {
    const isApproved = outgoingNotice.status === 'accepted';
    return (
      <div className="fixed top-[calc(0.75rem+var(--safe-top))] left-3.5 right-3.5 z-50 max-w-md mx-auto pointer-events-auto animate-in slide-in-from-top-4 duration-300 flex items-center gap-2">
        <div className="flex-1 min-w-0 relative overflow-hidden px-3.5 py-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-between space-x-3 text-white">
          <div className="flex items-center space-x-3 min-w-0 relative z-10">
            <div className="relative shrink-0">
              {outgoingNotice.targetPhotoUrl ? (
                <RtAvatar src={outgoingNotice.targetPhotoUrl} size={38} className={`ring-1 ${isApproved ? 'ring-white/60' : 'ring-[#3F3F46]'}`} />
              ) : (
                <div className={`w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] flex items-center justify-center ${
                  isApproved ? 'text-white' : 'text-[#A1A1AA]'
                }`}>
                  {isApproved ? <Zap size={16} strokeWidth={1.75} /> : <UserX size={16} strokeWidth={1.75} />}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-1.5">
                <span className="text-[12.5px] font-bold truncate text-white">
                  {outgoingNotice.targetName}
                </span>
                <span className="text-[#71717A] text-[10px]" aria-hidden="true">·</span>
                <span className={`text-[10px] font-semibold whitespace-nowrap ${
                  isApproved ? 'text-white' : 'text-[#A1A1AA]'
                }`}>
                  {isApproved ? 'Approved' : 'Not Available'}
                </span>
              </div>
              <p className="text-[11.5px] text-[#A1A1AA] truncate mt-0.5">
                {outgoingNotice.message}
              </p>
            </div>
          </div>

          <div className="flex items-center shrink-0 relative z-10">
            {isApproved && outgoingNotice.communityId ? (
              <button
                type="button"
                data-haptic="medium"
                onClick={() => {
                  dismissNotice(outgoingNotice.id);
                  navigate(`/community/${outgoingNotice.communityId}`);
                }}
                className="px-3.5 py-1.5 rounded-full font-bold text-[11px] bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
              >
                Enter
              </button>
            ) : isApproved && (outgoingNotice.type === 'duo_run_invite' || outgoingNotice.type === 'come_online_request') ? (
              <button
                type="button"
                data-haptic="medium"
                onClick={() => {
                  dismissNotice(outgoingNotice.id);
                  navigate(`/run?mode=duo&partnerId=${outgoingNotice.partnerId || ''}`);
                }}
                className="px-3.5 py-1.5 rounded-full font-bold text-[11px] bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center space-x-1"
              >
                <Play size={11} className="fill-current" />
                <span>Go to Run</span>
              </button>
            ) : !isApproved && outgoingNotice.type !== 'community_join_request' ? (
              <button
                type="button"
                data-haptic="light"
                onClick={() => {
                  dismissNotice(outgoingNotice.id);
                  navigate('/run?mode=solo');
                }}
                className="px-3.5 py-1.5 rounded-full font-semibold text-[11px] bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white active:scale-95 transition-all cursor-pointer whitespace-nowrap"
              >
                Run Solo
              </button>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          data-haptic="light"
          onClick={() => dismissNotice(outgoingNotice.id)}
          className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
          title="Dismiss notification"
          aria-label="Dismiss notification"
        >
          <X size={15} strokeWidth={1.75} />
        </button>
      </div>
    );
  }

  const dismissFollowNotice = (item: FollowNotificationItem) => {
    if (currentUser?.uid) {
      markFollowNotificationsRead(currentUser.uid, [item.id]).catch(() => {});
    }
    setFollowNotice((curr) => (curr?.id === item.id ? null : curr));
  };

  const handleFollowBackFromNotice = async (item: FollowNotificationItem) => {
    if (!currentUser?.uid || followBackBusy) return;
    setFollowBackBusy(true);
    try {
      await followAthlete(
        {
          uid: item.actorId,
          name: item.actorName,
          photoUrl: item.actorPhotoUrl,
        },
        {
          uid: currentUser.uid,
          name: currentUser.displayName || 'Athlete',
          photoUrl: currentUser.photoURL || '',
        }
      );
      dismissFollowNotice(item);
    } catch {
      dismissFollowNotice(item);
    } finally {
      setFollowBackBusy(false);
    }
  };

  // 3. Incoming pending request for the current user
  if (!activeRequest) {
    if (followNotice) {
      const alreadyFollowing = followingIds.has(followNotice.actorId);
      const alreadyRequested = outgoingFollowRequestedIds.has(followNotice.actorId);
      return (
        <div className="fixed top-[calc(0.75rem+var(--safe-top))] left-3.5 right-3.5 z-50 max-w-md mx-auto pointer-events-auto animate-in slide-in-from-top-4 duration-300 flex items-center gap-2">
          <div className="flex-1 min-w-0 relative overflow-hidden px-3.5 py-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-between space-x-3 text-white">
            <div className="flex items-center space-x-3 min-w-0 relative z-10">
              <div className="relative shrink-0">
                <RtAvatar src={followNotice.actorPhotoUrl} alt={followNotice.actorName} size={38} className="ring-1 ring-[#3F3F46]" />
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center">
                  <UserPlus size={9} strokeWidth={2.2} />
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-1.5">
                  <span className="text-[12.5px] font-bold truncate text-white">
                    {followNotice.actorName}
                  </span>
                  <span className="text-[#71717A] text-[10px]" aria-hidden="true">·</span>
                  <span className="text-[10px] font-semibold text-[#A1A1AA] whitespace-nowrap">
                    {followNotice.type === 'follow_accepted' ? 'Accepted' : 'New Follower'}
                  </span>
                </div>
                <p className="text-[11.5px] text-[#A1A1AA] truncate mt-0.5">
                  {followNotice.message}
                </p>
              </div>
            </div>

            <div className="flex items-center shrink-0 relative z-10">
              {followNotice.type === 'started_following' && !alreadyFollowing && !alreadyRequested ? (
                <button
                  type="button"
                  disabled={followBackBusy}
                  onClick={() => handleFollowBackFromNotice(followNotice)}
                  className="px-3.5 py-1.5 rounded-full font-bold text-[11px] bg-[#2554C6] hover:bg-[#1E46A8] text-white active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 disabled:opacity-60"
                >
                  <UserPlus size={11} strokeWidth={2} />
                  <span>{followBackBusy ? '...' : 'Follow back'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    dismissFollowNotice(followNotice);
                    navigate('/profile');
                  }}
                  className="px-3.5 py-1.5 rounded-full font-bold text-[11px] bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center gap-1"
                >
                  {alreadyFollowing ? <Check size={11} strokeWidth={2.2} /> : null}
                  <span>{alreadyFollowing ? 'Following' : 'View'}</span>
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            data-haptic="light"
            onClick={() => dismissFollowNotice(followNotice)}
            className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
            title="Dismiss notification"
            aria-label="Dismiss follow notification"
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>
      );
    }
    return null;
  }

  const isCommunityRequest = activeRequest.type === 'community_join_request';
  const isComeOnline = activeRequest.type === 'come_online_request';

  return (
    <div className="fixed top-[calc(0.75rem+var(--safe-top))] left-3.5 right-3.5 z-50 max-w-md mx-auto pointer-events-auto animate-in slide-in-from-top-4 duration-300 flex items-center gap-2">
      <div className="flex-1 min-w-0 relative overflow-hidden px-3.5 py-3 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-between space-x-3 text-white">
        <div className="flex items-center space-x-3 min-w-0 relative z-10">
          <div className="relative shrink-0">
            <RtAvatar src={activeRequest.fromUserPhotoUrl} size={38} className="ring-1 ring-[#3F3F46]" />
            <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center">
              {isComeOnline ? <Bell size={9} strokeWidth={2.2} /> : <Zap size={9} className="fill-current" />}
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center space-x-1.5">
              <span className="text-[12.5px] font-bold truncate text-white">
                {activeRequest.fromUserName || 'Runner'}
              </span>
              <span className="text-[#71717A] text-[10px]" aria-hidden="true">·</span>
              <span className="text-[10px] font-semibold text-[#A1A1AA] whitespace-nowrap">
                {isCommunityRequest ? 'Join Request' : isComeOnline ? 'Waiting For You' : 'Duo Run Invite'}
              </span>
            </div>
            <p className="text-[11.5px] text-[#A1A1AA] truncate mt-0.5">
              {isCommunityRequest
                ? `Wants to join ${activeRequest.communityName || 'your community'}`
                : activeRequest.message || (isComeOnline ? 'Invited you to open AmazeTrack and run!' : 'Ready to start live duo pacing!')}
            </p>
            {!isCommunityRequest && (
              <div className="flex items-center space-x-1 text-[10px] text-[#71717A] mt-0.5">
                <Clock size={10} strokeWidth={1.75} className="text-[#A1A1AA]" />
                <span>Auto-dismissing in <span className="font-dotted font-bold text-white">{remainingSeconds}s</span></span>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          data-haptic="heavy"
          onClick={handleAccept}
          className="shrink-0 relative z-10 px-3.5 py-1.5 rounded-full font-bold text-[11px] flex items-center space-x-1 bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] active:scale-95 transition-all cursor-pointer whitespace-nowrap"
        >
          {isCommunityRequest ? null : isComeOnline ? <Zap size={12} className="fill-current" /> : <Play size={12} className="fill-current" />}
          <span>{isCommunityRequest ? 'Accept' : isComeOnline ? 'Go to Run' : 'Accept & Run'}</span>
        </button>
      </div>
      <button
        type="button"
        data-haptic="light"
        onClick={() => handleIgnore(activeRequest)}
        className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
        title={isCommunityRequest ? 'Decline join request' : 'Ignore request (notifies requester you are not available)'}
        aria-label="Decline or dismiss request"
      >
        <X size={15} strokeWidth={1.75} />
      </button>
    </div>
  );
}
