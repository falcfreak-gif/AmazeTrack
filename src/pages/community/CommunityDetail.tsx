import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { AppToast } from '@/src/components/ui/AppToast';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { db, auth } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import {
  doc,
  collection,
  query,
  where,
  orderBy,
  onSnapshot,
  addDoc,
  setDoc,
  deleteDoc,
  getDocs,
  getDoc,
  runTransaction,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  Send,
  Trash2,
  LogOut,
  Users,
  Calendar,
  MessageSquare,
  Crown,
  Shield,
  Clock,
  Check,
  X,
  UserPlus,
  Lock,
  Plus,
  Palette,
  Globe,
  Mail,
  Settings,
  ArrowRightLeft,
  UserMinus,
  MapPin,
  Share2,
  Tag,
  ChevronRight,
  CheckCircle2,
  Activity,
  BarChart3,
  AlertTriangle,
  Loader2,
  ImagePlus,
  ArrowLeft,
  Pencil,
  Info,
  Footprints,
  Dumbbell,
  Flame,
  Zap,
  Image as ImageIcon,
} from 'lucide-react';
import { DEFAULT_EMBER_COVER_URL, type RunningEvent } from '@/src/types/event';
import { EmberCoverThumb } from '@/src/components/community/EmberCoverThumb';
import { EditCoverThemeModal } from '@/src/components/community/EditCoverThemeModal';
import { EventCard } from '@/src/components/community/EventCard';
import { CreateEventModal } from '@/src/components/community/CreateEventModal';
import { EventDetailModal } from '@/src/components/community/EventDetailModal';
import { RunShareCardModal } from '@/src/components/run/RunShareCardModal';
import { formatPaceSafe } from '@/src/utils/runTelemetry';
import {
  CLUB_PRIVACY_META,
  type ClubInvite,
  type ClubItem,
  type ClubJoinRequest,
  type ClubMember,
  type ClubRole,
  type ClubSportId,
  formatTimezoneShort,
  getClubSportMeta,
  getClubWeekWindow,
} from '@/src/types/club';
import {
  acceptClubInvite,
  approveClubJoinRequest,
  cancelJoinRequest,
  declineClubInvite,
  deleteClubCompletely,
  ensureMembershipIndex,
  joinPublicClub,
  leaveClub,
  normalizeClubDoc,
  rejectClubJoinRequest,
  removeClubMember,
  requestToJoinPrivateClub,
  revokeClubInvite,
  setClubMemberRole,
  shareClub,
  transferClubOwnership,
} from '@/src/services/clubService';
import {
  removeUserActivitiesFromClub,
  syncUserActivitiesToClub,
} from '@/src/services/clubActivityService';
import { ClubActivitiesSection } from '@/src/components/club/ClubActivitiesSection';
import { ClubStatsSection } from '@/src/components/club/ClubStatsSection';
import { ClubInviteModal } from '@/src/components/club/ClubInviteModal';
import { ClubEditModal } from '@/src/components/club/ClubEditModal';
import { ClubOverviewModal } from '@/src/components/club/ClubOverviewModal';
import { ClubSettingsModal } from '@/src/components/club/ClubSettingsModal';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';
import { cn } from '@/src/lib/utils';

function renderClubSportIcon(id: ClubSportId, size = 16) {
  return renderMapActivityIcon(id, size);
}

type ClubTabId = 'overview' | 'events' | 'activities' | 'stats';

function normalizeTabParam(value: string | null): ClubTabId {
  if (value === 'overview' || value === 'events' || value === 'activities' || value === 'stats') {
    return value;
  }
  return 'overview';
}

