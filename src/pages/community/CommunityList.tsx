import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  X,
  Search,
  Check,
  Crown,
  Clock,
  Users,
  Calendar,
  Globe,
  Lock,
  Mail,
  Shield,
  UserPlus,
  CheckCircle2,
  Share2,
  SlidersHorizontal,
  Navigation,
} from 'lucide-react';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { AppToast } from '@/src/components/ui/AppToast';
import {
  collection,
  getDocs,
  getDoc,
  doc,
  limit,
  query,
  where,
  onSnapshot,
} from 'firebase/firestore';
import { db, auth } from '@/src/firebase/config';
import { onAuthStateChanged, User } from 'firebase/auth';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { EventEnvironment, EventFormat, EventMode, RunningEvent } from '@/src/types/event';
import { EventCard } from '@/src/components/community/EventCard';
import { EmberCoverThumb } from '@/src/components/community/EmberCoverThumb';
import { EventDetailModal } from '@/src/components/community/EventDetailModal';
import { CreateEventModal } from '@/src/components/community/CreateEventModal';
import { CreateClubWizardModal } from '@/src/components/club/CreateClubWizardModal';
import {
  doesAttendeeNeedWaiverAcceptance,
  haversineKm,
  isAuthorizedAttendeeStatus,
  isValidCoordinates,
  normalizeAttendeeStatus,
  normalizeEventDoc,
  normalizeEventLifecycleStatus,
} from '@/src/utils/eventNormalization';
import { performUserRegistrationAction } from '@/src/services/eventService';
import {
  CLUB_PRIVACY_META,
  type ClubItem,
  type ClubPrivacy,
  type ClubRole,
  getClubSportMeta,
} from '@/src/types/club';
import {
  acceptClubInvite,
  cancelJoinRequest,
  declineClubInvite,
  ensureMembershipIndex,
  joinPublicClub,
  normalizeClubDoc,
  requestToJoinPrivateClub,
  shareClub,
} from '@/src/services/clubService';

interface IncomingClubInvite {
  id: string;
  clubId: string;
  clubName: string;
  clubCoverUrl: string;
  clubPrivacy: ClubPrivacy;
  invitedByUserId: string;
  invitedByName: string;
  message: string;
  createdAt: number;
}

