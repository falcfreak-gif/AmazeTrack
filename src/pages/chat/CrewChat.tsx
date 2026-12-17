import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Send,
  Calendar,
  Play,
  Users,
  ChevronRight,
  Trash2,
  Bell,
  RefreshCw,
  AlertCircle,
  MoreVertical
} from 'lucide-react';
import { auth, db } from '@/src/firebase/config';
import { onAuthStateChanged, User } from 'firebase/auth';
import { resolveAthleteName } from '@/src/pages/connections/Connections';
import { subscribeToFollowers, subscribeToFollowing } from '@/src/services/followService';
import { computeMutualFollowerIds } from '@/src/utils/followLogic';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  where,
  addDoc,
  arrayRemove,
  getDocs,
  limit,
  limitToLast
} from 'firebase/firestore';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { AppToast } from '@/src/components/ui/AppToast';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { WhatsAppDoodleBackground } from '@/src/components/chat/WhatsAppDoodleBackground';
import { FixScheduleModal } from '@/src/components/chat/FixScheduleModal';
import { ScheduleProposalCard, RunScheduleData } from '@/src/components/chat/ScheduleProposalCard';
import { getPresenceStatus } from '@/src/hooks/useGlobalPresence';
import { isRealAuthenticatedUserDoc, SAMPLE_USER_IDS } from '@/src/utils/userValidation';
import {
  getScheduleTimeState,
  parseScheduleTimestamp
} from '@/src/utils/scheduleTiming';
import { setActiveChatState } from '@/src/utils/activeChatState';
import { cn } from '@/src/lib/utils';

interface CrewmateProfile {
  id: string;
  userId: string;
  name: string;
  photoUrl: string;
  country?: string;
  isOnline?: boolean;
  lastSeen?: number;
}

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderPhotoUrl?: string;
  receiverId?: string;
  text: string;
  createdAt: number;
  type?: 'text' | 'schedule_proposal' | 'schedule_confirmed' | 'schedule_declined';
  scheduleData?: RunScheduleData;
}

interface ChatThreadSummary {
  chatId: string;
  partnerId: string;
  lastMessage: string;
  lastMessageTime: number;
  unread: boolean;
  activeSchedule?: RunScheduleData | null;
}

