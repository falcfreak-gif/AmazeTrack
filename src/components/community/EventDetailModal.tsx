import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Trophy,
  Users,
  Check,
  Share2,
  Trash2,
  Image as ImageIcon,
  Maximize2,
  Crown,
  Edit3,
  Loader2,
  Award,
  Play,
  Square,
  Lock,
  Bell,
  Timer,
  Video,
  Globe,
  Link2,
  Star,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  UserCheck,
  UserX,
  FileText,
  RefreshCw,
  Activity,
  Ban,
  Send,
  ExternalLink,
} from 'lucide-react';
import { db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { EditCoverThemeModal } from '@/src/components/community/EditCoverThemeModal';
import {
  doc,
  collection,
  onSnapshot,
  deleteDoc,
  updateDoc,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { useNavigate } from 'react-router-dom';
import {
  EVENT_ENVIRONMENT_OPTIONS,
  EVENT_FORMAT_OPTIONS,
  EVENT_MODE_OPTIONS,
  EVENT_VISIBILITY_OPTIONS,
  getEventCategoryMeta,
  type EventAttendee,
  type EventEnvironment,
  type EventFormat,
  type EventMode,
  type EventPrivateVirtualDetails,
  type EventRaceResult,
  type EventVisibility,
  type EventWaitlistWindowHours,
  type PodiumWinnerSummary,
  type RunningEvent,
} from '@/src/types/event';
import { getAvailableTimezones } from '@/src/types/club';
import { EmberCoverThumb } from '@/src/components/community/EmberCoverThumb';
import { EventLocationMap } from '@/src/components/community/EventLocationMap';
import { RtInput } from '@/src/components/ui/Input';
import {
  doesAttendeeNeedWaiverAcceptance,
  formatEventDateInTimezone,
  formatEventTimeInTimezone,
  getDateAndTimeInputsInTimezone,
  getEventShareUrl,
  isAuthorizedAttendeeStatus,
  isSeatOccupyingStatus,
  isValidCoordinates,
  normalizeAttendeeDoc,
  normalizeAttendeeStatus,
  normalizeEventDoc,
  normalizeEventLifecycleStatus,
} from '@/src/utils/eventNormalization';
import {
  cancelEventWithNotice,
  checkInAttendee,
  fetchMemberCandidateActivities,
  fetchPrivateVirtualDetails,
  linkMemberActivityToEvent,
  markAttendeePostEventStatus,
  notifyEventUsers,
  performUserRegistrationAction,
  publishDraftEvent,
  reconcileEventWaitlist,
  reviewAttendeeApproval,
  saveEventCompetitionResult,
  toggleEventRegistrationClosed,
  updateEventDetailsBeforeStart,
  type CandidateMemberActivity,
} from '@/src/services/eventService';

interface EventDetailModalProps {
  event: RunningEvent | null;
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  canManageClubEvent?: boolean;
  initialTab?: 'overview' | 'participants' | 'podium';
  onEventUpdated?: () => void;
  onEventDeleted?: (eventId: string) => void;
}

interface PodiumSlotDraft {
  rank: 1 | 2 | 3;
  selectionMode: 'attendee' | 'guest';
  userId: string;
  guestName: string;
  resultNote: string;
}

const RANK_META: Record<
  1 | 2 | 3,
  { title: string; prize: 'first_prize' | 'second_prize' | 'third_prize'; label: string; accent: string }
> = {
  1: { title: '1st Place', prize: 'first_prize', label: '1st Place · Gold', accent: 'text-amber-300 border-amber-400/40 bg-amber-500/10' },
  2: { title: '2nd Place', prize: 'second_prize', label: '2nd Place · Silver', accent: 'text-zinc-200 border-zinc-400/40 bg-zinc-400/10' },
  3: { title: '3rd Place', prize: 'third_prize', label: '3rd Place · Bronze', accent: 'text-orange-300 border-orange-400/40 bg-orange-500/10' },
};

function formatElapsedClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
}

function formatReadableDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function formatOfferCountdown(expiresAt: number, now: number): string {
  const diffSec = Math.max(0, Math.floor((expiresAt - now) / 1000));
  if (diffSec <= 0) return 'Expired';
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m left`;
  if (mins > 0) return `${mins}m ${secs}s left`;
  return `${secs}s left`;
}

function buildInitialPodiumDraft(winners?: PodiumWinnerSummary[]): PodiumSlotDraft[] {
  return ([1, 2, 3] as const).map((rank) => {
    const existing = winners?.find((w) => w.rank === rank);
    if (!existing) {
      return {
        rank,
        selectionMode: 'attendee',
        userId: '',
        guestName: '',
        resultNote: '',
      };
    }
    return {
      rank,
      selectionMode: existing.isGuest || !existing.userId ? 'guest' : 'attendee',
      userId: existing.isGuest ? '' : existing.userId || '',
      guestName: existing.isGuest || !existing.userId ? existing.userName || '' : '',
      resultNote: existing.resultNote || '',
    };
  });
}

function getAttendeeStatusBadge(status: EventAttendee['status']): { label: string; className: string } {
  const norm = normalizeAttendeeStatus(status);
  switch (norm) {
    case 'checked_in':
      return { label: 'Checked In', className: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' };
    case 'attended':
      return { label: 'Attended', className: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200' };
    case 'no_show':
      return { label: 'No-Show', className: 'bg-red-500/15 border-red-500/40 text-red-300' };
    case 'awaiting_approval':
      return { label: 'Awaiting Approval', className: 'bg-amber-500/15 border-amber-500/40 text-amber-300' };
    case 'waitlist_offered':
      return { label: 'Offer Sent', className: 'bg-[#2554C6]/25 border-[#60A5FA]/50 text-[#93C5FD]' };
    case 'waitlisted':
      return { label: 'Waitlisted', className: 'bg-[#1C1C1E] border-[#3F3F46] text-[#D4D4D8]' };
    case 'interested':
      return { label: 'Interested', className: 'bg-[#1C1C1E] border-[#2E2E32] text-[#A1A1AA]' };
    case 'cancelled':
      return { label: 'Cancelled', className: 'bg-red-500/10 border-red-500/30 text-red-300' };
    case 'pending_payment':
      return { label: 'Pending Payment', className: 'bg-amber-500/15 border-amber-500/40 text-amber-200' };
    default:
      return { label: 'Registered', className: 'bg-[#2554C6]/15 border-[#2554C6]/40 text-[#93C5FD]' };
  }
}

export function EventDetailModal({
  event,
  isOpen,
  onClose,
  currentUser,
  canManageClubEvent = false,
  initialTab = 'overview',
  onEventUpdated,
  onEventDeleted,
}: EventDetailModalProps) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'overview' | 'participants' | 'podium'>(initialTab);
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [results, setResults] = useState<EventRaceResult[]>([]);
  const [loadingAttendees, setLoadingAttendees] = useState(true);
  const [privateVirtual, setPrivateVirtual] = useState<EventPrivateVirtualDetails | null>(null);
  const [loadingVirtual, setLoadingVirtual] = useState(false);

  const [applying, setApplying] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [notifyToast, setNotifyToast] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Waiver gate state
  const [pendingWaiverAction, setPendingWaiverAction] = useState<'register' | 'claim_waitlist_offer' | null>(null);
  const [waiverCheckbox, setWaiverCheckbox] = useState(false);

  // Lifecycle state
  const [lifecycleLoading, setLifecycleLoading] = useState(false);
  const [showStartConfirm, setShowStartConfirm] = useState(false);
  const [showStopConfirm, setShowStopConfirm] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  // Poster & Pre-Start Details Editor
  const [showFullPoster, setShowFullPoster] = useState(false);
  const [showEditPosterModal, setShowEditPosterModal] = useState(false);
  const [editingDetails, setEditingDetails] = useState(false);
  const [savingDetails, setSavingDetails] = useState(false);
  const [editDateStr, setEditDateStr] = useState('');
  const [editTime24, setEditTime24] = useState('06:30');
  const [editTimezone, setEditTimezone] = useState('');
  const [editFormat, setEditFormat] = useState<EventFormat>('social');
  const [editMode, setEditMode] = useState<EventMode>('in_person');
  const [editVisibility, setEditVisibility] = useState<EventVisibility>('public');
  const [editEnvironment, setEditEnvironment] = useState<EventEnvironment>('outdoor');
  const [editLocation, setEditLocation] = useState('');
  const [editMeetingPoint, setEditMeetingPoint] = useState('');
  const [editLat, setEditLat] = useState<number | null>(null);
  const [editLng, setEditLng] = useState<number | null>(null);
  const [editVirtualPlatform, setEditVirtualPlatform] = useState('');
  const [editVirtualUrl, setEditVirtualUrl] = useState('');
  const [editVirtualDetails, setEditVirtualDetails] = useState('');
  const [editFormatDetails, setEditFormatDetails] = useState('');
  const [editSurface, setEditSurface] = useState('');
  const [editPaceGroups, setEditPaceGroups] = useState('');
  const [editRouteSummary, setEditRouteSummary] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editMaxCap, setEditMaxCap] = useState('');
  const [editWaitlistEnabled, setEditWaitlistEnabled] = useState(false);
  const [editWaitlistWindow, setEditWaitlistWindow] = useState<EventWaitlistWindowHours>(6);
  const [editDeadlineDate, setEditDeadlineDate] = useState('');
  const [editDeadlineTime, setEditDeadlineTime] = useState('23:59');
  const [editWaiverText, setEditWaiverText] = useState('');

  // Roster actions & activity linking
  const [rosterFilter, setRosterFilter] = useState<'all' | 'confirmed' | 'pending' | 'waitlist' | 'interested'>('all');
  const [busyAttendeeId, setBusyAttendeeId] = useState<string | null>(null);
  const [reconcilingWaitlist, setReconcilingWaitlist] = useState(false);
  const [showLinkActivityPanel, setShowLinkActivityPanel] = useState(false);
  const [candidateActivities, setCandidateActivities] = useState<CandidateMemberActivity[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [showLinkedOnRoster, setShowLinkedOnRoster] = useState(true);
  const [linkingActivityId, setLinkingActivityId] = useState<string | null>(null);

  // Podium & Competition Results state
  const [editingPodium, setEditingPodium] = useState(false);
  const [podiumDraft, setPodiumDraft] = useState<PodiumSlotDraft[]>(buildInitialPodiumDraft());
  const [savingPodium, setSavingPodium] = useState(false);
  const [podiumError, setPodiumError] = useState('');

  const [showLogResult, setShowLogResult] = useState(false);
  const [resultTargetUserId, setResultTargetUserId] = useState('');
  const [resultDistance, setResultDistance] = useState('');
  const [resultDurationMin, setResultDurationMin] = useState('');
  const [resultWeightKg, setResultWeightKg] = useState('');
  const [resultReps, setResultReps] = useState('');
  const [resultMatchScore, setResultMatchScore] = useState('');
  const [resultDivision, setResultDivision] = useState('');
  const [resultNote, setResultNote] = useState('');
  const [savingResult, setSavingResult] = useState(false);

  // Delete confirmation state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Real-time event state
  const [activeEvent, setActiveEvent] = useState<RunningEvent | null>(event);
  const availableTimezones = useMemo(() => getAvailableTimezones(), []);

  useEffect(() => {
    if (event) {
      setActiveEvent(normalizeEventDoc(event.id, event as any));
      setActiveTab(initialTab);
      setEditingDetails(false);
      setEditingPodium(false);
      setShowDeleteConfirm(false);
      setShowStartConfirm(false);
      setShowStopConfirm(false);
      setShowCancelDialog(false);
      setShowFullPoster(false);
      setPendingWaiverAction(null);
      setWaiverCheckbox(false);
      setShowLinkActivityPanel(false);
      setShowLogResult(false);
      setNotifyToast('');
      setErrorBanner('');
      setPodiumDraft(buildInitialPodiumDraft(event.podiumWinners));
    }
  }, [event, initialTab]);

  // Ticker for waitlist offer countdowns
  useEffect(() => {
    if (!isOpen) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [isOpen]);

  // Real-time Firestore listener on event document
  useEffect(() => {
    if (!isOpen || !event?.id || !currentUser) return;
    const eventRef = doc(db, 'events', event.id);
    const unsub = onSnapshot(
      eventRef,
      (snap) => {
        if (snap.exists()) {
          setActiveEvent(normalizeEventDoc(snap.id, snap.data() as any));
        }
      },
      (err) => {
        console.warn('Event detail listener notice:', err);
      }
    );
    return unsub;
  }, [isOpen, event?.id, currentUser]);

  // Real-time listener for attendees
  useEffect(() => {
    if (!isOpen || !activeEvent?.id || !currentUser) {
      setLoadingAttendees(false);
      return;
    }
    setLoadingAttendees(true);
    const attendeesRef = collection(db, 'events', activeEvent.id, 'attendees');
    const unsub = onSnapshot(
      attendeesRef,
      (snap) => {
        const list: EventAttendee[] = [];
        snap.forEach((d) => {
          list.push(normalizeAttendeeDoc(d.id, d.data() as any));
        });
        list.sort((a, b) => (a.rsvpAt || 0) - (b.rsvpAt || 0));
        setAttendees(list);
        setLoadingAttendees(false);
      },
      (err) => {
        console.warn('Event attendees listener notice:', err);
        setLoadingAttendees(false);
      }
    );
    return unsub;
  }, [isOpen, activeEvent?.id, currentUser]);

  // Real-time listener for competition results
  useEffect(() => {
    if (!isOpen || !activeEvent?.id || !currentUser) return;
    const resultsRef = collection(db, 'events', activeEvent.id, 'results');
    const unsub = onSnapshot(
      resultsRef,
      (snap) => {
        const list: EventRaceResult[] = [];
        snap.forEach((d) => {
          const data = d.data() as any;
          list.push({
            id: d.id,
            userId: data.userId || d.id,
            userName: data.userName || 'Athlete',
            userPhotoUrl: data.userPhotoUrl || '',
            eventCategory: data.eventCategory || activeEvent.eventCategory,
            distance: typeof data.distance === 'number' ? data.distance : 0,
            duration: typeof data.duration === 'number' ? data.duration : 0,
            pace: typeof data.pace === 'number' ? data.pace : 0,
            score: typeof data.score === 'number' ? data.score : 0,
            weightKg: typeof data.weightKg === 'number' ? data.weightKg : null,
            reps: typeof data.reps === 'number' ? data.reps : null,
            matchScore: data.matchScore || '',
            division: data.division || '',
            resultNote: data.resultNote || '',
            completedAt: typeof data.completedAt === 'number' ? data.completedAt : Date.now(),
          });
        });
        list.sort((a, b) => {
          if (activeEvent.eventCategory === 'distance') {
            if (b.distance !== a.distance) return b.distance - a.distance;
            return (a.duration || Infinity) - (b.duration || Infinity);
          }
          if (typeof b.weightKg === 'number' || typeof a.weightKg === 'number') {
            return (b.weightKg || 0) - (a.weightKg || 0);
          }
          if (typeof b.reps === 'number' || typeof a.reps === 'number') {
            return (b.reps || 0) - (a.reps || 0);
          }
          return (b.score || 0) - (a.score || 0);
        });
        setResults(list);
      },
      () => {}
    );
    return unsub;
  }, [isOpen, activeEvent?.id, activeEvent?.eventCategory, currentUser]);

  const isHost = Boolean(
    currentUser && activeEvent && (activeEvent.hostUserId === currentUser.uid || canManageClubEvent)
  );

  const currentUserAttendee = useMemo(
    () => (currentUser ? attendees.find((a) => a.userId === currentUser.uid) || null : null),
    [attendees, currentUser]
  );

  const canAccessVirtualDetails = Boolean(
    activeEvent &&
      activeEvent.eventMode !== 'in_person' &&
      (isHost || isAuthorizedAttendeeStatus(currentUserAttendee?.status))
  );

  // Conditionally load attendee-only private virtual details
  useEffect(() => {
    if (!isOpen || !activeEvent?.id || !canAccessVirtualDetails) {
      setPrivateVirtual(null);
      return;
    }
    let cancelled = false;
    setLoadingVirtual(true);
    fetchPrivateVirtualDetails(activeEvent.id)
      .then((details) => {
        if (!cancelled) setPrivateVirtual(details);
      })
      .finally(() => {
        if (!cancelled) setLoadingVirtual(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, activeEvent?.id, canAccessVirtualDetails, activeEvent?.updatedAt]);

  // Live ticking timer while event is in_progress
  useEffect(() => {
    if (!isOpen || !activeEvent) return;
    if (activeEvent.status === 'in_progress' && activeEvent.startedAt) {
      const updateTick = () => {
        const diff = Math.max(0, Math.floor((Date.now() - (activeEvent.startedAt || Date.now())) / 1000));
        setElapsedSeconds(diff);
      };
      updateTick();
      const timer = window.setInterval(updateTick, 1000);
      return () => window.clearInterval(timer);
    }
    if (activeEvent.status === 'completed') {
      if (typeof activeEvent.eventDurationSec === 'number' && activeEvent.eventDurationSec > 0) {
        setElapsedSeconds(activeEvent.eventDurationSec);
      } else if (activeEvent.startedAt && activeEvent.endedAt) {
        setElapsedSeconds(Math.max(1, Math.floor((activeEvent.endedAt - activeEvent.startedAt) / 1000)));
      } else {
        setElapsedSeconds(0);
      }
    } else {
      setElapsedSeconds(0);
    }
  }, [isOpen, activeEvent?.status, activeEvent?.startedAt, activeEvent?.endedAt, activeEvent?.eventDurationSec]);

  if (!isOpen || !activeEvent) return null;

  const lifecycle = normalizeEventLifecycleStatus(activeEvent.status, {
    registrationClosed: activeEvent.registrationClosed,
    registrationDeadline: activeEvent.registrationDeadline,
    now: nowTick,
  });
  const isDraft = lifecycle === 'draft';
  const isLive = lifecycle === 'in_progress';
  const isEnded = lifecycle === 'completed';
  const isCancelled = lifecycle === 'cancelled';
  const isRegClosed = lifecycle === 'registration_closed';
  const isPreStart = isDraft || lifecycle === 'upcoming' || isRegClosed;

  const category = activeEvent.eventCategory || 'distance';
  const categoryMeta = getEventCategoryMeta(category);
  const isDistanceEvent = category === 'distance';
  const sportLabel = activeEvent.sportName || categoryMeta.sports[0];
  const posterSrc = activeEvent.posterUrl || activeEvent.coverPhotoUrl || '';

  const myNormStatus = currentUserAttendee ? normalizeAttendeeStatus(currentUserAttendee.status) : null;
  const isConfirmedAttendee = isAuthorizedAttendeeStatus(currentUserAttendee?.status);
  const isOfferedActive =
    myNormStatus === 'waitlist_offered' &&
    typeof currentUserAttendee?.offerExpiresAt === 'number' &&
    currentUserAttendee.offerExpiresAt > nowTick;
  const isWaitlisted = myNormStatus === 'waitlisted';
  const isPendingApproval = myNormStatus === 'awaiting_approval';
  const isInterested = myNormStatus === 'interested';
  const needsWaiver = doesAttendeeNeedWaiverAcceptance(activeEvent, currentUserAttendee);

  const confirmedAttendees = attendees.filter((a) => isAuthorizedAttendeeStatus(a.status));
  const pendingApprovalAttendees = attendees.filter((a) => normalizeAttendeeStatus(a.status) === 'awaiting_approval');
  const offeredAttendees = attendees.filter(
    (a) =>
      normalizeAttendeeStatus(a.status) === 'waitlist_offered' &&
      typeof a.offerExpiresAt === 'number' &&
      a.offerExpiresAt > nowTick
  );
  const waitlistedAttendees = attendees
    .filter((a) => normalizeAttendeeStatus(a.status) === 'waitlisted')
    .sort((a, b) => (a.waitlistedAt ?? a.rsvpAt ?? 0) - (b.waitlistedAt ?? b.rsvpAt ?? 0));
  const interestedAttendees = attendees.filter((a) => normalizeAttendeeStatus(a.status) === 'interested');
  const myWaitlistPosition = currentUser
    ? waitlistedAttendees.findIndex((a) => a.userId === currentUser.uid) + 1
    : 0;

  const activeSeatCount = Math.max(
    activeEvent.attendeeCount || 0,
    attendees.filter((a) => isSeatOccupyingStatus(a.status, a.offerExpiresAt, nowTick)).length
  );
  const maxCap = activeEvent.maxParticipants || 0;
  const isAtCapacity = maxCap > 0 && activeSeatCount >= maxCap;

  const notifiableMemberIds = attendees
    .filter((a) => {
      const s = normalizeAttendeeStatus(a.status);
      return (
        a.userId &&
        a.userId !== currentUser?.uid &&
        (s === 'registered' || s === 'checked_in' || s === 'attended' || s === 'waitlisted' || s === 'waitlist_offered')
      );
    })
    .map((a) => a.userId);

  const podiumWinners = Array.isArray(activeEvent.podiumWinners)
    ? [...activeEvent.podiumWinners].sort((a, b) => a.rank - b.rank)
    : [];
  const hasPodium = podiumWinners.length > 0;

  const hostOrgLabel =
    activeEvent.hostType === 'organization'
      ? activeEvent.organizationName || activeEvent.hostName
      : activeEvent.communityName || activeEvent.hostName;

  const formattedDate = formatEventDateInTimezone(activeEvent.date, activeEvent.timezone);
  const formattedTime = formatEventTimeInTimezone(activeEvent.date, activeEvent.timezone, activeEvent.time);
  const formattedDeadline = activeEvent.registrationDeadline
    ? `${formatEventDateInTimezone(activeEvent.registrationDeadline, activeEvent.timezone)} · ${formatEventTimeInTimezone(
        activeEvent.registrationDeadline,
        activeEvent.timezone
      )}`
    : null;

  const showNoticeBanner = (msg: string) => {
    setErrorBanner('');
    setNotifyToast(msg);
    setTimeout(() => {
      setNotifyToast((prev) => (prev === msg ? '' : prev));
    }, 4000);
  };

  const showErrorBanner = (msg: string) => {
    setErrorBanner(msg);
    setTimeout(() => {
      setErrorBanner((prev) => (prev === msg ? '' : prev));
    }, 5000);
  };

  // ==========================================
  // Registration, Waitlist, Waiver Actions
  // ==========================================

  const executeRegistrationAction = async (
    action: 'register' | 'interested' | 'claim_waitlist_offer' | 'cancel',
    acceptedWaiverVersion?: number | null
  ) => {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    setApplying(true);
    setErrorBanner('');
    try {
      const res = await performUserRegistrationAction(activeEvent.id, action, currentUser, {
        acceptedWaiverVersion,
      });
      setPendingWaiverAction(null);
      setWaiverCheckbox(false);
      showNoticeBanner(res.message);
      onEventUpdated?.();
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not update registration.');
    } finally {
      setApplying(false);
    }
  };

  const handleRequestRegistration = (action: 'register' | 'claim_waitlist_offer') => {
    if (!currentUser) {
      navigate('/login');
      return;
    }
    if (needsWaiver) {
      setPendingWaiverAction(action);
      setWaiverCheckbox(false);
      return;
    }
    executeRegistrationAction(action, activeEvent.waiverVersion ?? null);
  };

  // ==========================================
  // Host Lifecycle & Management Actions
  // ==========================================

  const handlePublishDraft = async () => {
    if (!isHost || !currentUser || !isDraft) return;
    setLifecycleLoading(true);
    try {
      await publishDraftEvent(activeEvent, currentUser);
      showNoticeBanner('Event published! Registration is now open.');
      onEventUpdated?.();
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not publish draft.');
    } finally {
      setLifecycleLoading(false);
    }
  };

  const handleStartEvent = async () => {
    if (!isHost || !currentUser || (lifecycle !== 'upcoming' && lifecycle !== 'registration_closed')) return;
    setLifecycleLoading(true);
    const now = Date.now();
    try {
      await updateDoc(doc(db, 'events', activeEvent.id), {
        status: 'in_progress',
        startedAt: now,
        startedByUserId: currentUser.uid,
        startedByName: currentUser.displayName || activeEvent.hostName || 'Event Host',
        endedAt: null,
        eventDurationSec: null,
        updatedAt: now,
      });

      const notifiedCount = await notifyEventUsers(notifiableMemberIds, currentUser, {
        type: 'event_started',
        eventId: activeEvent.id,
        eventTitle: activeEvent.title,
        sportName: sportLabel,
        location: activeEvent.location,
        communityId: activeEvent.communityId,
        dedupeKey: 'evt_start',
        message: `${currentUser.displayName || activeEvent.hostName || 'Host'} started ${activeEvent.title}. Begin now!`,
        extra: { startedAt: now },
      });

      setShowStartConfirm(false);
      showNoticeBanner(
        notifiedCount > 0
          ? `Event started — notified ${notifiedCount} registered participant${notifiedCount === 1 ? '' : 's'}!`
          : 'Event started — live timer is running.'
      );
      onEventUpdated?.();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${activeEvent.id}`);
    } finally {
      setLifecycleLoading(false);
    }
  };

  const handleStopEvent = async () => {
    if (!isHost || !currentUser || !isLive) return;
    setLifecycleLoading(true);
    const now = Date.now();
    const finalDurationSec = activeEvent.startedAt
      ? Math.max(1, Math.round((now - activeEvent.startedAt) / 1000))
      : Math.max(1, elapsedSeconds);
    const durationLabel = formatReadableDuration(finalDurationSec);

    try {
      await updateDoc(doc(db, 'events', activeEvent.id), {
        status: 'completed',
        endedAt: now,
        concludedAt: now,
        eventDurationSec: finalDurationSec,
        concludedByName: currentUser.displayName || activeEvent.hostName || 'Event Host',
        updatedAt: now,
      });

      await notifyEventUsers(notifiableMemberIds, currentUser, {
        type: 'event_ended',
        eventId: activeEvent.id,
        eventTitle: activeEvent.title,
        sportName: sportLabel,
        location: activeEvent.location,
        communityId: activeEvent.communityId,
        dedupeKey: 'evt_end',
        message: `${activeEvent.title} has ended (${durationLabel}). Podium & results are now unlocked.`,
        extra: { endedAt: now, eventDurationLabel: durationLabel },
      });

      setShowStopConfirm(false);
      setActiveTab('podium');
      showNoticeBanner(`Event stopped (${durationLabel}) — Podium & results unlocked!`);
      onEventUpdated?.();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${activeEvent.id}`);
    } finally {
      setLifecycleLoading(false);
    }
  };

  const handleToggleRegClosed = async () => {
    if (!isHost || isDraft || isLive || isEnded || isCancelled) return;
    setLifecycleLoading(true);
    try {
      const nextClosed = !activeEvent.registrationClosed;
      await toggleEventRegistrationClosed(activeEvent, nextClosed);
      showNoticeBanner(nextClosed ? 'Registration closed.' : 'Registration reopened.');
      onEventUpdated?.();
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not update registration status.');
    } finally {
      setLifecycleLoading(false);
    }
  };

  const handleCancelEvent = async () => {
    if (!isHost || !currentUser || isEnded || isCancelled) return;
    setLifecycleLoading(true);
    try {
      const notified = await cancelEventWithNotice(activeEvent, cancelReason, notifiableMemberIds, currentUser);
      setShowCancelDialog(false);
      setCancelReason('');
      showNoticeBanner(
        notified > 0
          ? `Event cancelled — notified ${notified} participant${notified === 1 ? '' : 's'}.`
          : 'Event cancelled.'
      );
      onEventUpdated?.();
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not cancel event.');
    } finally {
      setLifecycleLoading(false);
    }
  };

  const handleSend24hReminder = async () => {
    if (!isHost || !currentUser || !isPreStart || isDraft) return;
    setLifecycleLoading(true);
    try {
      const notified = await notifyEventUsers(notifiableMemberIds, currentUser, {
        type: 'event_reminder_24h',
        eventId: activeEvent.id,
        eventTitle: activeEvent.title,
        sportName: sportLabel,
        location: activeEvent.location,
        communityId: activeEvent.communityId,
        dedupeKey: 'evt_rem24',
        message: `Reminder: ${activeEvent.title} starts ${formattedDate} at ${formattedTime} — ${activeEvent.location}.`,
      });
      showNoticeBanner(
        notified > 0
          ? `Reminder sent to ${notified} participant${notified === 1 ? '' : 's'}.`
          : 'No other registered participants to remind yet.'
      );
    } finally {
      setLifecycleLoading(false);
    }
  };

  const handleOpenDetailsEditor = () => {
    if (!isPreStart) {
      showErrorBanner('Core event details are locked once the event starts, ends, or is cancelled.');
      return;
    }
    const { dateStr, time24 } = getDateAndTimeInputsInTimezone(activeEvent.date, activeEvent.timezone);
    setEditDateStr(activeEvent.startDateStr || dateStr);
    setEditTime24(activeEvent.startTime24 || time24);
    setEditTimezone(activeEvent.timezone);
    setEditFormat(activeEvent.eventFormat);
    setEditMode(activeEvent.eventMode);
    setEditVisibility(activeEvent.visibility);
    setEditEnvironment(activeEvent.environment || 'outdoor');
    setEditLocation(activeEvent.location || '');
    setEditMeetingPoint(activeEvent.meetingPoint || '');
    setEditLat(activeEvent.locationLat ?? null);
    setEditLng(activeEvent.locationLng ?? null);
    setEditVirtualPlatform(activeEvent.virtualPlatform || '');
    setEditVirtualUrl(privateVirtual?.virtualMeetingUrl || '');
    setEditVirtualDetails(privateVirtual?.virtualMeetingDetails || '');
    setEditFormatDetails(activeEvent.formatDetails || '');
    setEditSurface(activeEvent.surface || '');
    setEditPaceGroups(activeEvent.paceGroups || '');
    setEditRouteSummary(activeEvent.routeSummary || '');
    setEditDescription(activeEvent.description || '');
    setEditMaxCap(activeEvent.maxParticipants ? String(activeEvent.maxParticipants) : '');
    setEditWaitlistEnabled(Boolean(activeEvent.waitlistEnabled));
    setEditWaitlistWindow(activeEvent.waitlistWindowHours || 6);
    if (activeEvent.registrationDeadline) {
      const dl = getDateAndTimeInputsInTimezone(activeEvent.registrationDeadline, activeEvent.timezone);
      setEditDeadlineDate(dl.dateStr);
      setEditDeadlineTime(dl.time24);
    } else {
      setEditDeadlineDate('');
      setEditDeadlineTime('23:59');
    }
    setEditWaiverText(activeEvent.waiverText || '');
    setEditingDetails(true);
  };

  const handleSaveEditedDetails = async () => {
    if (!isHost || !currentUser || !isPreStart) return;
    setSavingDetails(true);
    setErrorBanner('');
    try {
      const res = await updateEventDetailsBeforeStart(
        activeEvent,
        {
          dateStr: editDateStr,
          timeInput: editTime24,
          timezone: editTimezone,
          eventFormat: editFormat,
          eventMode: editMode,
          visibility: editVisibility,
          environment: editEnvironment,
          location: editLocation,
          locationLat: editLat,
          locationLng: editLng,
          meetingPoint: editMeetingPoint,
          virtualPlatform: editVirtualPlatform,
          virtualMeetingUrl: editVirtualUrl,
          virtualMeetingDetails: editVirtualDetails,
          formatDetails: editFormatDetails,
          surface: editSurface,
          paceGroups: editPaceGroups,
          routeSummary: editRouteSummary,
          description: editDescription,
          maxParticipantsRaw: editMaxCap,
          waitlistEnabled: editWaitlistEnabled,
          waitlistWindowHours: editWaitlistWindow,
          registrationDeadlineDateStr: editDeadlineDate,
          registrationDeadlineTimeInput: editDeadlineTime,
          waiverText: editWaiverText,
        },
        notifiableMemberIds,
        currentUser
      );
      setEditingDetails(false);
      const parts = ['Event details updated'];
      if (res.notifiedCount > 0) parts.push(`notified ${res.notifiedCount}`);
      if (res.promotedFromWaitlist > 0) parts.push(`sent ${res.promotedFromWaitlist} waitlist offer(s)`);
      showNoticeBanner(`${parts.join(' · ')}.`);
      onEventUpdated?.();
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not update event details.');
    } finally {
      setSavingDetails(false);
    }
  };

  // ==========================================
  // Roster & Attendance Actions
  // ==========================================

  const handleApprovalDecision = async (userId: string, decision: 'approve' | 'reject') => {
    if (!isHost || !currentUser) return;
    setBusyAttendeeId(userId);
    try {
      await reviewAttendeeApproval(activeEvent, userId, decision, currentUser);
      showNoticeBanner(decision === 'approve' ? 'Attendee approved.' : 'Request declined.');
      onEventUpdated?.();
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not process approval.');
    } finally {
      setBusyAttendeeId(null);
    }
  };

  const handleToggleCheckIn = async (att: EventAttendee) => {
    if (!isHost || !currentUser) return;
    const isChecked = normalizeAttendeeStatus(att.status) === 'checked_in';
    setBusyAttendeeId(att.userId);
    try {
      await checkInAttendee(activeEvent, att.userId, !isChecked, currentUser);
      showNoticeBanner(!isChecked ? `${att.userName} checked in.` : `Check-in undone for ${att.userName}.`);
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not update check-in.');
    } finally {
      setBusyAttendeeId(null);
    }
  };

  const handlePostEventOutcome = async (att: EventAttendee, outcome: 'attended' | 'no_show') => {
    if (!isHost || !currentUser) return;
    setBusyAttendeeId(att.userId);
    try {
      await markAttendeePostEventStatus(activeEvent, att.userId, outcome, currentUser);
      showNoticeBanner(`${att.userName} marked as ${outcome === 'attended' ? 'Attended' : 'No-Show'}.`);
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not update attendance.');
    } finally {
      setBusyAttendeeId(null);
    }
  };

  const handleReconcileWaitlist = async () => {
    if (!isHost || !currentUser) return;
    setReconcilingWaitlist(true);
    try {
      const res = await reconcileEventWaitlist(activeEvent.id, currentUser);
      if (res.expiredCount === 0 && res.promotedCount === 0) {
        showNoticeBanner('Waitlist is up to date — no expired offers or open spots.');
      } else {
        showNoticeBanner(
          `Waitlist synced: ${res.expiredCount} expired, ${res.promotedCount} new offer(s) sent.`
        );
      }
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not reconcile waitlist.');
    } finally {
      setReconcilingWaitlist(false);
    }
  };

  const handleOpenLinkActivity = async () => {
    if (!currentUser) return;
    setShowLinkActivityPanel(true);
    setShowLinkedOnRoster(currentUserAttendee?.showLinkedActivity !== false);
    setLoadingCandidates(true);
    try {
      const items = await fetchMemberCandidateActivities(currentUser.uid, activeEvent);
      setCandidateActivities(items);
    } finally {
      setLoadingCandidates(false);
    }
  };

  const handleLinkActivity = async (activity: CandidateMemberActivity | null) => {
    if (!currentUser) return;
    setLinkingActivityId(activity ? activity.id : 'unlink');
    try {
      await linkMemberActivityToEvent(activeEvent.id, currentUser.uid, activity, showLinkedOnRoster);
      showNoticeBanner(activity ? `Linked "${activity.title}" to this event.` : 'Activity link removed.');
      setShowLinkActivityPanel(false);
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not link activity.');
    } finally {
      setLinkingActivityId(null);
    }
  };

  // ==========================================
  // Podium & Competition Results Actions
  // ==========================================

  const handleOpenPodiumEditor = () => {
    if (!isHost || !isEnded) return;
    setPodiumDraft(buildInitialPodiumDraft(podiumWinners));
    setPodiumError('');
    setEditingPodium(true);
    setActiveTab('podium');
  };

  const handleSavePodium = async () => {
    if (!isHost || !currentUser || !isEnded) return;
    setPodiumError('');

    const finalWinners: PodiumWinnerSummary[] = [];
    const seenAttendeeIds = new Set<string>();

    for (const slot of podiumDraft) {
      const meta = RANK_META[slot.rank];
      if (slot.selectionMode === 'attendee') {
        if (!slot.userId) continue;
        if (seenAttendeeIds.has(slot.userId)) {
          setPodiumError('The same athlete cannot hold two podium positions.');
          return;
        }
        seenAttendeeIds.add(slot.userId);
        const matched = confirmedAttendees.find((a) => a.userId === slot.userId);
        if (!matched) continue;
        finalWinners.push({
          rank: slot.rank,
          prize: meta.prize,
          prizeLabel: meta.label,
          userId: matched.userId,
          userName: matched.userName,
          userPhotoUrl: matched.userPhotoUrl || '',
          resultNote: slot.resultNote.trim(),
          isGuest: false,
        });
      } else {
        const trimmedGuest = slot.guestName.trim();
        if (!trimmedGuest) continue;
        finalWinners.push({
          rank: slot.rank,
          prize: meta.prize,
          prizeLabel: meta.label,
          userId: '',
          userName: trimmedGuest,
          userPhotoUrl: '',
          resultNote: slot.resultNote.trim(),
          isGuest: true,
        });
      }
    }

    if (finalWinners.length === 0) {
      setPodiumError('Select at least one podium winner before publishing.');
      return;
    }

    setSavingPodium(true);
    const now = Date.now();
    try {
      await updateDoc(doc(db, 'events', activeEvent.id), {
        podiumWinners: finalWinners,
        podiumPublishedAt: now,
        podiumPublishedByName: currentUser.displayName || activeEvent.hostName || 'Event Host',
        updatedAt: now,
      });

      const summaryNames = finalWinners
        .map((w) => `#${w.rank} ${w.userName}${w.resultNote ? ` (${w.resultNote})` : ''}`)
        .join(' · ');

      await notifyEventUsers(notifiableMemberIds, currentUser, {
        type: 'event_podium',
        eventId: activeEvent.id,
        eventTitle: activeEvent.title,
        sportName: sportLabel,
        location: activeEvent.location,
        communityId: activeEvent.communityId,
        dedupeKey: 'evt_podium',
        message: `Official podium for ${activeEvent.title}: ${summaryNames}`,
      });

      setEditingPodium(false);
      showNoticeBanner('Official podium published & participants notified!');
      onEventUpdated?.();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `events/${activeEvent.id}`);
    } finally {
      setSavingPodium(false);
    }
  };

  const handleSaveCompetitionResult = async () => {
    if (!currentUser) return;
    const targetId = isHost && resultTargetUserId ? resultTargetUserId : currentUser.uid;
    const targetAtt = attendees.find((a) => a.userId === targetId);
    const targetName = targetAtt?.userName || currentUser.displayName || 'Athlete';
    const targetPhoto = targetAtt?.userPhotoUrl || currentUser.photoURL || '';

    const dist = resultDistance ? Number(resultDistance) : 0;
    const durSec = resultDurationMin ? Math.round(Number(resultDurationMin) * 60) : 0;
    const pace = dist > 0 && durSec > 0 ? durSec / 60 / dist : 0;
    const weightKg = resultWeightKg ? Number(resultWeightKg) : null;
    const reps = resultReps ? Math.round(Number(resultReps)) : null;

    if (isDistanceEvent && dist <= 0 && durSec <= 0) {
      showErrorBanner('Enter a distance or duration for this distance result.');
      return;
    }
    if (category === 'non_track' && weightKg === null && reps === null && !resultNote.trim()) {
      showErrorBanner('Enter weight, reps, or a result note.');
      return;
    }
    if (category === 'sports' && !resultMatchScore.trim() && !resultNote.trim()) {
      showErrorBanner('Enter a match score or result note.');
      return;
    }

    setSavingResult(true);
    try {
      await saveEventCompetitionResult(activeEvent, {
        userId: targetId,
        userName: targetName,
        userPhotoUrl: targetPhoto,
        eventCategory: category,
        distance: isDistanceEvent ? dist : 0,
        duration: durSec,
        pace: isDistanceEvent ? pace : 0,
        weightKg,
        reps,
        matchScore: resultMatchScore,
        division: resultDivision,
        resultNote,
      });
      setShowLogResult(false);
      setResultDistance('');
      setResultDurationMin('');
      setResultWeightKg('');
      setResultReps('');
      setResultMatchScore('');
      setResultDivision('');
      setResultNote('');
      showNoticeBanner(`Saved result for ${targetName}.`);
    } catch (err: any) {
      showErrorBanner(err?.message || 'Could not save result.');
    } finally {
      setSavingResult(false);
    }
  };

  const handleSavePoster = async (newUrl: string) => {
    if (!isHost) return;
    await updateDoc(doc(db, 'events', activeEvent.id), {
      posterUrl: newUrl,
      coverPhotoUrl: newUrl,
      updatedAt: Date.now(),
    });
    setShowEditPosterModal(false);
    showNoticeBanner('Event poster updated.');
    onEventUpdated?.();
  };

  const handleShareEvent = async () => {
    const url = getEventShareUrl(activeEvent.id);
    try {
      if (navigator.share) {
        await navigator.share({
          title: activeEvent.title,
          text: `${activeEvent.title} · ${formattedDate} ${formattedTime}`,
          url,
        });
      } else {
        await navigator.clipboard.writeText(url);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
        showNoticeBanner(
          activeEvent.visibility === 'unlisted'
            ? 'Unlisted event link copied to clipboard.'
            : 'Event link copied to clipboard.'
        );
      }
    } catch {
      // ignore cancel
    }
  };

  const handleDeleteEvent = async () => {
    if (!isHost) return;
    setDeleting(true);
    try {
      await deleteDoc(doc(db, 'events', activeEvent.id));
      onEventDeleted?.(activeEvent.id);
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `events/${activeEvent.id}`);
    } finally {
      setDeleting(false);
    }
  };

  // Filtered roster list
  const visibleRoster = attendees.filter((a) => {
    const s = normalizeAttendeeStatus(a.status);
    if (s === 'cancelled') return false;
    if (rosterFilter === 'confirmed') return isAuthorizedAttendeeStatus(s) || s === 'no_show';
    if (rosterFilter === 'pending') return s === 'awaiting_approval';
    if (rosterFilter === 'waitlist') return s === 'waitlisted' || s === 'waitlist_offered';
    if (rosterFilter === 'interested') return s === 'interested';
    return true;
  });

  const modalContent = (
    <div className="fixed inset-0 z-[1000] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 select-none">
      <div className="w-full max-w-2xl bg-[#0D0D0F] border border-[#262626] rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94dvh]">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-[#202022] bg-[#111113] shrink-0">
          <div className="min-w-0 flex-1 pr-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase tracking-wider font-semibold ${
                  isLive
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : isDraft
                    ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                    : isCancelled
                    ? 'bg-red-500/15 text-red-300 border border-red-500/40'
                    : isEnded
                    ? 'bg-[#262626] text-[#A1A1AA] border border-[#3F3F46]'
                    : isRegClosed
                    ? 'bg-orange-500/15 text-orange-300 border border-orange-500/40'
                    : 'bg-[#2554C6]/20 text-[#93C5FD] border border-[#2554C6]/40'
                }`}
              >
                {isLive
                  ? 'Live Now'
                  : isDraft
                  ? 'Draft'
                  : isCancelled
                  ? 'Cancelled'
                  : isEnded
                  ? 'Completed'
                  : isRegClosed
                  ? 'Reg Closed'
                  : 'Upcoming'}
              </span>
              <span className="text-[11px] text-[#A1A1AA] truncate">
                {sportLabel} · {activeEvent.eventFormat}
              </span>
            </div>
            <h2 className="text-[16px] font-semibold text-white truncate mt-0.5">{activeEvent.title}</h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isDraft && (
              <button
                type="button"
                onClick={handleShareEvent}
                className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#D4D4D8] flex items-center justify-center cursor-pointer"
                title="Share event link"
              >
                {copiedLink ? <Check size={15} className="text-emerald-400" /> : <Share2 size={15} />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
              aria-label="Close"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Toast / Error Banners */}
        {notifyToast && (
          <div className="px-4 py-2.5 bg-emerald-500/15 border-b border-emerald-500/30 text-emerald-200 text-[12.5px] font-medium flex items-center justify-between gap-2 shrink-0">
            <span className="flex items-center gap-2">
              <CheckCircle2 size={14} className="shrink-0" />
              <span>{notifyToast}</span>
            </span>
            <button type="button" onClick={() => setNotifyToast('')} className="text-emerald-300/80 hover:text-white cursor-pointer">
              <X size={13} />
            </button>
          </div>
        )}
        {errorBanner && (
          <div className="px-4 py-2.5 bg-red-500/15 border-b border-red-500/30 text-red-200 text-[12.5px] font-medium flex items-center justify-between gap-2 shrink-0">
            <span className="flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0" />
              <span>{errorBanner}</span>
            </span>
            <button type="button" onClick={() => setErrorBanner('')} className="text-red-300/80 hover:text-white cursor-pointer">
              <X size={13} />
            </button>
          </div>
        )}

        {/* Section Tabs */}
        <div className="grid grid-cols-3 bg-[#111113] border-b border-[#202022] px-4 py-2 gap-1.5 shrink-0">
          {[
            { id: 'overview', label: 'Overview', icon: <Calendar size={13} /> },
            {
              id: 'participants',
              label: `Roster (${confirmedAttendees.length})`,
              icon: <Users size={13} />,
            },
            {
              id: 'podium',
              label: hasPodium || results.length > 0 ? `Results (${results.length})` : 'Podium & Results',
              icon: <Trophy size={13} />,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id as any)}
              className={`h-9 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === t.id
                  ? 'bg-[#2554C6] text-white font-semibold'
                  : 'bg-[#18181B] text-[#A1A1AA] hover:text-white'
              }`}
            >
              {t.icon}
              <span className="truncate">{t.label}</span>
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {activeTab === 'overview' && (
            <>
              {/* Poster Banner */}
              <div className="relative rounded-2xl overflow-hidden border border-[#262626] bg-[#141414] aspect-[16/9]">
                <EmberCoverThumb src={posterSrc} alt={activeEvent.title} className="w-full h-full object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                <div className="absolute top-3 right-3 flex items-center gap-1.5">
                  {isHost && (
                    <button
                      type="button"
                      onClick={() => setShowEditPosterModal(true)}
                      className="h-8 px-2.5 rounded-lg bg-black/65 hover:bg-black/80 border border-white/15 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ImageIcon size={12} />
                      <span>Poster</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowFullPoster(true)}
                    className="w-8 h-8 rounded-lg bg-black/65 hover:bg-black/80 border border-white/15 text-white flex items-center justify-center cursor-pointer"
                    title="Expand poster"
                  >
                    <Maximize2 size={13} />
                  </button>
                </div>

                {/* Metadata Badges */}
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-md bg-black/70 border border-white/15 text-white text-[10.5px] font-medium capitalize">
                    {activeEvent.eventMode.replace('_', '-')}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-black/70 border border-white/15 text-white text-[10.5px] font-medium capitalize">
                    {activeEvent.environment === 'mixed' ? 'Indoor & Outdoor' : activeEvent.environment || 'Outdoor'}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-black/70 border border-white/15 text-emerald-300 text-[10.5px] font-semibold">
                    Free RSVP
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-black/70 border border-white/15 text-[#D4D4D8] text-[10.5px] font-medium inline-flex items-center gap-1">
                    {activeEvent.visibility === 'public' ? (
                      <Globe size={10} />
                    ) : activeEvent.visibility === 'unlisted' ? (
                      <Link2 size={10} />
                    ) : (
                      <Lock size={10} />
                    )}
                    <span>
                      {activeEvent.visibility === 'public'
                        ? 'Public'
                        : activeEvent.visibility === 'unlisted'
                        ? 'Unlisted'
                        : 'Club Members Only'}
                    </span>
                  </span>
                </div>
              </div>

              {/* Draft / Cancelled / Change Notices */}
              {isDraft && isHost && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-[13px] font-semibold text-amber-200">Draft Event (Hidden from participants)</p>
                    <p className="text-[12px] text-amber-200/80">
                      Review details or publish when ready to open registration.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={lifecycleLoading}
                    onClick={handlePublishDraft}
                    className="h-9 px-4 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {lifecycleLoading ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
                    <span>Publish Event</span>
                  </button>
                </div>
              )}

              {isCancelled && (
                <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/35 space-y-1">
                  <p className="text-[13px] font-semibold text-red-200 flex items-center gap-1.5">
                    <Ban size={14} />
                    <span>This event was cancelled</span>
                  </p>
                  {activeEvent.cancelReason && (
                    <p className="text-[12px] text-red-200/85">{activeEvent.cancelReason}</p>
                  )}
                  {activeEvent.cancelledByName && (
                    <p className="text-[11px] text-red-300/70">Cancelled by {activeEvent.cancelledByName}</p>
                  )}
                </div>
              )}

              {!isCancelled && activeEvent.changeNotice && (
                <div className="p-3 rounded-xl bg-[#18181B] border border-amber-500/30 text-[12px] text-amber-200 flex items-start gap-2">
                  <Bell size={14} className="shrink-0 mt-0.5 text-amber-300" />
                  <span>{activeEvent.changeNotice}</span>
                </div>
              )}

              {/* Live / Completed Timer Banner */}
              {(isLive || (isEnded && elapsedSeconds > 0)) && (
                <div className="p-3.5 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        isLive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-[#262626] text-[#D4D4D8]'
                      }`}
                    >
                      <Timer size={18} />
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider font-mono text-[#A1A1AA]">
                        {isLive ? 'Event In Progress' : 'Official Elapsed Time'}
                      </p>
                      <p className="text-[18px] font-mono font-bold text-white tabular-nums">
                        {formatElapsedClock(elapsedSeconds)}
                      </p>
                    </div>
                  </div>
                  {isLive && isHost && (
                    <button
                      type="button"
                      onClick={() => setShowStopConfirm(true)}
                      className="h-9 px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square size={12} fill="currentColor" />
                      <span>Stop Event</span>
                    </button>
                  )}
                </div>
              )}

              {/* Active Waitlist Offer Callout */}
              {isOfferedActive && currentUserAttendee?.offerExpiresAt && (
                <div className="p-4 rounded-2xl bg-[#2554C6]/15 border border-[#60A5FA]/45 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[13.5px] font-semibold text-white">Waitlist Spot Offered to You!</p>
                    <span className="px-2 py-0.5 rounded bg-[#2554C6] text-white text-[11px] font-mono font-semibold">
                      {formatOfferCountdown(currentUserAttendee.offerExpiresAt, nowTick)}
                    </span>
                  </div>
                  <p className="text-[12px] text-[#BFDBFE]">
                    Claim your reserved seat before the offer window expires, or it will pass to the next athlete in line.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => handleRequestRegistration('claim_waitlist_offer')}
                      className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {applying ? 'Claiming...' : 'Claim My Spot'}
                    </button>
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => executeRegistrationAction('cancel')}
                      className="h-10 px-4 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#D4D4D8] text-[12px] font-medium cursor-pointer disabled:opacity-50"
                    >
                      Decline
                    </button>
                  </div>
                </div>
              )}

              {/* Waiver Re-Acceptance Prompt for Already Registered Users */}
              {isConfirmedAttendee && needsWaiver && !isEnded && !isCancelled && (
                <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-amber-200">
                      Updated Waiver (v{activeEvent.waiverVersion}) Requires Review
                    </p>
                    <p className="text-[11.5px] text-amber-200/80">
                      The organizer updated the event waiver/consent terms.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRequestRegistration('register')}
                    className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-[12px] font-semibold cursor-pointer shrink-0"
                  >
                    Review & Accept
                  </button>
                </div>
              )}

              {/* Inline Waiver Acceptance Modal Card */}
              {pendingWaiverAction && activeEvent.waiverText && (
                <div className="p-4 rounded-2xl bg-[#141414] border border-[#2554C6]/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[13.5px] font-semibold text-white flex items-center gap-1.5">
                      <FileText size={14} className="text-[#93C5FD]" />
                      <span>Event Waiver & Consent (v{activeEvent.waiverVersion || 1})</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setPendingWaiverAction(null)}
                      className="text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div className="p-3 rounded-xl bg-[#0A0A0A] border border-[#262626] max-h-40 overflow-y-auto text-[12px] text-[#D4D4D8] whitespace-pre-wrap leading-relaxed">
                    {activeEvent.waiverText}
                  </div>
                  <label className="flex items-start gap-2.5 text-[12px] text-[#E4E4E7] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={waiverCheckbox}
                      onChange={(e) => setWaiverCheckbox(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-[#2554C6]"
                    />
                    <span>I have read and agree to the organizer&apos;s waiver and participation terms above.</span>
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!waiverCheckbox || applying}
                      onClick={() =>
                        executeRegistrationAction(pendingWaiverAction, activeEvent.waiverVersion ?? 1)
                      }
                      className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-45"
                    >
                      {applying ? 'Submitting...' : 'Accept & Confirm Registration'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingWaiverAction(null)}
                      className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#A1A1AA] text-[12px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Primary Details Grid */}
              <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[12.5px]">
                  <div className="flex items-start gap-2.5">
                    <Calendar size={15} className="text-[#93C5FD] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[#71717A] text-[11px]">Date & Exact Time</p>
                      <p className="text-white font-medium">{formattedDate}</p>
                      <p className="text-[#D4D4D8] text-[12px]">{formattedTime}</p>
                      <p className="text-[10.5px] font-mono text-[#71717A]">{activeEvent.timezone}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Users size={15} className="text-[#93C5FD] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[#71717A] text-[11px]">Host & Capacity</p>
                      <p className="text-white font-medium">{hostOrgLabel}</p>
                      <p className="text-[#D4D4D8] text-[12px]">
                        {maxCap > 0
                          ? `${activeSeatCount} / ${maxCap} seats filled`
                          : `${activeSeatCount} registered · Unlimited seats`}
                      </p>
                      <p className="text-[11px] text-[#71717A]">
                        {activeEvent.requiresApproval ? 'Organizer approval required · ' : ''}
                        {activeEvent.waitlistEnabled ? `FIFO Waitlist (${activeEvent.waitlistWindowHours || 6}h claim)` : 'No waitlist'}
                      </p>
                    </div>
                  </div>
                </div>

                {formattedDeadline && (
                  <div className="pt-2.5 border-t border-[#202022] flex items-center gap-2 text-[12px] text-[#A1A1AA]">
                    <Clock size={13} className="text-amber-300 shrink-0" />
                    <span>Registration deadline: {formattedDeadline}</span>
                  </div>
                )}

                <div className="pt-2.5 border-t border-[#202022] flex flex-wrap gap-2 text-[11.5px]">
                  {isDistanceEvent && activeEvent.distance > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] border border-[#262626] text-white font-medium">
                      Distance: {activeEvent.distance} km
                    </span>
                  )}
                  {activeEvent.formatDetails && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] border border-[#262626] text-[#D4D4D8]">
                      {categoryMeta.formatLabel}: {activeEvent.formatDetails}
                    </span>
                  )}
                  {activeEvent.surface && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] border border-[#262626] text-[#D4D4D8]">
                      Surface: {activeEvent.surface}
                    </span>
                  )}
                  {activeEvent.paceGroups && (
                    <span className="px-2.5 py-1 rounded-lg bg-[#0A0A0A] border border-[#262626] text-[#D4D4D8]">
                      Pace Groups: {activeEvent.paceGroups}
                    </span>
                  )}
                </div>

                {activeEvent.description && (
                  <p className="pt-2.5 border-t border-[#202022] text-[13px] text-[#D4D4D8] leading-relaxed whitespace-pre-wrap">
                    {activeEvent.description}
                  </p>
                )}

                {activeEvent.routeSummary && (
                  <p className="text-[12px] text-[#A1A1AA]">
                    <span className="text-white font-medium">Route / Arena notes:</span> {activeEvent.routeSummary}
                  </p>
                )}
              </div>

              {/* Physical Location & Map (In-Person or Hybrid only) */}
              {activeEvent.eventMode !== 'virtual' && (
                <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <MapPin size={16} className="text-[#93C5FD] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-[11px] text-[#71717A]">{categoryMeta.locationLabel}</p>
                        <p className="text-[13.5px] font-semibold text-white">{activeEvent.location}</p>
                        {activeEvent.meetingPoint && (
                          <p className="text-[12px] text-[#A1A1AA] mt-0.5">
                            {categoryMeta.meetingPointLabel}: {activeEvent.meetingPoint}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {isValidCoordinates(activeEvent.locationLat, activeEvent.locationLng) && (
                    <div className="rounded-xl overflow-hidden border border-[#262626]">
                      <EventLocationMap
                        mode="view"
                        lat={activeEvent.locationLat!}
                        lng={activeEvent.locationLng!}
                        locationName={activeEvent.location}
                        meetingPoint={activeEvent.meetingPoint}
                        isStartLine={isDistanceEvent}
                        heightClass="h-[190px]"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Virtual Access Section (Virtual or Hybrid only) */}
              {activeEvent.eventMode !== 'in_person' && (
                <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Video size={15} className="text-[#93C5FD]" />
                      <p className="text-[13px] font-semibold text-white">
                        Virtual Access {activeEvent.virtualPlatform ? `· ${activeEvent.virtualPlatform}` : ''}
                      </p>
                    </div>
                    <span className="text-[10.5px] font-mono uppercase text-[#A1A1AA]">
                      {canAccessVirtualDetails ? 'Unlocked' : 'Attendees Only'}
                    </span>
                  </div>

                  {canAccessVirtualDetails ? (
                    loadingVirtual ? (
                      <p className="text-[12px] text-[#A1A1AA] flex items-center gap-1.5">
                        <Loader2 size={13} className="animate-spin" /> Loading attendee access details...
                      </p>
                    ) : privateVirtual && (privateVirtual.virtualMeetingUrl || privateVirtual.virtualMeetingDetails) ? (
                      <div className="space-y-2 pt-1">
                        {privateVirtual.virtualMeetingUrl && (
                          <a
                            href={privateVirtual.virtualMeetingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[12.5px] text-[#93C5FD] hover:underline break-all"
                          >
                            <ExternalLink size={13} />
                            <span>{privateVirtual.virtualMeetingUrl}</span>
                          </a>
                        )}
                        {privateVirtual.virtualMeetingDetails && (
                          <p className="text-[12px] text-[#D4D4D8] whitespace-pre-wrap bg-[#0A0A0A] border border-[#262626] rounded-xl p-3">
                            {privateVirtual.virtualMeetingDetails}
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[12px] text-[#A1A1AA]">
                        The organizer has not posted a virtual join link yet.
                      </p>
                    )
                  ) : (
                    <div className="p-3 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center gap-2.5 text-[12px] text-[#A1A1AA]">
                      <Lock size={14} className="text-[#93C5FD] shrink-0" />
                      <span>
                        Virtual join links and instructions are restricted to confirmed registered attendees.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Pre-Start Edit Details Form (Host Only) */}
              {isHost && editingDetails && isPreStart && (
                <div className="bg-[#141414] border border-[#2554C6]/50 rounded-2xl p-4 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[14px] font-semibold text-white">Edit Event Details (Pre-Start)</h4>
                    <button
                      type="button"
                      onClick={() => setEditingDetails(false)}
                      className="text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Event Date</label>
                      <input
                        type="date"
                        value={editDateStr}
                        onChange={(e) => setEditDateStr(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Exact Start Time</label>
                      <input
                        type="time"
                        value={editTime24}
                        onChange={(e) => setEditTime24(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[13px]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#A1A1AA] mb-1">Timezone</label>
                    <select
                      value={editTimezone}
                      onChange={(e) => setEditTimezone(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[13px]"
                    >
                      {availableTimezones.map((tz) => (
                        <option key={tz} value={tz}>
                          {tz}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Format</label>
                      <select
                        value={editFormat}
                        onChange={(e) => setEditFormat(e.target.value as EventFormat)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                      >
                        {EVENT_FORMAT_OPTIONS.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Mode</label>
                      <select
                        value={editMode}
                        onChange={(e) => setEditMode(e.target.value as EventMode)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                      >
                        {EVENT_MODE_OPTIONS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Setting</label>
                      <select
                        value={editEnvironment}
                        onChange={(e) => setEditEnvironment(e.target.value as EventEnvironment)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                      >
                        {EVENT_ENVIRONMENT_OPTIONS.map((env) => (
                          <option key={env.id} value={env.id}>
                            {env.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#A1A1AA] mb-1">Visibility</label>
                    <select
                      value={editVisibility}
                      onChange={(e) => setEditVisibility(e.target.value as EventVisibility)}
                      className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                    >
                      {EVENT_VISIBILITY_OPTIONS.filter(
                        (v) => v.id !== 'members_only' || activeEvent.hostType === 'community'
                      ).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {editMode !== 'virtual' && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">{categoryMeta.locationLabel}</label>
                        <RtInput
                          value={editLocation}
                          onChange={(e) => setEditLocation(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">{categoryMeta.meetingPointLabel}</label>
                        <RtInput
                          value={editMeetingPoint}
                          onChange={(e) => setEditMeetingPoint(e.target.value)}
                        />
                      </div>
                      <div className="rounded-xl overflow-hidden border border-[#262626]">
                        <EventLocationMap
                          mode="picker"
                          lat={editLat}
                          lng={editLng}
                          locationName={editLocation}
                          isStartLine={isDistanceEvent}
                          onChangeLocation={({ lat, lng, resolvedName }) => {
                            setEditLat(lat);
                            setEditLng(lng);
                            if (resolvedName && !editLocation.trim()) {
                              setEditLocation(resolvedName);
                            }
                          }}
                          heightClass="h-[180px]"
                        />
                      </div>
                    </div>
                  )}

                  {editMode !== 'in_person' && (
                    <div className="space-y-2.5">
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">Virtual Platform (Public Label)</label>
                        <RtInput
                          value={editVirtualPlatform}
                          onChange={(e) => setEditVirtualPlatform(e.target.value)}
                          placeholder="e.g., Zoom, Google Meet, Live Stream"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">Attendee-Only Meeting URL</label>
                        <RtInput
                          value={editVirtualUrl}
                          onChange={(e) => setEditVirtualUrl(e.target.value)}
                          placeholder="https://..."
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">
                          Attendee-Only Virtual Instructions
                        </label>
                        <textarea
                          rows={2}
                          value={editVirtualDetails}
                          onChange={(e) => setEditVirtualDetails(e.target.value)}
                          className="w-full p-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                        />
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Max Capacity (blank or 0 = unlimited)</label>
                      <RtInput
                        type="number"
                        value={editMaxCap}
                        onChange={(e) => setEditMaxCap(e.target.value)}
                      />
                    </div>
                    <div className="flex flex-col justify-end">
                      <label className="flex items-center gap-2 text-[12.5px] text-white h-10 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editWaitlistEnabled}
                          onChange={(e) => setEditWaitlistEnabled(e.target.checked)}
                          className="w-4 h-4 accent-[#2554C6]"
                        />
                        <span>Enable FIFO Waitlist</span>
                      </label>
                    </div>
                  </div>

                  {editWaitlistEnabled && (
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Waitlist Claim Window</label>
                      <div className="grid grid-cols-3 gap-2">
                        {([1, 6, 24] as const).map((h) => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => setEditWaitlistWindow(h)}
                            className={`h-9 rounded-lg text-[12px] font-medium cursor-pointer ${
                              editWaitlistWindow === h
                                ? 'bg-[#2554C6] text-white'
                                : 'bg-[#0A0A0A] border border-[#2E2E32] text-[#A1A1AA]'
                            }`}
                          >
                            {h}h
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Registration Deadline Date</label>
                      <input
                        type="date"
                        value={editDeadlineDate}
                        onChange={(e) => setEditDeadlineDate(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[13px]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A1A1AA] mb-1">Deadline Time</label>
                      <input
                        type="time"
                        value={editDeadlineTime}
                        onChange={(e) => setEditDeadlineTime(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[13px]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#A1A1AA] mb-1">Description</label>
                    <textarea
                      rows={3}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      className="w-full p-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#A1A1AA] mb-1">
                      Organizer Waiver / Consent (changing bumps version & prompts re-acceptance)
                    </label>
                    <textarea
                      rows={3}
                      value={editWaiverText}
                      onChange={(e) => setEditWaiverText(e.target.value)}
                      placeholder="Optional participation waiver text..."
                      className="w-full p-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingDetails}
                      onClick={handleSaveEditedDetails}
                      className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingDetails ? 'Saving & Notifying...' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingDetails(false)}
                      className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#A1A1AA] text-[12px] cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Host Controls Panel */}
              {isHost && (
                <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-[#93C5FD] flex items-center gap-1.5">
                      <Crown size={13} />
                      <span>Organizer Controls</span>
                    </p>
                    {!isPreStart && (
                      <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                        <Lock size={11} /> Core details locked
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {isPreStart && !isDraft && (
                      <button
                        type="button"
                        disabled={lifecycleLoading}
                        onClick={() => setShowStartConfirm(true)}
                        className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Play size={12} fill="currentColor" />
                        <span>Start Event</span>
                      </button>
                    )}

                    {isPreStart && (
                      <button
                        type="button"
                        onClick={handleOpenDetailsEditor}
                        className="h-9 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 size={12} />
                        <span>Edit Details</span>
                      </button>
                    )}

                    {isPreStart && !isDraft && (
                      <button
                        type="button"
                        disabled={lifecycleLoading}
                        onClick={handleToggleRegClosed}
                        className="h-9 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Lock size={12} />
                        <span>{activeEvent.registrationClosed ? 'Reopen Registration' : 'Close Registration'}</span>
                      </button>
                    )}

                    {isPreStart && !isDraft && (
                      <button
                        type="button"
                        disabled={lifecycleLoading}
                        onClick={handleSend24hReminder}
                        className="h-9 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#D4D4D8] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Bell size={12} />
                        <span>Send Reminder</span>
                      </button>
                    )}

                    {!isEnded && !isCancelled && !isDraft && (
                      <button
                        type="button"
                        onClick={() => setShowCancelDialog(true)}
                        className="h-9 px-3.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Ban size={12} />
                        <span>Cancel Event</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(true)}
                      className="h-9 px-3.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 size={12} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ========================================== */}
          {/* TAB 2: ROSTER, APPROVALS, WAITLIST, CHECK-IN */}
          {/* ========================================== */}
          {activeTab === 'participants' && (
            <div className="space-y-4">
              {/* Roster Summary Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-3 rounded-xl bg-[#141414] border border-[#262626]">
                  <p className="text-[10.5px] text-[#71717A] uppercase font-mono">Confirmed</p>
                  <p className="text-[16px] font-semibold text-white tabular-nums">
                    {confirmedAttendees.length}
                    {maxCap > 0 ? <span className="text-[12px] text-[#71717A]"> / {maxCap}</span> : null}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#141414] border border-[#262626]">
                  <p className="text-[10.5px] text-[#71717A] uppercase font-mono">Checked In</p>
                  <p className="text-[16px] font-semibold text-emerald-300 tabular-nums">
                    {attendees.filter((a) => normalizeAttendeeStatus(a.status) === 'checked_in' || normalizeAttendeeStatus(a.status) === 'attended').length}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#141414] border border-[#262626]">
                  <p className="text-[10.5px] text-[#71717A] uppercase font-mono">Waitlist</p>
                  <p className="text-[16px] font-semibold text-[#93C5FD] tabular-nums">
                    {waitlistedAttendees.length + offeredAttendees.length}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#141414] border border-[#262626]">
                  <p className="text-[10.5px] text-[#71717A] uppercase font-mono">Interested</p>
                  <p className="text-[16px] font-semibold text-[#D4D4D8] tabular-nums">{interestedAttendees.length}</p>
                </div>
              </div>

              {/* Member-Controlled Activity Linking Card */}
              {isConfirmedAttendee && (
                <div className="p-3.5 rounded-2xl bg-[#141414] border border-[#262626] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[12.5px] font-semibold text-white flex items-center gap-1.5">
                        <Activity size={14} className="text-[#93C5FD]" />
                        <span>Link Your Recorded Activity</span>
                      </p>
                      <p className="text-[11.5px] text-[#A1A1AA]">
                        Optional & member-controlled. Private activities are never auto-linked.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenLinkActivity}
                      className="h-8 px-3 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[11.5px] font-medium cursor-pointer shrink-0"
                    >
                      {currentUserAttendee?.linkedActivityId ? 'Change Link' : 'Select Activity'}
                    </button>
                  </div>

                  {currentUserAttendee?.linkedActivityTitle && (
                    <div className="p-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center justify-between gap-2 text-[12px]">
                      <div className="min-w-0">
                        <p className="text-white font-medium truncate">{currentUserAttendee.linkedActivityTitle}</p>
                        <p className="text-[#A1A1AA] text-[11px]">
                          {currentUserAttendee.linkedActivitySummary} ·{' '}
                          {currentUserAttendee.showLinkedActivity ? 'Visible on roster' : 'Hidden from roster'}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={linkingActivityId === 'unlink'}
                        onClick={() => handleLinkActivity(null)}
                        className="text-[11px] text-red-300 hover:text-red-200 cursor-pointer shrink-0"
                      >
                        Unlink
                      </button>
                    </div>
                  )}

                  {showLinkActivityPanel && (
                    <div className="pt-2 border-t border-[#202022] space-y-2.5">
                      <label className="flex items-center gap-2 text-[12px] text-[#D4D4D8] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showLinkedOnRoster}
                          onChange={(e) => setShowLinkedOnRoster(e.target.checked)}
                          className="w-4 h-4 accent-[#2554C6]"
                        />
                        <span>Display linked activity badge on the event roster</span>
                      </label>
                      {loadingCandidates ? (
                        <p className="text-[12px] text-[#A1A1AA]">Loading your recent sessions...</p>
                      ) : candidateActivities.length === 0 ? (
                        <p className="text-[12px] text-[#71717A]">
                          No recorded runs or training sessions found within the event window (-24h to +48h).
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {candidateActivities.map((act) => (
                            <div
                              key={`${act.type}_${act.id}`}
                              className="p-2.5 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-[12.5px] font-medium text-white truncate">{act.title}</p>
                                <p className="text-[11px] text-[#A1A1AA]">{act.summary}</p>
                              </div>
                              <button
                                type="button"
                                disabled={linkingActivityId === act.id}
                                onClick={() => handleLinkActivity(act)}
                                className="h-8 px-3 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[11.5px] font-semibold cursor-pointer shrink-0"
                              >
                                {linkingActivityId === act.id ? 'Linking...' : 'Link'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Roster Filters + Waitlist Reconcile Button */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: 'All' },
                    { id: 'confirmed', label: `Confirmed (${confirmedAttendees.length})` },
                    ...(pendingApprovalAttendees.length > 0
                      ? [{ id: 'pending', label: `Pending (${pendingApprovalAttendees.length})` }]
                      : []),
                    ...(waitlistedAttendees.length + offeredAttendees.length > 0
                      ? [{ id: 'waitlist', label: `Waitlist (${waitlistedAttendees.length + offeredAttendees.length})` }]
                      : []),
                    ...(interestedAttendees.length > 0
                      ? [{ id: 'interested', label: `Interested (${interestedAttendees.length})` }]
                      : []),
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRosterFilter(f.id as any)}
                      className={`h-8 px-3 rounded-lg text-[11.5px] font-medium cursor-pointer ${
                        rosterFilter === f.id
                          ? 'bg-[#2554C6] text-white'
                          : 'bg-[#141414] border border-[#262626] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {isHost && activeEvent.waitlistEnabled && (
                  <button
                    type="button"
                    disabled={reconcilingWaitlist}
                    onClick={handleReconcileWaitlist}
                    className="h-8 px-3 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#93C5FD] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw size={12} className={reconcilingWaitlist ? 'animate-spin' : ''} />
                    <span>Sync Waitlist</span>
                  </button>
                )}
              </div>

              {/* Attendee List */}
              {loadingAttendees ? (
                <div className="py-10 text-center text-[13px] text-[#71717A]">Loading roster...</div>
              ) : visibleRoster.length === 0 ? (
                <div className="p-8 rounded-2xl bg-[#141414] border border-[#262626] text-center text-[13px] text-[#A1A1AA]">
                  No participants in this list yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {visibleRoster.map((att) => {
                    const norm = normalizeAttendeeStatus(att.status);
                    const badge = getAttendeeStatusBadge(att.status);
                    const busy = busyAttendeeId === att.userId;
                    const wlIndex =
                      norm === 'waitlisted'
                        ? waitlistedAttendees.findIndex((w) => w.userId === att.userId) + 1
                        : 0;

                    return (
                      <div
                        key={att.id}
                        className="p-3 rounded-2xl bg-[#141414] border border-[#262626] flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#2E2E32] overflow-hidden flex items-center justify-center shrink-0 text-[12px] font-semibold text-white">
                              {att.userPhotoUrl ? (
                                <img src={att.userPhotoUrl} alt={att.userName} className="w-full h-full object-cover" />
                              ) : (
                                att.userName.slice(0, 1).toUpperCase()
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[13.5px] font-semibold text-white truncate flex items-center gap-1.5">
                                <span>{att.userName}</span>
                                {att.userId === activeEvent.hostUserId && (
                                  <span className="px-1.5 py-0.5 rounded bg-[#2554C6]/20 text-[#93C5FD] text-[10px] font-mono">
                                    HOST
                                  </span>
                                )}
                              </p>
                              <div className="flex items-center gap-2 flex-wrap text-[11px] text-[#71717A]">
                                {wlIndex > 0 && <span>Queue #{wlIndex}</span>}
                                {norm === 'waitlist_offered' && att.offerExpiresAt && (
                                  <span className="text-[#93C5FD]">
                                    {formatOfferCountdown(att.offerExpiresAt, nowTick)}
                                  </span>
                                )}
                                {att.checkedInAt && (
                                  <span className="text-emerald-300/90">
                                    Checked in {new Date(att.checkedInAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                                    {att.checkedInByName ? ` by ${att.checkedInByName}` : ''}
                                  </span>
                                )}
                                {att.waiverAcceptedVersion && (
                                  <span>Waiver v{att.waiverAcceptedVersion}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <span className={`px-2 py-0.5 rounded-md border text-[10.5px] font-medium shrink-0 ${badge.className}`}>
                            {badge.label}
                          </span>
                        </div>

                        {att.showLinkedActivity && att.linkedActivityTitle && (
                          <div className="px-2.5 py-1.5 rounded-lg bg-[#0A0A0A] border border-[#222224] text-[11.5px] text-[#D4D4D8] flex items-center gap-1.5">
                            <Activity size={12} className="text-[#93C5FD] shrink-0" />
                            <span className="font-medium text-white truncate">{att.linkedActivityTitle}</span>
                            {att.linkedActivitySummary && (
                              <span className="text-[#A1A1AA] truncate">· {att.linkedActivitySummary}</span>
                            )}
                          </div>
                        )}

                        {/* Host Per-Attendee Actions */}
                        {isHost && !isCancelled && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#202022]">
                            {norm === 'awaiting_approval' && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleApprovalDecision(att.userId, 'approve')}
                                  className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Check size={12} /> Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleApprovalDecision(att.userId, 'reject')}
                                  className="h-7 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <XCircle size={12} /> Decline
                                </button>
                              </>
                            )}

                            {(norm === 'registered' || norm === 'checked_in') && !isEnded && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleToggleCheckIn(att)}
                                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                  norm === 'checked_in'
                                    ? 'bg-[#1C1C1E] border border-[#2E2E32] text-[#A1A1AA] hover:text-white'
                                    : 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30'
                                }`}
                              >
                                <UserCheck size={12} />
                                <span>{norm === 'checked_in' ? 'Undo Check-In' : 'Check In'}</span>
                              </button>
                            )}

                            {isEnded && (norm === 'registered' || norm === 'checked_in' || norm === 'attended' || norm === 'no_show') && (
                              <>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handlePostEventOutcome(att, 'attended')}
                                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                    norm === 'attended'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-[#1C1C1E] border border-[#2E2E32] text-emerald-300'
                                  }`}
                                >
                                  <UserCheck size={12} /> Attended
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handlePostEventOutcome(att, 'no_show')}
                                  className={`h-7 px-2.5 rounded-lg text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                                    norm === 'no_show'
                                      ? 'bg-red-600 text-white'
                                      : 'bg-[#1C1C1E] border border-[#2E2E32] text-red-300'
                                  }`}
                                >
                                  <UserX size={12} /> No-Show
                                </button>
                              </>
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

          {/* ========================================== */}
          {/* TAB 3: PODIUM & COMPETITION RESULTS */}
          {/* ========================================== */}
          {activeTab === 'podium' && (
            <div className="space-y-4">
              {/* Official Podium Card */}
              <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[14px] font-semibold text-white flex items-center gap-1.5">
                    <Trophy size={15} className="text-amber-300" />
                    <span>Official Podium</span>
                  </h4>
                  {isHost && isEnded && !editingPodium && (
                    <button
                      type="button"
                      onClick={handleOpenPodiumEditor}
                      className="h-8 px-3 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      {hasPodium ? 'Edit Podium' : 'Publish Podium'}
                    </button>
                  )}
                </div>

                {!isEnded ? (
                  <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#262626] flex items-center gap-2.5 text-[12.5px] text-[#A1A1AA]">
                    <Lock size={15} className="text-[#71717A] shrink-0" />
                    <span>Podium publishing unlocks automatically after the host stops the event.</span>
                  </div>
                ) : editingPodium ? (
                  <div className="space-y-3">
                    {podiumError && (
                      <p className="text-[12px] text-red-300 bg-red-500/10 border border-red-500/30 rounded-xl p-2.5">
                        {podiumError}
                      </p>
                    )}
                    {podiumDraft.map((slot, idx) => {
                      const meta = RANK_META[slot.rank];
                      return (
                        <div key={slot.rank} className="p-3 rounded-xl bg-[#0A0A0A] border border-[#262626] space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[12px] font-semibold text-white">{meta.label}</span>
                            <div className="flex gap-1">
                              {(['attendee', 'guest'] as const).map((m) => (
                                <button
                                  key={m}
                                  type="button"
                                  onClick={() =>
                                    setPodiumDraft((prev) =>
                                      prev.map((s, i) => (i === idx ? { ...s, selectionMode: m } : s))
                                    )
                                  }
                                  className={`px-2 py-0.5 rounded text-[10.5px] cursor-pointer ${
                                    slot.selectionMode === m
                                      ? 'bg-[#2554C6] text-white'
                                      : 'bg-[#1C1C1E] text-[#A1A1AA]'
                                  }`}
                                >
                                  {m === 'attendee' ? 'Attendee' : 'Guest'}
                                </button>
                              ))}
                            </div>
                          </div>

                          {slot.selectionMode === 'attendee' ? (
                            <select
                              value={slot.userId}
                              onChange={(e) =>
                                setPodiumDraft((prev) =>
                                  prev.map((s, i) => (i === idx ? { ...s, userId: e.target.value } : s))
                                )
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-[#141414] border border-[#2E2E32] text-white text-[12.5px]"
                            >
                              <option value="">-- Select participant --</option>
                              {confirmedAttendees.map((a) => (
                                <option key={a.userId} value={a.userId}>
                                  {a.userName}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              placeholder="Guest athlete name"
                              value={slot.guestName}
                              onChange={(e) =>
                                setPodiumDraft((prev) =>
                                  prev.map((s, i) => (i === idx ? { ...s, guestName: e.target.value } : s))
                                )
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-[#141414] border border-[#2E2E32] text-white text-[12.5px]"
                            />
                          )}

                          <input
                            type="text"
                            placeholder={
                              isDistanceEvent
                                ? 'Result note (e.g., 19:42 · 5K)'
                                : category === 'non_track'
                                ? 'Result note (e.g., 185kg Total / 72 reps)'
                                : 'Result note (e.g., 21-18, 21-15)'
                            }
                            value={slot.resultNote}
                            onChange={(e) =>
                              setPodiumDraft((prev) =>
                                prev.map((s, i) => (i === idx ? { ...s, resultNote: e.target.value } : s))
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg bg-[#141414] border border-[#2E2E32] text-white text-[12px]"
                          />
                        </div>
                      );
                    })}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={savingPodium}
                        onClick={handleSavePodium}
                        className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingPodium ? 'Publishing...' : 'Publish Podium'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingPodium(false)}
                        className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#A1A1AA] text-[12px] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : hasPodium ? (
                  <div className="space-y-2">
                    {podiumWinners.map((w) => {
                      const meta = RANK_META[(w.rank === 1 || w.rank === 2 || w.rank === 3 ? w.rank : 1) as 1 | 2 | 3];
                      return (
                        <div
                          key={`${w.rank}_${w.userName}`}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${meta.accent}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Award size={18} className="shrink-0" />
                            <div className="min-w-0">
                              <p className="text-[11px] font-mono uppercase">{meta.title}</p>
                              <p className="text-[14px] font-semibold text-white truncate">{w.userName}</p>
                            </div>
                          </div>
                          {w.resultNote && (
                            <span className="text-[12px] font-mono text-white/90 shrink-0">{w.resultNote}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[12.5px] text-[#A1A1AA]">
                    No podium winners announced yet.
                  </p>
                )}
              </div>

              {/* Competition Results Section (Supports Distance, Non-Track Strength, and Sports) */}
              <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[14px] font-semibold text-white">Event Results</h4>
                    <p className="text-[11.5px] text-[#71717A]">
                      {isDistanceEvent
                        ? 'Distance, time, and pace results'
                        : category === 'non_track'
                        ? 'Weight, reps, division, or score results (no GPS required)'
                        : 'Match scores, bracket standings, and division notes'}
                    </p>
                  </div>
                  {(isHost || isConfirmedAttendee) && (isLive || isEnded) && (
                    <button
                      type="button"
                      onClick={() => {
                        setResultTargetUserId(currentUser?.uid || '');
                        setShowLogResult((v) => !v);
                      }}
                      className="h-8 px-3 rounded-lg bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[11.5px] font-medium cursor-pointer shrink-0"
                    >
                      {showLogResult ? 'Close' : 'Record Result'}
                    </button>
                  )}
                </div>

                {showLogResult && (
                  <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] space-y-2.5">
                    {isHost && confirmedAttendees.length > 0 && (
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">Participant</label>
                        <select
                          value={resultTargetUserId}
                          onChange={(e) => setResultTargetUserId(e.target.value)}
                          className="w-full h-9 px-2.5 rounded-lg bg-[#141414] border border-[#2E2E32] text-white text-[12.5px]"
                        >
                          {confirmedAttendees.map((a) => (
                            <option key={a.userId} value={a.userId}>
                              {a.userName}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {isDistanceEvent ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-[#A1A1AA] mb-1">Distance (km)</label>
                          <RtInput
                            type="number"
                            value={resultDistance}
                            onChange={(e) => setResultDistance(e.target.value)}
                            placeholder="e.g., 10"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#A1A1AA] mb-1">Duration (minutes)</label>
                          <RtInput
                            type="number"
                            value={resultDurationMin}
                            onChange={(e) => setResultDurationMin(e.target.value)}
                            placeholder="e.g., 45.5"
                          />
                        </div>
                      </div>
                    ) : category === 'non_track' ? (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-[#A1A1AA] mb-1">Weight (kg)</label>
                          <RtInput
                            type="number"
                            value={resultWeightKg}
                            onChange={(e) => setResultWeightKg(e.target.value)}
                            placeholder="e.g., 140"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-[#A1A1AA] mb-1">Reps / Rounds</label>
                          <RtInput
                            type="number"
                            value={resultReps}
                            onChange={(e) => setResultReps(e.target.value)}
                            placeholder="e.g., 42"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">Match Score / Standing</label>
                        <RtInput
                          value={resultMatchScore}
                          onChange={(e) => setResultMatchScore(e.target.value)}
                          placeholder="e.g., 21-17, 21-14 · Semifinalist"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">Division / Category (Optional)</label>
                        <RtInput
                          value={resultDivision}
                          onChange={(e) => setResultDivision(e.target.value)}
                          placeholder="e.g., Open, -75kg, Mens Singles"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#A1A1AA] mb-1">Result Note (Optional)</label>
                        <RtInput
                          value={resultNote}
                          onChange={(e) => setResultNote(e.target.value)}
                          placeholder="PR, split notes, etc."
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingResult}
                      onClick={handleSaveCompetitionResult}
                      className="w-full h-9 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {savingResult ? 'Saving...' : 'Save Competition Result'}
                    </button>
                  </div>
                )}

                {results.length === 0 ? (
                  <p className="text-[12.5px] text-[#71717A]">No individual results logged yet.</p>
                ) : (
                  <div className="space-y-2">
                    {results.map((r, index) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-xl bg-[#0A0A0A] border border-[#222224] flex items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-white truncate">
                            #{index + 1} {r.userName}
                          </p>
                          <p className="text-[11.5px] text-[#A1A1AA]">
                            {[
                              r.division,
                              isDistanceEvent && r.distance > 0 ? `${r.distance.toFixed(2)} km` : null,
                              r.duration > 0 ? formatReadableDuration(r.duration) : null,
                              r.weightKg !== null && r.weightKg !== undefined ? `${r.weightKg} kg` : null,
                              r.reps !== null && r.reps !== undefined ? `${r.reps} reps` : null,
                              r.matchScore || null,
                              r.resultNote || null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Bottom Registration Footer (Hidden for Draft/Cancelled/Ended) */}
        {!isDraft && !isCancelled && !isEnded && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-[#202022] bg-[#111113] flex items-center gap-2 shrink-0">
            {isConfirmedAttendee ? (
              <>
                <div className="flex-1 flex items-center gap-2 text-[12.5px] text-emerald-300 font-medium">
                  <CheckCircle2 size={16} />
                  <span>
                    {myNormStatus === 'checked_in' ? 'Checked In' : 'Registered (Spot Confirmed)'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => executeRegistrationAction('cancel')}
                  className="h-10 px-4 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-red-300 text-[12px] font-medium cursor-pointer disabled:opacity-50"
                >
                  {applying ? 'Updating...' : 'Cancel Spot'}
                </button>
              </>
            ) : isOfferedActive ? (
              <button
                type="button"
                disabled={applying}
                onClick={() => handleRequestRegistration('claim_waitlist_offer')}
                className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {applying ? 'Claiming...' : 'Claim Waitlist Offer'}
              </button>
            ) : isPendingApproval ? (
              <>
                <div className="flex-1 text-[12.5px] text-amber-300 font-medium">
                  Registration request awaiting organizer approval
                </div>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => executeRegistrationAction('cancel')}
                  className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#D4D4D8] text-[12px] cursor-pointer disabled:opacity-50"
                >
                  Withdraw
                </button>
              </>
            ) : isWaitlisted ? (
              <>
                <div className="flex-1 text-[12.5px] text-[#93C5FD] font-medium">
                  On Waitlist {myWaitlistPosition > 0 ? `(Position #${myWaitlistPosition})` : ''}
                </div>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() => executeRegistrationAction('cancel')}
                  className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#D4D4D8] text-[12px] cursor-pointer disabled:opacity-50"
                >
                  Leave Waitlist
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={applying || isRegClosed || (isAtCapacity && !activeEvent.waitlistEnabled)}
                  onClick={() => handleRequestRegistration('register')}
                  className="flex-1 h-10 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-45 transition-colors"
                >
                  {applying
                    ? 'Submitting...'
                    : isRegClosed
                    ? 'Registration Closed'
                    : isAtCapacity
                    ? activeEvent.waitlistEnabled
                      ? 'Join Waitlist'
                      : 'Event Full'
                    : activeEvent.requiresApproval
                    ? 'Request to Join (Free)'
                    : 'Register Free'}
                </button>
                <button
                  type="button"
                  disabled={applying}
                  onClick={() =>
                    executeRegistrationAction(isInterested ? 'cancel' : 'interested')
                  }
                  className={`h-10 px-3.5 rounded-xl border text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                    isInterested
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                      : 'bg-[#1C1C1E] hover:bg-[#262626] border-[#2E2E32] text-[#D4D4D8]'
                  }`}
                  title="Interested saves the event without reserving a seat"
                >
                  <Star size={13} fill={isInterested ? 'currentColor' : 'none'} />
                  <span>{isInterested ? 'Interested' : 'Save'}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Start Event Confirm */}
      {showStartConfirm && (
        <div className="fixed inset-0 z-[1050] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#141414] border border-[#2E2E32] rounded-2xl p-5 space-y-4">
            <h3 className="text-[16px] font-semibold text-white">Start Event Now?</h3>
            <p className="text-[12.5px] text-[#A1A1AA]">
              This starts the live event timer, locks core schedule/location edits, and notifies registered participants.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowStartConfirm(false)}
                className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#D4D4D8] text-[12.5px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={lifecycleLoading}
                onClick={handleStartEvent}
                className="flex-1 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {lifecycleLoading ? 'Starting...' : 'Start Event'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stop Event Confirm */}
      {showStopConfirm && (
        <div className="fixed inset-0 z-[1050] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#141414] border border-[#2E2E32] rounded-2xl p-5 space-y-4">
            <h3 className="text-[16px] font-semibold text-white">Stop Event & Unlock Podium?</h3>
            <p className="text-[12.5px] text-[#A1A1AA]">
              Elapsed time: <span className="text-white font-mono">{formatElapsedClock(elapsedSeconds)}</span>. Stopping marks the event completed and unlocks Podium & post-event attendance.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowStopConfirm(false)}
                className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#D4D4D8] text-[12.5px] cursor-pointer"
              >
                Keep Live
              </button>
              <button
                type="button"
                disabled={lifecycleLoading}
                onClick={handleStopEvent}
                className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {lifecycleLoading ? 'Stopping...' : 'Stop Event'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Event Dialog */}
      {showCancelDialog && (
        <div className="fixed inset-0 z-[1050] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#141414] border border-[#2E2E32] rounded-2xl p-5 space-y-4">
            <h3 className="text-[16px] font-semibold text-white">Cancel Event?</h3>
            <p className="text-[12.5px] text-[#A1A1AA]">
              Registered and waitlisted participants will be notified and registration will be permanently closed.
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (e.g., severe weather alert)..."
              className="w-full p-2.5 rounded-xl bg-[#0A0A0A] border border-[#2E2E32] text-white text-[12.5px]"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCancelDialog(false)}
                className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#D4D4D8] text-[12.5px] cursor-pointer"
              >
                Keep Event
              </button>
              <button
                type="button"
                disabled={lifecycleLoading}
                onClick={handleCancelEvent}
                className="flex-1 h-10 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {lifecycleLoading ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Event Confirm */}
      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[1050] bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#141414] border border-red-500/35 rounded-2xl p-5 space-y-4">
            <h3 className="text-[16px] font-semibold text-white">Delete Event Permanently?</h3>
            <p className="text-[12.5px] text-[#A1A1AA]">
              Consider cancelling instead so registered participants receive a notice. Deleting permanently removes this event record.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[#D4D4D8] text-[12.5px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteEvent}
                className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Poster Lightbox */}
      {showFullPoster && (
        <div
          className="fixed inset-0 z-[1060] bg-black/95 flex items-center justify-center p-4"
          onClick={() => setShowFullPoster(false)}
        >
          <button
            type="button"
            onClick={() => setShowFullPoster(false)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={18} />
          </button>
          <img
            src={posterSrc}
            alt={activeEvent.title}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* Edit Poster Modal */}
      {showEditPosterModal && (
        <EditCoverThemeModal
          isOpen={showEditPosterModal}
          onClose={() => setShowEditPosterModal(false)}
          targetType="event"
          targetId={activeEvent.id}
          currentCoverUrl={posterSrc}
          title="Update Event Poster"
          onCoverUpdated={(newUrl) => {
            handleSavePoster(newUrl).catch(() => {});
          }}
        />
      )}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
