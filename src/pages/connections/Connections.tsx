import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { RtPrimaryButton, RtOutlineButton } from '@/src/components/ui/Buttons';
import { RtInput } from '@/src/components/ui/Input';
import { db, auth } from '@/src/firebase/config';
import { cn } from '@/src/lib/utils';
import {
  collection,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Users,
  CheckCircle,
  Clock,
  Zap,
  Search,
  X,
  UserMinus,
  AlertTriangle,
  Bell,
  MessageSquare,
  UserPlus,
  UserCheck,
  Lock,
} from 'lucide-react';
import { isUserOnline, getPresenceStatus } from '@/src/hooks/useGlobalPresence';
import { CrewChatButton } from '@/src/components/ui/CrewChatButton';
import { AppToast } from '@/src/components/ui/AppToast';
import {
  isRealAuthenticatedUserDoc,
  isHiddenSampleOrBotUser,
  SAMPLE_USER_IDS,
} from '@/src/utils/userValidation';
import {
  followAthlete,
  cancelFollowRequest,
  unfollowAthlete,
  respondToFollowRequest,
  markFollowNotificationsRead,
  subscribeToFollowers,
  subscribeToFollowing,
  subscribeToOutgoingFollowRequests,
  subscribeToIncomingFollowRequests,
  subscribeToFollowNotifications,
  type FollowEdge,
  type FollowNotificationItem,
  type FollowRequestItem,
} from '@/src/services/followService';
import {
  computeMutualFollowerIds,
  filterUnconnectedDiscoverUsers,
  isMutualFollower,
  resolveFollowRelationState,
} from '@/src/utils/followLogic';
import {
  buildDuoLobbyConnectUpdate,
  getCanonicalDuoSessionId,
} from '@/src/utils/duoSessionSync';

interface CrewmateProfile {
  id: string;
  userId: string;
  name: string;
  photoUrl: string;
  followedAt: number;
  isOnline?: boolean;
  lastSeen?: number;
}