export function CrewChat() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const partnerIdFromUrl = searchParams.get('partnerId');

  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const currentUid = currentUser?.uid || '';
  const currentName = currentUser?.displayName || localStorage.getItem('rt_user_display_name') || 'Athlete';
  const currentPhoto = currentUser?.photoURL || '';

  const [crewmates, setCrewmates] = useState<CrewmateProfile[]>([]);
  const [crewPresence, setCrewPresence] = useState<Record<string, { isOnline: boolean; lastSeen: number }>>({});
  const [threadSummaries, setThreadSummaries] = useState<Record<string, ChatThreadSummary>>({});
  const [loadingCrew, setLoadingCrew] = useState(true);
  const [selectedPartner, setSelectedPartner] = useState<CrewmateProfile | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState(false);
  const [activeFixedSchedule, setActiveFixedSchedule] = useState<RunScheduleData | null>(null);
  const [scheduleClockMs, setScheduleClockMs] = useState(() => Date.now());
  const [chatConnectionError, setChatConnectionError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [crewSyncNonce, setCrewSyncNonce] = useState(0);

  // Message deletion & chat clearing states
  const [messageToDelete, setMessageToDelete] = useState<ChatMessage | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const [showClearChatModal, setShowClearChatModal] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selectedPartnerRef = useRef<CrewmateProfile | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const cancelMessageLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const startMessageLongPress = (msg: ChatMessage, clientX: number, clientY: number) => {
    cancelMessageLongPress();
    longPressOriginRef.current = { x: clientX, y: clientY };
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      setMessageToDelete(msg);
    }, 450);
  };

  const handleMessageLongPressMove = (clientX: number, clientY: number) => {
    if (!longPressOriginRef.current || !longPressTimerRef.current) return;
    const dx = Math.abs(clientX - longPressOriginRef.current.x);
    const dy = Math.abs(clientY - longPressOriginRef.current.y);
    if (dx > 10 || dy > 10) {
      cancelMessageLongPress();
    }
  };

  useEffect(() => {
    selectedPartnerRef.current = selectedPartner;
  }, [selectedPartner]);

  useEffect(() => {
    setActiveChatState({
      inChatPage: true,
      partnerId: selectedPartner?.userId || partnerIdFromUrl || null,
    });
    return () => {
      setActiveChatState({ inChatPage: false, partnerId: null });
    };
  }, [selectedPartner?.userId, partnerIdFromUrl]);

  // Live clock for strict time-gated top schedule banner (ticks 1s when < 10m away)
  useEffect(() => {
    if (!activeFixedSchedule) return;
    const state = getScheduleTimeState(activeFixedSchedule, Date.now());
    if (state.phase === 'expired') return;

    const intervalMs = state.phase === 'upcoming' && state.msRemaining <= 10 * 60 * 1000 ? 1000 : 10000;
    const timer = window.setInterval(() => {
      setScheduleClockMs(Date.now());
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [activeFixedSchedule, scheduleClockMs]);

  // Auth observer
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setCurrentUser(u);
    });
    return () => unsub();
  }, []);

  // Live sync trigger when current user's crewmates OR follow relationships change
  useEffect(() => {
    if (!currentUser) return;
    let prevKey = '';
    const unsubUser = onSnapshot(doc(db, 'users', currentUser.uid), (snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      const arr: string[] = Array.isArray(d.crewmates)
        ? d.crewmates
        : Array.isArray(d.crewmateIds)
          ? d.crewmateIds
          : [];
      const key = [...arr].sort().join(',');
      if (prevKey && key !== prevKey) {
        setCrewSyncNonce((n) => n + 1);
      }
      prevKey = key;
    }, () => {});

    let firstFollowers = true;
    let firstFollowing = true;
    const unsubFollowers = subscribeToFollowers(currentUser.uid, () => {
      if (firstFollowers) {
        firstFollowers = false;
        return;
      }
      setCrewSyncNonce((n) => n + 1);
    });
    const unsubFollowing = subscribeToFollowing(currentUser.uid, () => {
      if (firstFollowing) {
        firstFollowing = false;
        return;
      }
      setCrewSyncNonce((n) => n + 1);
    });

    return () => {
      unsubUser();
      unsubFollowers();
      unsubFollowing();
    };
  }, [currentUser]);

  // 1. Fetch mutual followers (plus any active URL partnerId)
  useEffect(() => {
    let isMounted = true;

    const loadCrew = async () => {
      setLoadingCrew(true);
      try {
        const ids: string[] = [];

        if (currentUser) {
          try {
            const [followersSnap, followingSnap] = await Promise.all([
              getDocs(collection(db, 'users', currentUser.uid, 'followers')),
              getDocs(collection(db, 'users', currentUser.uid, 'following')),
            ]);
            const followerIds = new Set<string>();
            followersSnap.forEach((d) => followerIds.add(d.data()?.userId || d.id));
            const followingIds = new Set<string>();
            followingSnap.forEach((d) => followingIds.add(d.data()?.userId || d.id));
            const mutual = computeMutualFollowerIds(followerIds, followingIds, currentUser.uid);
            mutual.forEach((id) => {
              if (!ids.includes(id)) ids.push(id);
            });
          } catch {
            // ignore
          }
        }

        // If no crewmates found, check if partnerId from URL exists
        if (partnerIdFromUrl && !ids.includes(partnerIdFromUrl)) {
          ids.push(partnerIdFromUrl);
        }

        if (ids.length > 0) {
          const profiles = await Promise.all(
            ids.map(async (cid) => {
              if (SAMPLE_USER_IDS.has(cid)) return null;
              try {
                const cSnap = await getDoc(doc(db, 'users', cid));
                if (!cSnap.exists()) return null;
                const cData = cSnap.data();
                if (!isRealAuthenticatedUserDoc(cid, cData)) return null;

                return {
                  id: cid,
                  userId: cid,
                  name: resolveAthleteName(cData),
                  photoUrl: cData?.photoUrl || '',
                  country: cData?.country || 'US',
                  isOnline: Boolean(cData?.isOnline),
                  lastSeen: typeof cData?.lastSeen === 'number' ? cData?.lastSeen : 0
                };
              } catch {
                return null;
              }
            })
          );
          if (isMounted) {
            const valid: CrewmateProfile[] = profiles.filter((p): p is NonNullable<typeof p> => p !== null);
            setCrewmates(valid);
          }
        } else {
          if (isMounted) setCrewmates([]);
        }
      } catch (err) {
        console.error('Error fetching crewmates:', err);
      } finally {
        if (isMounted) setLoadingCrew(false);
      }
    };

    loadCrew();

    return () => {
      isMounted = false;
    };
  }, [currentUser, partnerIdFromUrl, crewSyncNonce]);

  const crewmateIdsKey = useMemo(
    () => crewmates.map((c) => c.userId).sort().join(','),
    [crewmates]
  );

  // Real-time presence listener for crewmates (stable subscription; doesn't churn on state updates)
  useEffect(() => {
    if (!currentUser || !crewmateIdsKey) return;
    const ids = crewmateIdsKey.split(',').filter(Boolean);

    const unsubs = ids.map((crewUserId) => {
      return onSnapshot(doc(db, 'users', crewUserId), (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          const partnerCrew: string[] = Array.isArray(data.crewmates)
            ? data.crewmates
            : Array.isArray(data.crewmateIds)
              ? data.crewmateIds
              : [];

          if (!partnerCrew.includes(currentUser.uid)) {
            const canonicalId = [crewUserId, currentUser.uid].sort().join('_');
            getDoc(doc(db, 'connections', canonicalId)).then((cSnap) => {
              if (cSnap.exists()) {
                const cData = cSnap.data();
                if (cData.status === 'unlinked' || cData.status === 'removed') {
                  setCrewmates((prev) => prev.filter((c) => c.userId !== crewUserId));
                  if (selectedPartnerRef.current?.userId === crewUserId) {
                    setSelectedPartner(null);
                  }
                }
              }
            }).catch(() => {});
            return;
          }

          setCrewPresence((prev) => ({
            ...prev,
            [crewUserId]: {
              isOnline: Boolean(data.isOnline),
              lastSeen: typeof data.lastSeen === 'number' ? data.lastSeen : 0
            }
          }));
        }
      }, () => {});
    });

    return () => unsubs.forEach((u) => u());
  }, [currentUser, crewmateIdsKey]);

  // Live thread summaries across duoChats (last message preview, unread badge, upcoming schedule)
  useEffect(() => {
    if (!currentUser) {
      setThreadSummaries({});
      return;
    }

    const qThreads = query(
      collection(db, 'duoChats'),
      where('participants', 'array-contains', currentUser.uid),
      limit(25)
    );

    const unsub = onSnapshot(qThreads, (snap) => {
      const next: Record<string, ChatThreadSummary> = {};
      snap.forEach((d) => {
        const data = d.data() as any;
        const participants: string[] = Array.isArray(data.participants) ? data.participants : [];
        const partnerId = participants.find((id) => id && id !== currentUser.uid)
          || (data.user1Id === currentUser.uid ? data.user2Id : data.user1Id);
        if (!partnerId) return;

        const unreadBy: string[] = Array.isArray(data.unreadBy) ? data.unreadBy : [];
        next[partnerId] = {
          chatId: d.id,
          partnerId,
          lastMessage: typeof data.lastMessage === 'string' ? data.lastMessage : '',
          lastMessageTime: typeof data.lastMessageTime === 'number' ? data.lastMessageTime : 0,
          unread: unreadBy.includes(currentUser.uid),
          activeSchedule: data.activeSchedule?.status === 'accepted' ? data.activeSchedule : null
        };
      });
      setThreadSummaries(next);
    }, () => {});

    return () => unsub();
  }, [currentUser]);

  // 2. Select partner based on URL or state
  useEffect(() => {
    if (partnerIdFromUrl) {
      const match = crewmates.find((c) => c.userId === partnerIdFromUrl);
      if (match) {
        setSelectedPartner(match);
      } else {
        if (!SAMPLE_USER_IDS.has(partnerIdFromUrl)) {
          getDoc(doc(db, 'users', partnerIdFromUrl)).then((s) => {
            if (s.exists()) {
              const dt = s.data();
              if (!isRealAuthenticatedUserDoc(partnerIdFromUrl, dt)) return;
              const p: CrewmateProfile = {
                id: partnerIdFromUrl,
                userId: partnerIdFromUrl,
                name: resolveAthleteName(dt),
                photoUrl: dt.photoUrl || '',
                country: dt.country || 'US',
                isOnline: Boolean(dt.isOnline),
                lastSeen: typeof dt.lastSeen === 'number' ? dt.lastSeen : 0
              };
              setSelectedPartner(p);
            }
          }).catch(() => {});
        }
      }
    } else if (!partnerIdFromUrl && crewmates.length === 1 && !selectedPartner) {
      setSelectedPartner(crewmates[0]);
      setSearchParams({ partnerId: crewmates[0].userId }, { replace: true });
    }
  }, [partnerIdFromUrl, crewmates]);

  // Compute canonical composite chatId strictly after verified auth is ready
  const chatId = selectedPartner && currentUid
    ? [currentUid, selectedPartner.userId].sort().join('_')
    : null;

  // Helper to build consistent parent duoChats metadata so both users always stay synced
  const buildChatMeta = (partner: CrewmateProfile) => ({
    id: [currentUid, partner.userId].sort().join('_'),
    chatId: [currentUid, partner.userId].sort().join('_'),
    participants: [currentUid, partner.userId].sort(),
    user1Id: currentUid,
    user2Id: partner.userId,
    user1Name: currentName,
    user2Name: partner.name,
    user1PhotoUrl: currentPhoto,
    user2PhotoUrl: partner.photoUrl,
  });

  // 3. Listen to messages & active schedule for selected partner
  useEffect(() => {
    if (!chatId || !selectedPartner || !currentUid) {
      setMessages([]);
      setActiveFixedSchedule(null);
      setChatConnectionError(null);
      return;
    }

    setChatConnectionError(null);

    // Mark chat as seen locally and persistently
    localStorage.setItem(`rt_chat_seen_${chatId}`, Date.now().toString());
    updateDoc(doc(db, 'duoChats', chatId), {
      unreadBy: arrayRemove(currentUid)
    }).catch(() => {});

    // Listen to parent duoChats doc for active fixed schedule
    const unsubChatDoc = onSnapshot(doc(db, 'duoChats', chatId), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        if (d.activeSchedule && d.activeSchedule.status === 'accepted') {
          setActiveFixedSchedule(d.activeSchedule);
        } else {
          setActiveFixedSchedule(null);
        }
      } else {
        setActiveFixedSchedule(null);
      }
    }, (err) => {
      console.warn('Chat room listener error:', err);
    });

    // Listen to messages subcollection in real time (bounded to latest 150 messages)
    const messagesQuery = query(
      collection(db, 'duoChats', chatId, 'messages'),
      orderBy('createdAt', 'asc'),
      limitToLast(150)
    );

    const unsubMessages = onSnapshot(messagesQuery, (snapshot) => {
      setChatConnectionError(null);
      const msgs: ChatMessage[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        msgs.push({
          id: d.id,
          senderId: data.senderId,
          senderName: data.senderName,
          senderPhotoUrl: data.senderPhotoUrl,
          receiverId: data.receiverId,
          text: data.text,
          createdAt: data.createdAt || Date.now(),
          type: data.type || 'text',
          scheduleData: data.scheduleData
        });
      });
      setMessages(msgs);
      localStorage.setItem(`rt_chat_seen_${chatId}`, Date.now().toString());
      const latestMsg = msgs[msgs.length - 1];
      if (latestMsg && latestMsg.senderId !== currentUid) {
        updateDoc(doc(db, 'duoChats', chatId), {
          unreadBy: arrayRemove(currentUid)
        }).catch(() => {});
      }
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }, (err) => {
      console.warn('Real-time chat listener error:', err);
      setChatConnectionError('Could not connect to live chat. Tap retry to reconnect.');
    });

    return () => {
      unsubChatDoc();
      unsubMessages();
    };
  }, [chatId, selectedPartner?.userId, currentUid, reconnectNonce]);

  // 4. Send a text message
  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend !== undefined ? textToSend : inputText).trim();
    if (!text || !chatId || !selectedPartner || !currentUid || sending) return;

    setSending(true);
    if (!textToSend) setInputText('');

    const nowTs = Date.now();
    const tempId = `temp_msg_${nowTs}_${Math.random().toString(36).substring(2, 6)}`;
    const newMsg: ChatMessage = {
      id: tempId,
      senderId: currentUid,
      senderName: currentName,
      senderPhotoUrl: currentPhoto,
      receiverId: selectedPartner.userId,
      text,
      type: 'text' as const,
      createdAt: nowTs
    };

    // Optimistic local update so message shows instantly
    setMessages((prev) => [...prev, newMsg]);
    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 40);

    try {
      // 1. Ensure parent chat doc exists with full participant metadata
      await setDoc(doc(db, 'duoChats', chatId), {
        ...buildChatMeta(selectedPartner),
        lastMessage: text,
        lastMessageTime: nowTs,
        lastSenderId: currentUid,
        lastSenderName: currentName,
        unreadBy: [selectedPartner.userId],
        updatedAt: nowTs
      }, { merge: true });

      // 2. Add to messages subcollection in Firestore
      await addDoc(collection(db, 'duoChats', chatId, 'messages'), {
        senderId: currentUid,
        senderName: currentName,
        senderPhotoUrl: currentPhoto,
        receiverId: selectedPartner.userId,
        text,
        type: 'text',
        createdAt: nowTs
      });
    } catch (e) {
      console.error('Failed to send message:', e);
      // Roll back optimistic message and restore input so user never loses a message
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      if (!textToSend) setInputText(text);
      showToast('Message failed to send. Check your connection and try again.');
    } finally {
      setSending(false);
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    }
  };

  // Strip undefined properties recursively so Firestore setDoc/addDoc/updateDoc never throws
  const sanitizeForFirestore = <T,>(value: T): T => {
    if (Array.isArray(value)) {
      return value.map((item) => sanitizeForFirestore(item)) as unknown as T;
    }
    if (value && typeof value === 'object') {
      const cleaned: Record<string, unknown> = {};
      Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
        if (v !== undefined) {
          cleaned[k] = sanitizeForFirestore(v);
        }
      });
      return cleaned as T;
    }
    return value;
  };

  // 5. Send a Run Schedule Proposal (or Fix Schedule for Scheduled Time)
  const handleSendScheduleProposal = async (
    proposalData: Omit<RunScheduleData, 'id' | 'status' | 'acceptedAt'>,
    instantFix: boolean = false
  ) => {
    if (!chatId || !selectedPartner || !currentUid) {
      showToast('Please select a crewmate to schedule a run');
      return;
    }

    const nowTs = Date.now();
    const scheduleId = `sched_${nowTs}_${Math.random().toString(36).substring(2, 7)}`;
    const computedScheduledAt = parseScheduleTimestamp(
      proposalData.targetDate,
      proposalData.targetTime,
      proposalData.scheduledAt
    );

    const fullSchedule: RunScheduleData = sanitizeForFirestore({
      ...proposalData,
      id: scheduleId,
      ...(computedScheduledAt !== null ? { scheduledAt: computedScheduledAt } : {}),
      status: instantFix ? 'accepted' : 'proposed',
      ...(instantFix ? { acceptedAt: nowTs } : {})
    });

    const timeState = getScheduleTimeState(fullSchedule, nowTs);
    const msgText = instantFix
      ? `✓ Scheduled Run: ${fullSchedule.title} (${fullSchedule.distanceKm}k) • ${timeState.formattedDate} at ${timeState.formattedTime}`
      : `📅 Run Proposal: ${fullSchedule.title} (${fullSchedule.distanceKm}k) • ${timeState.formattedDate} at ${timeState.formattedTime}`;

    // Optimistic local update so card renders instantly
    const tempId = `temp_sched_${nowTs}_${Math.random().toString(36).substring(2, 6)}`;
    const prevActiveSchedule = activeFixedSchedule;
    const optimisticMsg: ChatMessage = {
      id: tempId,
      senderId: currentUid,
      senderName: currentName,
      senderPhotoUrl: currentPhoto,
      receiverId: selectedPartner.userId,
      text: msgText,
      type: 'schedule_proposal' as const,
      scheduleData: fullSchedule,
      createdAt: nowTs
    };

    setMessages((prev) => [...prev, optimisticMsg]);
    if (instantFix) {
      setActiveFixedSchedule(fullSchedule);
      try {
        const existing = JSON.parse(localStorage.getItem('rt_scheduled_crew_runs') || '[]');
        existing.push({
          ...fullSchedule,
          partnerId: selectedPartner.userId,
          partnerName: selectedPartner.name,
          savedAt: nowTs
        });
        localStorage.setItem('rt_scheduled_crew_runs', JSON.stringify(existing));
      } catch {}
    }

    setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);

    try {
      // 1. Update parent duoChats doc with full participant metadata + activeSchedule
      await setDoc(doc(db, 'duoChats', chatId), sanitizeForFirestore({
        ...buildChatMeta(selectedPartner),
        lastMessage: instantFix
          ? `📅 Scheduled: ${fullSchedule.title} (${timeState.formattedDate} ${timeState.formattedTime})`
          : `📅 Proposed Run: ${fullSchedule.title}`,
        lastMessageTime: nowTs,
        lastSenderId: currentUid,
        lastSenderName: currentName,
        activeSchedule: fullSchedule,
        unreadBy: [selectedPartner.userId],
        updatedAt: nowTs
      }), { merge: true });

      // 2. Write schedule message card
      await addDoc(collection(db, 'duoChats', chatId, 'messages'), sanitizeForFirestore({
        senderId: currentUid,
        senderName: currentName,
        senderPhotoUrl: currentPhoto,
        receiverId: selectedPartner.userId,
        text: msgText,
        type: 'schedule_proposal',
        scheduleData: fullSchedule,
        createdAt: nowTs
      }));

      showToast(
        instantFix
          ? `Scheduled! Both runners will be alerted at ${timeState.formattedTime}`
          : 'Run proposal sent to crewmate!'
      );
    } catch (err) {
      console.error('Failed to post schedule proposal:', err);
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      if (instantFix) {
        setActiveFixedSchedule(prevActiveSchedule);
      }
      showToast('Could not sync schedule with server. Please try again.');
    }
  };

  // 6. Accept & Fix Run Schedule
  const handleAcceptSchedule = async (scheduleId: string) => {
    if (!chatId || !selectedPartner || !currentUid) return;

    const nowTs = Date.now();
    // Optimistic local update
    let acceptedSched: RunScheduleData | null = null;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.scheduleData?.id === scheduleId) {
          const computedScheduledAt = parseScheduleTimestamp(
            m.scheduleData.targetDate,
            m.scheduleData.targetTime,
            m.scheduleData.scheduledAt
          );
          const upd: RunScheduleData = sanitizeForFirestore({
            ...m.scheduleData,
            ...(computedScheduledAt !== null ? { scheduledAt: computedScheduledAt } : {}),
            status: 'accepted',
            acceptedAt: nowTs
          });
          acceptedSched = upd;
          return {
            ...m,
            scheduleData: upd,
            text: `✓ Confirmed Run Schedule: ${upd.title} on ${upd.targetDate} at ${upd.targetTime}`
          };
        }
        return m;
      })
    );

    if (acceptedSched) {
      setActiveFixedSchedule(acceptedSched);
      try {
        const existing = JSON.parse(localStorage.getItem('rt_scheduled_crew_runs') || '[]');
        existing.push({
          ...acceptedSched,
          partnerId: selectedPartner.userId,
          partnerName: selectedPartner.name,
          savedAt: nowTs
        });
        localStorage.setItem('rt_scheduled_crew_runs', JSON.stringify(existing));
      } catch {}
    }

    try {
      const targetMsg = messages.find((m) => m.scheduleData?.id === scheduleId);
      if (targetMsg && !targetMsg.id.startsWith('temp_')) {
        const computedScheduledAt = parseScheduleTimestamp(
          targetMsg.scheduleData!.targetDate,
          targetMsg.scheduleData!.targetTime,
          targetMsg.scheduleData!.scheduledAt
        );
        const updatedSchedule: RunScheduleData = sanitizeForFirestore({
          ...targetMsg.scheduleData!,
          ...(computedScheduledAt !== null ? { scheduledAt: computedScheduledAt } : {}),
          status: 'accepted',
          acceptedAt: nowTs
        });
        const timeState = getScheduleTimeState(updatedSchedule, nowTs);

        // Update the message document
        await updateDoc(doc(db, 'duoChats', chatId, 'messages', targetMsg.id), sanitizeForFirestore({
          scheduleData: updatedSchedule,
          text: `✓ Confirmed Run Schedule: ${updatedSchedule.title} on ${updatedSchedule.targetDate} at ${updatedSchedule.targetTime}`
        }));

        // Update parent doc activeSchedule with full participant metadata
        await setDoc(doc(db, 'duoChats', chatId), sanitizeForFirestore({
          ...buildChatMeta(selectedPartner),
          activeSchedule: updatedSchedule,
          lastMessage: `✓ Scheduled: ${updatedSchedule.title} (${timeState.formattedDate} ${timeState.formattedTime})`,
          lastMessageTime: nowTs,
          lastSenderId: currentUid,
          lastSenderName: currentName,
          unreadBy: [selectedPartner.userId],
          updatedAt: nowTs
        }), { merge: true });

        // Add confirmation message
        await addDoc(collection(db, 'duoChats', chatId, 'messages'), sanitizeForFirestore({
          senderId: currentUid,
          senderName: currentName,
          senderPhotoUrl: currentPhoto,
          receiverId: selectedPartner.userId,
          text: `⚡ Schedule locked for ${timeState.formattedDate} at ${timeState.formattedTime}! We'll both get a Start Now alert when it's time.`,
          type: 'text',
          createdAt: nowTs + 1
        }));

        showToast(`Locked! Both runners will be alerted at ${timeState.formattedTime}`);
      } else {
        showToast('Schedule confirmed!');
      }
    } catch (err) {
      console.error('Error accepting schedule:', err);
      showToast('Could not sync schedule confirmation. Please retry.');
    }
  };

  // 7. Decline / Reschedule
  const handleDeclineSchedule = async (scheduleId: string) => {
    if (!chatId || !selectedPartner || !currentUid) return;

    // Optimistic local update
    setMessages((prev) =>
      prev.map((m) => {
        if (m.scheduleData?.id === scheduleId) {
          const upd: RunScheduleData = {
            ...m.scheduleData,
            status: 'declined'
          };
          return {
            ...m,
            scheduleData: upd,
            text: `Proposal declined: ${upd.title}`
          };
        }
        return m;
      })
    );
    setActiveFixedSchedule((prev) => (prev?.id === scheduleId ? null : prev));

    try {
      const targetMsg = messages.find((m) => m.scheduleData?.id === scheduleId);
      if (targetMsg && !targetMsg.id.startsWith('temp_')) {
        const updatedSchedule: RunScheduleData = sanitizeForFirestore({
          ...targetMsg.scheduleData!,
          status: 'declined'
        });

        await updateDoc(doc(db, 'duoChats', chatId, 'messages', targetMsg.id), sanitizeForFirestore({
          scheduleData: updatedSchedule,
          text: `Proposal declined/rescheduled: ${updatedSchedule.title}`
        }));

        await setDoc(doc(db, 'duoChats', chatId), sanitizeForFirestore({
          ...buildChatMeta(selectedPartner),
          activeSchedule: null,
          updatedAt: Date.now()
        }), { merge: true });
      }
      showToast('Schedule proposal declined');
    } catch (err) {
      console.error('Error declining schedule:', err);
      showToast('Schedule declined');
    }
  };

  // Toast feedback helper
  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    setTimeout(() => {
      setFeedbackToast((current) => (current === msg ? null : current));
    }, 2800);
  };

  // 8. Delete Individual Message Handler (1-on-1 Chat)
  const handleDeleteMessage = async () => {
    if (!messageToDelete || !chatId) return;
    setDeletingMessage(true);
    const targetId = messageToDelete.id;

    // Optimistic local removal
    setMessages((prev) => prev.filter((m) => m.id !== targetId));

    try {
      if (!targetId.startsWith('temp_')) {
        await deleteDoc(doc(db, 'duoChats', chatId, 'messages', targetId));
      }

      // If deleted message was the last message, update parent doc preview
      const remaining = messages.filter((m) => m.id !== targetId);
      const latestRemaining = remaining.length > 0 ? remaining[remaining.length - 1] : null;
      const clearingActiveSchedule = Boolean(
        messageToDelete.type === 'schedule_proposal' &&
        messageToDelete.scheduleData?.id &&
        activeFixedSchedule?.id === messageToDelete.scheduleData.id
      );

      if (clearingActiveSchedule) {
        setActiveFixedSchedule(null);
      }

      await setDoc(doc(db, 'duoChats', chatId), {
        lastMessage: latestRemaining ? latestRemaining.text : '',
        lastMessageTime: latestRemaining ? latestRemaining.createdAt : Date.now(),
        lastSenderId: latestRemaining ? latestRemaining.senderId : '',
        lastSenderName: latestRemaining ? latestRemaining.senderName : '',
        ...(clearingActiveSchedule ? { activeSchedule: null } : {}),
        updatedAt: Date.now()
      }, { merge: true });

      showToast('Message deleted');
    } catch (err) {
      console.error('Error deleting message:', err);
      showToast('Failed to delete message');
    } finally {
      setDeletingMessage(false);
      setMessageToDelete(null);
    }
  };

  // 9. Clear Entire Chat History Handler (1-on-1 Chat)
  const handleClearChat = async () => {
    if (!chatId) return;
    setClearingChat(true);

    try {
      // 1. Fetch and delete all message documents in subcollection
      const messagesSnap = await getDocs(collection(db, 'duoChats', chatId, 'messages'));
      const deletions = messagesSnap.docs.map((d) => deleteDoc(d.ref));
      await Promise.allSettled(deletions);

      // 2. Reset parent chat doc
      await setDoc(doc(db, 'duoChats', chatId), {
        lastMessage: '',
        lastMessageTime: Date.now(),
        lastSenderId: '',
        lastSenderName: '',
        activeSchedule: null,
        unreadBy: [],
        updatedAt: Date.now()
      }, { merge: true });

      // 3. Clear local state
      setMessages([]);
      setActiveFixedSchedule(null);
      setShowClearChatModal(false);
      showToast('Chat history cleared');
    } catch (err) {
      console.error('Error clearing chat:', err);
      showToast('Failed to clear chat history');
    } finally {
      setClearingChat(false);
    }
  };

  // Sort crewmates by latest activity (like WhatsApp), then online status
  const sortedCrewmates = useMemo(() => {
    return [...crewmates].sort((a, b) => {
      const timeA = threadSummaries[a.userId]?.lastMessageTime || 0;
      const timeB = threadSummaries[b.userId]?.lastMessageTime || 0;
      if (timeA !== timeB) return timeB - timeA;
      const onlineA = crewPresence[a.userId]?.isOnline ?? a.isOnline ? 1 : 0;
      const onlineB = crewPresence[b.userId]?.isOnline ?? b.isOnline ? 1 : 0;
      if (onlineA !== onlineB) return onlineB - onlineA;
      return a.name.localeCompare(b.name);
    });
  }, [crewmates, threadSummaries, crewPresence]);

  const formatThreadTime = (ts?: number) => {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const formatDayDivider = (ts: number) => {
    const d = new Date(ts);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Today';
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  };

  // Partner status computation (Honest, accurate presence without fake Active Now)
  const partnerPresence = selectedPartner ? crewPresence[selectedPartner.userId] : null;
  const partnerPresenceStatus = selectedPartner ? getPresenceStatus({
    isOnline: partnerPresence?.isOnline ?? selectedPartner.isOnline,
    lastSeen: partnerPresence?.lastSeen ?? selectedPartner.lastSeen,
  }) : null;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0A0A0A] text-white select-none overflow-hidden">
      {/* Top Header */}
      {!selectedPartner ? (
        <TopAppBar
          title="Crew Chat"
          showBack
          rightElement={
            <button
              onClick={() => navigate('/connections')}
              data-haptic="light"
              className="w-8 h-8 rounded-full bg-[#141414] border border-[#242426] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title="Connections"
            >
              <Users size={14} strokeWidth={1.6} />
            </button>
          }
        />
      ) : (
        <header className="sticky top-0 z-40 bg-[#0A0A0A]/95 backdrop-blur-md border-b border-[#1E1E22] px-3 pt-[calc(0.5rem+var(--safe-top))] pb-2 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <button
              onClick={() => {
                if (crewmates.length > 1) {
                  setSelectedPartner(null);
                  setSearchParams({});
                } else {
                  navigate(-1);
                }
              }}
              data-haptic="light"
              className="w-8 h-8 rounded-full bg-[#141414] border border-[#242426] hover:border-[#3F3F46] text-white flex items-center justify-center cursor-pointer transition-colors shrink-0"
              title="Back"
            >
              <ArrowLeft size={15} strokeWidth={1.7} />
            </button>

            <div className="relative shrink-0">
              <RtAvatar src={selectedPartner.photoUrl} size={34} />
              <span
                className={cn(
                  'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0A0A0A]',
                  partnerPresenceStatus?.isOnline ? 'bg-white' : 'bg-[#52525B]'
                )}
              />
            </div>

            <div className="min-w-0 flex-1">
              <h2 className="text-[14px] font-semibold tracking-tight text-white truncate leading-tight">
                {selectedPartner.name}
              </h2>
              <p className="text-[11px] text-[#71717A] truncate leading-tight mt-0.5">
                {partnerPresenceStatus?.isOnline ? (
                  <span className="text-[#D4D4D8]">Online</span>
                ) : (
                  <span>{partnerPresenceStatus?.statusText || 'Crewmate'}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 relative">
            <button
              onClick={() => setIsScheduleModalOpen(true)}
              data-haptic="medium"
              className="w-8 h-8 rounded-full bg-[#141414] border border-[#242426] hover:border-[#3F3F46] text-[#D4D4D8] hover:text-white flex items-center justify-center active:scale-95 transition-colors cursor-pointer shrink-0"
              title="Schedule Run"
            >
              <Calendar size={14} strokeWidth={1.7} />
            </button>

            <button
              type="button"
              onClick={() => setShowChatMenu((v) => !v)}
              data-haptic="light"
              className="w-8 h-8 rounded-full bg-[#141414] border border-[#242426] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="More options"
              aria-label="Chat options"
            >
              <MoreVertical size={14} strokeWidth={1.7} />
            </button>

            {showChatMenu && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setShowChatMenu(false)}
                />
                <div className="absolute right-0 top-10 z-50 w-40 rounded-xl bg-[#16181C] border border-[#28282C] shadow-xl py-1 overflow-hidden">
                  <button
                    type="button"
                    disabled={messages.length === 0}
                    onClick={() => {
                      setShowChatMenu(false);
                      setShowClearChatModal(true);
                    }}
                    className="w-full px-3.5 py-2 text-left text-[12.5px] font-medium text-[#E4E4E7] hover:bg-[#22242A] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    Clear chat
                  </button>
                </div>
              </>
            )}
          </div>
        </header>
      )}

      {/* Main Body */}
      {!selectedPartner ? (
        <div className="flex-1 min-h-0 overflow-y-auto scroll-touch px-3.5 py-3 pb-12 max-w-2xl mx-auto w-full">
          {loadingCrew ? (
            <div className="flex flex-col items-center justify-center py-16 space-y-2.5">
              <div className="w-6 h-6 rounded-full border-2 border-white border-t-transparent animate-spin" />
              <p className="text-[12px] text-[#71717A]">Loading chats...</p>
            </div>
          ) : sortedCrewmates.length === 0 ? (
            <div className="p-6 rounded-2xl bg-[#141414] border border-[#222224] text-center space-y-3 my-6">
              <div className="w-10 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center mx-auto">
                <Users size={18} strokeWidth={1.6} />
              </div>
              <div>
                <h3 className="text-[14.5px] font-semibold text-white">
                  No Crewmates Yet
                </h3>
                <p className="text-[12px] text-[#71717A] max-w-xs mx-auto mt-1">
                  Connect with athletes to chat and schedule runs together.
                </p>
              </div>
              <button
                onClick={() => navigate('/connections')}
                className="px-4 py-2 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-semibold text-[12px] transition-colors cursor-pointer"
              >
                Find Crewmates
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#141414] border border-[#222224] divide-y divide-[#1E1E22] overflow-hidden">
              {sortedCrewmates.map((crew) => {
                const presence = crewPresence[crew.userId];
                const presenceStatus = getPresenceStatus({
                  isOnline: presence?.isOnline ?? crew.isOnline,
                  lastSeen: presence?.lastSeen ?? crew.lastSeen,
                });
                const isOnline = presenceStatus.isOnline;
                const summary = threadSummaries[crew.userId];
                const summarySchedState = summary?.activeSchedule
                  ? getScheduleTimeState(summary.activeSchedule, scheduleClockMs)
                  : null;
                const timeLabel = formatThreadTime(summary?.lastMessageTime);

                return (
                  <div
                    key={crew.userId}
                    onClick={() => {
                      setSelectedPartner(crew);
                      setSearchParams({ partnerId: crew.userId });
                    }}
                    className="px-3.5 py-2.5 hover:bg-[#1A1A1D] active:bg-[#1C1C20] flex items-center justify-between gap-2.5 transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <RtAvatar src={crew.photoUrl} size={38} />
                        {isOnline && (
                          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-white border-2 border-[#141414]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13.5px] font-semibold text-white truncate">
                            {crew.name}
                          </span>
                          {timeLabel && (
                            <span className={cn(
                              'text-[10.5px] shrink-0 tabular-nums',
                              summary?.unread ? 'text-white font-medium' : 'text-[#71717A]'
                            )}>
                              {timeLabel}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p className={cn(
                            'text-[12px] truncate',
                            summary?.unread ? 'text-white font-medium' : 'text-[#71717A]'
                          )}>
                            {summary?.lastMessage
                              ? summary.lastMessage
                              : isOnline
                                ? 'Online'
                                : presenceStatus.statusText}
                          </p>
                          {summary?.unread && (
                            <span className="w-2 h-2 rounded-full bg-white shrink-0" />
                          )}
                        </div>
                        {summarySchedState && summarySchedState.phase !== 'expired' && (
                          <div className={cn(
                            'inline-flex items-center gap-1 mt-1 text-[10.5px] font-medium',
                            summarySchedState.canStartNow ? 'text-white' : 'text-[#A1A1AA]'
                          )}>
                            <Bell size={10} strokeWidth={1.6} />
                            <span>
                              {summarySchedState.canStartNow
                                ? `Run time now (${summarySchedState.formattedTime})`
                                : `${summarySchedState.formattedDate} · ${summarySchedState.formattedTime}`}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <ChevronRight size={15} strokeWidth={1.6} className="text-[#52525B] group-hover:text-white transition-colors shrink-0" />
                  </div>
                );
              })}
            </div>
          )}
          <div className="h-8 w-full pointer-events-none" aria-hidden="true" />
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0 bg-[#0B0D0F] relative overflow-hidden">
          {/* WhatsApp-style repeating doodle wallpaper */}
          <WhatsAppDoodleBackground opacity={0.055} />

          {/* Connection Error Retry Strip */}
          {chatConnectionError && (
            <div className="relative z-10 px-3.5 py-1.5 bg-[#141414]/95 backdrop-blur-sm border-b border-[#242426] text-[#D4D4D8] flex items-center justify-between gap-2 text-[11.5px] shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertCircle size={13} strokeWidth={1.6} className="text-white shrink-0" />
                <span className="truncate">{chatConnectionError}</span>
              </div>
              <button
                type="button"
                onClick={() => setReconnectNonce((n) => n + 1)}
                className="px-2.5 py-0.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[11px] font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <RefreshCw size={10} strokeWidth={1.6} />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Top Fixed Schedule Banner — STRICTLY time-gated! Start Now appears ONLY when scheduled time is reached */}
          {activeFixedSchedule && (() => {
            const schedTimeState = getScheduleTimeState(activeFixedSchedule, scheduleClockMs);
            if (schedTimeState.phase === 'expired') return null;

            if (schedTimeState.canStartNow) {
              return (
                <div className="relative z-10 mx-3 mt-2 px-3 py-2 rounded-xl bg-[#141416]/95 backdrop-blur-md border border-[#3F3F46] flex items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center space-x-2 text-[11.5px] overflow-hidden min-w-0">
                    <span className="flex h-2 w-2 rounded-full bg-white shrink-0" />
                    <span className="font-semibold text-white shrink-0 uppercase tracking-wider text-[10px]">
                      Run Time
                    </span>
                    <span className="font-medium text-[#D4D4D8] truncate">
                      {activeFixedSchedule.title} ({activeFixedSchedule.distanceKm}k) · {schedTimeState.formattedTime}
                    </span>
                  </div>
                  <button
                    onClick={() => navigate(`/run?mode=duo&partnerId=${selectedPartner.userId}&targetDist=${activeFixedSchedule.distanceKm}`)}
                    data-haptic="medium"
                    className="ml-1 py-1 px-3 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-semibold text-[11px] flex items-center space-x-1 shrink-0 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Play size={9} fill="currentColor" />
                    <span>Start</span>
                  </button>
                </div>
              );
            }

            return (
              <div className="relative z-10 mx-3 mt-2 px-3 py-1.5 rounded-xl bg-[#141416]/90 backdrop-blur-md border border-[#242426] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center space-x-1.5 text-[11px] overflow-hidden min-w-0">
                  <Bell size={12} strokeWidth={1.6} className="text-[#A1A1AA] shrink-0" />
                  <span className="font-medium text-white truncate">
                    {activeFixedSchedule.title} ({activeFixedSchedule.distanceKm}k) · {schedTimeState.formattedDate} {schedTimeState.formattedTime}
                  </span>
                </div>
                <span className="text-[10px] font-medium text-[#D4D4D8] bg-[#1C1C1E] border border-[#262626] px-2 py-0.5 rounded-full shrink-0 tabular-nums">
                  {schedTimeState.countdownLabel}
                </span>
              </div>
            );
          })()}

          {/* Messages List */}
          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto scroll-touch px-3 py-3 space-y-1.5">
            {messages.length === 0 ? (
              <div className="h-full flex items-center justify-center py-10">
                <div className="px-3.5 py-1.5 rounded-full bg-[#141416]/90 backdrop-blur-sm border border-[#242428] text-[11.5px] text-[#A1A1AA] text-center">
                  No messages yet · Say hi or tap <Calendar size={11} className="inline mx-0.5 -mt-0.5 text-white" /> to schedule
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isMe = msg.senderId === currentUid;
                const formattedTime = new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
                const prevMsg = idx > 0 ? messages[idx - 1] : null;
                const showDayDivider = !prevMsg || new Date(prevMsg.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();

                return (
                  <React.Fragment key={msg.id}>
                    {showDayDivider && (
                      <div className="flex justify-center py-1.5">
                        <span className="px-2.5 py-0.5 rounded-full bg-[#141416]/90 backdrop-blur-sm border border-[#242428] text-[10px] font-medium text-[#A1A1AA]">
                          {formatDayDivider(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    {msg.type === 'schedule_proposal' && msg.scheduleData ? (
                      <div className={cn('group flex flex-col my-1.5 relative', isMe ? 'items-end' : 'items-start')}>
                        <div
                          className="max-w-full active:scale-[0.99] transition-transform"
                          onTouchStart={(e) => {
                            const t = e.touches[0];
                            if (t) startMessageLongPress(msg, t.clientX, t.clientY);
                          }}
                          onTouchMove={(e) => {
                            const t = e.touches[0];
                            if (t) handleMessageLongPressMove(t.clientX, t.clientY);
                          }}
                          onTouchEnd={cancelMessageLongPress}
                          onTouchCancel={cancelMessageLongPress}
                          onMouseDown={(e) => {
                            if (e.button === 0) startMessageLongPress(msg, e.clientX, e.clientY);
                          }}
                          onMouseMove={(e) => handleMessageLongPressMove(e.clientX, e.clientY)}
                          onMouseUp={cancelMessageLongPress}
                          onMouseLeave={cancelMessageLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            cancelMessageLongPress();
                            setMessageToDelete(msg);
                          }}
                        >
                          <ScheduleProposalCard
                            schedule={msg.scheduleData}
                            partnerId={selectedPartner.userId}
                            partnerName={selectedPartner.name}
                            onAccept={handleAcceptSchedule}
                            onDecline={handleDeclineSchedule}
                          />
                        </div>
                        <span className="text-[9.5px] text-[#71717A] px-1 mt-0.5 tabular-nums">
                          {formattedTime}
                        </span>
                      </div>
                    ) : (
                      <div className={cn('group flex flex-col relative', isMe ? 'items-end' : 'items-start')}>
                        <div
                          className="max-w-[84%] active:scale-[0.985] transition-transform"
                          onTouchStart={(e) => {
                            const t = e.touches[0];
                            if (t) startMessageLongPress(msg, t.clientX, t.clientY);
                          }}
                          onTouchMove={(e) => {
                            const t = e.touches[0];
                            if (t) handleMessageLongPressMove(t.clientX, t.clientY);
                          }}
                          onTouchEnd={cancelMessageLongPress}
                          onTouchCancel={cancelMessageLongPress}
                          onMouseDown={(e) => {
                            if (e.button === 0) startMessageLongPress(msg, e.clientX, e.clientY);
                          }}
                          onMouseMove={(e) => handleMessageLongPressMove(e.clientX, e.clientY)}
                          onMouseUp={cancelMessageLongPress}
                          onMouseLeave={cancelMessageLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            cancelMessageLongPress();
                            setMessageToDelete(msg);
                          }}
                        >
                          <div
                            className={cn(
                              'px-3 py-1.5 rounded-2xl text-[13.5px] leading-snug break-words shadow-sm flex items-end gap-2',
                              isMe
                                ? 'bg-white text-[#0A0A0A] rounded-br-[4px]'
                                : 'bg-[#16181C]/95 border border-[#26262A] text-white rounded-bl-[4px]'
                            )}
                          >
                            <span className="whitespace-pre-wrap">{msg.text}</span>
                            <span
                              className={cn(
                                'text-[9.5px] leading-none shrink-0 pb-0.5 tabular-nums',
                                isMe ? 'text-[#52525B]' : 'text-[#71717A]'
                              )}
                            >
                              {formattedTime}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </React.Fragment>
                );
              })
            )}

            <div ref={messagesEndRef} className="h-2 shrink-0" />
          </div>

          {/* Minimal WhatsApp-style Message Input Bar */}
          <div className="relative z-10 px-2.5 py-2 pb-[calc(0.5rem+var(--safe-bottom))] border-t border-[#1E1E22] bg-[#0A0A0A]/95 backdrop-blur-md shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="flex items-center gap-1.5"
            >
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(true)}
                data-haptic="light"
                className="w-9 h-9 rounded-full bg-[#141416] border border-[#242428] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                title="Schedule Run"
              >
                <Calendar size={15} strokeWidth={1.6} />
              </button>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Message..."
                className="flex-1 h-9 px-3.5 rounded-full bg-[#141416] border border-[#242428] text-white placeholder:text-[#71717A] text-[13.5px] focus:outline-none focus:border-[#52525B]"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || sending}
                data-haptic="medium"
                className="w-9 h-9 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <Send size={14} strokeWidth={1.8} />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Fix Schedule Modal */}
      {selectedPartner && (
        <FixScheduleModal
          isOpen={isScheduleModalOpen}
          onClose={() => setIsScheduleModalOpen(false)}
          partnerId={selectedPartner.userId}
          partnerName={selectedPartner.name}
          onSendSchedule={handleSendScheduleProposal}
        />
      )}

      {/* Delete Message Confirmation Modal */}
      {messageToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-sm rounded-[24px] bg-[#141414] border border-[#262626] p-5 space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center shrink-0">
                <Trash2 size={17} strokeWidth={1.6} />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-white">
                  Delete Message?
                </h3>
                <p className="text-[12px] text-[#71717A]">
                  Remove message from conversation
                </p>
              </div>
            </div>

            <p className="text-[13px] text-[#A1A1AA] bg-[#1C1C1E] border border-[#262626] p-3 rounded-xl line-clamp-3">
              &ldquo;{messageToDelete.text}&rdquo;
            </p>

            <div className="flex items-center space-x-2 pt-1">
              <button
                type="button"
                onClick={() => setMessageToDelete(null)}
                disabled={deletingMessage}
                data-haptic="light"
                className="flex-1 py-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#D4D4D8] hover:text-white font-medium text-[13px] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteMessage}
                disabled={deletingMessage}
                data-haptic="heavy"
                className="flex-1 py-2.5 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-semibold text-[13px] transition-colors flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                {deletingMessage ? (
                  <div className="w-4 h-4 border-2 border-[#0A0A0A] border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Trash2 size={14} strokeWidth={1.75} />
                    <span>Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Chat Confirmation Modal */}
      {showClearChatModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80">
          <div className="w-full max-w-sm rounded-[24px] bg-[#141414] border border-[#262626] p-5 space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center shrink-0">
                <Trash2 size={18} strokeWidth={1.6} />
              </div>
              <div>
                <h3 className="text-[16px] font-semibold text-white">
                  Clear Chat History?
                </h3>
                <p className="text-[12px] text-[#71717A]">
                  Permanent action
                </p>
              </div>
            </div>

            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
              This will permanently delete all messages and schedule proposals between you and <strong className="text-white font-semibold">{selectedPartner?.name}</strong>. This cannot be undone.
            </p>

            <div className="flex items-center space-x-2 pt-1">
              <button
                type="button"
                onClick={() => setShowClearChatModal(false)}
                disabled={clearingChat}
                data-haptic="light"
                className="flex-1 py-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#D4D4D8] hover:text-white font-medium text-[13px] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearChat}
                disabled={clearingChat}
                data-haptic="heavy"
                className="flex-1 py-2.5 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-semibold text-[13px] transition-colors flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
              >
                {clearingChat ? (
                  <div className="w-4 h-4 border-2 border-[#0A0A0A] border-t-transparent rounded-full animate-spin" />
                ) : (
                  <>
                    <Trash2 size={14} strokeWidth={1.75} />
                    <span>Clear All</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Feedback Toast */}
      <AppToast message={feedbackToast} position="top" />
    </div>
  );
}
export default CrewChat;