export function CommunityDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);

  // Core Club State
  const [club, setClub] = useState<ClubItem | null>(null);
  const [clubDeleted, setClubDeleted] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [checkingMembership, setCheckingMembership] = useState(true);

  // 4 Primary Club Tabs: Overview, Events, Activities, Stats
  const [tab, setTab] = useState<ClubTabId>(() => normalizeTabParam(searchParams.get('tab')));
  const [statsRefresh, setStatsRefresh] = useState(0);

  // Membership & RBAC State
  const [memberRole, setMemberRole] = useState<ClubRole | null>(null);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [pendingRequests, setPendingRequests] = useState<ClubJoinRequest[]>([]);
  const [pendingInvites, setPendingInvites] = useState<ClubInvite[]>([]);
  const [userPendingRequest, setUserPendingRequest] = useState<boolean>(false);
  const [userPendingInvite, setUserPendingInvite] = useState<ClubInvite | null>(null);
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [processingRequestUid, setProcessingRequestUid] = useState<string | null>(null);
  const [revokingInviteUid, setRevokingInviteUid] = useState<string | null>(null);
  const [memberActionUid, setMemberActionUid] = useState<string | null>(null);

  // Club Events State (reuses existing top-level /events collection)
  const [clubEvents, setClubEvents] = useState<RunningEvent[]>([]);
  const [loadingClubEvents, setLoadingClubEvents] = useState(true);
  const [eventFilter, setEventFilter] = useState<'upcoming' | 'past'>('upcoming');
  const [applyingEventId, setApplyingEventId] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<RunningEvent | null>(null);
  const [showEventDetail, setShowEventDetail] = useState(false);
  const [showCreateEventModal, setShowCreateEventModal] = useState(false);

  // Secondary Member-Only Club Chat Modal State (preserves existing chat cleanly)
  const [showChatDrawer, setShowChatDrawer] = useState(false);
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [showRunMapModal, setShowRunMapModal] = useState(false);
  const [lightboxPost, setLightboxPost] = useState<{ imageUrl: string; title: string; subtitle?: string } | null>(null);
  const [messageToDelete, setMessageToDelete] = useState<any | null>(null);
  const [deletingMessage, setDeletingMessage] = useState(false);
  const [showClearChatModal, setShowClearChatModal] = useState(false);
  const [clearingChat, setClearingChat] = useState(false);

  // Management & Member Modals
  const [showOverviewModal, setShowOverviewModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [showRequestsModal, setShowRequestsModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showEditClubModal, setShowEditClubModal] = useState(false);
  const [showEditCoverModal, setShowEditCoverModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferTargetUid, setTransferTargetUid] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<ClubMember | null>(null);
  const [feedbackToast, setFeedbackToast] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const syncedOwnerKeyRef = useRef<string | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const isOwner = Boolean(
    currentUser && (memberRole === 'owner' || (club && club.ownerId === currentUser.uid))
  );
  const isAdmin = !isOwner && memberRole === 'admin';
  const isMember = isOwner || memberRole === 'admin' || memberRole === 'member';
  const canManage = isOwner || isAdmin;

  // Public clubs allow non-members to view Overview, Events, Activities, and Stats.
  // Private / Invite-only clubs strictly block non-members from members, activities, events, stats, and chat.
  const canViewClubContent = Boolean(club && (club.privacy === 'public' || isMember));

  const showToast = (msg: string) => {
    setFeedbackToast(msg);
    setTimeout(() => {
      setFeedbackToast((c) => (c === msg ? null : c));
    }, 3000);
  };

  const handleReportClub = () => {
    showToast('Report submitted for review by AmazeTrack moderation');
  };

  // Guard active tab when owner toggles off activity feed or weekly stats
  useEffect(() => {
    if (!club) return;
    if (tab === 'activities' && club.showActivityFeed === false) {
      setTab('overview');
      setSearchParams({ tab: 'overview' }, { replace: true });
    } else if (tab === 'stats' && club.showLeaderboardStats === false) {
      setTab('overview');
      setSearchParams({ tab: 'overview' }, { replace: true });
    }
  }, [club, tab, setSearchParams]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => setCurrentUser(user));
    return unsub;
  }, []);

  // Subscribe to Club document
  useEffect(() => {
    if (!id || !currentUser) return;
    setLoading(true);
    setAccessDenied(false);
    setClubDeleted(false);

    const clubRef = doc(db, 'communities', id);
    const unsub = onSnapshot(
      clubRef,
      (snap) => {
        if (!snap.exists()) {
          setClub(null);
          setClubDeleted(true);
          setLoading(false);
          setCheckingMembership(false);
          return;
        }
        const normalized = normalizeClubDoc(snap.id, snap.data());
        setClub(normalized);
        setLoading(false);

        if (normalized.ownerId === currentUser.uid) {
          setMemberRole('owner');
          setCheckingMembership(false);

          const syncKey = `${id}:${currentUser.uid}`;
          if (syncedOwnerKeyRef.current !== syncKey) {
            syncedOwnerKeyRef.current = syncKey;
            setDoc(
              doc(db, 'communities', id, 'members', currentUser.uid),
              {
                userId: currentUser.uid,
                userName: currentUser.displayName || 'Owner',
                userPhotoUrl: currentUser.photoURL || '',
                role: 'owner',
                joinedAt: normalized.createdAt || Date.now(),
              },
              { merge: true }
            ).catch(() => {});
            ensureMembershipIndex(currentUser.uid, normalized, 'owner');
          }
        }
      },
      (err: any) => {
        if (err?.code === 'permission-denied') {
          setAccessDenied(true);
        } else {
          handleFirestoreError(err, OperationType.GET, `communities/${id}`);
        }
        setLoading(false);
        setCheckingMembership(false);
      }
    );

    return unsub;
  }, [id, currentUser]);

  // Subscribe to current user's membership doc
  useEffect(() => {
    if (!id || !currentUser) {
      setMemberRole(null);
      setCheckingMembership(false);
      return;
    }

    const memberRef = doc(db, 'communities', id, 'members', currentUser.uid);
    const unsub = onSnapshot(
      memberRef,
      (snap) => {
        if (snap.exists()) {
          const r = snap.data()?.role;
          const role: ClubRole =
            club?.ownerId === currentUser.uid || r === 'owner'
              ? 'owner'
              : r === 'admin'
              ? 'admin'
              : 'member';
          setMemberRole(role);
          if (club) ensureMembershipIndex(currentUser.uid, club, role);
        } else if (club && club.ownerId === currentUser.uid) {
          setMemberRole('owner');
        } else {
          setMemberRole(null);
        }
        setCheckingMembership(false);
      },
      () => {
        if (club && club.ownerId === currentUser.uid) {
          setMemberRole('owner');
        } else {
          setMemberRole(null);
        }
        setCheckingMembership(false);
      }
    );
    return unsub;
  }, [id, currentUser, club?.ownerId]);

  // Subscribe to user's own pending join request & invitation (when non-member)
  useEffect(() => {
    if (!id || !currentUser || isMember) {
      setUserPendingRequest(false);
      setUserPendingInvite(null);
      return;
    }

    const unsubJoinReq = onSnapshot(
      doc(db, 'communities', id, 'joinRequests', currentUser.uid),
      (snap) => {
        setUserPendingRequest(snap.exists() && snap.data()?.status === 'pending');
      },
      () => setUserPendingRequest(false)
    );

    const unsubInvite = onSnapshot(
      doc(db, 'communities', id, 'invitations', currentUser.uid),
      (snap) => {
        if (snap.exists() && snap.data()?.status === 'pending') {
          const dt = snap.data() as any;
          setUserPendingInvite({
            id: snap.id,
            clubId: id,
            clubName: dt.clubName || club?.name || 'Club',
            clubPrivacy: dt.clubPrivacy || club?.privacy || 'invite_only',
            clubCoverUrl: dt.clubCoverUrl || club?.coverPhotoUrl || '',
            invitedUserId: currentUser.uid,
            invitedUserName: dt.invitedUserName || currentUser.displayName || 'Athlete',
            invitedByUserId: dt.invitedByUserId || '',
            invitedByName: dt.invitedByName || 'Club Admin',
            status: 'pending',
            createdAt: typeof dt.createdAt === 'number' ? dt.createdAt : Date.now(),
          });
        } else {
          setUserPendingInvite(null);
        }
      },
      () => setUserPendingInvite(null)
    );

    return () => {
      unsubJoinReq();
      unsubInvite();
    };
  }, [id, currentUser, isMember, club?.name, club?.privacy, club?.coverPhotoUrl]);

  // Subscribe to Club Members (strictly blocked for non-members of private/invite-only clubs)
  useEffect(() => {
    if (!id || !currentUser || !canViewClubContent) {
      setMembers([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'communities', id, 'members'),
      (snap) => {
        const list: ClubMember[] = [];
        snap.forEach((d) => {
          const dt = d.data() as any;
          const lowerId = d.id.toLowerCase();
          if (
            lowerId.startsWith('sample_') ||
            lowerId.startsWith('demo_') ||
            lowerId.startsWith('guest_') ||
            dt?.isGuest === true
          ) {
            return;
          }
          const resolvedRole: ClubRole =
            club?.ownerId === d.id || dt?.role === 'owner'
              ? 'owner'
              : dt?.role === 'admin'
              ? 'admin'
              : 'member';
          list.push({
            id: d.id,
            userId: dt?.userId || d.id,
            userName: dt?.userName || 'Athlete',
            userPhotoUrl: dt?.userPhotoUrl || '',
            role: resolvedRole,
            joinedAt: typeof dt?.joinedAt === 'number' ? dt.joinedAt : Date.now(),
            invitedBy: dt?.invitedBy,
          });
        });
        const rankRole = (r: ClubRole) => (r === 'owner' ? 0 : r === 'admin' ? 1 : 2);
        list.sort((a, b) => {
          const diff = rankRole(a.role) - rankRole(b.role);
          return diff !== 0 ? diff : a.joinedAt - b.joinedAt;
        });
        setMembers(list);
      },
      (err) => console.warn('Club members listener notice:', err)
    );
    return unsub;
  }, [id, currentUser, canViewClubContent, club?.ownerId]);

  // Subscribe to Pending Join Requests & Invitations (Owner + Admin only)
  useEffect(() => {
    if (!id || !currentUser || !canManage) {
      setPendingRequests([]);
      setPendingInvites([]);
      return;
    }

    const qReq = query(
      collection(db, 'communities', id, 'joinRequests'),
      where('status', '==', 'pending')
    );
    const unsubReqs = onSnapshot(
      qReq,
      (snap) => {
        const list: ClubJoinRequest[] = [];
        snap.forEach((d) => {
          const dt = d.data() as any;
          list.push({
            id: d.id,
            clubId: id,
            clubName: dt.clubName || club?.name || 'Club',
            userId: dt.userId || d.id,
            userName: dt.userName || 'Athlete',
            userPhotoUrl: dt.userPhotoUrl || '',
            status: 'pending',
            message: dt.message || '',
            createdAt: typeof dt.createdAt === 'number' ? dt.createdAt : Date.now(),
          });
        });
        list.sort((a, b) => a.createdAt - b.createdAt);
        setPendingRequests(list);
      },
      (err) => console.warn('Club joinRequests listener notice:', err)
    );

    const qInv = query(
      collection(db, 'communities', id, 'invitations'),
      where('status', '==', 'pending')
    );
    const unsubInvs = onSnapshot(
      qInv,
      (snap) => {
        const list: ClubInvite[] = [];
        snap.forEach((d) => {
          const dt = d.data() as any;
          list.push({
            id: d.id,
            clubId: id,
            clubName: dt.clubName || club?.name || 'Club',
            clubPrivacy: dt.clubPrivacy || club?.privacy || 'public',
            clubCoverUrl: dt.clubCoverUrl || '',
            invitedUserId: dt.invitedUserId || d.id,
            invitedUserName: dt.invitedUserName || 'Athlete',
            invitedUserPhotoUrl: dt.invitedUserPhotoUrl || '',
            invitedByUserId: dt.invitedByUserId || '',
            invitedByName: dt.invitedByName || 'Club Admin',
            status: 'pending',
            createdAt: typeof dt.createdAt === 'number' ? dt.createdAt : Date.now(),
          });
        });
        list.sort((a, b) => b.createdAt - a.createdAt);
        setPendingInvites(list);
      },
      (err) => console.warn('Club invitations listener notice:', err)
    );

    return () => {
      unsubReqs();
      unsubInvs();
    };
  }, [id, currentUser, canManage, club?.name, club?.privacy]);

  // Subscribe to Club Events from the existing top-level /events collection (no duplicate event system!)
  useEffect(() => {
    if (!id || !currentUser || !canViewClubContent) {
      setClubEvents([]);
      setLoadingClubEvents(false);
      return;
    }

    setLoadingClubEvents(true);
    const qEvents = isMember
      ? query(collection(db, 'events'), where('communityId', '==', id))
      : query(
          collection(db, 'events'),
          where('communityId', '==', id),
          where('isPublic', '==', true)
        );

    const unsub = onSnapshot(
      qEvents,
      async (snap) => {
        const rawList: RunningEvent[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as any),
        }));

        // Resolve user's RSVP status for each club event
        const enriched = await Promise.all(
          rawList.map(async (ev) => {
            try {
              const attSnap = await getDoc(doc(db, 'events', ev.id, 'attendees', currentUser.uid));
              if (attSnap.exists()) {
                const status = attSnap.data()?.status;
                const active =
                  status === 'going' || status === 'accepted' || status === 'registered';
                return {
                  ...ev,
                  userRsvp: active ? ('going' as const) : null,
                  userJoinStatus: active ? ('accepted' as const) : null,
                };
              }
            } catch {
              // ignore individual attendee lookup errors
            }
            return { ...ev, userRsvp: null, userJoinStatus: null };
          })
        );

        enriched.sort((a, b) => {
          const rank = (s?: string) => (s === 'in_progress' ? 0 : s === 'completed' || s === 'cancelled' ? 2 : 1);
          const diff = rank(a.status) - rank(b.status);
          if (diff !== 0) return diff;
          return (a.date || 0) - (b.date || 0);
        });

        setClubEvents(enriched);
        setSelectedEvent((prev) => {
          if (!prev) return null;
          return enriched.find((e) => e.id === prev.id) || prev;
        });
        setLoadingClubEvents(false);
      },
      (err) => {
        console.warn('Club events listener notice:', err);
        setLoadingClubEvents(false);
      }
    );

    return unsub;
  }, [id, currentUser, canViewClubContent, isMember]);

  // Deep-link handling for ?tab=..., ?eventId=..., or legacy ?tab=requests|members|chat
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const evtId = searchParams.get('eventId');

    if (tabParam === 'overview' || tabParam === 'events' || tabParam === 'activities' || tabParam === 'stats') {
      setTab(tabParam);
    } else if (tabParam === 'requests' && canManage) {
      setTab('overview');
      setShowRequestsModal(true);
    } else if (tabParam === 'members' && canViewClubContent) {
      setTab('overview');
      setShowMembersModal(true);
    } else if (tabParam === 'chat' && isMember) {
      setTab('overview');
      setShowChatDrawer(true);
    }

    if (evtId && !loadingClubEvents && clubEvents.length > 0) {
      const match = clubEvents.find((e) => e.id === evtId);
      if (match) {
        setTab('events');
        setSelectedEvent(match);
        setShowEventDetail(true);
        setSearchParams({ tab: 'events' }, { replace: true });
      }
    }
  }, [searchParams, canManage, canViewClubContent, isMember, clubEvents, loadingClubEvents, setSearchParams]);

  // Subscribe to Member-Only Club Chat messages only when drawer is open (saves reads + strict privacy)
  useEffect(() => {
    if (!id || !currentUser || !isMember || !showChatDrawer) {
      return;
    }
    const q = query(collection(db, 'communities', id, 'messages'), orderBy('createdAt', 'asc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const msgs: any[] = [];
        snap.forEach((d) => msgs.push({ id: d.id, ...d.data() }));
        setMessages(msgs);
      },
      (err) => console.warn('Club messages listener notice:', err)
    );
    return unsub;
  }, [id, currentUser, isMember, showChatDrawer]);

  useEffect(() => {
    if (showChatDrawer) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showChatDrawer]);

  // Message long-press handlers
  const cancelMessageLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const startMessageLongPress = (m: any, canDelete: boolean, clientX: number, clientY: number) => {
    if (!canDelete) return;
    cancelMessageLongPress();
    longPressOriginRef.current = { x: clientX, y: clientY };
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(12);
      }
      setMessageToDelete(m);
    }, 450);
  };

  const handleMessageLongPressMove = (clientX: number, clientY: number) => {
    if (!longPressOriginRef.current || !longPressTimerRef.current) return;
    const dx = Math.abs(clientX - longPressOriginRef.current.x);
    const dy = Math.abs(clientY - longPressOriginRef.current.y);
    if (dx > 10 || dy > 10) cancelMessageLongPress();
  };

  // Share Club
  const handleShareClub = async () => {
    if (!club) return;
    try {
      const outcome = await shareClub(club);
      showToast(outcome === 'shared' ? 'Club shared' : 'Club link copied to clipboard');
    } catch {
      showToast('Could not share club link.');
    }
  };

  // Membership Action Handlers
  const handleJoinPublic = async () => {
    if (!currentUser || !club) return;
    setMembershipBusy(true);
    try {
      await joinPublicClub(club, currentUser);
      await syncUserActivitiesToClub(club, currentUser).catch(() => {});
      setStatsRefresh((n) => n + 1);
      showToast(`Joined ${club.name}`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to join club.');
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleRequestJoin = async () => {
    if (!currentUser || !club) return;
    setMembershipBusy(true);
    try {
      await requestToJoinPrivateClub(club, currentUser);
      showToast('Join request sent — status: Pending');
    } catch (err: any) {
      showToast(err?.message || 'Unable to send join request.');
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleCancelRequest = async () => {
    if (!currentUser || !id) return;
    setMembershipBusy(true);
    try {
      await cancelJoinRequest(id, currentUser.uid);
      showToast('Join request cancelled');
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleAcceptInvite = async () => {
    if (!currentUser || !userPendingInvite) return;
    setMembershipBusy(true);
    try {
      await acceptClubInvite(userPendingInvite, currentUser);
      if (club) {
        await syncUserActivitiesToClub(club, currentUser).catch(() => {});
        setStatsRefresh((n) => n + 1);
      }
      showToast(`Welcome to ${club?.name || 'the club'}!`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to accept invitation.');
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleDeclineInvite = async () => {
    if (!currentUser || !id) return;
    setMembershipBusy(true);
    try {
      await declineClubInvite(id, currentUser.uid);
      showToast('Invitation declined');
      navigate('/community', { replace: true });
    } finally {
      setMembershipBusy(false);
    }
  };

  const handleApproveRequest = async (req: ClubJoinRequest) => {
    if (!club || !currentUser || !canManage) return;
    setProcessingRequestUid(req.userId);
    try {
      await approveClubJoinRequest(club, req, currentUser);
      showToast(`${req.userName} approved and added to the club`);
    } catch (err: any) {
      showToast(err?.message || 'Could not approve request.');
    } finally {
      setProcessingRequestUid(null);
    }
  };

  const handleRejectRequest = async (req: ClubJoinRequest) => {
    if (!club || !currentUser || !canManage) return;
    setProcessingRequestUid(req.userId);
    try {
      await rejectClubJoinRequest(club, req, currentUser);
      showToast(`Declined ${req.userName}'s request`);
    } catch (err: any) {
      showToast(err?.message || 'Could not reject request.');
    } finally {
      setProcessingRequestUid(null);
    }
  };

  const handleRevokeInvite = async (inv: ClubInvite) => {
    if (!id || !canManage) return;
    setRevokingInviteUid(inv.invitedUserId);
    try {
      await revokeClubInvite(id, inv.invitedUserId);
      showToast(`Revoked invite for ${inv.invitedUserName}`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to revoke invite.');
    } finally {
      setRevokingInviteUid(null);
    }
  };

  const handleToggleAdminRole = async (m: ClubMember) => {
    if (!id || !isOwner || m.role === 'owner') return;
    const nextRole = m.role === 'admin' ? 'member' : 'admin';
    setMemberActionUid(m.userId);
    try {
      await setClubMemberRole(id, m.userId, nextRole);
      showToast(
        nextRole === 'admin'
          ? `${m.userName} promoted to Admin`
          : `${m.userName} changed to Member`
      );
    } catch (err: any) {
      showToast(err?.message || 'Unable to update role.');
    } finally {
      setMemberActionUid(null);
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!id || !memberToRemove || !memberRole) return;
    setMemberActionUid(memberToRemove.userId);
    try {
      await removeUserActivitiesFromClub(id, memberToRemove.userId).catch(() => {});
      await removeClubMember(id, memberToRemove, memberRole);
      setStatsRefresh((n) => n + 1);
      showToast(`${memberToRemove.userName} removed from club`);
      setMemberToRemove(null);
    } catch (err: any) {
      showToast(err?.message || 'Unable to remove member.');
    } finally {
      setMemberActionUid(null);
    }
  };

  const handleLeaveClub = async () => {
    if (!id || !currentUser || !memberRole) return;
    if (isOwner) {
      showToast('Transfer ownership first before leaving, or delete the club.');
      setShowLeaveModal(false);
      return;
    }
    setLeaving(true);
    try {
      await removeUserActivitiesFromClub(id, currentUser.uid).catch(() => {});
      await leaveClub(id, currentUser.uid, memberRole);
      setShowLeaveModal(false);
      showToast(`Left ${club?.name || 'club'}`);
      navigate('/community', { replace: true });
    } catch (err: any) {
      showToast(err?.message || 'Unable to leave club.');
    } finally {
      setLeaving(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!club || !currentUser || !isOwner) return;
    const target = members.find((m) => m.userId === transferTargetUid && m.userId !== currentUser.uid);
    if (!target) return;

    setTransferring(true);
    try {
      await transferClubOwnership(club, currentUser.uid, target);
      setShowTransferModal(false);
      setTransferTargetUid('');
      showToast(`Ownership transferred to ${target.userName}. You are now an Admin.`);
    } catch (err: any) {
      showToast(err?.message || 'Ownership transfer failed.');
    } finally {
      setTransferring(false);
    }
  };

  const handleDeleteClub = async () => {
    if (!id || !currentUser || !isOwner) return;
    setDeleting(true);
    try {
      await deleteClubCompletely(id, currentUser.uid);
      setShowDeleteModal(false);
      navigate('/community', { replace: true });
    } catch (err: any) {
      showToast(err?.message || 'Unable to delete club.');
    } finally {
      setDeleting(false);
    }
  };

  // Transactional Quick RSVP on Club Event Card (reuses /events/{id}/attendees/{uid})
  const handleQuickRsvp = async (e: React.MouseEvent, event: RunningEvent) => {
    e.stopPropagation();
    if (!currentUser || applyingEventId) return;
    if (event.hostUserId === currentUser.uid) {
      setSelectedEvent(event);
      setShowEventDetail(true);
      return;
    }
    if (event.status === 'completed' || event.status === 'cancelled') {
      setSelectedEvent(event);
      setShowEventDetail(true);
      return;
    }
    if (!event.isPublic && !isMember) {
      showToast('Join this club to RSVP to members-only club events.');
      return;
    }

    setApplyingEventId(event.id);
    const eventRef = doc(db, 'events', event.id);
    const attendeeRef = doc(db, 'events', event.id, 'attendees', currentUser.uid);

    try {
      const result = await runTransaction(db, async (tx) => {
        const [evSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(attendeeRef)]);
        if (!evSnap.exists()) throw new Error('Event no longer exists.');
        const evData = evSnap.data() as any;
        const currentCount = typeof evData.attendeeCount === 'number' ? evData.attendeeCount : 0;
        const maxParticipants = typeof evData.maxParticipants === 'number' ? evData.maxParticipants : 0;

        if (attSnap.exists()) {
          tx.delete(attendeeRef);
          tx.update(eventRef, { attendeeCount: Math.max(0, currentCount - 1) });
          return 'left' as const;
        } else {
          if (maxParticipants > 0 && currentCount >= maxParticipants) {
            throw new Error('This event has reached full capacity.');
          }
          tx.set(attendeeRef, {
            userId: currentUser.uid,
            userName: (currentUser.displayName || 'Athlete').slice(0, 100),
            userPhotoUrl: currentUser.photoURL || '',
            status: 'going',
            rsvpAt: Date.now(),
          });
          tx.update(eventRef, { attendeeCount: currentCount + 1 });
          return 'joined' as const;
        }
      });

      setClubEvents((prev) =>
        prev.map((ev) =>
          ev.id === event.id
            ? {
                ...ev,
                userRsvp: result === 'joined' ? 'going' : null,
                userJoinStatus: result === 'joined' ? 'accepted' : null,
                attendeeCount:
                  result === 'joined'
                    ? (ev.attendeeCount || 0) + 1
                    : Math.max(0, (ev.attendeeCount || 1) - 1),
              }
            : ev
        )
      );
      showToast(result === 'joined' ? `Going to ${event.title}` : `Cancelled RSVP for ${event.title}`);
    } catch (err: any) {
      showToast(err?.message || 'Unable to update RSVP.');
    } finally {
      setApplyingEventId(null);
    }
  };

  // Member-Only Club Chat Handlers
  const handleSendMessage = async () => {
    if (!newMessage.trim() || !id || !currentUser || !isMember) return;
    if (club?.onlyAdminsCanPost && !canManage) {
      showToast('Only club owners and admins can post in this club.');
      return;
    }
    const textToSend = newMessage.trim();
    setNewMessage('');
    setSending(true);
    try {
      await addDoc(collection(db, 'communities', id, 'messages'), {
        senderId: currentUser.uid,
        senderName: currentUser.displayName || 'Athlete',
        text: textToSend,
        createdAt: Date.now(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `communities/${id}/messages`);
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async () => {
    if (!messageToDelete || !id || !currentUser) return;
    const targetId = messageToDelete.id;
    const isSender = messageToDelete.senderId === currentUser.uid;
    if (!isSender && !canManage) {
      showToast('Only message author or club organizers can delete this.');
      return;
    }
    setDeletingMessage(true);
    setMessages((prev) => prev.filter((m) => m.id !== targetId));
    try {
      await deleteDoc(doc(db, 'communities', id, 'messages', targetId));
      showToast('Message deleted');
    } catch {
      showToast('Failed to delete message');
    } finally {
      setDeletingMessage(false);
      setMessageToDelete(null);
    }
  };

  const handleClearChat = async () => {
    if (!id || !isOwner) return;
    setClearingChat(true);
    try {
      const msgsSnap = await getDocs(collection(db, 'communities', id, 'messages'));
      await Promise.allSettled(msgsSnap.docs.map((d) => deleteDoc(d.ref)));
      setMessages([]);
      setShowClearChatModal(false);
      showToast('Club chat cleared');
    } catch {
      showToast('Failed to clear club chat');
    } finally {
      setClearingChat(false);
    }
  };

  // Derived Collections
  const memberIdsSet = useMemo(() => new Set(members.map((m) => m.userId)), [members]);
  const transferCandidates = useMemo(
    () => members.filter((m) => m.userId !== currentUser?.uid),
    [members, currentUser?.uid]
  );

  const upcomingEvents = useMemo(
    () =>
      clubEvents.filter(
        (e) => e.status !== 'completed' && e.status !== 'cancelled'
      ),
    [clubEvents]
  );

  const pastEvents = useMemo(
    () =>
      clubEvents.filter(
        (e) => e.status === 'completed' || e.status === 'cancelled'
      ),
    [clubEvents]
  );

  const visibleTabEvents = eventFilter === 'upcoming' ? upcomingEvents : pastEvents;

  // Empty / Error / Deleted States
  if (clubDeleted || accessDenied) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-[#0A0A0A] text-white p-6 text-center">
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-7 max-w-xs w-full flex flex-col items-center">
          <div className="w-12 h-12 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center mb-4">
            {accessDenied ? (
              <Lock size={22} strokeWidth={1.5} className="text-[#A1A1AA]" />
            ) : (
              <Users size={22} strokeWidth={1.5} className="text-[#A1A1AA]" />
            )}
          </div>
          <h2 className="text-[16px] font-semibold mb-2">
            {accessDenied ? 'Invite-Only Club' : 'Club Not Found'}
          </h2>
          <p className="text-[13px] text-[#A1A1AA] mb-6 leading-relaxed">
            {accessDenied
              ? 'This club is invite-only. You need an active invitation from a club owner or admin to view it.'
              : 'This club may have been deleted or the link is no longer valid.'}
          </p>
          <button
            type="button"
            onClick={() => navigate('/community')}
            className="w-full h-11 rounded-xl bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[13px] font-semibold cursor-pointer transition-colors"
          >
            Back to Clubs
          </button>
        </div>
      </div>
    );
  }

  if (loading || !club) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-[#0A0A0A] text-white space-y-3">
        <div className="w-7 h-7 border-2 border-white border-t-transparent rounded-full animate-spin" />
        <p className="text-[13.5px] text-[#71717A]">Loading club...</p>
      </div>
    );
  }

  const privacyMeta = CLUB_PRIVACY_META[club.privacy];
  const sportMeta = getClubSportMeta(club.sport);
  const weekWindow = getClubWeekWindow(club.timezone || 'UTC', 0);
  const tzShort = formatTimezoneShort(club.timezone || 'UTC');
  const memberCountDisplay = Math.max(club.memberCount || 0, members.length || 0, 1);

  const membershipStatusLabel = isOwner
    ? 'Owner'
    : isAdmin
    ? 'Admin'
    : isMember
    ? 'Member'
    : userPendingInvite
    ? 'Invited'
    : userPendingRequest
    ? 'Pending'
    : 'Not a Member';

  // Strict Private / Invite-Only Gate for Non-Members
  const showPrivateNonMemberGate = !checkingMembership && !isMember && club.privacy !== 'public';
  const showActivityFeed = club.showActivityFeed !== false;
  const showLeaderboardStats = club.showLeaderboardStats !== false;
  const canPostInClub = isMember && (!club.onlyAdminsCanPost || canManage);

  const visibleTabs: { id: ClubTabId; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'events', label: `Events${upcomingEvents.length > 0 ? ` (${upcomingEvents.length})` : ''}` },
    ...(showActivityFeed ? [{ id: 'activities' as ClubTabId, label: 'Activities' }] : []),
    ...(showLeaderboardStats ? [{ id: 'stats' as ClubTabId, label: 'Stats' }] : []),
  ];

  const selectTab = (nextTab: ClubTabId) => {
    setTab(nextTab);
    setSearchParams({ tab: nextTab }, { replace: true });
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0A0A0A] text-white relative overflow-hidden select-none">
      {/* Main Scrollable Club Surface (Screen 6 exact construction) */}
      <div className="flex-1 min-h-0 overflow-y-auto scroll-touch">
        {/* Top Cover Banner with Floating Circular Back & Settings Gear */}
        <div className="relative h-36 sm:h-44 w-full bg-[#1C1C1E] overflow-hidden shrink-0">
          <EmberCoverThumb
            src={club.coverPhotoUrl || DEFAULT_EMBER_COVER_URL}
            alt={club.name}
            className="w-full h-full object-cover opacity-55"
          />
          {/* Subtle geometric pattern scrim matching Screen 6 dark banner */}
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/25 to-[#0A0A0A]" />

          {/* Top Floating Controls */}
          <div className="absolute top-3 left-4 right-4 sm:left-6 sm:right-6 flex items-center justify-between z-20">
            <button
              type="button"
              onClick={() => navigate('/community')}
              aria-label="Back to Clubs"
              className="w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowLeft size={20} strokeWidth={2} />
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              aria-label="Club Settings"
              title="Club Settings"
              className="w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 backdrop-blur-md text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <Settings size={20} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        {/* Overlapping Square Club Logo + Identity Block */}
        <div className="px-4 sm:px-6 relative z-10">
          <div className="flex items-end justify-between -mt-10 mb-3">
            <button
              type="button"
              onClick={() => {
                if (isOwner) setShowEditCoverModal(true);
              }}
              title={isOwner ? 'Update club photo' : club.name}
              className={cn(
                'w-[76px] h-[76px] rounded-2xl bg-[#3A3A3C] border-[3px] border-[#0A0A0A] overflow-hidden shadow-lg shrink-0 relative group',
                isOwner ? 'cursor-pointer' : 'cursor-default'
              )}
            >
              <EmberCoverThumb
                src={club.coverPhotoUrl || DEFAULT_EMBER_COVER_URL}
                alt={club.name}
                className="w-full h-full object-cover"
              />
              {isOwner && (
                <span className="absolute bottom-1 right-1 w-6 h-6 rounded-full bg-black/75 border border-white/15 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <Pencil size={11} />
                </span>
              )}
            </button>

            {!checkingMembership && (
              <span
                className={cn(
                  'text-[10.5px] font-mono uppercase tracking-wider px-2.5 py-1 rounded-md border mb-1',
                  isOwner || isAdmin
                    ? 'bg-white/10 border-white/20 text-white font-semibold'
                    : isMember
                    ? 'bg-[#2554C6]/15 border-[#2554C6]/40 text-[#93C5FD]'
                    : userPendingInvite || userPendingRequest
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-[#1C1C1E] border-[#2E2E32] text-[#A1A1AA]'
                )}
              >
                {membershipStatusLabel}
              </span>
            )}
          </div>

          {/* Bold Left-Aligned Club Name */}
          <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-white leading-tight">
            {club.name}
          </h1>

          {/* Inline Metadata Row (Clicking opens Screen 7 Overview Modal) */}
          <button
            type="button"
            onClick={() => setShowOverviewModal(true)}
            className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13.5px] text-[#E4E4E7] hover:text-white transition-colors text-left cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[#D4D4D8]">{renderClubSportIcon(club.sport, 16)}</span>
              <span>{sportMeta.label}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Users size={16} strokeWidth={1.8} className="text-[#D4D4D8]" />
              <span>
                {memberCountDisplay} Member{memberCountDisplay === 1 ? '' : 's'}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              {club.privacy === 'public' ? (
                <Globe size={16} strokeWidth={1.8} className="text-[#D4D4D8]" />
              ) : club.privacy === 'private' ? (
                <Lock size={16} strokeWidth={1.8} className="text-[#D4D4D8]" />
              ) : (
                <Mail size={16} strokeWidth={1.8} className="text-[#D4D4D8]" />
              )}
              <span>{privacyMeta.label}</span>
            </span>
          </button>

          {/* Tagline / Club Type Tags */}
          {(club.tags?.length > 0 || club.description) && (
            <p className="mt-1.5 text-[13.5px] text-[#D4D4D8] leading-snug line-clamp-2">
              {club.tags && club.tags.length > 0 ? club.tags.join(' · ') : club.description}
            </p>
          )}

          {/* Horizontal Scrollable Circular Quick-Action Buttons (Screen 6 signature row) */}
          <div className="mt-5 flex items-start gap-3.5 overflow-x-auto no-scrollbar pb-1">
            {!checkingMembership && !isMember && club.privacy === 'public' && (
              <button
                type="button"
                disabled={membershipBusy}
                onClick={handleJoinPublic}
                className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group disabled:opacity-50"
              >
                <span className="w-[56px] h-[56px] rounded-full bg-[#2554C6] group-hover:bg-[#1E46A8] text-white flex items-center justify-center transition-colors">
                  <UserPlus size={22} strokeWidth={1.9} />
                </span>
                <span className="text-[11.5px] font-medium text-white text-center leading-tight">
                  {membershipBusy ? 'Joining...' : 'Join Club'}
                </span>
              </button>
            )}

            {canManage && (
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
              >
                <span className="w-[56px] h-[56px] rounded-full bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-white flex items-center justify-center transition-colors">
                  <UserPlus size={22} strokeWidth={1.8} />
                </span>
                <span className="text-[11.5px] font-medium text-[#E4E4E7] text-center leading-tight">
                  Invite
                </span>
              </button>
            )}

            {isOwner && (
              <button
                type="button"
                onClick={() => setShowEditClubModal(true)}
                className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
              >
                <span className="w-[56px] h-[56px] rounded-full bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-white flex items-center justify-center transition-colors">
                  <Pencil size={21} strokeWidth={1.8} />
                </span>
                <span className="text-[11.5px] font-medium text-[#E4E4E7] text-center leading-tight">
                  Edit Club Details
                </span>
              </button>
            )}

            {canManage && pendingRequests.length > 0 && (
              <button
                type="button"
                onClick={() => setShowRequestsModal(true)}
                className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
              >
                <span className="w-[56px] h-[56px] rounded-full bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-amber-300 flex items-center justify-center transition-colors relative">
                  <Clock size={21} strokeWidth={1.8} />
                  <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full bg-amber-500 text-black text-[10.5px] font-bold flex items-center justify-center">
                    {pendingRequests.length}
                  </span>
                </span>
                <span className="text-[11.5px] font-medium text-amber-300 text-center leading-tight">
                  Requests
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleShareClub}
              className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
            >
              <span className="w-[56px] h-[56px] rounded-full bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-white flex items-center justify-center transition-colors">
                <Share2 size={21} strokeWidth={1.8} />
              </span>
              <span className="text-[11.5px] font-medium text-[#E4E4E7] text-center leading-tight">
                Share
              </span>
            </button>

            {!showPrivateNonMemberGate && showLeaderboardStats && (
              <button
                type="button"
                onClick={() => selectTab('stats')}
                className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
              >
                <span
                  className={cn(
                    'w-[56px] h-[56px] rounded-full flex items-center justify-center transition-colors',
                    tab === 'stats'
                      ? 'bg-[#2554C6] text-white'
                      : 'bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-white'
                  )}
                >
                  <BarChart3 size={21} strokeWidth={1.8} />
                </span>
                <span className="text-[11.5px] font-medium text-[#E4E4E7] text-center leading-tight">
                  Weekly Stats
                </span>
              </button>
            )}

            {!showPrivateNonMemberGate && (
              <button
                type="button"
                onClick={() => selectTab('events')}
                className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
              >
                <span
                  className={cn(
                    'w-[56px] h-[56px] rounded-full flex items-center justify-center transition-colors',
                    tab === 'events'
                      ? 'bg-[#2554C6] text-white'
                      : 'bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-white'
                  )}
                >
                  <Calendar size={21} strokeWidth={1.8} />
                </span>
                <span className="text-[11.5px] font-medium text-[#E4E4E7] text-center leading-tight">
                  Events
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowOverviewModal(true)}
              className="flex flex-col items-center gap-2 shrink-0 w-[68px] cursor-pointer group"
            >
              <span className="w-[56px] h-[56px] rounded-full bg-[#2C2C2E] group-hover:bg-[#3A3A3C] text-white flex items-center justify-center transition-colors">
                <Info size={21} strokeWidth={1.8} />
              </span>
              <span className="text-[11.5px] font-medium text-[#E4E4E7] text-center leading-tight">
                Overview
              </span>
            </button>
          </div>
        </div>

        {/* PRIVATE / INVITE-ONLY NON-MEMBER GATE (Strictly hides members, activities, events, stats & chat) */}
        {showPrivateNonMemberGate ? (
          <div className="px-4 sm:px-6 pb-20 pt-5">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 text-center space-y-4 max-w-md mx-auto">
              <div className="w-14 h-14 rounded-2xl bg-[#1C1C1E] border border-[#262626] mx-auto flex items-center justify-center text-[#A1A1AA]">
                {club.privacy === 'private' ? (
                  <Lock size={24} strokeWidth={1.6} />
                ) : (
                  <Mail size={24} strokeWidth={1.6} />
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-wider text-amber-300">
                  {privacyMeta.label} Club · {membershipStatusLabel}
                </p>
                <h3 className="text-[17px] font-semibold text-white">{club.name}</h3>
                <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
                  {club.description || 'A private athletic club training together.'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[12px] text-[#A1A1AA] leading-relaxed text-left space-y-1.5">
                <p className="text-[#E4E4E7] font-medium">Member-only content is protected</p>
                <p>
                  {userPendingInvite
                    ? `${userPendingInvite.invitedByName} invited you to join. Accept to unlock club events, activities, weekly stats, member list, and chat.`
                    : club.privacy === 'private'
                    ? userPendingRequest
                      ? 'Your join request is Pending approval from a club owner or admin. Member activities, private club events, stats, and the member roster remain hidden until approved.'
                      : 'Request to join this private club. Once approved by an owner or admin, you can view member activities, weekly stats, private club events, and members.'
                    : 'This club is invite-only. Only invited athletes can view or participate.'}
                </p>
              </div>

              <div className="pt-1 space-y-2">
                {userPendingInvite ? (
                  <>
                    <button
                      type="button"
                      disabled={membershipBusy}
                      onClick={handleAcceptInvite}
                      className="w-full h-11 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <CheckCircle2 size={16} />
                      <span>{membershipBusy ? 'Joining...' : 'Accept Invitation'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={membershipBusy}
                      onClick={handleDeclineInvite}
                      className="w-full h-10 rounded-full bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#A1A1AA] hover:text-white text-[13px] font-medium cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      Decline Invitation
                    </button>
                  </>
                ) : club.privacy === 'private' ? (
                  userPendingRequest ? (
                    <button
                      type="button"
                      disabled={membershipBusy}
                      onClick={handleCancelRequest}
                      className="w-full h-11 rounded-full bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[13px] font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Clock size={15} className="text-amber-300" />
                      <span>{membershipBusy ? 'Cancelling...' : 'Pending — Cancel Request'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={membershipBusy}
                      onClick={handleRequestJoin}
                      className="w-full h-11 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 transition-colors"
                    >
                      <Lock size={15} />
                      <span>{membershipBusy ? 'Sending Request...' : 'Request to Join'}</span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => navigate('/community')}
                    className="w-full h-11 rounded-full bg-[#1C1C1E] border border-[#2E2E32] text-white text-[13px] font-medium cursor-pointer"
                  >
                    Back to Clubs
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Clean Underline Club Tabs */}
            <div className="mt-4 px-4 sm:px-6 border-b border-[#1F1F22] sticky top-0 z-20 bg-[#0A0A0A]/95 backdrop-blur-md">
              <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
                {visibleTabs.map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => selectTab(t.id)}
                      className={cn(
                        'py-3 text-[13.5px] font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer',
                        active
                          ? 'border-[#2554C6] text-white font-semibold'
                          : 'border-transparent text-[#A1A1AA] hover:text-white'
                      )}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tab Content Area */}
            <div className="px-4 sm:px-6 pt-5 pb-10">
              {/* 1. OVERVIEW TAB (Screen 6 Body Construction) */}
              {tab === 'overview' && (
                <div className="space-y-6">
                  {/* Pending Invite Banner (for invited user visiting a public club) */}
                  {!isMember && userPendingInvite && (
                    <div className="bg-[#2554C6]/15 border border-[#2554C6]/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-[13px] font-semibold text-white">
                          You were invited by {userPendingInvite.invitedByName}
                        </p>
                        <p className="text-[11.5px] text-[#93C5FD]">
                          Accept to count your activities in weekly club stats and unlock club messages.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={membershipBusy}
                          onClick={handleAcceptInvite}
                          className="h-9 px-4 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={membershipBusy}
                          onClick={handleDeclineInvite}
                          className="h-9 px-3.5 rounded-full bg-[#141414] border border-[#262626] text-[#A1A1AA] hover:text-white text-[12px] cursor-pointer"
                        >
                          Decline
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Screen 6 Bordered Welcome to Club Messages Card */}
                  {isMember && (
                    <section className="rounded-2xl border border-[#2E2E32] bg-[#0F0F10] p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-center gap-2">
                        <MessageSquare size={17} className="text-[#93C5FD] shrink-0" />
                        <h2 className="text-[14.5px] font-semibold text-white">
                          Welcome to Club messages!
                        </h2>
                      </div>
                      <p className="text-[14.5px] text-[#E4E4E7] leading-relaxed">
                        A space to chat, plan together, and cheer each other on.
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowChatDrawer(true)}
                        className="w-full h-11 rounded-full border border-[#2554C6] hover:bg-[#2554C6]/15 text-[#93C5FD] hover:text-white text-[13.5px] font-semibold transition-colors cursor-pointer"
                      >
                        {messages.length > 0
                          ? `Open Club Chat (${messages.length})`
                          : 'Open Club Chat'}
                      </button>
                    </section>
                  )}

                  {/* Screen 6 Upcoming Events Row */}
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[14px] font-medium text-[#E4E4E7]">
                        {upcomingEvents.length === 0 ? 'No upcoming events' : 'Upcoming events'}
                      </h3>
                      {canManage ? (
                        <button
                          type="button"
                          onClick={() => setShowCreateEventModal(true)}
                          className="text-[13.5px] font-semibold text-[#93C5FD] hover:text-white transition-colors cursor-pointer"
                        >
                          Create an event
                        </button>
                      ) : upcomingEvents.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => selectTab('events')}
                          className="text-[13px] font-medium text-[#93C5FD] hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>View all</span>
                          <ChevronRight size={14} />
                        </button>
                      ) : null}
                    </div>

                    {loadingClubEvents ? (
                      <div className="bg-[#141414] border border-[#262626] rounded-2xl p-5 flex items-center justify-center gap-2 text-[12px] text-[#71717A]">
                        <Loader2 size={14} className="animate-spin" />
                        <span>Loading club events...</span>
                      </div>
                    ) : upcomingEvents.length === 0 ? (
                      <div className="rounded-2xl border border-[#232326] bg-[#121214] p-4 flex items-center gap-3.5">
                        <div className="w-12 h-12 rounded-xl bg-[#27272A] flex flex-col items-center justify-center text-[#A1A1AA] shrink-0">
                          <Calendar size={20} strokeWidth={1.6} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-medium text-[#E4E4E7]">
                            No club events scheduled yet
                          </p>
                          <p className="text-[12px] text-[#8E8E93] mt-0.5">
                            {canManage
                              ? 'Schedule a group run, workout, or race for club members.'
                              : 'Upcoming group runs and club meetups will appear here.'}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {upcomingEvents.slice(0, 2).map((ev) => (
                          <EventCard
                            key={ev.id}
                            event={ev}
                            currentUser={currentUser}
                            applying={applyingEventId === ev.id}
                            onQuickRsvp={handleQuickRsvp}
                            onOpenDetails={(e) => {
                              setSelectedEvent(e);
                              setShowEventDetail(true);
                            }}
                          />
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Recent Eligible Activities Preview (Respects Club Settings toggle) */}
                  {showActivityFeed && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-medium text-[#E4E4E7]">
                          Recent Club Activities
                        </h3>
                        <button
                          type="button"
                          onClick={() => selectTab('activities')}
                          className="text-[13px] font-medium text-[#93C5FD] hover:text-white inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <span>View all</span>
                          <ChevronRight size={14} />
                        </button>
                      </div>
                      <ClubActivitiesSection
                        club={club}
                        isMember={isMember}
                        previewLimit={3}
                        onViewAll={() => selectTab('activities')}
                        onSyncComplete={() => setStatsRefresh((n) => n + 1)}
                      />
                    </section>
                  )}

                  {/* About & Club Overview Shortcut (Opens Screen 7 Overview Modal) */}
                  <section className="rounded-2xl border border-[#232326] bg-[#121214] overflow-hidden divide-y divide-[#232326]">
                    {club.description && (
                      <div className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[12px] font-mono uppercase tracking-wider text-[#8E8E93]">
                            About
                          </p>
                          <span className="text-[11px] font-mono text-[#71717A]">
                            Week resets Sun 11:59 PM {tzShort} · {weekWindow.label}
                          </span>
                        </div>
                        <p className="text-[13.5px] text-[#D4D4D8] leading-relaxed">
                          {club.description}
                        </p>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowOverviewModal(true)}
                      className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#1C1C1E] transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Users size={17} className="text-[#93C5FD] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-white">
                            Club Overview & Members ({memberCountDisplay})
                          </p>
                          <p className="text-[11.5px] text-[#8E8E93] truncate">
                            {club.isGlobal || !club.location ? 'Global' : club.location} ·{' '}
                            {sportMeta.label} · {sportMeta.primaryMetricLabel}
                          </p>
                        </div>
                      </div>
                      <ChevronRight size={17} className="text-[#8E8E93] shrink-0" />
                    </button>

                    {canManage && (
                      <button
                        type="button"
                        onClick={() => setShowRequestsModal(true)}
                        className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#1C1C1E] transition-colors cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-3">
                          <Clock size={17} className="text-amber-300 shrink-0" />
                          <span className="text-[13.5px] font-medium text-white">
                            Join Requests & Invitations
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-mono text-[#A1A1AA]">
                            {pendingRequests.length + pendingInvites.length}
                          </span>
                          <ChevronRight size={17} className="text-[#8E8E93]" />
                        </div>
                      </button>
                    )}
                  </section>
                </div>
              )}

            {/* 2. EVENTS TAB (Reuses existing /events collection, EventCard, CreateEventModal, EventDetailModal) */}
            {tab === 'events' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: 'upcoming', label: `Upcoming (${upcomingEvents.length})` },
                        { id: 'past', label: `Past (${pastEvents.length})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setEventFilter(f.id)}
                        className={cn(
                          'h-8 px-3 rounded-lg text-[11.5px] font-medium cursor-pointer transition-colors whitespace-nowrap',
                          eventFilter === f.id
                            ? 'bg-white text-[#0A0A0A] font-semibold'
                            : 'bg-[#141414] border border-[#262626] text-[#A1A1AA] hover:text-white'
                        )}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setShowCreateEventModal(true)}
                      className="h-8 px-3 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[11.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
                    >
                      <Plus size={13} />
                      <span>New Event</span>
                    </button>
                  )}
                </div>

                {loadingClubEvents ? (
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 flex flex-col items-center gap-2 text-[#71717A]">
                    <Loader2 size={18} className="animate-spin text-[#2554C6]" />
                    <p className="text-[12.5px]">Loading club events...</p>
                  </div>
                ) : visibleTabEvents.length === 0 ? (
                  <div className="bg-[#141414] border border-[#262626] rounded-2xl p-7 text-center space-y-2.5">
                    <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] mx-auto flex items-center justify-center text-[#71717A]">
                      <Calendar size={20} />
                    </div>
                    <h4 className="text-[14px] font-semibold text-white">
                      {eventFilter === 'upcoming' ? 'No Upcoming Club Events' : 'No Past Club Events'}
                    </h4>
                    <p className="text-[12.5px] text-[#A1A1AA] max-w-xs mx-auto">
                      {eventFilter === 'upcoming'
                        ? canManage
                          ? 'Schedule a group run, training meetup, or race for club members.'
                          : 'Club owners and admins will post upcoming club events here.'
                        : 'Completed club events and podium finishes will appear here.'}
                    </p>
                    {canManage && eventFilter === 'upcoming' && (
                      <button
                        type="button"
                        onClick={() => setShowCreateEventModal(true)}
                        className="mt-1 h-9 px-4 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus size={14} />
                        <span>Create Club Event</span>
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleTabEvents.map((ev) => (
                      <EventCard
                        key={ev.id}
                        event={ev}
                        currentUser={currentUser}
                        applying={applyingEventId === ev.id}
                        onQuickRsvp={handleQuickRsvp}
                        onOpenDetails={(e) => {
                          setSelectedEvent(e);
                          setShowEventDetail(true);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. ACTIVITIES TAB */}
            {tab === 'activities' && showActivityFeed && (
              <div>
                <ClubActivitiesSection
                  club={club}
                  isMember={isMember}
                  onSyncComplete={() => setStatsRefresh((n) => n + 1)}
                />
              </div>
            )}

            {/* 4. STATS TAB */}
            {tab === 'stats' && showLeaderboardStats && (
              <div>
                <ClubStatsSection
                  club={club}
                  members={members}
                  isMember={isMember}
                  refreshSignal={statsRefresh}
                />
              </div>
            )}
            </div>
          </>
        )}
      </div>

      {/* Screen 6 Bottom Quick-Post Bar (Members only, respects Only Admins Can Post) */}
      {!showPrivateNonMemberGate && tab === 'overview' && canPostInClub && (
        <div className="shrink-0 border-t border-[#1F1F22] bg-[#0B0B0C] px-4 sm:px-6 py-3 flex items-center gap-3 z-20">
          <RtAvatar
            src={currentUser?.photoURL || ''}
            alt={currentUser?.displayName || 'You'}
            size={36}
          />
          <button
            type="button"
            onClick={() => setShowChatDrawer(true)}
            className="flex-1 text-left text-[14.5px] text-[#A1A1AA] hover:text-white py-1.5 transition-colors cursor-pointer"
          >
            Post something...
          </button>
          <button
            type="button"
            onClick={() => setShowRunMapModal(true)}
            title="Share a run card"
            aria-label="Share a run card"
            className="w-9 h-9 rounded-xl text-[#E4E4E7] hover:text-white hover:bg-[#1C1C1E] flex items-center justify-center transition-colors cursor-pointer"
          >
            <ImageIcon size={21} strokeWidth={1.7} />
          </button>
        </div>
      )}

      {/* ==================== MODALS & DRAWERS ==================== */}

      {/* Create Club Event Modal (reuses existing Events creation modal locked to this club) */}
      <CreateEventModal
        isOpen={showCreateEventModal}
        onClose={() => setShowCreateEventModal(false)}
        currentUser={currentUser}
        lockedClub={club}
      />

      {/* Event Detail Modal (reuses existing EventDetailModal with club admin permissions) */}
      <EventDetailModal
        event={selectedEvent}
        isOpen={showEventDetail}
        onClose={() => {
          setShowEventDetail(false);
          setSelectedEvent(null);
        }}
        currentUser={currentUser}
        canManageClubEvent={canManage}
      />

      {/* Members & Role Management Modal */}
      {showMembersModal &&
        createPortal(
          <div className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#262626] shrink-0">
                <div>
                  <h3 className="text-[15.5px] font-semibold text-white">
                    Club Members ({members.length})
                  </h3>
                  <p className="text-[11.5px] text-[#71717A]">
                    Owner has full control · Admins manage members & events
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMembersModal(false)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2">
                {members.map((m) => {
                  const isSelf = m.userId === currentUser?.uid;
                  const canPromote = isOwner && !isSelf && m.role !== 'owner';
                  const canRemove =
                    !isSelf &&
                    ((isOwner && m.role !== 'owner') || (isAdmin && m.role === 'member'));
                  const busy = memberActionUid === m.userId;

                  return (
                    <div
                      key={m.userId}
                      className="flex items-center gap-3 p-3 rounded-xl bg-[#0A0A0A] border border-[#262626]"
                    >
                      <RtAvatar src={m.userPhotoUrl} alt={m.userName} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-[13px] font-medium text-white truncate">
                            {m.userName}
                            {isSelf && <span className="text-[#71717A] font-normal"> (You)</span>}
                          </p>
                          {m.role === 'owner' && <Crown size={12} className="text-amber-400 shrink-0" />}
                          {m.role === 'admin' && <Shield size={12} className="text-[#93C5FD] shrink-0" />}
                        </div>
                        <p className="text-[11px] font-mono uppercase tracking-wider text-[#71717A]">
                          {m.role}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {canPromote && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleAdminRole(m)}
                            className="h-7 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[11px] text-[#E4E4E7] font-medium cursor-pointer disabled:opacity-50"
                          >
                            {m.role === 'admin' ? 'Demote' : 'Make Admin'}
                          </button>
                        )}
                        {canRemove && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setMemberToRemove(m)}
                            title="Remove member"
                            className="w-7 h-7 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-400 flex items-center justify-center cursor-pointer disabled:opacity-50"
                          >
                            <UserMinus size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Pending Requests & Invites Modal (Owner / Admin only) */}
      {showRequestsModal &&
        canManage &&
        createPortal(
          <div className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-t-2xl sm:rounded-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-5 py-4 border-b border-[#262626] shrink-0">
                <div>
                  <h3 className="text-[15.5px] font-semibold text-white">Requests & Invites</h3>
                  <p className="text-[11.5px] text-[#71717A]">
                    Approve private club join requests or manage invitations
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowRequestsModal(false)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {/* Pending Join Requests */}
                <div className="space-y-2.5">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                    Pending Join Requests ({pendingRequests.length})
                  </p>
                  {pendingRequests.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[12px] text-[#71717A] text-center">
                      No pending join requests right now.
                    </div>
                  ) : (
                    pendingRequests.map((req) => {
                      const busy = processingRequestUid === req.userId;
                      return (
                        <div
                          key={req.userId}
                          className="p-3 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center gap-3"
                        >
                          <RtAvatar src={req.userPhotoUrl} alt={req.userName} size={32} />
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-medium text-white truncate">
                              {req.userName}
                            </p>
                            <p className="text-[11px] text-[#71717A]">
                              Requested {new Date(req.createdAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApproveRequest(req)}
                              className="h-8 px-2.5 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Check size={13} />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRejectRequest(req)}
                              className="h-8 w-8 rounded-lg bg-[#1C1C1E] hover:bg-red-500/20 border border-[#2E2E32] text-[#A1A1AA] hover:text-red-400 flex items-center justify-center cursor-pointer disabled:opacity-50"
                              title="Reject"
                            >
                              <X size={13} />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Pending Invitations */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#A1A1AA]">
                      Pending Invitations ({pendingInvites.length})
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setShowRequestsModal(false);
                        setShowInviteModal(true);
                      }}
                      className="text-[11.5px] text-[#93C5FD] hover:text-white cursor-pointer"
                    >
                      + Send Invite
                    </button>
                  </div>
                  {pendingInvites.length === 0 ? (
                    <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[12px] text-[#71717A] text-center">
                      No active invitations sent.
                    </div>
                  ) : (
                    pendingInvites.map((inv) => (
                      <div
                        key={inv.invitedUserId}
                        className="p-3 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center gap-3"
                      >
                        <RtAvatar src={inv.invitedUserPhotoUrl} alt={inv.invitedUserName} size={32} />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-medium text-white truncate">
                            {inv.invitedUserName}
                          </p>
                          <p className="text-[11px] text-[#71717A]">
                            Invited by {inv.invitedByName}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={revokingInviteUid === inv.invitedUserId}
                          onClick={() => handleRevokeInvite(inv)}
                          className="h-7 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-red-500/20 border border-[#2E2E32] text-[#A1A1AA] hover:text-red-400 text-[11px] cursor-pointer disabled:opacity-50"
                        >
                          Revoke
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Member-Only Club Chat Drawer (Secondary modal keeping existing chat intact) */}
      {showChatDrawer &&
        isMember &&
        createPortal(
          <div className="fixed inset-0 z-[105] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div className="bg-[#0A0A0A] border border-[#262626] rounded-t-2xl sm:rounded-2xl w-full max-w-lg h-[82vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3.5 bg-[#141414] border-b border-[#262626] shrink-0">
                <div>
                  <h3 className="text-[14.5px] font-semibold text-white">{club.name} · Chat</h3>
                  <p className="text-[11px] text-[#71717A]">Member-only club conversation</p>
                </div>
                <div className="flex items-center gap-1.5">
                  {isOwner && messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowClearChatModal(true)}
                      className="h-8 px-2.5 rounded-lg bg-[#1C1C1E] hover:bg-red-500/20 border border-[#262626] text-[11px] text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowChatDrawer(false)}
                    className="w-8 h-8 rounded-lg bg-[#1C1C1E] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
                {messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center text-[#71717A] space-y-2">
                    <MessageSquare size={22} />
                    <p className="text-[12.5px]">No messages yet. Say hello to the club.</p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.senderId === currentUser?.uid;
                    const canDeleteMsg = isMine || canManage;
                    const isRunShare = m.type === 'run_share' && m.imageUrl;

                    return (
                      <div
                        key={m.id}
                        className={cn('flex flex-col', isMine ? 'items-end' : 'items-start')}
                        onTouchStart={(e) => {
                          const t = e.touches[0];
                          if (t) startMessageLongPress(m, canDeleteMsg, t.clientX, t.clientY);
                        }}
                        onTouchMove={(e) => {
                          const t = e.touches[0];
                          if (t) handleMessageLongPressMove(t.clientX, t.clientY);
                        }}
                        onTouchEnd={cancelMessageLongPress}
                        onContextMenu={(e) => {
                          if (!canDeleteMsg) return;
                          e.preventDefault();
                          setMessageToDelete(m);
                        }}
                      >
                        {!isMine && (
                          <span className="text-[10.5px] text-[#71717A] mb-0.5 px-1">
                            {m.senderName || 'Athlete'}
                          </span>
                        )}
                        <div
                          className={cn(
                            'max-w-[82%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed',
                            isMine
                              ? 'bg-[#2554C6] text-white rounded-br-md'
                              : 'bg-[#141414] border border-[#262626] text-[#E4E4E7] rounded-bl-md'
                          )}
                        >
                          {isRunShare ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxPost({
                                  imageUrl: m.imageUrl,
                                  title: `${m.senderName || 'Athlete'}'s Run`,
                                  subtitle: m.distance
                                    ? `${Number(m.distance).toFixed(2)} km · ${formatPaceSafe(m.pace)}`
                                    : undefined,
                                })
                              }
                              className="block text-left space-y-1.5 cursor-pointer"
                            >
                              <img
                                src={m.imageUrl}
                                alt="Shared run"
                                className="rounded-xl max-h-56 w-full object-cover"
                              />
                              {m.text && <p className="text-[12.5px]">{m.text}</p>}
                            </button>
                          ) : (
                            <p className="whitespace-pre-wrap break-words">{m.text}</p>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              {canPostInClub ? (
                <div className="p-3 bg-[#141414] border-t border-[#262626] flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowRunMapModal(true)}
                    title="Share a run card"
                    className="w-10 h-10 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ImagePlus size={16} />
                  </button>
                  <input
                    type="text"
                    value={newMessage}
                    onChange={(e) => setNewMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    placeholder="Message club members..."
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[13px] text-white placeholder-[#71717A] focus:outline-none focus:border-[#2554C6]"
                  />
                  <button
                    type="button"
                    disabled={sending || !newMessage.trim()}
                    onClick={handleSendMessage}
                    className="w-10 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] disabled:opacity-40 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Send size={15} />
                  </button>
                </div>
              ) : (
                <div className="px-4 py-3 bg-[#141414] border-t border-[#262626] text-center shrink-0">
                  <p className="text-[12.5px] text-[#8E8E93]">
                    Only club owners and admins can post messages in this club.
                  </p>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Share Run Card into Club Chat */}
      <RunShareCardModal
        isOpen={showRunMapModal}
        onClose={() => setShowRunMapModal(false)}
        defaultCommunityId={id || ''}
        onPosted={() => showToast('Run card shared to club chat')}
      />

      {/* Club Invite Modal */}
      <ClubInviteModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        club={club}
        currentUser={currentUser}
        memberIds={memberIdsSet}
        pendingInvites={pendingInvites}
        onToast={showToast}
      />

      {/* Club Edit Modal (Owner only) */}
      <ClubEditModal
        isOpen={showEditClubModal}
        onClose={() => setShowEditClubModal(false)}
        club={club}
        onSaved={(msg) => showToast(msg)}
      />

      {/* Cover Theme Modal (Owner only) */}
      <EditCoverThemeModal
        isOpen={showEditCoverModal}
        onClose={() => setShowEditCoverModal(false)}
        currentCoverUrl={club.coverPhotoUrl}
        targetType="community"
        targetId={club.id}
        title={club.name}
      />

      {/* Screen 7: Club Overview Sub-screen */}
      <ClubOverviewModal
        isOpen={showOverviewModal}
        onClose={() => setShowOverviewModal(false)}
        club={club}
        members={members}
        isOwner={isOwner}
        isMember={isMember}
        canManage={canManage}
        pendingRequestsCount={pendingRequests.length}
        canTransferOwnership={transferCandidates.length > 0}
        onViewAllMembers={() => setShowMembersModal(true)}
        onOpenRequests={() => setShowRequestsModal(true)}
        onTransferOwnership={() => setShowTransferModal(true)}
        onDeleteClub={() => setShowDeleteModal(true)}
        onLeaveClub={() => setShowLeaveModal(true)}
        onReportClub={handleReportClub}
      />

      {/* Screen 8: Club Settings Sub-screen */}
      <ClubSettingsModal
        isOpen={showSettingsModal}
        onClose={() => setShowSettingsModal(false)}
        club={club}
        userId={currentUser?.uid}
        isOwner={isOwner}
        onToast={showToast}
        onReportClub={handleReportClub}
      />

      {/* Transfer Ownership Modal */}
      {showTransferModal &&
        isOwner &&
        createPortal(
          <div className="fixed inset-0 z-[110] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-sm p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-[15.5px] font-semibold text-white">Transfer Club Ownership</h3>
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] text-[#A1A1AA] flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
              <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                Select a member to become the new Owner. You will automatically become an Admin.
              </p>
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {transferCandidates.map((c) => (
                  <button
                    key={c.userId}
                    type="button"
                    onClick={() => setTransferTargetUid(c.userId)}
                    className={cn(
                      'w-full flex items-center gap-3 p-2.5 rounded-xl border text-left cursor-pointer transition-colors',
                      transferTargetUid === c.userId
                        ? 'bg-[#2554C6]/20 border-[#2554C6]'
                        : 'bg-[#0A0A0A] border-[#262626] hover:border-[#3F3F46]'
                    )}
                  >
                    <RtAvatar src={c.userPhotoUrl} alt={c.userName} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-white truncate">{c.userName}</p>
                      <p className="text-[10.5px] font-mono uppercase text-[#71717A]">{c.role}</p>
                    </div>
                    {transferTargetUid === c.userId && <Check size={15} className="text-[#93C5FD]" />}
                  </button>
                ))}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[13px] text-[#A1A1AA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!transferTargetUid || transferring}
                  onClick={handleTransferOwnership}
                  className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] disabled:opacity-40 text-white text-[13px] font-semibold cursor-pointer"
                >
                  {transferring ? 'Transferring...' : 'Transfer'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Remove Member Confirmation Modal */}
      {memberToRemove &&
        createPortal(
          <div className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-xs p-5 space-y-4 text-center">
              <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 mx-auto flex items-center justify-center text-red-400">
                <UserMinus size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-white">
                  Remove {memberToRemove.userName}?
                </h3>
                <p className="text-[12.5px] text-[#A1A1AA]">
                  They will lose access to club content and their synced club activities will be cleared.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMemberToRemove(null)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[13px] text-[#A1A1AA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={memberActionUid === memberToRemove.userId}
                  onClick={handleConfirmRemoveMember}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[13px] font-semibold cursor-pointer"
                >
                  Remove
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Leave Club Confirmation Modal */}
      {showLeaveModal &&
        createPortal(
          <div className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-xs p-5 space-y-4 text-center">
              <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] mx-auto flex items-center justify-center text-[#A1A1AA]">
                <LogOut size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-white">Leave {club.name}?</h3>
                <p className="text-[12.5px] text-[#A1A1AA]">
                  Your activities will be removed from this club's feed and weekly leaderboard.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowLeaveModal(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[13px] text-[#A1A1AA] cursor-pointer"
                >
                  Stay
                </button>
                <button
                  type="button"
                  disabled={leaving}
                  onClick={handleLeaveClub}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[13px] font-semibold cursor-pointer"
                >
                  {leaving ? 'Leaving...' : 'Leave Club'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Club Confirmation Modal */}
      {showDeleteModal &&
        isOwner &&
        createPortal(
          <div className="fixed inset-0 z-[115] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-[#141414] border border-red-500/30 rounded-2xl w-full max-w-xs p-5 space-y-4 text-center">
              <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 mx-auto flex items-center justify-center text-red-400">
                <AlertTriangle size={20} />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-white">Delete {club.name}?</h3>
                <p className="text-[12.5px] text-[#A1A1AA]">
                  This permanently deletes the club, its member list, club events, synced club activities, and chat. Your personal activity logs stay safe.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[13px] text-[#A1A1AA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDeleteClub}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[13px] font-semibold cursor-pointer"
                >
                  {deleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Chat Message Confirmation */}
      {messageToDelete &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-xs p-5 space-y-4 text-center">
              <h3 className="text-[15px] font-semibold text-white">Delete message?</h3>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMessageToDelete(null)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] text-[13px] text-[#A1A1AA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deletingMessage}
                  onClick={handleDeleteMessage}
                  className="flex-1 h-10 rounded-xl bg-red-600 text-white text-[13px] font-semibold cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Clear Chat Confirmation */}
      {showClearChatModal &&
        isOwner &&
        createPortal(
          <div className="fixed inset-0 z-[120] bg-black/80 flex items-center justify-center p-4">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-xs p-5 space-y-4 text-center">
              <h3 className="text-[15px] font-semibold text-white">Clear club chat?</h3>
              <p className="text-[12.5px] text-[#A1A1AA]">
                All messages in this club chat will be permanently removed.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowClearChatModal(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] text-[13px] text-[#A1A1AA] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={clearingChat}
                  onClick={handleClearChat}
                  className="flex-1 h-10 rounded-xl bg-red-600 text-white text-[13px] font-semibold cursor-pointer"
                >
                  {clearingChat ? 'Clearing...' : 'Clear'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Image Lightbox */}
      {lightboxPost &&
        createPortal(
          <div
            onClick={() => setLightboxPost(null)}
            className="fixed inset-0 z-[125] bg-black/95 flex flex-col items-center justify-center p-4"
          >
            <img
              src={lightboxPost.imageUrl}
              alt={lightboxPost.title}
              className="max-h-[75vh] max-w-full rounded-2xl object-contain"
            />
            <p className="mt-3 text-[14px] font-semibold text-white">{lightboxPost.title}</p>
            {lightboxPost.subtitle && (
              <p className="text-[12px] text-[#A1A1AA]">{lightboxPost.subtitle}</p>
            )}
          </div>,
          document.body
        )}

      {feedbackToast && <AppToast message={feedbackToast} onDismiss={() => setFeedbackToast(null)} />}
    </div>
  );
}
