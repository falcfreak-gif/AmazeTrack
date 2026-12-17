import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Calendar,
  Globe,
  MapPin,
  Video,
  Users,
  Check,
  Star,
  XCircle,
  Clock,
  AlertTriangle,
  Ban,
  Edit3,
  Loader2,
  ExternalLink,
  Hourglass,
  Info,
} from 'lucide-react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db } from '@/src/firebase/config';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import {
  type ClubEvent,
  type ClubEventRsvp,
  formatDateTimeInTimezone,
  formatRemainingCountdown,
  formatTimeInTimezone,
  formatTimezoneShort,
  resolveClubEventStatus,
} from '@/src/types/club';
import {
  cancelClubEvent,
  normalizeClubEvent,
  normalizeClubEventRsvp,
  reconcileEventWaitlist,
  submitClubEventRsvp,
  type RsvpActionType,
} from '@/src/services/clubEventService';

interface ClubEventDetailModalProps {
  event: ClubEvent | null;
  isOpen: boolean;
  onClose: () => void;
  clubId: string;
  clubName: string;
  currentUser: User | null;
  canManage: boolean;
  onEdit: (evt: ClubEvent) => void;
  onToast?: (msg: string) => void;
}

export function ClubEventDetailModal({
  event,
  isOpen,
  onClose,
  clubId,
  clubName,
  currentUser,
  canManage,
  onEdit,
  onToast,
}: ClubEventDetailModalProps) {
  const [liveEvent, setLiveEvent] = useState<ClubEvent | null>(event);
  const [rsvps, setRsvps] = useState<ClubEventRsvp[]>([]);
  const [loadingRsvps, setLoadingRsvps] = useState(true);
  const [submittingRsvp, setSubmittingRsvp] = useState(false);
  const [rosterTab, setRosterTab] = useState<'going' | 'waitlist' | 'interested'>('going');
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    setLiveEvent(event);
  }, [event]);

  // Live 1s countdown ticker when any waitlist offer is active
  useEffect(() => {
    if (!isOpen) return;
    const hasOffers = rsvps.some((r) => r.status === 'waitlist_offered');
    if (!hasOffers) return;
    const timer = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isOpen, rsvps]);

  // Subscribe to event doc & rsvps
  useEffect(() => {
    if (!isOpen || !event?.id) return;
    setLoadingRsvps(true);
    setErrorMsg('');

    const unsubEvt = onSnapshot(
      doc(db, 'communities', clubId, 'clubEvents', event.id),
      (snap) => {
        if (snap.exists()) {
          setLiveEvent(normalizeClubEvent(snap.id, clubId, snap.data()));
        }
      },
      () => {}
    );

    const unsubRsvps = onSnapshot(
      collection(db, 'communities', clubId, 'clubEvents', event.id, 'rsvps'),
      (snap) => {
        const list = snap.docs.map((d) => normalizeClubEventRsvp(d.id, d.data()));
        setRsvps(list);
        setLoadingRsvps(false);
      },
      (err) => {
        console.warn('Club event RSVPs listener notice:', err);
        setLoadingRsvps(false);
      }
    );

    return () => {
      unsubEvt();
      unsubRsvps();
    };
  }, [isOpen, clubId, event?.id]);

  // Reconcile expired waitlist offers automatically when viewing the event
  useEffect(() => {
    if (!isOpen || !event?.id || !currentUser) return;
    const hasExpiredOffer = rsvps.some(
      (r) => r.status === 'waitlist_offered' && r.offerExpiresAt && r.offerExpiresAt <= Date.now()
    );
    if (hasExpiredOffer) {
      reconcileEventWaitlist(clubId, clubName, event.id, currentUser).catch(() => {});
    }
  }, [isOpen, clubId, clubName, event?.id, currentUser, rsvps, nowTick]);

  const activeEvent = liveEvent || event;

  const grouped = useMemo(() => {
    const going = rsvps
      .filter((r) => r.status === 'going')
      .sort((a, b) => a.updatedAt - b.updatedAt);
    const offered = rsvps
      .filter((r) => r.status === 'waitlist_offered')
      .sort((a, b) => (a.offeredAt || a.updatedAt) - (b.offeredAt || b.updatedAt));
    const waitlisted = rsvps
      .filter((r) => r.status === 'waitlisted')
      .sort((a, b) => (a.waitlistedAt || a.updatedAt) - (b.waitlistedAt || b.updatedAt));
    const interested = rsvps
      .filter((r) => r.status === 'interested')
      .sort((a, b) => a.updatedAt - b.updatedAt);
    return { going, offered, waitlisted, interested };
  }, [rsvps]);

  if (!isOpen || !activeEvent || typeof document === 'undefined') return null;

  const status = resolveClubEventStatus(activeEvent, nowTick);
  const myRsvp = currentUser ? rsvps.find((r) => r.userId === currentUser.uid) : undefined;
  const myWaitlistPos = myRsvp?.status === 'waitlisted'
    ? grouped.waitlisted.findIndex((r) => r.userId === currentUser?.uid) + 1
    : 0;

  const occupiedCount = grouped.going.length + grouped.offered.length;
  const isAtCapacity = activeEvent.capacity !== null && occupiedCount >= activeEvent.capacity;
  const canRsvp = Boolean(currentUser) && (status === 'upcoming' || status === 'in_progress');

  const handleRsvp = async (action: RsvpActionType) => {
    if (!currentUser || submittingRsvp) return;
    setSubmittingRsvp(true);
    setErrorMsg('');
    try {
      const res = await submitClubEventRsvp(clubId, clubName, activeEvent.id, currentUser, action);
      if (res.resultingStatus === 'going') {
        onToast?.('RSVP confirmed: Going.');
      } else if (res.resultingStatus === 'waitlisted') {
        onToast?.(`Event is full — you are #${res.waitlistPosition || 1} on the waitlist.`);
      } else if (res.resultingStatus === 'interested') {
        onToast?.('Marked as Interested.');
      } else {
        onToast?.('Updated RSVP to Not going.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update your RSVP.');
    } finally {
      setSubmittingRsvp(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!currentUser || cancelling) return;
    setCancelling(true);
    setErrorMsg('');
    try {
      await cancelClubEvent(clubId, clubName, activeEvent, cancelReason, currentUser);
      setShowCancelConfirm(false);
      setCancelReason('');
      onToast?.('Club event cancelled and attendees notified.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not cancel event.');
    } finally {
      setCancelling(false);
    }
  };

  const statusLabel =
    status === 'in_progress'
      ? 'In Progress'
      : status === 'completed'
      ? 'Completed'
      : status === 'cancelled'
      ? 'Cancelled'
      : 'Upcoming';

  const statusColor =
    status === 'in_progress'
      ? 'text-[#60A5FA]'
      : status === 'completed'
      ? 'text-emerald-400'
      : status === 'cancelled'
      ? 'text-red-400'
      : 'text-[#A1A1AA]';

  const safeMeetingUrl =
    activeEvent.virtualMeetingUrl &&
    /^https?:\/\//i.test(activeEvent.virtualMeetingUrl.trim())
      ? activeEvent.virtualMeetingUrl.trim()
      : null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[115] bg-black/80 flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl bg-[#0F0F11] border-t sm:border border-[#262626] rounded-t-3xl sm:rounded-2xl text-white max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#222226] bg-[#141414] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-[11.5px] font-medium text-[#A1A1AA] flex-wrap">
              <span className={`font-semibold ${statusColor}`}>{statusLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{activeEvent.locationType === 'virtual' ? 'Virtual' : 'In-Person'}</span>
              <span aria-hidden="true">·</span>
              <span>Hosted by {activeEvent.hostName}</span>
            </div>
            <h3 className="text-[18px] font-semibold tracking-tight text-white leading-snug">
              {activeEvent.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px]">
              {errorMsg}
            </div>
          )}

          {/* Cancelled or Updated Schedule/Location Banner */}
          {status === 'cancelled' && (
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-200 text-[12.5px] flex items-start gap-2.5">
              <Ban size={16} className="shrink-0 mt-0.5 text-red-400" />
              <div>
                <p className="font-semibold text-white">Event Cancelled</p>
                <p className="text-red-200/90 mt-0.5">
                  {activeEvent.cancelReason || 'Cancelled by a club organizer.'}
                </p>
              </div>
            </div>
          )}

          {status !== 'cancelled' && activeEvent.changeNotice && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100 text-[12.5px] flex items-start gap-2.5">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
              <div>
                <p className="font-semibold text-white">Event Details Updated</p>
                <p className="text-amber-100/90 mt-0.5">{activeEvent.changeNotice}</p>
              </div>
            </div>
          )}

          {/* Active Waitlist Offer Callout for Current User */}
          {myRsvp?.status === 'waitlist_offered' && myRsvp.offerExpiresAt && canRsvp && (
            <div className="p-4 rounded-2xl bg-[#2554C6]/15 border border-[#2554C6] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <Hourglass size={17} className="text-[#93C5FD] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[14px] font-semibold text-white">A Spot Opened For You</p>
                    <p className="text-[12px] text-[#D4D4D8] mt-0.5">
                      Confirm within your response window before this spot passes to the next member.
                    </p>
                  </div>
                </div>
                <span className="text-[11.5px] font-mono font-semibold text-[#93C5FD] whitespace-nowrap tabular-nums">
                  {formatRemainingCountdown(myRsvp.offerExpiresAt, nowTick)}
                </span>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submittingRsvp}
                  onClick={() => handleRsvp('accept_offer')}
                  className="flex-1 h-11 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {submittingRsvp ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>Accept Spot</span>
                </button>
                <button
                  type="button"
                  disabled={submittingRsvp}
                  onClick={() => handleRsvp('decline_offer')}
                  className="h-11 px-4 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#D4D4D8] text-[13px] font-medium cursor-pointer disabled:opacity-50"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {/* Schedule & Location Card */}
          <div className="p-4 rounded-2xl bg-[#141414] border border-[#262626] space-y-3">
            {activeEvent.description && (
              <p className="text-[13px] text-[#D4D4D8] leading-relaxed">{activeEvent.description}</p>
            )}

            <div className="space-y-2.5 text-[12.5px]">
              <div className="flex items-start gap-2.5">
                <Calendar size={15} className="text-[#93C5FD] shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-white tabular-nums">
                    {formatDateTimeInTimezone(activeEvent.startAt, activeEvent.timezone)} –{' '}
                    {activeEvent.startDateStr === activeEvent.endDateStr
                      ? formatTimeInTimezone(activeEvent.endAt, activeEvent.timezone)
                      : formatDateTimeInTimezone(activeEvent.endAt, activeEvent.timezone)}
                  </p>
                  <p className="text-[11.5px] text-[#71717A] flex items-center gap-1 mt-0.5">
                    <Globe size={11} />
                    <span>{formatTimezoneShort(activeEvent.timezone, activeEvent.startAt)}</span>
                  </p>
                </div>
              </div>

              {activeEvent.locationType === 'in_person' ? (
                <div className="flex items-start gap-2.5">
                  <MapPin size={15} className="text-[#B026FF] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium text-white">{activeEvent.location}</p>
                    {activeEvent.meetingPoint && (
                      <p className="text-[11.5px] text-[#A1A1AA] mt-0.5">
                        Meeting point: {activeEvent.meetingPoint}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-start gap-2.5">
                  <Video size={15} className="text-[#93C5FD] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium text-white">{activeEvent.location || 'Virtual Session'}</p>
                    {safeMeetingUrl && (
                      <a
                        href={safeMeetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] text-[#93C5FD] hover:underline break-all"
                      >
                        <span>Open meeting link</span>
                        <ExternalLink size={11} />
                      </a>
                    )}
                    {activeEvent.virtualMeetingDetails && (
                      <p className="text-[12px] text-[#A1A1AA] break-words">
                        {activeEvent.virtualMeetingDetails}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2.5">
                <Users size={15} className="text-[#A1A1AA] shrink-0 mt-0.5" />
                <div className="text-[12px] text-[#D4D4D8] tabular-nums">
                  {activeEvent.capacity !== null ? (
                    <span>
                      {grouped.going.length} / {activeEvent.capacity} Going
                      {grouped.offered.length > 0 ? ` · ${grouped.offered.length} spot offered` : ''}
                      {grouped.waitlisted.length > 0 ? ` · ${grouped.waitlisted.length} waitlisted` : ''}
                      {' · '}
                      <span className="text-[#71717A]">{activeEvent.waitlistWindowHours}h waitlist window</span>
                    </span>
                  ) : (
                    <span>
                      {grouped.going.length} Going · {grouped.interested.length} Interested · Open capacity
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[#202022] flex items-center gap-1.5 text-[11px] text-[#71717A]">
              <Info size={12} className="shrink-0" />
              <span>RSVPs and attendance are for club scheduling only and do not count as recorded workouts.</span>
            </div>
          </div>

          {/* 3-Way RSVP Control */}
          {canRsvp && (
            <div className="p-4 rounded-2xl bg-[#141414] border border-[#262626] space-y-2.5">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-medium text-[#A1A1AA]">Your RSVP</span>
                <span className="font-semibold text-white">
                  {myRsvp?.status === 'going'
                    ? 'Going'
                    : myRsvp?.status === 'waitlist_offered'
                    ? 'Spot Offered'
                    : myRsvp?.status === 'waitlisted'
                    ? `Waitlist #${myWaitlistPos}`
                    : myRsvp?.status === 'interested'
                    ? 'Interested'
                    : myRsvp?.status === 'not_going'
                    ? 'Not going'
                    : 'No response yet'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={submittingRsvp}
                  onClick={() => handleRsvp('going')}
                  className={`h-11 px-2 rounded-xl border text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    myRsvp?.status === 'going' || myRsvp?.status === 'waitlisted' || myRsvp?.status === 'waitlist_offered'
                      ? 'bg-[#2554C6] border-[#2554C6] text-white'
                      : 'bg-[#0A0A0A] border-[#262626] text-[#E4E4E7] hover:border-[#3F3F46]'
                  }`}
                >
                  {myRsvp?.status === 'waitlisted' ? (
                    <>
                      <Clock size={13} />
                      <span>Waitlist #{myWaitlistPos}</span>
                    </>
                  ) : myRsvp?.status === 'going' ? (
                    <>
                      <Check size={13} strokeWidth={2.2} />
                      <span>Going</span>
                    </>
                  ) : isAtCapacity ? (
                    <>
                      <Clock size={13} />
                      <span>Join Waitlist</span>
                    </>
                  ) : (
                    <>
                      <Check size={13} />
                      <span>Going</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={submittingRsvp}
                  onClick={() => handleRsvp('interested')}
                  className={`h-11 px-2 rounded-xl border text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    myRsvp?.status === 'interested'
                      ? 'bg-white border-white text-[#0A0A0A]'
                      : 'bg-[#0A0A0A] border-[#262626] text-[#E4E4E7] hover:border-[#3F3F46]'
                  }`}
                >
                  <Star size={13} />
                  <span>Interested</span>
                </button>

                <button
                  type="button"
                  disabled={submittingRsvp}
                  onClick={() => handleRsvp('not_going')}
                  className={`h-11 px-2 rounded-xl border text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50 ${
                    myRsvp?.status === 'not_going'
                      ? 'bg-[#262626] border-[#52525B] text-white'
                      : 'bg-[#0A0A0A] border-[#262626] text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  <XCircle size={13} />
                  <span>Not going</span>
                </button>
              </div>
            </div>
          )}

          {/* Attendee & Waitlist Roster */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-3 p-1 rounded-xl bg-[#141414] border border-[#262626] gap-1">
              <button
                type="button"
                onClick={() => setRosterTab('going')}
                className={`h-9 rounded-lg text-[12px] font-medium cursor-pointer transition-colors tabular-nums ${
                  rosterTab === 'going'
                    ? 'bg-white text-[#0A0A0A] font-semibold'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Going ({grouped.going.length})
              </button>
              <button
                type="button"
                onClick={() => setRosterTab('waitlist')}
                className={`h-9 rounded-lg text-[12px] font-medium cursor-pointer transition-colors tabular-nums ${
                  rosterTab === 'waitlist'
                    ? 'bg-white text-[#0A0A0A] font-semibold'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Waitlist ({grouped.offered.length + grouped.waitlisted.length})
              </button>
              <button
                type="button"
                onClick={() => setRosterTab('interested')}
                className={`h-9 rounded-lg text-[12px] font-medium cursor-pointer transition-colors tabular-nums ${
                  rosterTab === 'interested'
                    ? 'bg-white text-[#0A0A0A] font-semibold'
                    : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                Interested ({grouped.interested.length})
              </button>
            </div>

            {loadingRsvps ? (
              <div className="py-8 flex items-center justify-center gap-2 text-[12.5px] text-[#71717A]">
                <Loader2 size={15} className="animate-spin text-white" />
                <span>Loading attendees...</span>
              </div>
            ) : rosterTab === 'going' ? (
              grouped.going.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-[#71717A]">
                  No confirmed attendees yet.
                </p>
              ) : (
                <div className="rounded-2xl bg-[#141414] border border-[#262626] divide-y divide-[#202022]">
                  {grouped.going.map((r) => (
                    <div key={r.userId} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RtAvatar src={r.userPhotoUrl} size={32} />
                        <span className="text-[13px] font-medium text-white truncate">
                          {r.userName}
                          {r.userId === currentUser?.uid ? ' (You)' : ''}
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-emerald-400">Going</span>
                    </div>
                  ))}
                </div>
              )
            ) : rosterTab === 'waitlist' ? (
              grouped.offered.length + grouped.waitlisted.length === 0 ? (
                <p className="py-6 text-center text-[12.5px] text-[#71717A]">
                  {activeEvent.capacity === null
                    ? 'This event has unlimited capacity (no waitlist needed).'
                    : 'No one is on the waitlist yet.'}
                </p>
              ) : (
                <div className="rounded-2xl bg-[#141414] border border-[#262626] divide-y divide-[#202022]">
                  {grouped.offered.map((r) => (
                    <div key={r.userId} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5 bg-[#2554C6]/10">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <RtAvatar src={r.userPhotoUrl} size={32} />
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-white truncate">
                            {r.userName}
                            {r.userId === currentUser?.uid ? ' (You)' : ''}
                          </p>
                          <p className="text-[11px] text-[#93C5FD] tabular-nums">
                            Spot offered ·{' '}
                            {r.offerExpiresAt ? formatRemainingCountdown(r.offerExpiresAt, nowTick) : 'Active'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-[#93C5FD] shrink-0">Offered</span>
                    </div>
                  ))}
                  {grouped.waitlisted.map((r, idx) => (
                    <div key={r.userId} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 text-center font-mono text-[12px] font-semibold text-[#A1A1AA] tabular-nums">
                          #{idx + 1}
                        </span>
                        <RtAvatar src={r.userPhotoUrl} size={32} />
                        <span className="text-[13px] font-medium text-white truncate">
                          {r.userName}
                          {r.userId === currentUser?.uid ? ' (You)' : ''}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#A1A1AA]">Waiting</span>
                    </div>
                  ))}
                </div>
              )
            ) : grouped.interested.length === 0 ? (
              <p className="py-6 text-center text-[12.5px] text-[#71717A]">
                No members marked Interested yet.
              </p>
            ) : (
              <div className="rounded-2xl bg-[#141414] border border-[#262626] divide-y divide-[#202022]">
                {grouped.interested.map((r) => (
                  <div key={r.userId} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RtAvatar src={r.userPhotoUrl} size={32} />
                      <span className="text-[13px] font-medium text-white truncate">
                        {r.userName}
                        {r.userId === currentUser?.uid ? ' (You)' : ''}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#A1A1AA]">Interested</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cancel Confirmation */}
          {showCancelConfirm && (
            <div className="p-4 rounded-2xl bg-[#141414] border border-red-500/40 space-y-3">
              <h4 className="text-[14px] font-semibold text-white">Cancel this Club Event?</h4>
              <p className="text-[12px] text-[#A1A1AA]">
                All members who RSVP&apos;d Going, Interested, or Waitlisted will be notified.
              </p>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)"
                maxLength={200}
                className="w-full h-10 px-3 rounded-xl bg-[#0A0A0A] border border-[#262626] text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => setShowCancelConfirm(false)}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] text-[12.5px] font-medium text-white cursor-pointer"
                >
                  Keep Event
                </button>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleConfirmCancel}
                  className="flex-1 h-10 rounded-xl bg-red-600 hover:bg-red-700 text-[12.5px] font-semibold text-white cursor-pointer disabled:opacity-50"
                >
                  {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Organizer Footer */}
        {canManage && status !== 'cancelled' && (
          <div className="px-5 py-3.5 border-t border-[#222226] bg-[#141414] flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(activeEvent);
              }}
              className="flex-1 h-11 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Edit3 size={14} />
              <span>Edit Event</span>
            </button>
            <button
              type="button"
              onClick={() => setShowCancelConfirm(true)}
              className="h-11 px-4 rounded-xl bg-[#1C1C1E] hover:bg-red-500/15 border border-[#2E2E32] hover:border-red-500/40 text-[#A1A1AA] hover:text-red-300 text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Ban size={14} />
              <span>Cancel</span>
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