function formatRelativeTime(ts: number): string {
  if (!ts) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Helper to resolve genuine athlete display name (never defaults to generic "Runner")
export const resolveAthleteName = (u: any): string => {
  if (!u) return 'Athlete';
  const name = typeof u.name === 'string' ? u.name.trim() : '';
  const displayName = typeof u.displayName === 'string' ? u.displayName.trim() : '';
  const fullName = typeof u.fullName === 'string' ? u.fullName.trim() : '';
  const userName = typeof u.userName === 'string' ? u.userName.trim() : '';
  const username = typeof u.username === 'string' ? u.username.trim() : '';
  const fromName = typeof u.fromUserName === 'string' ? u.fromUserName.trim() : '';
  const targetName = typeof u.targetUserName === 'string' ? u.targetUserName.trim() : '';
  const email = typeof u.email === 'string' ? u.email.trim() : '';

  const candidates = [name, displayName, fullName, userName, username, fromName, targetName];

  for (const c of candidates) {
    if (c) {
      const lower = c.toLowerCase();
      if (lower !== 'runner' && lower !== 'athlete' && !lower.startsWith('guest') && lower !== 'user') {
        return c;
      }
    }
  }

  if (email && email.includes('@')) {
    const prefix = email.split('@')[0].trim();
    if (prefix) {
      return prefix.charAt(0).toUpperCase() + prefix.slice(1);
    }
  }

  for (const c of candidates) {
    if (c) return c;
  }

  return 'Athlete';
};

export const isGuestUser = (u: any): boolean => {
  if (!u) return true;
  const uid = u.id || u.userId || '';
  if (uid && !isRealAuthenticatedUserDoc(uid, u)) return true;
  if (!uid && !isRealAuthenticatedUserDoc('candidate', u)) return true;
  return false;
};

export function Connections() {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [tab, setTab] = useState<'search' | 'requests' | 'crewmates'>('search');

  const [searchQuery, setSearchQuery] = useState('');
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [followersList, setFollowersList] = useState<FollowEdge[]>([]);
  const [followingList, setFollowingList] = useState<FollowEdge[]>([]);
  const [outgoingFollowRequestIds, setOutgoingFollowRequestIds] = useState<Set<string>>(new Set());
  const [incomingFollowRequests, setIncomingFollowRequests] = useState<FollowRequestItem[]>([]);
  const [followNotifications, setFollowNotifications] = useState<FollowNotificationItem[]>([]);

  const [sentNudges, setSentNudges] = useState<Set<string>>(new Set());
  const [crewPresence, setCrewPresence] = useState<
    Record<string, { isOnline: boolean; lastSeen: number; name?: string; photoUrl?: string }>
  >({});

  const [followProcessingId, setFollowProcessingId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [unfollowTarget, setUnfollowTarget] = useState<CrewmateProfile | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubAuth();
  }, []);

  // Follow edges, requests, and activity notifications
  useEffect(() => {
    if (!currentUser) {
      setFollowersList([]);
      setFollowingList([]);
      setOutgoingFollowRequestIds(new Set());
      setIncomingFollowRequests([]);
      setFollowNotifications([]);
      return;
    }
    const uid = currentUser.uid;
    const unsubFollowers = subscribeToFollowers(uid, setFollowersList);
    const unsubFollowing = subscribeToFollowing(uid, setFollowingList);
    const unsubOutgoing = subscribeToOutgoingFollowRequests(uid, setOutgoingFollowRequestIds);
    const unsubIncoming = subscribeToIncomingFollowRequests(uid, setIncomingFollowRequests);
    const unsubNotifs = subscribeToFollowNotifications(uid, setFollowNotifications);
    return () => {
      unsubFollowers();
      unsubFollowing();
      unsubOutgoing();
      unsubIncoming();
      unsubNotifs();
    };
  }, [currentUser]);

  // Discoverable athletes across Firestore
  useEffect(() => {
    if (!currentUser) {
      setAllUsers([]);
      return;
    }

    setLoadingUsers(true);
    const unsub = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list: any[] = [];
        snap.forEach((d) => {
          const data = d.data();
          if (isHiddenSampleOrBotUser(d.id, data)) return;
          list.push({
            id: d.id,
            ...data,
            name: resolveAthleteName({ id: d.id, ...data }),
          });
        });
        setAllUsers(list);
        setLoadingUsers(false);
      },
      (err) => {
        console.error('Error listening to discoverable users:', err);
        setLoadingUsers(false);
      }
    );

    return () => unsub();
  }, [currentUser]);

  // Mark follow notifications as read when viewing Requests / Activity tab
  useEffect(() => {
    if (!currentUser?.uid || tab !== 'requests') return;
    const unreadIds = followNotifications.filter((n) => !n.read).map((n) => n.id);
    if (unreadIds.length > 0) {
      markFollowNotificationsRead(currentUser.uid, unreadIds).catch(() => {});
    }
  }, [currentUser?.uid, tab, followNotifications]);

  const followerIds = useMemo(
    () => new Set(followersList.map((e) => e.userId)),
    [followersList]
  );

  const followingIds = useMemo(
    () => new Set(followingList.map((e) => e.userId)),
    [followingList]
  );

  const mutualIds = useMemo(
    () => computeMutualFollowerIds(followerIds, followingIds, currentUser?.uid || ''),
    [followerIds, followingIds, currentUser?.uid]
  );

  const mutualIdsKey = useMemo(() => [...mutualIds].sort().join(','), [mutualIds]);

  // Real-time presence listener for mutual followers eligible for Duo Run
  useEffect(() => {
    if (!currentUser || !mutualIdsKey) return;
    const ids = mutualIdsKey.split(',').filter(Boolean);
    const unsubs = ids.map((cid) => {
      if (SAMPLE_USER_IDS.has(cid)) return () => {};
      return onSnapshot(
        doc(db, 'users', cid),
        (docSnap) => {
          if (docSnap.exists()) {
            const dt = docSnap.data();
            setCrewPresence((prev) => ({
              ...prev,
              [cid]: {
                isOnline: Boolean(dt.isOnline),
                lastSeen: typeof dt.lastSeen === 'number' ? dt.lastSeen : 0,
                name: resolveAthleteName(dt),
                photoUrl: dt.photoUrl || '',
              },
            }));
          }
        },
        (err) => {
          console.warn('Mutual runner presence listener notice:', err);
        }
      );
    });
    return () => unsubs.forEach((u) => u());
  }, [currentUser, mutualIdsKey]);

  const userById = useMemo(() => {
    const map = new Map<string, any>();
    allUsers.forEach((u) => map.set(u.id, u));
    return map;
  }, [allUsers]);

  const mutualCrewmates = useMemo<CrewmateProfile[]>(() => {
    const followerEdgeMap = new Map(followersList.map((e) => [e.userId, e]));
    const followingEdgeMap = new Map(followingList.map((e) => [e.userId, e]));

    return mutualIds
      .filter((cid) => !SAMPLE_USER_IDS.has(cid))
      .map((cid) => {
        const uDoc = userById.get(cid);
        const live = crewPresence[cid];
        const edge = followingEdgeMap.get(cid) || followerEdgeMap.get(cid);
        return {
          id: cid,
          userId: cid,
          name: live?.name || (uDoc ? resolveAthleteName(uDoc) : '') || edge?.name || 'Athlete',
          photoUrl: live?.photoUrl || uDoc?.photoUrl || edge?.photoUrl || '',
          followedAt: edge?.followedAt || 0,
          isOnline: live?.isOnline ?? Boolean(uDoc?.isOnline),
          lastSeen: live?.lastSeen ?? (typeof uDoc?.lastSeen === 'number' ? uDoc.lastSeen : 0),
        };
      })
      .sort((a, b) => {
        const aOnline = getPresenceStatus({ isOnline: a.isOnline, lastSeen: a.lastSeen }).isOnline;
        const bOnline = getPresenceStatus({ isOnline: b.isOnline, lastSeen: b.lastSeen }).isOnline;
        if (aOnline !== bOnline) return aOnline ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [mutualIds, userById, crewPresence, followersList, followingList]);

  const discoverableAthletes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const unconnected = filterUnconnectedDiscoverUsers(
      allUsers.filter((u) => !isHiddenSampleOrBotUser(u.id, u)),
      currentUser?.uid || '',
      followingIds
    );

    const filtered = unconnected.filter((u) => {
      if (!q) return true;
      const resolved = resolveAthleteName(u).toLowerCase();
      const email = (u.email || '').toLowerCase();
      const country = (u.country || '').toLowerCase();
      const level = (u.runningLevel || '').toLowerCase();
      return (
        resolved.includes(q) ||
        email.includes(q) ||
        country.includes(q) ||
        level.includes(q)
      );
    });

    const getPriority = (u: any): number => {
      const followsMe = followerIds.has(u.id);
      const isPendingRequest = outgoingFollowRequestIds.has(u.id);
      const online = isUserOnline(u);
      if (followsMe) return 0;
      if (online && !isPendingRequest) return 1;
      if (!isPendingRequest) return 2;
      return 3;
    };

    return filtered.sort((a, b) => {
      const pa = getPriority(a);
      const pb = getPriority(b);
      if (pa !== pb) return pa - pb;
      return resolveAthleteName(a).localeCompare(resolveAthleteName(b));
    });
  }, [allUsers, followerIds, followingIds, outgoingFollowRequestIds, searchQuery, currentUser]);

  const unreadNotifCount = useMemo(
    () => followNotifications.filter((n) => !n.read).length,
    [followNotifications]
  );

  const handleToggleFollowAthlete = async (target: {
    id: string;
    name?: string;
    photoUrl?: string;
    isPrivateAccount?: boolean;
  }) => {
    if (!currentUser || !target?.id || target.id === currentUser.uid || followProcessingId) {
      return;
    }
    const targetId = target.id;
    const athleteName = resolveAthleteName(target);
    const rel = resolveFollowRelationState({
      viewerUid: currentUser.uid,
      targetUid: targetId,
      followingIds,
      outgoingRequestedIds: outgoingFollowRequestIds,
    });

    setFollowProcessingId(targetId);
    try {
      if (rel === 'following') {
        await unfollowAthlete(targetId);
        showToast(`Unfollowed ${athleteName}.`);
      } else if (rel === 'requested') {
        await cancelFollowRequest(targetId);
        showToast('Follow request cancelled.');
      } else {
        const result = await followAthlete(
          {
            uid: targetId,
            name: athleteName,
            photoUrl: target.photoUrl || '',
            isPrivateAccount: Boolean(target.isPrivateAccount),
          },
          {
            uid: currentUser.uid,
            name: resolveAthleteName(currentUser),
            photoUrl: currentUser.photoURL || '',
          }
        );
        showToast(
          result === 'requested'
            ? `Follow request sent to ${athleteName}.`
            : `Now following ${athleteName}.`
        );
      }
    } catch (e: any) {
      console.error('Failed to update follow status:', e);
      showToast(e?.message || 'Could not update follow status right now.');
    } finally {
      setFollowProcessingId(null);
    }
  };

  const handleRespondFollowRequest = async (req: FollowRequestItem, action: 'accept' | 'decline') => {
    if (!currentUser || followProcessingId) return;
    const reqKey = req.requestId || req.id;
    setFollowProcessingId(reqKey);
    try {
      await respondToFollowRequest(req, action, {
        uid: currentUser.uid,
        name: resolveAthleteName(currentUser),
        photoUrl: currentUser.photoURL || '',
      });
      showToast(
        action === 'accept'
          ? `${req.fromUserName} is now following you.`
          : 'Follow request declined.'
      );
    } catch (e: any) {
      console.error('Failed to respond to follow request:', e);
      showToast(e?.message || 'Could not update follow request right now.');
    } finally {
      setFollowProcessingId(null);
    }
  };

  const handleSendComeOnline = async (targetId: string, targetName: string) => {
    if (!currentUser) return;
    try {
      const reqId = `online_${currentUser.uid}_${targetId}_${Date.now()}`;
      await setDoc(doc(db, 'requests', reqId), {
        id: reqId,
        requestId: reqId,
        type: 'come_online_request',
        fromUserId: currentUser.uid,
        fromUserName: resolveAthleteName(currentUser),
        fromUserPhotoUrl: currentUser.photoURL || '',
        toUserId: targetId,
        toUserName: targetName,
        status: 'pending',
        message: `${resolveAthleteName(currentUser)} buzzed you for a Duo Run! Open AmazeTrack to start.`,
        createdAt: Date.now(),
      });
      setSentNudges((prev) => new Set(prev).add(targetId));
      showToast(`Buzzed ${targetName.split(' ')[0]} to come online!`);
    } catch (e) {
      console.error('Failed to send online request:', e);
      showToast('Could not send buzz right now.');
    }
  };

  const handleStartDuoWithPartner = async (partnerId: string, partnerName: string) => {
    if (!currentUser) return;
    try {
      const myUid = currentUser.uid;
      const myDoc = await getDoc(doc(db, 'users', myUid)).catch(() => null);
      const myData = myDoc?.data();
      const myName = resolveAthleteName(myData || currentUser);
      const myPhoto = myData?.photoUrl || currentUser.photoURL || '';
      const duoRunId = getCanonicalDuoSessionId(myUid, partnerId);
      const now = Date.now();
      const sessionRef = doc(db, 'duoSessions', duoRunId);

      const lobbyPayload = await runTransaction(db, async (tx) => {
        const snap = await tx.get(sessionRef);
        const nextPayload = buildDuoLobbyConnectUpdate({
          myUid,
          partnerUid: partnerId,
          duoRunId,
          existing: snap.exists() ? (snap.data() as Record<string, any>) : null,
          hostUserId: myUid,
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
      });

      const reqId = `run_invite_${myUid}_${partnerId}_${now}`;
      await Promise.all([
        setDoc(doc(db, 'runs', duoRunId), lobbyPayload, { merge: true }).catch(() => {}),
        setDoc(
          doc(db, 'duoSessions', duoRunId, 'participants', myUid),
          {
            uid: myUid,
            name: myName,
            photoUrl: myPhoto,
            status: 'ready',
            isAppOpen: true,
            readyToStart: false,
            clientUpdatedAt: now,
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(() => {}),
        setDoc(doc(db, 'requests', reqId), {
          id: reqId,
          requestId: reqId,
          type: 'duo_run_invite',
          fromUserId: myUid,
          fromUserName: myName,
          fromUserPhotoUrl: myPhoto,
          toUserId: partnerId,
          toUserName: partnerName,
          status: 'pending',
          message: `${myName} is inviting you to a live Duo Run!`,
          createdAt: now,
        }).catch(() => {}),
      ]);
    } catch (e) {
      console.warn('Could not initialize duo run session:', e);
    }
    navigate(`/run?mode=duo&partnerId=${partnerId}`);
  };

  const handleConfirmUnfollow = async () => {
    if (!currentUser || !unfollowTarget || followProcessingId) return;
    setFollowProcessingId(unfollowTarget.userId);
    try {
      await unfollowAthlete(unfollowTarget.userId);
      showToast(`Unfollowed ${unfollowTarget.name}.`);
      setUnfollowTarget(null);
    } catch (e) {
      console.error('Error unfollowing runner:', e);
      showToast('Failed to unfollow runner.');
    } finally {
      setFollowProcessingId(null);
    }
  };

  return (
    <div className="flex flex-col w-full bg-[#0A0A0A] text-white relative">
      <TopAppBar title="Connections" showBack rightElement={<CrewChatButton />} />

      <AppToast message={toastMsg} position="top" onDismiss={() => setToastMsg(null)} />

      {/* Segmented Tabs: Discover | Requests | My Crew */}
      <div className="sticky top-[var(--app-topbar-h)] z-20 px-4 py-2 bg-[#0A0A0A]/95 backdrop-blur-md border-b border-[#1E1E22]">
        <div className="max-w-2xl mx-auto grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#141414] border border-[#222224]">
          {(['search', 'requests', 'crewmates'] as const).map((t) => {
            const count =
              t === 'requests'
                ? incomingFollowRequests.length + unreadNotifCount
                : t === 'crewmates'
                  ? mutualCrewmates.length
                  : 0;
            const label = t === 'search' ? 'Discover' : t === 'requests' ? 'Requests' : 'My Crew';
            return (
              <button
                key={t}
                type="button"
                data-haptic="selection"
                onClick={() => setTab(t)}
                className={cn(
                  'min-w-0 h-8 px-2 rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5',
                  tab === t
                    ? 'bg-white text-[#0A0A0A] font-semibold'
                    : 'text-[#A1A1AA] hover:text-white'
                )}
              >
                <span className="truncate">{label}</span>
                {count > 0 && (
                  <span
                    className={cn(
                      'text-[10.5px] tabular-nums font-semibold',
                      tab === t ? 'text-[#0A0A0A]/75' : 'text-[#71717A]'
                    )}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="px-4 py-4 pb-10 max-w-2xl w-full mx-auto">
        {tab === 'search' && (
          <div className="space-y-3">
            <div className="relative w-full">
              <RtInput
                placeholder="Search athletes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-9 text-[13px] h-10 rounded-xl"
              />
              <Search
                size={14}
                strokeWidth={1.6}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-[#71717A] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X size={13} strokeWidth={1.7} />
                </button>
              )}
            </div>

            {!loadingUsers && (
              <div className="flex items-center justify-between px-1 text-[11.5px] text-[#71717A]">
                <span>Athletes</span>
                <span className="tabular-nums">{discoverableAthletes.length}</span>
              </div>
            )}

            {loadingUsers ? (
              <div className="text-center py-12 flex flex-col items-center justify-center space-y-2">
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span className="text-[12.5px] text-[#71717A]">Loading...</span>
              </div>
            ) : discoverableAthletes.length === 0 ? (
              <div className="text-center py-12 px-4 rounded-2xl bg-[#141414] border border-[#222224]">
                <Users size={24} strokeWidth={1.5} className="mx-auto mb-2 text-[#71717A]" />
                <p className="text-[14px] font-semibold text-white">
                  {searchQuery
                    ? `No new athletes matching "${searchQuery}"`
                    : followingIds.size > 0
                      ? 'No new runners to discover'
                      : 'No runners found'}
                </p>
                <p className="text-[12px] text-[#71717A] mt-1">
                  {searchQuery
                    ? 'Try another search term — connected athletes live in Following & My Crew.'
                    : followingIds.size > 0
                      ? 'Athletes you already follow are hidden from Discover and available in Following & My Crew.'
                      : 'Check back soon for new runners.'}
                </p>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#141414] border border-[#222224] divide-y divide-[#1E1E22] overflow-hidden">
                {discoverableAthletes.map((u) => {
                  const isMe = Boolean(currentUser && u.id === currentUser.uid);
                  const mutual = isMutualFollower(u.id, followerIds, followingIds, currentUser?.uid || '');
                  const followsMe = !isMe && followerIds.has(u.id) && !followingIds.has(u.id);
                  const followState = resolveFollowRelationState({
                    viewerUid: currentUser?.uid || '',
                    targetUid: u.id,
                    followingIds,
                    outgoingRequestedIds: outgoingFollowRequestIds,
                  });
                  const isFollowBusy = followProcessingId === u.id;
                  const athleteName = resolveAthleteName(u);
                  const online = isMe || isUserOnline(u);

                  return (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="relative shrink-0">
                          <RtAvatar src={u.photoUrl} alt={athleteName} size={36} />
                          {online && (
                            <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-white border border-[#141414]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[13.5px] font-medium truncate text-white">
                              {athleteName}
                            </span>
                            {!isMe && u.isPrivateAccount === true && (
                              <Lock
                                size={11}
                                strokeWidth={1.7}
                                className="text-[#71717A] shrink-0"
                                aria-label="Private account"
                              />
                            )}
                            {isMe && (
                              <span className="text-[11px] text-[#71717A] shrink-0">· You</span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#71717A] truncate">
                            {isMe
                              ? 'Your profile'
                              : mutual
                                ? online
                                  ? 'Mutual · Online for Duo'
                                  : 'Mutual follower'
                                : followsMe
                                  ? 'Follows you'
                                  : online
                                    ? 'Online'
                                    : u.isPrivateAccount === true
                                      ? 'Private account'
                                      : u.runningLevel
                                        ? `${u.runningLevel.charAt(0).toUpperCase() + u.runningLevel.slice(1)}`
                                        : 'Athlete'}
                          </p>
                        </div>
                      </div>

                      {!isMe && (
                        <div className="shrink-0 flex items-center gap-1.5">
                          <button
                            type="button"
                            data-haptic="selection"
                            onClick={() => handleToggleFollowAthlete(u)}
                            disabled={isFollowBusy}
                            aria-label={
                              followState === 'following'
                                ? `Unfollow ${athleteName}`
                                : followState === 'requested'
                                  ? `Cancel follow request to ${athleteName}`
                                  : followsMe
                                    ? `Follow back ${athleteName}`
                                    : `Follow ${athleteName}`
                            }
                            className={cn(
                              'h-8 px-3 rounded-lg inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50',
                              followState === 'following'
                                ? 'bg-[#1C1C1E] border border-[#262626] text-[#D4D4D8] hover:text-white'
                                : followState === 'requested'
                                  ? 'bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white'
                                  : 'bg-[#2554C6] hover:bg-[#1D4ED8] text-white font-semibold'
                            )}
                          >
                            {followState === 'following' ? (
                              <>
                                <UserCheck size={12} strokeWidth={1.8} />
                                <span>Following</span>
                              </>
                            ) : followState === 'requested' ? (
                              <>
                                <Clock size={11} strokeWidth={1.7} />
                                <span>Requested</span>
                              </>
                            ) : (
                              <>
                                <UserPlus size={12} strokeWidth={1.8} />
                                <span>{followsMe ? 'Follow back' : 'Follow'}</span>
                              </>
                            )}
                          </button>

                          {mutual && (
                            <button
                              type="button"
                              data-haptic="light"
                              onClick={() => navigate(`/chat?partnerId=${u.id}`)}
                              title={`Chat with ${athleteName}`}
                              aria-label={`Chat with ${athleteName}`}
                              className="h-8 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#D4D4D8] hover:text-white inline-flex items-center gap-1 text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <MessageSquare size={12} strokeWidth={1.6} />
                              <span>Chat</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'requests' && (
          <div className="space-y-4">
            {incomingFollowRequests.length === 0 && followNotifications.length === 0 ? (
              <div className="text-center py-12 px-4 rounded-2xl bg-[#141414] border border-[#222224]">
                <CheckCircle size={24} strokeWidth={1.5} className="mx-auto mb-2 text-[#71717A]" />
                <p className="text-[14px] font-semibold text-white">No follow activity yet</p>
                <p className="text-[12px] text-[#71717A] mt-1">
                  Follow requests and new followers will appear here.
                </p>
                <button
                  type="button"
                  onClick={() => setTab('search')}
                  className="mt-4 h-8 px-4 rounded-lg bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[12px] font-medium text-white cursor-pointer transition-colors"
                >
                  Discover Runners
                </button>
              </div>
            ) : (
              <>
                {incomingFollowRequests.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-[11.5px] text-[#71717A]">
                      <span>Follow requests</span>
                      <span className="tabular-nums">{incomingFollowRequests.length}</span>
                    </div>

                    <div className="rounded-2xl bg-[#141414] border border-[#222224] divide-y divide-[#1E1E22] overflow-hidden">
                      {incomingFollowRequests.map((req) => {
                        const reqKey = req.requestId || req.id;
                        const isBusy = followProcessingId === reqKey;
                        return (
                          <div
                            key={reqKey}
                            className="flex items-center justify-between gap-3 px-3.5 py-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <RtAvatar
                                src={req.fromUserPhotoUrl}
                                alt={req.fromUserName}
                                size={36}
                                className="shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-[13.5px] font-medium truncate text-white">
                                  {req.fromUserName}
                                </div>
                                <div className="text-[11px] text-[#71717A] truncate">
                                  Requested to follow you · {formatRelativeTime(req.createdAt)}
                                </div>
                              </div>
                            </div>

                            <div className="shrink-0 flex items-center gap-1.5">
                              <button
                                type="button"
                                data-haptic="light"
                                onClick={() => handleRespondFollowRequest(req, 'decline')}
                                disabled={isBusy}
                                className="h-8 px-2.5 text-[11.5px] font-medium bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#D4D4D8] hover:text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                Decline
                              </button>
                              <button
                                type="button"
                                data-haptic="medium"
                                onClick={() => handleRespondFollowRequest(req, 'accept')}
                                disabled={isBusy}
                                className="h-8 px-3 text-[11.5px] font-semibold bg-[#2554C6] hover:bg-[#1D4ED8] text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                              >
                                {isBusy ? '...' : 'Confirm'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {followNotifications.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1 text-[11.5px] text-[#71717A]">
                      <span>Follower activity</span>
                      <span className="tabular-nums">{followNotifications.length}</span>
                    </div>

                    <div className="rounded-2xl bg-[#141414] border border-[#222224] divide-y divide-[#1E1E22] overflow-hidden">
                      {followNotifications.map((item) => {
                        const rel = resolveFollowRelationState({
                          viewerUid: currentUser?.uid || '',
                          targetUid: item.actorId,
                          followingIds,
                          outgoingRequestedIds: outgoingFollowRequestIds,
                        });
                        const isBusy = followProcessingId === item.actorId;
                        const targetUserDoc = userById.get(item.actorId);
                        return (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <RtAvatar
                                src={item.actorPhotoUrl}
                                alt={item.actorName}
                                size={36}
                                className="shrink-0"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-[13px] text-white leading-snug">
                                  <span className="font-semibold">{item.actorName}</span>{' '}
                                  <span className="text-[#A1A1AA]">
                                    {item.type === 'follow_accepted'
                                      ? 'accepted your follow request'
                                      : 'started following you'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-[#71717A] mt-0.5">
                                  {formatRelativeTime(item.createdAt)}
                                </div>
                              </div>
                            </div>

                            {item.type === 'started_following' && (
                              <button
                                type="button"
                                data-haptic="selection"
                                disabled={isBusy}
                                onClick={() =>
                                  handleToggleFollowAthlete({
                                    id: item.actorId,
                                    name: item.actorName,
                                    photoUrl: item.actorPhotoUrl,
                                    isPrivateAccount: Boolean(targetUserDoc?.isPrivateAccount),
                                  })
                                }
                                className={cn(
                                  'h-8 px-3 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50',
                                  rel === 'following'
                                    ? 'bg-[#1C1C1E] border border-[#262626] text-[#D4D4D8]'
                                    : rel === 'requested'
                                      ? 'bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA]'
                                      : 'bg-[#2554C6] hover:bg-[#1D4ED8] text-white'
                                )}
                              >
                                {rel === 'following' ? (
                                  <>
                                    <UserCheck size={12} />
                                    <span>Following</span>
                                  </>
                                ) : rel === 'requested' ? (
                                  <>
                                    <Clock size={11} />
                                    <span>Requested</span>
                                  </>
                                ) : (
                                  <>
                                    <UserPlus size={12} />
                                    <span>Follow back</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'crewmates' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1 text-[11.5px] text-[#71717A]">
              <span>Mutual followers (Duo Run & Buzz)</span>
              <span className="tabular-nums">{mutualCrewmates.length}</span>
            </div>

            {mutualCrewmates.length === 0 ? (
              <div className="text-center py-12 px-4 rounded-2xl bg-[#141414] border border-[#222224]">
                <Users size={24} strokeWidth={1.5} className="mx-auto mb-2 text-[#71717A]" />
                <p className="text-[14px] font-semibold text-white">No mutual followers yet</p>
                <p className="text-[12px] text-[#71717A] mt-1 mb-4 max-w-xs mx-auto">
                  Follow runners and have them follow you back to unlock live Duo Runs, Buzz alerts, and Chat.
                </p>
                <RtPrimaryButton
                  onClick={() => setTab('search')}
                  className="text-[12px] h-9 px-4 mx-auto"
                >
                  Discover Runners
                </RtPrimaryButton>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#141414] border border-[#222224] divide-y divide-[#1E1E22] overflow-hidden">
                {mutualCrewmates.map((c) => {
                  const partnerId = c.userId || c.id;
                  const presence = crewPresence[partnerId];
                  const presenceStatus = getPresenceStatus({
                    isOnline: presence?.isOnline ?? c.isOnline,
                    lastSeen: presence?.lastSeen ?? c.lastSeen,
                  });
                  const isOnline = presenceStatus.isOnline;
                  const hasSentNudge = sentNudges.has(partnerId);

                  return (
                    <div key={partnerId} className="px-3.5 py-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="relative shrink-0">
                            <RtAvatar src={c.photoUrl} alt={c.name} size={36} />
                            {isOnline && (
                              <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-white border border-[#141414]" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-medium truncate text-white leading-tight">
                              {c.name}
                            </p>
                            <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                              {isOnline ? 'Online' : presenceStatus.statusText}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            data-haptic="light"
                            onClick={() => navigate(`/chat?partnerId=${partnerId}`)}
                            className="h-8 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-white text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Chat & Schedule"
                          >
                            <MessageSquare size={12} strokeWidth={1.6} className="text-[#A1A1AA]" />
                            <span>Chat</span>
                          </button>

                          {isOnline ? (
                            <button
                              type="button"
                              data-haptic="medium"
                              onClick={() => handleStartDuoWithPartner(partnerId, c.name)}
                              className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                              title="Start Duo Run"
                            >
                              <Zap size={12} strokeWidth={1.8} />
                              <span>Duo</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              data-haptic="light"
                              onClick={() => handleSendComeOnline(partnerId, c.name)}
                              className={cn(
                                'h-8 px-2.5 rounded-lg text-[11.5px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer',
                                hasSentNudge
                                  ? 'bg-white text-[#0A0A0A] font-semibold'
                                  : 'bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#D4D4D8] hover:text-white'
                              )}
                              title="Buzz runner to come online"
                            >
                              <Bell size={11.5} strokeWidth={1.6} />
                              <span>{hasSentNudge ? 'Buzzed' : 'Buzz'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            data-haptic="warning"
                            onClick={() => setUnfollowTarget(c)}
                            title="Unfollow"
                            aria-label={`Unfollow ${c.name}`}
                            className="w-8 h-8 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#71717A] hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                          >
                            <UserMinus size={12.5} strokeWidth={1.6} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {unfollowTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 max-w-sm w-full text-white">
            <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={20} strokeWidth={1.6} />
            </div>

            <h3 className="text-[17px] font-semibold text-center tracking-tight text-white">
              Unfollow {unfollowTarget.name}?
            </h3>
            <p className="text-[13px] text-[#A1A1AA] text-center mt-2 leading-relaxed">
              Unfollowing removes them from your Duo Run crew until you follow each other again.
            </p>

            <div className="flex space-x-2.5 mt-6">
              <RtOutlineButton
                variant="on-dark"
                onClick={() => setUnfollowTarget(null)}
                className="flex-1 text-[13px] h-10"
              >
                Cancel
              </RtOutlineButton>
              <button
                type="button"
                data-haptic="warning"
                onClick={handleConfirmUnfollow}
                disabled={Boolean(followProcessingId)}
                className="flex-1 h-10 px-4 rounded-xl bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-semibold text-[13px] transition-colors cursor-pointer"
              >
                {followProcessingId ? 'Unfollowing...' : 'Unfollow'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
