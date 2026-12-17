import React from 'react';
import {
  Check,
  MapPin,
  Trophy,
  Plus,
  Eye,
  Crown,
  Loader2,
  Radio,
  Video,
  Clock,
  Lock,
  Link2,
  Bookmark,
} from 'lucide-react';
import { RunningEvent, getEventCategoryMeta } from '@/src/types/event';
import { EmberCoverThumb } from '@/src/components/community/EmberCoverThumb';
import { auth } from '@/src/firebase/config';
import type { User } from 'firebase/auth';
import {
  formatEventShortDateInTimezone,
  formatEventTimeInTimezone,
  isValidCoordinates,
  normalizeAttendeeStatus,
  normalizeEventDoc,
  normalizeEventLifecycleStatus,
} from '@/src/utils/eventNormalization';

interface EventCardProps {
  event: RunningEvent;
  currentUser?: User | null;
  onOpenDetails: (event: RunningEvent) => void;
  onQuickRsvp?: (e: React.MouseEvent, event: RunningEvent) => void;
  applying?: boolean;
}

export function EventCard({
  event: rawEvent,
  currentUser,
  onOpenDetails,
  onQuickRsvp,
  applying = false,
}: EventCardProps) {
  const event = {
    ...normalizeEventDoc(rawEvent.id, rawEvent),
    userRsvp: rawEvent.userRsvp,
    userJoinStatus: rawEvent.userJoinStatus,
    userAttendeeStatus: rawEvent.userAttendeeStatus,
    userWaitlistOfferExpiresAt: rawEvent.userWaitlistOfferExpiresAt,
  };

  const activeUser = currentUser !== undefined ? currentUser : auth.currentUser;
  const isHost = Boolean(activeUser && event.hostUserId === activeUser.uid);

  const lifecycle = normalizeEventLifecycleStatus(event.status, {
    registrationClosed: event.registrationClosed,
    registrationDeadline: event.registrationDeadline,
  });

  const isDraft = lifecycle === 'draft';
  const isLive = lifecycle === 'in_progress';
  const isEnded = lifecycle === 'completed';
  const isCancelled = lifecycle === 'cancelled';
  const isClosed = lifecycle === 'registration_closed';

  const category = event.eventCategory || 'distance';
  const categoryMeta = getEventCategoryMeta(category);
  const sportLabel = event.sportName || categoryMeta.sports[0];

  const formattedDate = formatEventShortDateInTimezone(event.date, event.timezone);
  const formattedTime = formatEventTimeInTimezone(event.date, event.timezone, event.time);

  const attendeeStatus = event.userAttendeeStatus
    ? normalizeAttendeeStatus(event.userAttendeeStatus)
    : event.userJoinStatus === 'accepted' || event.userRsvp === 'going'
    ? 'registered'
    : event.userRsvp === 'interested'
    ? 'interested'
    : null;

  const isRegistered =
    attendeeStatus === 'registered' ||
    attendeeStatus === 'checked_in' ||
    attendeeStatus === 'attended';
  const isWaitlisted = attendeeStatus === 'waitlisted';
  const isWaitlistOffered = attendeeStatus === 'waitlist_offered';
  const isAwaitingApproval = attendeeStatus === 'awaiting_approval';
  const isInterested = attendeeStatus === 'interested';

  const hasPodium = Array.isArray(event.podiumWinners) && event.podiumWinners.length > 0;
  const hasMappedLocation = isValidCoordinates(event.locationLat, event.locationLng);

  const hostLabel =
    event.hostType === 'organization'
      ? event.organizationName || event.hostName || 'Independent Organizer'
      : event.communityName || event.hostName || 'Club';

  const formatLabel =
    event.eventFormat === 'competition'
      ? 'Competition'
      : event.eventFormat === 'workout'
      ? 'Workout'
      : 'Social';

  const modeLabel =
    event.eventMode === 'virtual'
      ? 'Virtual'
      : event.eventMode === 'hybrid'
      ? 'Hybrid'
      : 'In-Person';

  const envLabel =
    event.environment === 'indoor'
      ? 'Indoor'
      : event.environment === 'mixed'
      ? 'Indoor/Outdoor'
      : 'Outdoor';

  const visibilityLabel =
    event.visibility === 'members_only'
      ? 'Members only'
      : event.visibility === 'unlisted'
      ? 'Unlisted'
      : 'Public';

  const feeLabel = event.registrationType === 'paid' ? 'Paid (Soon)' : 'Free';

  const specParts = [
    formatLabel,
    sportLabel,
    category === 'distance' && event.distance > 0 ? `${event.distance}K` : event.formatDetails,
    envLabel,
    formattedDate,
    formattedTime,
  ].filter(Boolean);

  const posterSrc = event.posterUrl || event.coverPhotoUrl;
  const locationPrefix =
    event.eventMode === 'virtual'
      ? 'Virtual'
      : event.eventMode === 'hybrid'
      ? 'Hybrid'
      : category === 'distance'
      ? 'Start'
      : 'Venue';

  const isFull =
    Boolean(event.maxParticipants && event.maxParticipants > 0 && (event.attendeeCount || 0) >= event.maxParticipants) &&
    !isRegistered &&
    !isWaitlistOffered;

  const statusMeta = isDraft
    ? 'Draft'
    : isCancelled
    ? 'Cancelled'
    : isLive
    ? 'Live now'
    : hasPodium
    ? 'Podium announced'
    : isEnded
    ? 'Completed'
    : isClosed
    ? 'Registration closed'
    : isFull
    ? event.waitlistEnabled
      ? 'Full · Waitlist open'
      : 'Full'
    : visibilityLabel;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenDetails(rawEvent)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenDetails(rawEvent);
        }
      }}
      className={`event-running-card bg-[#141414] border rounded-2xl overflow-hidden flex flex-col text-white cursor-pointer group transition-colors ${
        isLive
          ? 'border-[#2554C6] hover:border-[#3B6DE0]'
          : isCancelled
          ? 'border-rose-500/40 opacity-85'
          : isDraft
          ? 'border-amber-500/40 hover:border-amber-400/70'
          : 'border-[#262626] hover:border-[#3F3F46]'
      }`}
    >
      {/* Poster-First Hero Media */}
      <div className="relative aspect-[16/9] w-full bg-[#0A0A0A] overflow-hidden border-b border-[#222226]">
        <EmberCoverThumb
          src={posterSrc}
          alt={event.title}
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />

        {/* Clean Title Overlay on Poster Bottom */}
        <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-4 space-y-1">
          <div className="flex items-center gap-2 text-[10.5px] font-semibold uppercase tracking-wider">
            {isLive && (
              <span className="inline-flex items-center gap-1.5 text-[#60A5FA]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6] animate-pulse" />
                <span>Live now</span>
              </span>
            )}
            {isDraft && <span className="text-amber-300">Draft · Private</span>}
            {isCancelled && <span className="text-rose-300">Cancelled</span>}
            {!isDraft && !isCancelled && !isLive && (
              <span className="text-[#D4D4D8]/90">
                {modeLabel} · {feeLabel}
              </span>
            )}
          </div>
          <p className="text-[11.5px] font-medium text-[#D4D4D8] truncate tabular-nums">
            {specParts.join(' · ')}
          </p>
          <h3 className="text-[16px] sm:text-[17px] font-semibold tracking-tight text-white leading-snug line-clamp-1">
            {event.title}
          </h3>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-3.5 sm:p-4 flex flex-col gap-3 flex-1 justify-between">
        <div className="space-y-1.5 min-w-0">
          {/* Location / Virtual Row */}
          <div className="flex items-start gap-2 text-[12.5px] text-[#E4E4E7]">
            {event.eventMode === 'virtual' ? (
              <Video size={14} strokeWidth={1.9} className="shrink-0 mt-0.5 text-[#93C5FD]" />
            ) : (
              <MapPin
                size={14}
                strokeWidth={1.9}
                className={`shrink-0 mt-0.5 ${hasMappedLocation ? 'text-[#B026FF]' : 'text-[#71717A]'}`}
              />
            )}
            <div className="min-w-0 flex-1">
              <span className="text-[#A1A1AA]">{locationPrefix}: </span>
              <span className="font-medium text-white break-words">
                {event.eventMode === 'virtual'
                  ? event.virtualPlatform || event.location || 'Virtual Session'
                  : event.location}
              </span>
              {event.eventMode !== 'virtual' && hasMappedLocation && (
                <span className="text-[11px] text-[#C084FC] ml-1.5 whitespace-nowrap">
                  · Map pinned
                </span>
              )}
            </div>
          </div>

          {/* Quiet Unboxed Host, Roster, Visibility & Status Metadata */}
          <p className="text-[11.5px] text-[#71717A] truncate tabular-nums flex items-center gap-1.5">
            {event.visibility === 'members_only' ? (
              <Lock size={11} className="shrink-0 text-amber-300" />
            ) : event.visibility === 'unlisted' ? (
              <Link2 size={11} className="shrink-0 text-[#A1A1AA]" />
            ) : null}
            <span className="truncate">
              {[
                hostLabel,
                event.maxParticipants && event.maxParticipants > 0
                  ? `${event.attendeeCount || 0}/${event.maxParticipants} seats`
                  : `${event.attendeeCount || 0} registered`,
                statusMeta,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </p>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#202022]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDetails(rawEvent);
            }}
            className="h-10 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#E4E4E7] text-[12.5px] font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors"
          >
            {hasPodium ? (
              <Trophy size={13} strokeWidth={1.75} />
            ) : isLive ? (
              <Radio size={13} strokeWidth={1.75} className="text-[#60A5FA]" />
            ) : (
              <Eye size={13} strokeWidth={1.75} />
            )}
            <span>{hasPodium ? 'View Podium' : isLive ? 'View Live' : 'View Event'}</span>
          </button>

          {isHost ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails(rawEvent);
              }}
              className="h-10 px-3.5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors"
            >
              <Crown size={13} strokeWidth={1.8} />
              <span>
                {isDraft
                  ? 'Publish Draft'
                  : isLive
                  ? 'Manage Live'
                  : isEnded && !hasPodium
                  ? 'Set Podium'
                  : 'Manage'}
              </span>
            </button>
          ) : isEnded || isCancelled || isDraft ? null : isWaitlistOffered ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails(rawEvent);
              }}
              className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors"
            >
              <Clock size={13} strokeWidth={2.2} />
              <span>Claim Spot</span>
            </button>
          ) : isRegistered ? (
            <button
              type="button"
              disabled={applying}
              onClick={(e) => {
                e.stopPropagation();
                if (isLive) {
                  onOpenDetails(rawEvent);
                } else if (onQuickRsvp) {
                  onQuickRsvp(e, rawEvent);
                } else {
                  onOpenDetails(rawEvent);
                }
              }}
              className={`h-10 px-3.5 rounded-xl border text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors disabled:opacity-50 ${
                isLive
                  ? 'bg-[#2554C6] hover:bg-[#1E46A8] border-[#2554C6] text-white'
                  : 'bg-[#1C1C1E] hover:bg-[#262626] border-[#3F3F46] text-white'
              }`}
            >
              {applying ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} strokeWidth={2.2} />}
              <span>{attendeeStatus === 'checked_in' ? 'Checked In' : isLive ? 'Active' : 'Registered'}</span>
            </button>
          ) : isWaitlisted || isAwaitingApproval ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails(rawEvent);
              }}
              className="h-10 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-amber-500/40 text-amber-200 text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors"
            >
              <Clock size={13} strokeWidth={2} />
              <span>{isAwaitingApproval ? 'Awaiting Approval' : 'Waitlisted'}</span>
            </button>
          ) : isInterested ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails(rawEvent);
              }}
              className="h-10 px-3.5 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#3F3F46] text-[#93C5FD] text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors"
            >
              <Bookmark size={13} strokeWidth={2} />
              <span>Interested</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={applying || isClosed || (isFull && !event.waitlistEnabled)}
              onClick={(e) => {
                e.stopPropagation();
                if (onQuickRsvp && !event.waiverText && !event.requiresApproval && !isFull) {
                  onQuickRsvp(e, rawEvent);
                } else {
                  onOpenDetails(rawEvent);
                }
              }}
              className="h-10 px-3.5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] disabled:opacity-45 text-white text-[12.5px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap flex-1 cursor-pointer transition-colors"
            >
              {applying ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} strokeWidth={2.2} />}
              <span>
                {isClosed
                  ? 'Closed'
                  : isFull
                  ? event.waitlistEnabled
                    ? 'Join Waitlist'
                    : 'Full'
                  : event.requiresApproval
                  ? 'Request Spot'
                  : 'Register'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
