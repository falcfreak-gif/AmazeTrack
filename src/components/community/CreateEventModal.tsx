import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { X, ArrowRight, Route, Dumbbell, Trophy } from 'lucide-react';
import type { User } from 'firebase/auth';
import { EVENT_CATEGORIES, type EventCategory } from '@/src/types/event';
import type { ClubItem } from '@/src/types/club';
import { inferClubDefaultEventSport } from '@/src/utils/eventNormalization';
import { getHostEventRoute } from '@/src/pages/community/HostEventPage';

interface CreateEventModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  userCommunities?: {
    id: string;
    name: string;
    privacy?: string;
    timezone?: string;
    location?: string;
    isGlobal?: boolean;
    locationLat?: number | null;
    locationLng?: number | null;
  }[];
  defaultCommunityId?: string;
  defaultCommunityName?: string;
  /** When provided (e.g. from inside a Club page), skips Step 1 and opens the club's inferred separate host page */
  lockedClub?: ClubItem | null;
  onEventCreated?: (eventId: string, status?: 'draft' | 'upcoming') => void;
}

const CATEGORY_ICONS: Record<EventCategory, React.ReactNode> = {
  distance: <Route size={20} strokeWidth={1.8} />,
  non_track: <Dumbbell size={20} strokeWidth={1.8} />,
  sports: <Trophy size={20} strokeWidth={1.8} />,
};

export function CreateEventModal({
  isOpen,
  onClose,
  currentUser,
  defaultCommunityId,
  lockedClub = null,
}: CreateEventModalProps) {
  const navigate = useNavigate();

  // Inside a Club: infer default category from the club's sport, skip Step 1, and route straight to the dedicated host page
  useEffect(() => {
    if (!isOpen || !lockedClub) return;
    if (!currentUser) {
      onClose();
      navigate('/login');
      return;
    }
    const inferred = inferClubDefaultEventSport(lockedClub.sport);
    onClose();
    navigate(getHostEventRoute(inferred.category, lockedClub.id));
  }, [isOpen, lockedClub, currentUser, navigate, onClose]);

  if (!isOpen || lockedClub) return null;

  const handleChooseCategory = (cat: EventCategory) => {
    if (!currentUser) {
      onClose();
      navigate('/login');
      return;
    }
    onClose();
    navigate(getHostEventRoute(cat, defaultCommunityId || null));
  };

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-black/80 flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#141414] border border-[#262626] relative text-white rounded-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
      >
        <div className="px-5 py-4 border-b border-[#222226] flex items-center justify-between gap-3 bg-[#141414]">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold tracking-tight text-white truncate">
              Host an Event
            </h2>
            <p className="text-[12px] text-[#A1A1AA] truncate">
              Choose a category to open its dedicated event creation page
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-full bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] flex items-center justify-center text-white cursor-pointer shrink-0 transition-colors"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </div>

        <div className="p-5 bg-[#0A0A0A] space-y-3">
          {EVENT_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleChooseCategory(cat.id)}
              className="w-full text-left p-4 rounded-2xl bg-[#141414] border border-[#262626] hover:border-white transition-colors flex items-start gap-3.5 group cursor-pointer"
            >
              <div className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#2E2E32] group-hover:bg-[#2554C6] group-hover:border-[#2554C6] flex items-center justify-center text-white shrink-0 transition-colors">
                {CATEGORY_ICONS[cat.id]}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[15px] font-semibold text-white">{cat.label}</h3>
                  <ArrowRight
                    size={16}
                    className="text-[#71717A] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                  />
                </div>
                <p className="text-[12.5px] text-[#A1A1AA] leading-snug">{cat.subtitle}</p>
                <p className="text-[11px] text-[#71717A] pt-0.5 truncate">
                  {cat.sports.join(' · ')}
                </p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