export function CommunityList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);

  // Top Section Navigation: 'clubs' vs 'events'
  const [hubSection, setHubSection] = useState<'clubs' | 'events'>(() =>
    searchParams.get('tab') === 'events' || Boolean(searchParams.get('eventId'))
      ? 'events'
      : 'clubs'
  );
  const [search, setSearch] = useState('');

  // Clubs State
  const [activeClubTab, setActiveClubTab] = useState<'all' | 'my' | 'invites'>(() =>
    searchParams.get('tab') === 'invites' ? 'invites' : 'all'
  );
  const [clubs, setClubs] = useState<ClubItem[]>([]);
  const [membershipRoles, setMembershipRoles] = useState<Record<string, ClubRole>>({});
  const [pendingRequestedClubIds, setPendingRequestedClubIds] = useState<Set<string>>(new Set());
  const [incomingInvites, setIncomingInvites] = useState<IncomingClubInvite[]>([]);
  const [ownerPendingRequestCounts, setOwnerPendingRequestCounts] = useState<Record<string, number>>({});
  const [loadingClubs, setLoadingClubs] = useState(true);
  const [clubsError, setClubsError] = useState('');
  const [actionClubId, setActionClubId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Global Events State (preserved alongside Clubs)
  const [eventScope, setEventScope] = useState<'all' | 'upcoming' | 'my_registrations' | 'hosting'>('all');
  const [activeEventFilter, setActiveEventFilter] = useState<'all' | 'distance' | 'non_track' | 'sports'>('all');
  const [showEventFilters, setShowEventFilters] = useState(false);
  const [eventDateFilter, setEventDateFilter] = useState<'any' | 'today' | 'week' | 'month'>('any');
  const [eventFormatFilter, setEventFormatFilter] = useState<'all' | EventFormat>('all');
  const [eventModeFilter, setEventModeFilter] = useState<'all' | EventMode>('all');
  const [eventEnvFilter, setEventEnvFilter] = useState<'all' | EventEnvironment>('all');
  const [eventClubFilter, setEventClubFilter] = useState<string>('all');
  const [eventRegFilter, setEventRegFilter] = useState<'all' | 'free' | 'paid_soon'>('all');
  const [eventLocationFilter, setEventLocationFilter] = useState('');
  const [eventRadiusKm, setEventRadiusKm] = useState<number>(0);
  const [userGeoCoords, setUserGeoCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [events, setEvents] = useState<RunningEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [applyingEventId, setApplyingEventId] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<RunningEvent | null>(null);
  const [selectedEventInitialTab, setSelectedEventInitialTab] = useState<'overview' | 'participants' | 'podium'>('overview');
  const [showEventModal, setShowEventModal] = useState(false);
  const [showCreateEvent, setShowCreateEvent] = useState(false);

  // Create Club Wizard Modal State
  const [showCreateClub, setShowCreateClub] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  // Monitor auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return unsub;
  }, []);

  // Listen to outgoing pending join requests sent by current user
  useEffect(() => {
    if (!currentUser) {
      setPendingRequestedClubIds(new Set());
      return;
    }
    const q = query(
      collection(db, 'requests'),
      where('fromUserId', '==', currentUser.uid),
      where('type', '==', 'community_join_request'),
      where('status', '==', 'pending')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const set = new Set<string>();
        snap.forEach((d) => {
          const data = d.data();
          if (data.communityId) set.add(data.communityId);
        });
        setPendingRequestedClubIds(set);
      },
      (err) => {
        console.warn('Outgoing join requests listener notice:', err);
      }
    );
    return unsub;
  }, [currentUser]);

  // Listen to incoming requests for current user (club invites + join requests for owned clubs)
  useEffect(() => {
    if (!currentUser) {
      setOwnerPendingRequestCounts({});
      setIncomingInvites([]);
      return;
    }
    const q = query(
      collection(db, 'requests'),
      where('toUserId', '==', currentUser.uid),
      where('status', '==', 'pending')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const counts: Record<string, number> = {};
        const invites: IncomingClubInvite[] = [];
        snap.forEach((d) => {
          const data = d.data() as any;
          if (data.type === 'community_join_request' && data.communityId) {
            counts[data.communityId] = (counts[data.communityId] || 0) + 1;
          } else if (data.type === 'club_invite' && data.communityId) {
            const p: ClubPrivacy =
              data.clubPrivacy === 'private' || data.clubPrivacy === 'invite_only'
                ? data.clubPrivacy
                : 'public';
            invites.push({
              id: d.id,
              clubId: data.communityId,
              clubName: data.communityName || 'Club',
              clubCoverUrl: data.communityCoverUrl || '',
              clubPrivacy: p,
              invitedByUserId: data.fromUserId || '',
              invitedByName: data.fromUserName || 'Club Admin',
              message: data.message || `You were invited to join ${data.communityName || 'this club'}.`,
              createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
            });
          }
        });
        invites.sort((a, b) => b.createdAt - a.createdAt);
        setOwnerPendingRequestCounts(counts);
        setIncomingInvites(invites);
      },
      (err) => {
        console.warn('Incoming club requests listener notice:', err);
      }
    );
    return unsub;
  }, [currentUser]);

  // Fetch discoverable clubs + user's private/invite-only memberships safely
  const fetchClubs = useCallback(async () => {
    setLoadingClubs(true);
    setClubsError('');

    try {
      const clubMap = new Map<string, ClubItem>();
      const roleMap: Record<string, ClubRole> = {};

      if (!currentUser) {
        setClubs([]);
        setMembershipRoles({});
        setLoadingClubs(false);
        return;
      }

      // 1. Discoverable clubs (public + private) + legacy isPublic + clubs owned by current user
      const queryPromises = [
        getDocs(query(collection(db, 'communities'), where('discoverable', '==', true))).catch(() => null),
        getDocs(query(collection(db, 'communities'), where('isPublic', '==', true))).catch(() => null),
        getDocs(query(collection(db, 'communities'), where('ownerId', '==', currentUser.uid))).catch(() => null),
        getDocs(collection(db, 'users', currentUser.uid, 'clubMemberships')).catch(() => null),
      ];

      const [discSnap, legacyPubSnap, ownedSnap, indexSnap] = await Promise.all(queryPromises);

      const ingestDoc = (id: string, data: any) => {
        const normalized = normalizeClubDoc(id, data);
        clubMap.set(id, normalized);
        if (normalized.ownerId === currentUser.uid) {
          roleMap[id] = 'owner';
        }
      };

      discSnap?.forEach((d) => ingestDoc(d.id, d.data()));
      legacyPubSnap?.forEach((d) => ingestDoc(d.id, d.data()));
      ownedSnap?.forEach((d) => ingestDoc(d.id, d.data()));

      // 2. Fetch any private / invite-only clubs referenced in user's membership index
      const indexedIds: string[] = [];
      indexSnap?.forEach((d) => {
        const dt = d.data() as any;
        indexedIds.push(d.id);
        if (dt?.role === 'owner' || dt?.role === 'admin' || dt?.role === 'member') {
          roleMap[d.id] = dt.role;
        }
      });

      const missingIds = indexedIds.filter((cid) => !clubMap.has(cid));
      if (missingIds.length > 0) {
        const fetched = await Promise.allSettled(
          missingIds.map((cid) => getDoc(doc(db, 'communities', cid)))
        );
        fetched.forEach((res) => {
          if (res.status === 'fulfilled' && res.value.exists()) {
            ingestDoc(res.value.id, res.value.data());
          }
        });
      }

      // 3. Verify exact membership role for each club via direct member doc read (fast & rule-compliant)
      const allClubs = Array.from(clubMap.values());
      const memberChecks = await Promise.allSettled(
        allClubs.map(async (club) => {
          if (club.ownerId === currentUser.uid) {
            roleMap[club.id] = 'owner';
            return;
          }
          try {
            const mSnap = await getDoc(doc(db, 'communities', club.id, 'members', currentUser.uid));
            if (mSnap.exists()) {
              const r = mSnap.data()?.role;
              const resolvedRole: ClubRole = r === 'owner' || r === 'admin' ? r : 'member';
              roleMap[club.id] = resolvedRole;
              // Keep user's membership index warm for invite-only lookup & challenge sync
              ensureMembershipIndex(currentUser.uid, club, resolvedRole);
            } else {
              delete roleMap[club.id];
            }
          } catch {
            // Non-members cannot read private club subcollections — expected
            if (roleMap[club.id] !== 'owner') {
              delete roleMap[club.id];
            }
          }
        })
      );
      void memberChecks;

      // Also check pending joinRequests directly for private discoverable clubs
      const pendingPrivateChecks = await Promise.allSettled(
        allClubs
          .filter((c) => c.privacy === 'private' && !roleMap[c.id])
          .map(async (c) => {
            try {
              const jrSnap = await getDoc(doc(db, 'communities', c.id, 'joinRequests', currentUser.uid));
              if (jrSnap.exists() && jrSnap.data()?.status === 'pending') {
                return c.id;
              }
            } catch {
              // ignore
            }
            return null;
          })
      );
      const extraPendingIds = new Set<string>();
      pendingPrivateChecks.forEach((r) => {
        if (r.status === 'fulfilled' && r.value) extraPendingIds.add(r.value);
      });
      if (extraPendingIds.size > 0) {
        setPendingRequestedClubIds((prev) => new Set([...prev, ...extraPendingIds]));
      }

      // Hide invite-only clubs from anyone who is not a member
      const visibleClubs = allClubs
        .filter((c) => c.privacy !== 'invite_only' || Boolean(roleMap[c.id]))
        .sort((a, b) => {
          const aMem = roleMap[a.id] ? 0 : 1;
          const bMem = roleMap[b.id] ? 0 : 1;
          if (aMem !== bMem) return aMem - bMem;
          return b.createdAt - a.createdAt;
        });

      setMembershipRoles(roleMap);
      setClubs(visibleClubs);
    } catch (err: any) {
      console.error('Error fetching clubs:', err);
      setClubsError('Unable to load clubs right now. Please try again.');
    } finally {
      setLoadingClubs(false);
    }
  }, [currentUser]);

  useEffect(() => {
    fetchClubs();
  }, [fetchClubs]);

  // Real-time listeners for public global Events + user's own hosted/draft events
  useEffect(() => {
    if (!currentUser) {
      setEvents([]);
      setLoadingEvents(false);
      return;
    }
    setLoadingEvents(true);
    let publicDocs: Record<string, Record<string, any>> = {};
    let hostedDocs: Record<string, Record<string, any>> = {};
    let loadedPublic = false;
    let loadedHosted = false;
    let active = true;

    const rebuildEventList = async () => {
      if (!active) return;
      const mergedMap = new Map<string, RunningEvent>();
      const allEntries: [string, Record<string, any>][] = [
        ...Object.entries(publicDocs),
        ...Object.entries(hostedDocs),
      ];

      for (const [id, data] of allEntries) {
        mergedMap.set(id, normalizeEventDoc(id, data));
      }

      const list = Array.from(mergedMap.values());

      await Promise.allSettled(
        list.map(async (evt) => {
          try {
            const attSnap = await getDoc(doc(db, 'events', evt.id, 'attendees', currentUser.uid));
            if (attSnap.exists()) {
              const attData = attSnap.data() as any;
              const normStatus = normalizeAttendeeStatus(attData.status);
              evt.userAttendeeStatus = normStatus;
              evt.userWaitlistOfferExpiresAt =
                typeof attData.offerExpiresAt === 'number' ? attData.offerExpiresAt : null;
              if (isAuthorizedAttendeeStatus(normStatus)) {
                evt.userJoinStatus = 'accepted';
                evt.userRsvp = 'going';
              } else if (normStatus === 'interested') {
                evt.userJoinStatus = 'interested';
                evt.userRsvp = 'interested';
              } else {
                evt.userJoinStatus = normStatus;
              }
            }
          } catch {
            // ignore per-event attendee lookup notice
          }
        })
      );

      if (!active) return;

      list.sort((a, b) => {
        const rank = (e: RunningEvent) => {
          const lc = normalizeEventLifecycleStatus(e.status, {
            registrationClosed: e.registrationClosed,
            registrationDeadline: e.registrationDeadline,
          });
          if (lc === 'in_progress') return 0;
          if (lc === 'draft') return 1;
          if (lc === 'upcoming' || lc === 'registration_closed') return 2;
          if (lc === 'completed') return 3;
          return 4;
        };
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return a.date - b.date;
      });

      setEvents(list);
      if (loadedPublic && loadedHosted) {
        setLoadingEvents(false);
      }
    };

    const unsubPublic = onSnapshot(
      query(collection(db, 'events'), where('isPublic', '==', true), limit(100)),
      (snap) => {
        const next: Record<string, Record<string, any>> = {};
        snap.forEach((d) => {
          next[d.id] = d.data();
        });
        publicDocs = next;
        loadedPublic = true;
        rebuildEventList();
      },
      (err) => {
        console.warn('Public events listener notice:', err);
        loadedPublic = true;
        setLoadingEvents(false);
      }
    );

    const unsubHosted = onSnapshot(
      query(collection(db, 'events'), where('hostUserId', '==', currentUser.uid), limit(50)),
      (snap) => {
        const next: Record<string, Record<string, any>> = {};
        snap.forEach((d) => {
          next[d.id] = d.data();
        });
        hostedDocs = next;
        loadedHosted = true;
        rebuildEventList();
      },
      (err) => {
        console.warn('Hosted events listener notice:', err);
        loadedHosted = true;
        setLoadingEvents(false);
      }
    );

    return () => {
      active = false;
      unsubPublic();
      unsubHosted();
    };
  }, [currentUser]);

  // Deep-link support (/community?tab=events&eventId=... including unlisted-by-link & club members-only events)
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    const eventIdParam = searchParams.get('eventId');
    const viewParam = searchParams.get('view');
    const eventCreatedParam = searchParams.get('eventCreated');

    if (tabParam === 'invites') {
      setHubSection('clubs');
      setActiveClubTab('invites');
    } else if (tabParam === 'events' || eventIdParam || eventCreatedParam) {
      setHubSection('events');
    }

    if (eventCreatedParam) {
      if (eventCreatedParam === 'draft') {
        setEventScope('hosting');
        showToast('Draft saved! Find it under Hosting.');
      } else {
        showToast('Event published!');
      }
      setSearchParams({ tab: 'events' }, { replace: true });
      return;
    }

    if (!eventIdParam || loadingEvents) return;

    const match = events.find((item) => item.id === eventIdParam);
    if (match) {
      setSelectedEvent(match);
      setSelectedEventInitialTab(viewParam === 'podium' ? 'podium' : 'overview');
      setShowEventModal(true);
      setSearchParams({ tab: 'events' }, { replace: true });
      return;
    }

    // Fallback direct fetch for unlisted-by-link or members-only events not in public browse
    if (!currentUser) return;
    let cancelled = false;
    getDoc(doc(db, 'events', eventIdParam))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const directEvt = normalizeEventDoc(snap.id, snap.data() as any);
          setSelectedEvent(directEvt);
          setSelectedEventInitialTab(viewParam === 'podium' ? 'podium' : 'overview');
          setShowEventModal(true);
        } else {
          showToast('Event link is no longer available.');
        }
        setSearchParams({ tab: 'events' }, { replace: true });
      })
      .catch(() => {
        if (!cancelled) {
          showToast('This event is private or restricted to club members.');
          setSearchParams({ tab: 'events' }, { replace: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, events, loadingEvents, currentUser, setSearchParams, showToast]);

  // Club Membership Action Handlers
  const handleJoinPublic = async (e: React.MouseEvent, club: ClubItem) => {
    e.stopPropagation();
    if (!currentUser) {
      navigate('/login');
      return;
    }
    setActionClubId(club.id);
    try {
      await joinPublicClub(club, currentUser);
      setMembershipRoles((prev) => ({ ...prev, [club.id]: 'member' }));
      setClubs((prev) =>
        prev.map((item) =>
          item.id === club.id ? { ...item, memberCount: (item.memberCount || 0) + 1 } : item
        )
      );
      showToast(`Joined ${club.name}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not join club.');
    } finally {
      setActionClubId(null);
    }
  };

  const handleRequestPrivate = async (e: React.MouseEvent, club: ClubItem) => {
    e.stopPropagation();
    if (!currentUser) {
      navigate('/login');
      return;
    }
    setActionClubId(club.id);
    try {
      await requestToJoinPrivateClub(club, currentUser);
      setPendingRequestedClubIds((prev) => new Set([...prev, club.id]));
      showToast(`Join request sent to ${club.name}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not send request.');
    } finally {
      setActionClubId(null);
    }
  };

  const handleCancelRequest = async (e: React.MouseEvent, club: ClubItem) => {
    e.stopPropagation();
    if (!currentUser) return;
    setActionClubId(club.id);
    try {
      await cancelJoinRequest(club.id, currentUser.uid);
      setPendingRequestedClubIds((prev) => {
        const next = new Set(prev);
        next.delete(club.id);
        return next;
      });
      showToast('Join request cancelled');
    } finally {
      setActionClubId(null);
    }
  };

  const handleAcceptInvite = async (invite: IncomingClubInvite) => {
    if (!currentUser) return;
    setActionClubId(invite.clubId);
    try {
      await acceptClubInvite(
        {
          clubId: invite.clubId,
          clubName: invite.clubName,
          clubPrivacy: invite.clubPrivacy,
          invitedByUserId: invite.invitedByUserId,
        },
        currentUser
      );
      showToast(`Joined ${invite.clubName}`);
      await fetchClubs();
      navigate(`/community/${invite.clubId}`);
    } catch (err: any) {
      showToast(err?.message || 'Could not accept invitation.');
    } finally {
      setActionClubId(null);
    }
  };

  const handleDeclineInvite = async (invite: IncomingClubInvite) => {
    if (!currentUser) return;
    setActionClubId(invite.clubId);
    try {
      await declineClubInvite(invite.clubId, currentUser.uid);
      setIncomingInvites((prev) => prev.filter((item) => item.id !== invite.id));
      showToast(`Declined invite to ${invite.clubName}`);
    } finally {
      setActionClubId(null);
    }
  };

  // Quick Registration on Global Event Card (delegates complex waiver/waitlist/approval flows to EventDetailModal)
  const handleQuickRsvp = async (e: React.MouseEvent, event: RunningEvent) => {
    e.stopPropagation();
    if (!currentUser) {
      navigate('/login');
      return;
    }
    const lc = normalizeEventLifecycleStatus(event.status, {
      registrationClosed: event.registrationClosed,
      registrationDeadline: event.registrationDeadline,
    });
    if (lc === 'completed' || lc === 'cancelled' || lc === 'draft') {
      setSelectedEvent(event);
      setSelectedEventInitialTab('overview');
      setShowEventModal(true);
      return;
    }

    const myStatus = event.userAttendeeStatus ? normalizeAttendeeStatus(event.userAttendeeStatus) : null;
    const isAlreadyRegistered = isAuthorizedAttendeeStatus(myStatus);

    if (
      (lc === 'in_progress' && isAlreadyRegistered) ||
      myStatus === 'waitlist_offered' ||
      (!isAlreadyRegistered && doesAttendeeNeedWaiverAcceptance(event, null))
    ) {
      setSelectedEvent(event);
      setSelectedEventInitialTab('overview');
      setShowEventModal(true);
      return;
    }

    setApplyingEventId(event.id);
    try {
      const action = isAlreadyRegistered || myStatus === 'waitlisted' || myStatus === 'awaiting_approval' ? 'cancel' : 'register';
      const res = await performUserRegistrationAction(event.id, action, currentUser);
      showToast(res.message);
      setEvents((prev) =>
        prev.map((item) =>
          item.id === event.id
            ? {
                ...item,
                userAttendeeStatus: normalizeAttendeeStatus(res.nextStatus),
                userRsvp: isAuthorizedAttendeeStatus(res.nextStatus) ? 'going' : null,
                userJoinStatus: isAuthorizedAttendeeStatus(res.nextStatus)
                  ? 'accepted'
                  : normalizeAttendeeStatus(res.nextStatus) === 'cancelled'
                  ? 'none'
                  : normalizeAttendeeStatus(res.nextStatus),
              }
            : item
        )
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not update registration.');
    } finally {
      setApplyingEventId(null);
    }
  };

  const handleEnableNearbyRadius = () => {
    if (!navigator.geolocation) {
      showToast('Location services are unavailable in this browser.');
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserGeoCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        if (eventRadiusKm === 0) setEventRadiusKm(25);
        setLocatingUser(false);
      },
      () => {
        setLocatingUser(false);
        showToast('Unable to get your location for radius filtering.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleShareClub = async (e: React.MouseEvent, club: ClubItem) => {
    e.stopPropagation();
    try {
      const mode = await shareClub(club);
      showToast(mode === 'copied' ? 'Club link copied to clipboard' : `Shared ${club.name}`);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showToast('Could not share club link.');
      }
    }
  };

  // Filtered Clubs (searchable by name, sport, tags, and location)
  const inviteByClubId = new Map<string, IncomingClubInvite>();
  incomingInvites.forEach((inv) => inviteByClubId.set(inv.clubId, inv));

  const filteredClubs = clubs.filter((c) => {
    const q = search.trim().toLowerCase();
    const sportLabel = getClubSportMeta(c.sport).label.toLowerCase();
    const tagsMatch = (c.tags || []).some((t) => t.toLowerCase().includes(q));
    const matchesSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      sportLabel.includes(q) ||
      c.sport.toLowerCase().includes(q) ||
      tagsMatch ||
      (c.category && c.category.toLowerCase().includes(q)) ||
      (c.location && c.location.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (activeClubTab === 'my') {
      return Boolean(membershipRoles[c.id]);
    }
    // Public Discovery shows discoverable (Public + Private) clubs plus clubs user is already a member of
    return c.privacy !== 'invite_only' || Boolean(membershipRoles[c.id]);
  });

  // Filtered Global Events (multi-dimensional discovery)
  const activeEventFilterCount = [
    eventDateFilter !== 'any',
    eventFormatFilter !== 'all',
    eventModeFilter !== 'all',
    eventEnvFilter !== 'all',
    eventClubFilter !== 'all',
    eventRegFilter !== 'all',
    Boolean(eventLocationFilter.trim()),
    eventRadiusKm > 0 && Boolean(userGeoCoords),
  ].filter(Boolean).length;

  const eventClubOptions = Array.from(
    new Map(
      events
        .filter((e) => e.communityId && e.communityName)
        .map((e) => [e.communityId!, e.communityName!])
    ).entries()
  );

  const nowMs = Date.now();
  const filteredEvents = events.filter((e) => {
    const lc = normalizeEventLifecycleStatus(e.status, {
      registrationClosed: e.registrationClosed,
      registrationDeadline: e.registrationDeadline,
      now: nowMs,
    });

    // Scope filter
    if (eventScope === 'hosting') {
      if (!currentUser || e.hostUserId !== currentUser.uid) return false;
    } else if (eventScope === 'my_registrations') {
      const s = e.userAttendeeStatus ? normalizeAttendeeStatus(e.userAttendeeStatus) : null;
      if (!s || s === 'cancelled') return false;
    } else if (eventScope === 'upcoming') {
      if (lc !== 'upcoming' && lc !== 'in_progress' && lc !== 'registration_closed') return false;
    } else {
      // 'all' discovery excludes other drafts (own drafts appear in Hosting or if user is host)
      if (lc === 'draft' && (!currentUser || e.hostUserId !== currentUser.uid)) return false;
    }

    // Text search
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      e.title.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q) ||
      e.location.toLowerCase().includes(q) ||
      (e.sportName && e.sportName.toLowerCase().includes(q)) ||
      (e.communityName && e.communityName.toLowerCase().includes(q)) ||
      (e.organizationName && e.organizationName.toLowerCase().includes(q));
    if (!matchesSearch) return false;

    // Category
    const cat = e.eventCategory || 'distance';
    if (activeEventFilter !== 'all' && cat !== activeEventFilter) return false;

    // Format / Mode / Environment
    if (eventFormatFilter !== 'all' && e.eventFormat !== eventFormatFilter) return false;
    if (eventModeFilter !== 'all' && e.eventMode !== eventModeFilter) return false;
    if (eventEnvFilter !== 'all' && (e.environment || 'outdoor') !== eventEnvFilter) return false;

    // Host Club
    if (eventClubFilter !== 'all' && e.communityId !== eventClubFilter) return false;

    // Registration type
    if (eventRegFilter === 'paid_soon') return false; // Paid events are coming soon
    if (eventRegFilter === 'free' && e.registrationType !== 'free') return false;

    // Date range
    if (eventDateFilter !== 'any') {
      const dayMs = 24 * 60 * 60 * 1000;
      if (eventDateFilter === 'today') {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = startOfDay.getTime() + dayMs;
        if (e.date < startOfDay.getTime() || e.date >= endOfDay) return false;
      } else if (eventDateFilter === 'week') {
        if (e.date < nowMs - dayMs || e.date > nowMs + 7 * dayMs) return false;
      } else if (eventDateFilter === 'month') {
        if (e.date < nowMs - dayMs || e.date > nowMs + 31 * dayMs) return false;
      }
    }

    // Location text
    if (eventLocationFilter.trim()) {
      const locQ = eventLocationFilter.trim().toLowerCase();
      if (!e.location.toLowerCase().includes(locQ) && !(e.meetingPoint || '').toLowerCase().includes(locQ)) {
        return false;
      }
    }

    // Distance radius (for events with map coordinates)
    if (eventRadiusKm > 0 && userGeoCoords) {
      if (e.eventMode === 'virtual') return false;
      if (!isValidCoordinates(e.locationLat, e.locationLng)) return false;
      const distKm = haversineKm(userGeoCoords.lat, userGeoCoords.lng, e.locationLat!, e.locationLng!);
      if (distKm > eventRadiusKm) return false;
    }

    return true;
  });

  const myManagedClubs = clubs.filter(
    (c) => membershipRoles[c.id] === 'owner' || membershipRoles[c.id] === 'admin'
  );
  const myClubsCount = clubs.filter((c) => Boolean(membershipRoles[c.id])).length;

  return (
    <div className="flex flex-col w-full min-h-full bg-[#0A0A0A] text-white relative select-none">
      <div className="relative z-10 flex flex-col w-full">
        <TopAppBar
          title={hubSection === 'clubs' ? 'Clubs' : 'Events'}
          rightElement={
            <button
              onClick={() => {
                if (!currentUser) {
                  navigate('/login');
                } else if (hubSection === 'events') {
                  setShowCreateEvent(true);
                } else {
                  setShowCreateClub(true);
                }
              }}
              className="h-9 px-3.5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white font-semibold text-[12px] flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            >
              <Plus size={14} strokeWidth={2} />
              <span>{hubSection === 'events' ? 'Host' : 'New Club'}</span>
            </button>
          }
        />

        {/* Main Mode Toggle: Clubs vs Global Events */}
        <div className="px-4 sm:px-6 pt-2.5 pb-4 space-y-3 shrink-0">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#141414] border border-[#262626] gap-1">
            <button
              onClick={() => {
                setHubSection('clubs');
                setSearch('');
              }}
              className={`h-10 px-3 rounded-lg text-[13px] font-medium transition-colors flex items-center justify-center gap-1.5 min-w-0 whitespace-nowrap cursor-pointer ${
                hubSection === 'clubs'
                  ? 'bg-[#2554C6] text-white font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Users size={14} strokeWidth={1.7} className="shrink-0" />
              <span className="truncate">Clubs</span>
              <span className="font-mono text-[11px] font-semibold opacity-75 shrink-0 tabular-nums">
                {clubs.length}
              </span>
            </button>

            <button
              onClick={() => {
                setHubSection('events');
                setSearch('');
              }}
              className={`h-10 px-3 rounded-lg text-[13px] font-medium transition-colors flex items-center justify-center gap-1.5 min-w-0 whitespace-nowrap cursor-pointer ${
                hubSection === 'events'
                  ? 'bg-[#2554C6] text-white font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              <Calendar size={14} strokeWidth={1.7} className="shrink-0" />
              <span className="truncate">Events</span>
              <span className="font-mono text-[11px] font-semibold opacity-75 shrink-0 tabular-nums">
                {events.length}
              </span>
            </button>
          </div>

          {/* Sub-Filters */}
          {hubSection === 'clubs' ? (
            <div className="grid grid-cols-3 bg-[#141414] border border-[#262626] p-1 rounded-xl gap-1">
              <button
                onClick={() => setActiveClubTab('all')}
                className={`h-9 text-[12px] font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeClubTab === 'all'
                    ? 'bg-[#262626] text-white font-semibold'
                    : 'text-[#71717A] hover:text-white'
                }`}
              >
                <span>All Clubs</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">
                  {clubs.length}
                </span>
              </button>
              <button
                onClick={() => setActiveClubTab('my')}
                className={`h-9 text-[12px] font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeClubTab === 'my'
                    ? 'bg-[#262626] text-white font-semibold'
                    : 'text-[#71717A] hover:text-white'
                }`}
              >
                <span>My Clubs</span>
                <span className="font-mono text-[11px] opacity-80 tabular-nums">
                  {myClubsCount}
                </span>
              </button>
              <button
                onClick={() => setActiveClubTab('invites')}
                className={`h-9 text-[12px] font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeClubTab === 'invites'
                    ? 'bg-[#262626] text-white font-semibold'
                    : 'text-[#71717A] hover:text-white'
                }`}
              >
                <span>Invites</span>
                {incomingInvites.length > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#2554C6] text-white font-mono text-[10px] font-semibold leading-none tabular-nums">
                    {incomingInvites.length}
                  </span>
                )}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Scope tabs */}
              <div className="grid grid-cols-4 bg-[#141414] border border-[#262626] p-1 rounded-xl gap-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'upcoming', label: 'Upcoming' },
                  { id: 'my_registrations', label: 'My Spots' },
                  { id: 'hosting', label: 'Hosting' },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setEventScope(s.id as any)}
                    className={`h-8 text-[11.5px] font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      eventScope === s.id
                        ? 'bg-[#262626] text-white font-semibold'
                        : 'text-[#71717A] hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Category + Advanced Filter Toggle */}
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar text-[12px]">
                {[
                  { id: 'all', label: 'All Sports' },
                  { id: 'distance', label: 'Distance' },
                  { id: 'non_track', label: 'Strength' },
                  { id: 'sports', label: 'Team & Court' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setActiveEventFilter(f.id as any)}
                    className={`h-8 px-3 rounded-lg whitespace-nowrap font-medium transition-colors cursor-pointer ${
                      activeEventFilter === f.id
                        ? 'bg-[#2554C6] text-white font-semibold'
                        : 'bg-[#141414] border border-[#262626] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setShowEventFilters((v) => !v)}
                  className={`h-8 px-3 rounded-lg whitespace-nowrap font-medium inline-flex items-center gap-1.5 cursor-pointer ml-auto shrink-0 ${
                    showEventFilters || activeEventFilterCount > 0
                      ? 'bg-[#2554C6]/20 border border-[#2554C6] text-[#93C5FD]'
                      : 'bg-[#141414] border border-[#262626] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <SlidersHorizontal size={12} />
                  <span>Filters{activeEventFilterCount > 0 ? ` (${activeEventFilterCount})` : ''}</span>
                </button>
              </div>

              {/* Collapsible Multi-Dimensional Filter Panel */}
              {showEventFilters && (
                <div className="p-3.5 rounded-2xl bg-[#141414] border border-[#262626] space-y-3 text-[12px]">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Date Range</label>
                      <select
                        value={eventDateFilter}
                        onChange={(e) => setEventDateFilter(e.target.value as any)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white"
                      >
                        <option value="any">Any Date</option>
                        <option value="today">Today</option>
                        <option value="week">Next 7 Days</option>
                        <option value="month">Next 30 Days</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Format</label>
                      <select
                        value={eventFormatFilter}
                        onChange={(e) => setEventFormatFilter(e.target.value as any)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white"
                      >
                        <option value="all">All Formats</option>
                        <option value="social">Social</option>
                        <option value="workout">Workout</option>
                        <option value="competition">Competition</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Mode</label>
                      <select
                        value={eventModeFilter}
                        onChange={(e) => setEventModeFilter(e.target.value as any)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white"
                      >
                        <option value="all">All Modes</option>
                        <option value="in_person">In-Person</option>
                        <option value="virtual">Virtual</option>
                        <option value="hybrid">Hybrid</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Indoor / Outdoor</label>
                      <select
                        value={eventEnvFilter}
                        onChange={(e) => setEventEnvFilter(e.target.value as any)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white"
                      >
                        <option value="all">All Settings</option>
                        <option value="outdoor">Outdoor</option>
                        <option value="indoor">Indoor</option>
                        <option value="mixed">Indoor & Outdoor</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Location / City</label>
                      <input
                        type="text"
                        placeholder="Filter by city or venue..."
                        value={eventLocationFilter}
                        onChange={(e) => setEventLocationFilter(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white placeholder:text-[#52525B]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Host Club</label>
                      <select
                        value={eventClubFilter}
                        onChange={(e) => setEventClubFilter(e.target.value)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white"
                      >
                        <option value="all">Any Host</option>
                        {eventClubOptions.map(([cid, cname]) => (
                          <option key={cid} value={cid}>
                            {cname}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10.5px] text-[#71717A] mb-1">Registration</label>
                      <select
                        value={eventRegFilter}
                        onChange={(e) => setEventRegFilter(e.target.value as any)}
                        className="w-full h-9 px-2.5 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white"
                      >
                        <option value="all">All (Free RSVP)</option>
                        <option value="free">Free RSVP</option>
                        <option value="paid_soon">Paid (Updated Soon)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#202022]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={locatingUser}
                        onClick={handleEnableNearbyRadius}
                        className="h-8 px-3 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#D4D4D8] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Navigation size={11} />
                        <span>{locatingUser ? 'Locating...' : userGeoCoords ? 'Nearby Active' : 'Use My Location'}</span>
                      </button>
                      {userGeoCoords && (
                        <select
                          value={eventRadiusKm}
                          onChange={(e) => setEventRadiusKm(Number(e.target.value))}
                          className="h-8 px-2 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white text-[11.5px]"
                        >
                          <option value={0}>Any distance</option>
                          <option value={10}>Within 10 km</option>
                          <option value={25}>Within 25 km</option>
                          <option value={50}>Within 50 km</option>
                          <option value={100}>Within 100 km</option>
                        </select>
                      )}
                    </div>

                    {activeEventFilterCount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setEventDateFilter('any');
                          setEventFormatFilter('all');
                          setEventModeFilter('all');
                          setEventEnvFilter('all');
                          setEventClubFilter('all');
                          setEventRegFilter('all');
                          setEventLocationFilter('');
                          setEventRadiusKm(0);
                        }}
                        className="text-[11.5px] text-[#93C5FD] hover:underline cursor-pointer"
                      >
                        Clear filters
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Search Input (hidden on Invites tab) */}
          {!(hubSection === 'clubs' && activeClubTab === 'invites') && (
            <div className="relative">
              <input
                type="text"
                placeholder={
                  hubSection === 'clubs'
                    ? 'Search clubs by name, sport, tag, or location...'
                    : 'Search events & races...'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-11 pl-10 pr-9 rounded-xl bg-[#141414] border border-[#262626] text-white placeholder:text-[#71717A] text-[13px] focus:outline-none focus:border-white transition-colors"
              />
              <Search
                size={15}
                strokeWidth={1.6}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#71717A] hover:text-white cursor-pointer"
                  aria-label="Clear search"
                >
                  <X size={14} strokeWidth={1.7} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Main Stream Content */}
        <div className="px-4 sm:px-6 pb-24 space-y-3">
          {hubSection === 'clubs' ? (
            activeClubTab === 'invites' ? (
              incomingInvites.length === 0 ? (
                <div className="bg-[#141414] border border-[#262626] rounded-2xl py-10 px-5 text-center flex flex-col items-center">
                  <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center mb-3">
                    <Mail size={20} strokeWidth={1.5} className="text-[#A1A1AA]" />
                  </div>
                  <h4 className="text-[15px] font-semibold mb-1.5 text-white">No Pending Invitations</h4>
                  <p className="text-[12.5px] text-[#A1A1AA] max-w-xs mx-auto leading-relaxed">
                    When a club owner or admin invites you to a public, private, or invite-only club, it will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {incomingInvites.map((inv) => {
                    const busy = actionClubId === inv.clubId;
                    return (
                      <div
                        key={inv.id}
                        className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-14 h-14 rounded-xl bg-[#0A0A0A] border border-[#262626] overflow-hidden shrink-0">
                            <EmberCoverThumb
                              src={inv.clubCoverUrl}
                              alt={inv.clubName}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[10.5px] font-mono uppercase tracking-wider text-[#93C5FD]">
                                Invited · {CLUB_PRIVACY_META[inv.clubPrivacy].label}
                              </span>
                            </div>
                            <h3 className="text-[15px] font-semibold text-white truncate mt-0.5">
                              {inv.clubName}
                            </h3>
                            <p className="text-[12px] text-[#A1A1AA] mt-0.5">
                              Invited by <span className="text-white font-medium">{inv.invitedByName}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-[#202022]">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleAcceptInvite(inv)}
                            className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            <CheckCircle2 size={14} />
                            <span>{busy ? 'Joining...' : 'Accept Invite'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeclineInvite(inv)}
                            className="h-10 px-4 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#A1A1AA] hover:text-white text-[12.5px] font-medium cursor-pointer disabled:opacity-50 transition-colors"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            ) : loadingClubs ? (
              <div className="flex flex-col items-center justify-center py-20 space-y-3">
                <div className="w-7 h-7 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <p className="text-[13px] text-[#71717A]">Loading clubs...</p>
              </div>
            ) : clubsError ? (
              <div className="bg-[#141414] border border-red-500/30 rounded-2xl p-6 text-center space-y-3">
                <p className="text-[13.5px] text-red-200">{clubsError}</p>
                <button
                  type="button"
                  onClick={fetchClubs}
                  className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : filteredClubs.length === 0 ? (
              <div className="bg-[#141414] border border-[#262626] rounded-2xl py-10 px-5 text-center flex flex-col items-center">
                <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center mb-3">
                  <Users size={20} strokeWidth={1.5} className="text-[#A1A1AA]" />
                </div>
                <h4 className="text-[15px] font-semibold mb-1.5 text-white">
                  {activeClubTab === 'my' ? 'No Clubs Joined Yet' : 'No Clubs Found'}
                </h4>
                <p className="text-[12.5px] text-[#A1A1AA] max-w-xs mx-auto mb-5 leading-relaxed">
                  {activeClubTab === 'my'
                    ? 'Join a public club, request access to a private club, accept an invitation, or start your own.'
                    : search
                    ? `No clubs match "${search}". Invite-only clubs only appear once you are invited.`
                    : 'Create the first athletic club for your crew with challenges and events.'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreateClub(true)}
                  className="h-10 px-5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus size={15} strokeWidth={2} />
                  <span>Create Club</span>
                </button>
              </div>
            ) : (
              filteredClubs.map((c) => {
                const role = membershipRoles[c.id] || null;
                const isMember = Boolean(role);
                const isOwner = role === 'owner';
                const isAdmin = role === 'admin';
                const isPendingRequest = !isMember && pendingRequestedClubIds.has(c.id);
                const pendingInvite = !isMember ? inviteByClubId.get(c.id) || null : null;
                const ownerReqCount = ownerPendingRequestCounts[c.id] || 0;
                const privacyMeta = CLUB_PRIVACY_META[c.privacy];
                const busy = actionClubId === c.id;

                const sportMeta = getClubSportMeta(c.sport);
                const statusLabel = isOwner
                  ? ownerReqCount > 0
                    ? `Owner · ${ownerReqCount} req`
                    : 'Owner'
                  : isAdmin
                  ? 'Admin'
                  : isMember
                  ? 'Member'
                  : pendingInvite
                  ? 'Invited'
                  : isPendingRequest
                  ? 'Pending'
                  : c.privacy === 'public'
                  ? 'Public'
                  : 'Private';

                const metadataLine = [
                  sportMeta.shortLabel,
                  `${c.memberCount || 1} member${(c.memberCount || 1) === 1 ? '' : 's'}`,
                  c.location || 'Global',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={c.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/community/${c.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/community/${c.id}`);
                      }
                    }}
                    className="bg-[#141414] border border-[#262626] hover:border-[#3F3F46] rounded-2xl p-4 flex flex-col gap-3 text-white cursor-pointer group transition-colors"
                  >
                    {/* Top Row: Thumbnail + Title & Description */}
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-[72px] h-[72px] sm:w-[80px] sm:h-[80px] rounded-xl bg-[#0A0A0A] border border-[#262626] overflow-hidden shrink-0">
                        <EmberCoverThumb
                          src={c.coverPhotoUrl}
                          alt={c.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1 pt-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-[15px] font-semibold tracking-tight text-white leading-snug truncate">
                            {c.name}
                          </h3>
                          <span
                            className={`text-[10.5px] font-mono uppercase tracking-wider shrink-0 ${
                              isOwner || isAdmin
                                ? 'text-white font-semibold'
                                : isMember
                                ? 'text-[#93C5FD]'
                                : pendingInvite || isPendingRequest
                                ? 'text-amber-300'
                                : 'text-[#A1A1AA]'
                            }`}
                          >
                            {statusLabel}
                          </span>
                        </div>

                        <p className="text-[12.5px] text-[#A1A1AA] leading-[1.45] line-clamp-2 break-words">
                          {c.description || 'A dedicated athletic club training together.'}
                        </p>

                        <p className="text-[11px] text-[#71717A] truncate pt-0.5 tabular-nums">
                          {metadataLine}
                        </p>
                      </div>
                    </div>

                    {/* Club Type Tags (up to 3) */}
                    {c.tags && c.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {c.tags.slice(0, 3).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-md bg-[#0A0A0A] border border-[#222224] text-[10.5px] font-medium text-[#D4D4D8]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Bottom Row: Privacy Indicator + Share + Contextual Membership Action */}
                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#202022]">
                      <div className="flex items-center gap-1.5 text-[11.5px] text-[#A1A1AA] min-w-0">
                        {c.privacy === 'public' ? (
                          <Globe size={13} className="text-[#93C5FD] shrink-0" />
                        ) : c.privacy === 'private' ? (
                          <Lock size={13} className="text-amber-300 shrink-0" />
                        ) : (
                          <Mail size={13} className="text-amber-300 shrink-0" />
                        )}
                        <span className="truncate">
                          {privacyMeta.label}
                          {c.privacy === 'private' ? ' · Approval required' : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleShareClub(e, c)}
                          aria-label={`Share ${c.name}`}
                          title="Share Club"
                          className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <Share2 size={13} />
                        </button>

                        {isMember ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/community/${c.id}`);
                            }}
                            className="h-9 px-3.5 rounded-xl text-[12px] font-medium bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                          >
                            {isOwner ? (
                              <Crown size={12} strokeWidth={1.7} />
                            ) : isAdmin ? (
                              <Shield size={12} strokeWidth={1.7} />
                            ) : (
                              <Check size={12} strokeWidth={1.9} />
                            )}
                            <span>Open Club</span>
                          </button>
                        ) : pendingInvite ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleAcceptInvite(pendingInvite);
                            }}
                            className="h-9 px-3.5 rounded-xl text-[12px] font-semibold bg-[#2554C6] hover:bg-[#1E46A8] text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <Check size={13} strokeWidth={2} />
                            <span>{busy ? 'Joining...' : 'Accept Invite'}</span>
                          </button>
                        ) : isPendingRequest ? (
                          <button
                            type="button"
                            onClick={(e) => handleCancelRequest(e, c)}
                            disabled={busy}
                            className="h-9 px-3.5 rounded-xl text-[12px] font-medium bg-[#1C1C1E] border border-[#2E2E32] text-amber-300 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                            title="Tap to cancel join request"
                          >
                            <Clock size={12} strokeWidth={1.6} />
                            <span>Pending</span>
                          </button>
                        ) : c.privacy === 'public' ? (
                          <button
                            type="button"
                            onClick={(e) => handleJoinPublic(e, c)}
                            disabled={busy}
                            className="h-9 px-3.5 rounded-xl text-[12px] font-semibold bg-[#2554C6] hover:bg-[#1E46A8] text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <UserPlus size={13} strokeWidth={2} />
                            <span>{busy ? 'Joining...' : 'Join'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => handleRequestPrivate(e, c)}
                            disabled={busy}
                            className="h-9 px-3.5 rounded-xl text-[12px] font-semibold bg-[#1C1C1E] hover:bg-[#262626] border border-[#3F3F46] text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-50"
                          >
                            <Lock size={12} strokeWidth={1.8} />
                            <span>{busy ? 'Sending...' : 'Request'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )
          ) : loadingEvents ? (
            <div className="flex flex-col items-center justify-center py-20 space-y-3">
              <div className="w-7 h-7 border-2 border-white border-t-transparent rounded-full animate-spin" />
              <p className="text-[13px] text-[#71717A]">Loading events...</p>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="bg-[#141414] border border-[#262626] rounded-2xl py-10 px-5 text-center flex flex-col items-center">
              <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center mb-3">
                <Calendar size={20} strokeWidth={1.5} className="text-[#A1A1AA]" />
              </div>
              <h4 className="text-[15px] font-semibold mb-1.5 text-white">
                {activeEventFilter === 'all' ? 'No Events Yet' : 'No Events In This Category'}
              </h4>
              <p className="text-[12.5px] text-[#A1A1AA] max-w-xs mx-auto mb-5 leading-relaxed">
                {search
                  ? `No events match "${search}".`
                  : 'Host a running race, cycling ride, calisthenics jam, or local sports tournament.'}
              </p>
              <button
                type="button"
                onClick={() => setShowCreateEvent(true)}
                className="h-10 px-5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Plus size={15} strokeWidth={2} />
                <span>Host Event</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredEvents.map((evt) => (
                <EventCard
                  key={evt.id}
                  event={evt}
                  currentUser={currentUser}
                  applying={applyingEventId === evt.id}
                  onOpenDetails={(e) => {
                    setSelectedEvent(e);
                    setSelectedEventInitialTab('overview');
                    setShowEventModal(true);
                  }}
                  onQuickRsvp={handleQuickRsvp}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Floating Action Button */}
      <button
        onClick={() => {
          if (!currentUser) {
            navigate('/login');
          } else if (hubSection === 'events') {
            setShowCreateEvent(true);
          } else {
            setShowCreateClub(true);
          }
        }}
        className="fixed bottom-[calc(5.6rem+var(--safe-bottom))] right-4 sm:right-6 w-12 h-12 bg-[#2554C6] hover:bg-[#1E46A8] text-white border border-[#2554C6] rounded-full flex items-center justify-center active:scale-95 transition-all z-30 cursor-pointer"
        title={hubSection === 'events' ? 'Host Event' : 'Create Club'}
      >
        <Plus size={20} strokeWidth={2} />
      </button>

      {/* Global Event Details Modal */}
      <EventDetailModal
        event={selectedEvent}
        isOpen={showEventModal}
        initialTab={selectedEventInitialTab}
        canManageClubEvent={Boolean(
          selectedEvent?.communityId &&
            (membershipRoles[selectedEvent.communityId] === 'owner' ||
              membershipRoles[selectedEvent.communityId] === 'admin')
        )}
        onClose={() => {
          setShowEventModal(false);
          setSelectedEvent(null);
          setSelectedEventInitialTab('overview');
        }}
        currentUser={currentUser}
        onEventDeleted={(deletedId) => {
          setEvents((prev) => prev.filter((e) => e.id !== deletedId));
        }}
      />

      {/* Create Global Event Modal */}
      <CreateEventModal
        isOpen={showCreateEvent}
        onClose={() => setShowCreateEvent(false)}
        currentUser={currentUser}
        userCommunities={myManagedClubs.map((c) => ({
          id: c.id,
          name: c.name,
          privacy: c.privacy,
          timezone: c.timezone,
          location: c.location,
          isGlobal: c.isGlobal,
          locationLat: c.locationLat,
          locationLng: c.locationLng,
        }))}
        onEventCreated={(_eventId, createdStatus) => {
          showToast(
            createdStatus === 'draft'
              ? 'Draft saved! Find it under Hosting.'
              : 'Event published!'
          );
          if (createdStatus === 'draft') {
            setEventScope('hosting');
          }
        }}
      />

      {/* 5-Step Club Creation Wizard */}
      <CreateClubWizardModal
        isOpen={showCreateClub}
        onClose={() => setShowCreateClub(false)}
        onCreated={(clubId, clubName) => {
          showToast(`Created ${clubName}`);
          navigate(`/community/${clubId}`);
        }}
      />

      <AppToast message={toast} position="top" />
    </div>
  );
}
