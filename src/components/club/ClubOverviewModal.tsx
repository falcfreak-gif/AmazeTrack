import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRightLeft,
  ChevronRight,
  Clock,
  Globe,
  Lock,
  Mail,
  MapPin,
  Users,
} from 'lucide-react';
import {
  CLUB_PRIVACY_META,
  type ClubItem,
  type ClubMember,
  type ClubSportId,
  getClubSportMeta,
} from '@/src/types/club';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';

interface ClubOverviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  club: ClubItem;
  members: ClubMember[];
  isOwner: boolean;
  isMember: boolean;
  canManage: boolean;
  pendingRequestsCount: number;
  canTransferOwnership: boolean;
  onViewAllMembers: () => void;
  onOpenRequests: () => void;
  onTransferOwnership: () => void;
  onDeleteClub: () => void;
  onLeaveClub: () => void;
  onReportClub: () => void;
}

function renderSportIcon(id: ClubSportId) {
  return renderMapActivityIcon(id, 16);
}

export function ClubOverviewModal({
  isOpen,
  onClose,
  club,
  members,
  isOwner,
  isMember,
  canManage,
  pendingRequestsCount,
  canTransferOwnership,
  onViewAllMembers,
  onOpenRequests,
  onTransferOwnership,
  onDeleteClub,
  onLeaveClub,
  onReportClub,
}: ClubOverviewModalProps) {
  const [showStandards, setShowStandards] = useState(false);

  if (!isOpen || typeof document === 'undefined') return null;

  const sportMeta = getClubSportMeta(club.sport);
  const privacyMeta = CLUB_PRIVACY_META[club.privacy];
  const memberCountDisplay = Math.max(club.memberCount || 0, members.length || 0, 1);
  const ownerMember =
    members.find((m) => m.role === 'owner' || m.userId === club.ownerId) || members[0] || null;
  const locationLabel = club.isGlobal || !club.location ? 'Global' : club.location;

  return createPortal(
    <div
      className="fixed inset-0 z-[115] bg-black/85 sm:backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:h-[92dvh] sm:max-w-[460px] bg-[#0B0B0C] sm:rounded-3xl sm:border sm:border-[#242426] text-white flex flex-col overflow-hidden"
      >
        {/* Top Bar: <- Overview */}
        <header className="px-4 pt-[max(0.85rem,var(--safe-top))] pb-3 flex items-center gap-4 border-b border-white/[0.06] shrink-0">
          <button
            type="button"
            onClick={() => {
              if (showStandards) setShowStandards(false);
              else onClose();
            }}
            aria-label="Back"
            className="w-10 h-10 -ml-1.5 rounded-full hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <ArrowLeft size={21} strokeWidth={2} />
          </button>
          <h1 className="text-[19px] font-bold tracking-tight text-white">
            {showStandards ? 'Community Standards' : 'Overview'}
          </h1>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-8 no-scrollbar">
          {showStandards ? (
            <div className="space-y-4 text-[14px] text-[#D4D4D8] leading-relaxed">
              <h2 className="text-[20px] font-bold text-white">
                AmazeTrack Community Standards
              </h2>
              <p>
                Clubs on AmazeTrack are built for respectful training, honest effort, and safe local or global meetups.
              </p>
              <ul className="space-y-2.5 list-disc pl-5 text-[#B4B4BC]">
                <li>Keep club names, descriptions, and chat welcoming and free from harassment.</li>
                <li>Only record real athletic activities; vehicle-assisted or falsified logs are excluded from club stats.</li>
                <li>Protect athlete safety by avoiding sharing private home addresses or precise personal GPS routes.</li>
                <li>Club owners and admins are responsible for moderating join requests, events, and member conduct.</li>
              </ul>
            </div>
          ) : (
            <>
              {/* Club Title & Metadata */}
              <section className="space-y-3">
                <h2 className="text-[28px] font-bold tracking-tight text-white leading-tight">
                  {club.name}
                </h2>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-[#E4E4E7]">
                  <span className="inline-flex items-center gap-1.5">
                    {renderSportIcon(club.sport)}
                    <span>{sportMeta.label}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Users size={16} strokeWidth={1.8} />
                    <span>
                      {memberCountDisplay} {memberCountDisplay === 1 ? 'Member' : 'Members'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    {club.privacy === 'public' ? (
                      <Globe size={16} strokeWidth={1.8} />
                    ) : club.privacy === 'private' ? (
                      <Lock size={16} strokeWidth={1.8} />
                    ) : (
                      <Mail size={16} strokeWidth={1.8} />
                    )}
                    <span>{privacyMeta.label}</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-[14px] text-[#D4D4D8]">
                  <MapPin size={16} strokeWidth={1.8} className="shrink-0" />
                  <span>{locationLabel}</span>
                </div>

                {club.description && (
                  <p className="text-[14px] text-[#A1A1AA] leading-relaxed pt-1">
                    {club.description}
                  </p>
                )}

                {club.tags && club.tags.length > 0 && (
                  <p className="text-[13px] text-[#8E8E93]">
                    {club.tags.join(' · ')}
                  </p>
                )}
              </section>

              {/* Members Section */}
              <section className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-[19px] font-bold text-white">Members</h3>
                  <span className="text-[16px] text-[#A1A1AA] tabular-nums">
                    {memberCountDisplay}
                  </span>
                </div>

                {ownerMember && (
                  <div className="flex items-center gap-3.5 py-1">
                    <RtAvatar
                      src={ownerMember.userPhotoUrl}
                      alt={ownerMember.userName}
                      size={44}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-[14.5px] font-semibold text-white truncate">
                          {ownerMember.userName}
                        </p>
                        <span className="px-2 py-0.5 rounded bg-white text-[#0A0A0A] text-[10px] font-bold tracking-wider uppercase shrink-0">
                          OWNER
                        </span>
                      </div>
                      <p className="text-[12.5px] text-[#8E8E93] truncate mt-0.5">
                        {locationLabel}
                      </p>
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onViewAllMembers();
                  }}
                  className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.03] rounded-xl px-1 -mx-1 transition-colors cursor-pointer"
                >
                  <span className="text-[15.5px] text-white">View all members</span>
                  <ChevronRight size={18} className="text-[#8E8E93]" />
                </button>

                {canManage && pendingRequestsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenRequests();
                    }}
                    className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.03] rounded-xl px-1 -mx-1 transition-colors cursor-pointer"
                  >
                    <span className="text-[15px] text-amber-300 inline-flex items-center gap-2">
                      <Clock size={16} />
                      <span>Review join requests ({pendingRequestsCount})</span>
                    </span>
                    <ChevronRight size={18} className="text-[#8E8E93]" />
                  </button>
                )}

                {isOwner && canTransferOwnership && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onTransferOwnership();
                    }}
                    className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.03] rounded-xl px-1 -mx-1 transition-colors cursor-pointer"
                  >
                    <span className="text-[15px] text-white inline-flex items-center gap-2">
                      <ArrowRightLeft size={16} className="text-[#93C5FD]" />
                      <span>Transfer ownership</span>
                    </span>
                    <ChevronRight size={18} className="text-[#8E8E93]" />
                  </button>
                )}
              </section>

              {/* Actions Section */}
              <section className="space-y-4 pt-2">
                <h3 className="text-[19px] font-bold text-white">Actions</h3>

                <button
                  type="button"
                  onClick={() => setShowStandards(true)}
                  className="w-full py-3 flex items-center justify-between text-left hover:bg-white/[0.03] rounded-xl px-1 -mx-1 transition-colors cursor-pointer"
                >
                  <span className="text-[15px] text-white">
                    View AmazeTrack&apos;s community standards
                  </span>
                  <ChevronRight size={18} className="text-[#8E8E93]" />
                </button>

                <div className="space-y-3 pt-2">
                  {isOwner ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onDeleteClub();
                      }}
                      className="w-full h-12 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[15px] font-semibold transition-colors cursor-pointer"
                    >
                      Delete Club
                    </button>
                  ) : isMember ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLeaveClub();
                      }}
                      className="w-full h-12 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[15px] font-semibold transition-colors cursor-pointer"
                    >
                      Leave Club
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onReportClub();
                    }}
                    className="w-full h-12 rounded-full bg-transparent hover:bg-white/5 border border-white/25 text-white text-[15px] font-semibold transition-colors cursor-pointer"
                  >
                    Report Club
                  </button>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
