import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth, db } from '@/src/firebase/config';
import {
  Bell,
  Calendar,
  Flag,
  Mail,
  MapPin,
  Play,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { sendMobileNotification } from '@/src/utils/mobileNotifications';
import { playScheduleAlertChime } from '@/src/utils/scheduleTiming';

type NotifierAlertType =
  | 'event_registered'
  | 'event_started'
  | 'event_ended'
  | 'event_podium'
  | 'event_updated'
  | 'event_cancelled'
  | 'event_waitlist_offer'
  | 'event_approval_decision'
  | 'event_reminder_24h'
  | 'club_invite'
  | 'club_request_decision'
  | 'club_challenge_updated'
  | 'club_event_updated'
  | 'club_event_waitlist_offer';

interface EventAlertDoc {
  id: string;
  type: NotifierAlertType;
  eventId?: string;
  eventTitle: string;
  sportName?: string;
  location?: string;
  communityId?: string;
  communityName?: string;
  challengeId?: string;
  clubEventId?: string;
  decision?: 'approved' | 'rejected';
  fromUserId: string;
  fromUserName?: string;
  message?: string;
  eventDurationLabel?: string;
  createdAt: number;
}

const ALERTED_EVENT_IDS_KEY = 'amazetrack_alerted_event_notices';
const MAX_ALERT_AGE_MS = 24 * 60 * 60 * 1000;

function loadAlertedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(ALERTED_EVENT_IDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed);
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function saveAlertedId(id: string) {
  try {
    const current = loadAlertedIds();
    current.add(id);
    localStorage.setItem(ALERTED_EVENT_IDS_KEY, JSON.stringify(Array.from(current).slice(-120)));
  } catch {
    // ignore storage errors
  }
}

const SUPPORTED_TYPES = new Set<string>([
  'event_registered',
  'event_started',
  'event_ended',
  'event_podium',
  'event_updated',
  'event_cancelled',
  'event_waitlist_offer',
  'event_approval_decision',
  'event_reminder_24h',
  'club_invite',
  'club_request_decision',
  'club_challenge_updated',
  'club_event_updated',
  'club_event_waitlist_offer',
]);

export function EventLiveNotifier() {
  const navigate = useNavigate();
  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [activeAlert, setActiveAlert] = useState<EventAlertDoc | null>(null);
  const alertedIdsRef = useRef<Set<string>>(loadAlertedIds());

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setCurrentUser(u));
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setActiveAlert(null);
      return;
    }

    const q = query(
      collection(db, 'requests'),
      where('toUserId', '==', currentUser.uid),
      where('status', '==', 'pending'),
      limit(30)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const alerts: EventAlertDoc[] = [];

        snap.forEach((d) => {
          const data = d.data() as any;
          if (SUPPORTED_TYPES.has(data.type)) {
            const createdAt = typeof data.createdAt === 'number' ? data.createdAt : now;
            if (now - createdAt <= MAX_ALERT_AGE_MS) {
              alerts.push({
                id: d.id,
                type: data.type as NotifierAlertType,
                eventId: data.eventId || '',
                eventTitle:
                  data.eventTitle ||
                  data.challengeTitle ||
                  data.communityName ||
                  'Update',
                sportName: data.sportName || '',
                location: data.location || '',
                communityId: data.communityId || '',
                communityName: data.communityName || '',
                challengeId: data.challengeId || '',
                clubEventId: data.clubEventId || '',
                decision: data.decision,
                fromUserId: data.fromUserId || '',
                fromUserName: data.fromUserName || 'Event Organizer',
                message: data.message || '',
                eventDurationLabel: data.eventDurationLabel || '',
                createdAt,
              });
            }
          }
        });

        alerts.sort((a, b) => b.createdAt - a.createdAt);

        if (alerts.length > 0) {
          const newest = alerts[0];
          setActiveAlert(newest);

          if (!alertedIdsRef.current.has(newest.id)) {
            alertedIdsRef.current.add(newest.id);
            saveAlertedId(newest.id);

            playScheduleAlertChime();

            if (newest.type === 'event_registered') {
              sendMobileNotification(`Registered: ${newest.eventTitle}`, {
                body: newest.message || 'Your event registration is confirmed.',
                tag: `event_reg_${newest.eventId}`,
              });
            } else if (newest.type === 'event_started') {
              sendMobileNotification(`Event Started: ${newest.eventTitle}`, {
                body: newest.message || `${newest.fromUserName} started the event. Begin your activity now!`,
                tag: `event_started_${newest.eventId}`,
              });
            } else if (newest.type === 'event_ended') {
              sendMobileNotification(`Event Ended: ${newest.eventTitle}`, {
                body: newest.message || 'The host has ended the event. Podium winners coming soon.',
                tag: `event_ended_${newest.eventId}`,
              });
            } else if (newest.type === 'event_podium') {
              sendMobileNotification(`Podium Announced: ${newest.eventTitle}`, {
                body: newest.message || 'Official 1st, 2nd & 3rd place winners are now live!',
                tag: `event_podium_${newest.eventId}`,
              });
            } else if (newest.type === 'event_updated') {
              sendMobileNotification(`Event Updated: ${newest.eventTitle}`, {
                body: newest.message || 'Schedule, venue, or format details were updated.',
                tag: `event_updated_${newest.eventId}`,
              });
            } else if (newest.type === 'event_cancelled') {
              sendMobileNotification(`Event Cancelled: ${newest.eventTitle}`, {
                body: newest.message || 'This event has been cancelled by the organizer.',
                tag: `event_cancelled_${newest.eventId}`,
              });
            } else if (newest.type === 'event_waitlist_offer' || newest.type === 'club_event_waitlist_offer') {
              sendMobileNotification(`Spot Opened: ${newest.eventTitle}`, {
                body: newest.message || 'Claim your waitlisted spot before the response window expires.',
                tag: `waitlist_${newest.eventId || newest.clubEventId}`,
              });
            } else if (newest.type === 'event_approval_decision') {
              sendMobileNotification(`Registration Update: ${newest.eventTitle}`, {
                body: newest.message || 'Your event registration request was reviewed.',
                tag: `event_approval_${newest.eventId}`,
              });
            } else if (newest.type === 'event_reminder_24h') {
              sendMobileNotification(`Reminder: ${newest.eventTitle}`, {
                body: newest.message || 'Your upcoming event starts soon.',
                tag: `event_rem_${newest.eventId}`,
              });
            } else if (newest.type === 'club_invite') {
              sendMobileNotification(`Club Invitation: ${newest.communityName || newest.eventTitle}`, {
                body: newest.message || 'You have been invited to join a club.',
                tag: `club_invite_${newest.communityId}`,
              });
            } else if (newest.type === 'club_challenge_updated') {
              sendMobileNotification(`Challenge Update: ${newest.eventTitle}`, {
                body: newest.message || 'Challenge rules or dates were updated.',
                tag: `club_chal_${newest.challengeId}`,
              });
            } else if (newest.type === 'club_event_updated') {
              sendMobileNotification(`Club Event Update: ${newest.eventTitle}`, {
                body: newest.message || 'Event schedule or location was updated.',
                tag: `club_evt_${newest.clubEventId}`,
              });
            } else if (newest.type === 'club_request_decision') {
              sendMobileNotification(`Club Request: ${newest.communityName || newest.eventTitle}`, {
                body: newest.message || 'Your club join request was reviewed.',
                tag: `club_req_${newest.communityId}`,
              });
            }
          }
        } else {
          setActiveAlert(null);
        }
      },
      (err) => {
        console.warn('Event & club notifier listener notice:', err);
      }
    );

    return () => unsub();
  }, [currentUser]);

  const markAlertSeen = async (alertId: string, keepPendingIfInvite = false) => {
    setActiveAlert((prev) => (prev?.id === alertId ? null : prev));
    if (keepPendingIfInvite) return;
    try {
      await updateDoc(doc(db, 'requests', alertId), {
        status: 'seen',
        seenAt: Date.now(),
      });
    } catch {
      // ignore dismiss write errors
    }
  };

  const handleOpenAlert = async () => {
    if (!activeAlert) return;
    const alert = activeAlert;
    const isInvite = alert.type === 'club_invite';
    await markAlertSeen(alert.id, isInvite);

    if (alert.type === 'club_invite') {
      navigate('/community?tab=invites');
    } else if (alert.type === 'club_request_decision') {
      if (alert.communityId && alert.decision === 'approved') {
        navigate(`/community/${alert.communityId}`);
      } else {
        navigate('/community');
      }
    } else if (alert.type === 'club_challenge_updated' && alert.communityId) {
      const q = alert.challengeId ? `&challengeId=${encodeURIComponent(alert.challengeId)}` : '';
      navigate(`/community/${alert.communityId}?tab=challenges${q}`);
    } else if (
      (alert.type === 'club_event_updated' || alert.type === 'club_event_waitlist_offer') &&
      alert.communityId
    ) {
      const q = alert.clubEventId ? `&clubEventId=${encodeURIComponent(alert.clubEventId)}` : '';
      navigate(`/community/${alert.communityId}?tab=events${q}`);
    } else if (alert.eventId) {
      const targetTab = alert.type === 'event_podium' ? '&view=podium' : '';
      navigate(`/community?tab=events&eventId=${encodeURIComponent(alert.eventId)}${targetTab}`);
    } else {
      navigate('/community?tab=events');
    }
  };

  if (!activeAlert) return null;

  const isStarted = activeAlert.type === 'event_started';
  const isPodium = activeAlert.type === 'event_podium';
  const isInvite = activeAlert.type === 'club_invite';
  const isWaitlistOffer =
    activeAlert.type === 'event_waitlist_offer' || activeAlert.type === 'club_event_waitlist_offer';
  const isCancelled = activeAlert.type === 'event_cancelled';
  const isClubChallenge = activeAlert.type === 'club_challenge_updated';
  const isClubEvent = activeAlert.type === 'club_event_updated';
  const isClubDecision = activeAlert.type === 'club_request_decision';

  const headerLabel = isStarted
    ? 'Event Started · Start Activity Now'
    : activeAlert.type === 'event_registered'
    ? 'Event Registration Confirmed'
    : activeAlert.type === 'event_updated'
    ? 'Event Details Updated'
    : isCancelled
    ? 'Event Cancelled'
    : activeAlert.type === 'event_approval_decision'
    ? 'Registration Request Update'
    : activeAlert.type === 'event_reminder_24h'
    ? 'Upcoming Event Reminder'
    : isPodium
    ? 'Official Podium Announced'
    : isInvite
    ? 'Club Invitation'
    : isWaitlistOffer
    ? 'Waitlist Spot Offered'
    : isClubChallenge
    ? 'Club Challenge Updated'
    : isClubEvent
    ? 'Club Event Updated'
    : isClubDecision
    ? 'Club Join Request Update'
    : 'Event Ended';

  const primaryCta = isStarted
    ? 'Open Live Event'
    : isPodium
    ? 'View Podium'
    : isInvite
    ? 'View Invite'
    : isWaitlistOffer
    ? 'Claim Spot'
    : isClubChallenge
    ? 'Open Challenge'
    : isClubEvent
    ? 'View Club Event'
    : isClubDecision
    ? activeAlert.decision === 'approved'
      ? 'Open Club'
      : 'View Clubs'
    : 'View Event';

  return (
    <div className="fixed top-[calc(0.75rem+var(--safe-top))] inset-x-3 z-[140] flex justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md bg-[#141414] border border-[#3F3F46] shadow-2xl shadow-black/70 rounded-2xl p-3.5 text-white animate-in fade-in slide-in-from-top-3 duration-200">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              isStarted || isInvite || activeAlert.type === 'event_registered'
                ? 'bg-[#2554C6]/20 border-[#2554C6] text-[#93C5FD]'
                : isCancelled
                ? 'bg-rose-500/15 border-rose-500/50 text-rose-300'
                : isPodium || isWaitlistOffer
                ? 'bg-amber-500/15 border-amber-400/50 text-amber-300'
                : 'bg-[#1C1C1E] border-[#3F3F46] text-white'
            }`}
          >
            {isStarted ? (
              <Play size={17} strokeWidth={2.2} />
            ) : isPodium || isClubChallenge ? (
              <Trophy size={17} strokeWidth={2} />
            ) : isInvite ? (
              <Mail size={17} strokeWidth={2} />
            ) : isClubEvent || isWaitlistOffer || activeAlert.type === 'event_updated' || activeAlert.type === 'event_reminder_24h' ? (
              <Calendar size={17} strokeWidth={2} />
            ) : isClubDecision || activeAlert.type === 'event_approval_decision' ? (
              <Users size={17} strokeWidth={2} />
            ) : (
              <Flag size={16} strokeWidth={2} />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold tracking-wide text-[#93C5FD] flex items-center gap-1">
                <Bell size={11} />
                <span>{headerLabel}</span>
              </span>
              <button
                type="button"
                onClick={() => markAlertSeen(activeAlert.id, isInvite)}
                aria-label="Dismiss notification"
                className="w-7 h-7 rounded-full hover:bg-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer transition-colors -mr-1 -mt-1"
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-[14px] font-semibold text-white leading-snug truncate">
              {activeAlert.eventTitle}
            </p>

            <p className="text-[12px] text-[#D4D4D8] leading-snug">
              {activeAlert.message ||
                (isStarted
                  ? `${activeAlert.fromUserName} started the event — begin your activity now!`
                  : isPodium
                  ? 'Tap to see the 1st, 2nd, and 3rd place winners.'
                  : 'Tap to view details.')}
            </p>

            {activeAlert.location && isStarted && (
              <p className="text-[11px] text-[#A1A1AA] flex items-center gap-1 truncate">
                <MapPin size={11} className="text-[#B026FF] shrink-0" />
                <span className="truncate">{activeAlert.location}</span>
              </p>
            )}

            <div className="flex items-center gap-2 pt-1.5">
              <button
                type="button"
                onClick={handleOpenAlert}
                className="h-9 px-4 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold cursor-pointer transition-colors"
              >
                {primaryCta}
              </button>
              <button
                type="button"
                onClick={() => markAlertSeen(activeAlert.id, isInvite)}
                className="h-9 px-3 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#A1A1AA] hover:text-white text-[12px] font-medium cursor-pointer transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
