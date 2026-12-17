import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Bike,
  Car,
  Check,
  Dumbbell,
  Flame,
  Heart,
  Mountain,
  Search,
  Shield,
  ShieldCheck,
  Snowflake,
  Swords,
  Target,
  Timer,
  Trophy,
  Waves,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { cn } from '@/src/lib/utils';
import {
  MAP_ACTIVITY_GROUPS,
  MAP_ACTIVITY_OPTIONS,
  getMapActivityMeta,
  isValidMapActivityId,
  type MapActivityId,
} from '@/src/types/mapActivity';

const TOP_SPORTS_STORAGE_KEY = 'amazetrack_top_map_sports_v1';
const DEFAULT_TOP_SPORTS: MapActivityId[] = [
  'running',
  'cycling',
  'bike_riding',
  'badminton',
  'football',
];

function loadTopSports(): MapActivityId[] {
  try {
    const raw = localStorage.getItem(TOP_SPORTS_STORAGE_KEY);
    if (!raw) return DEFAULT_TOP_SPORTS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_TOP_SPORTS;
    const valid = parsed.filter((id): id is MapActivityId => isValidMapActivityId(id));
    return valid.length > 0 ? valid.slice(0, 6) : DEFAULT_TOP_SPORTS;
  } catch {
    return DEFAULT_TOP_SPORTS;
  }
}

function recordTopSport(id: MapActivityId): MapActivityId[] {
  const current = loadTopSports();
  const next = [id, ...current.filter((item) => item !== id)].slice(0, 6);
  try {
    localStorage.setItem(TOP_SPORTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota failures
  }
  return next;
}

/** Crisp custom running shoe silhouette icon */
function RunningShoeIcon({
  size = 20,
  className,
  trail = false,
}: {
  size?: number;
  className?: string;
  trail?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4.5 14.2 8.2 7.2c.4-.7 1.3-.8 1.9-.3 1.4 1.2 3.1 2.1 5 2.4l1.1.2c.9.1 1.6.9 1.6 1.8v.6l1.7.7c.9.4 1.5 1.2 1.5 2.2 0 1.2-1 2.2-2.2 2.2H6.4c-1.5 0-2.5-1.5-1.9-2.8Z" />
      <path d="M11 9.5 12.6 8" />
      <path d="M13.2 11 14.8 9.6" />
      {trail ? (
        <path d="M5.5 19.5h2l1.2-1 1.3 1h2l1.2-1 1.3 1h2l1.2-1 1.3 1h1.5" />
      ) : (
        <path d="M5 17h15" />
      )}
    </svg>
  );
}

/** Walking shoe icon */
function WalkingShoeIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M4 15.5V9.5c0-.6.5-1 1.1-.9l2.4.5c1.6.4 3.2 1.2 4.5 2.3l1.7 1.3c.8.6 1.7 1 2.7 1.1l2.1.2c1.1.1 2 1 2 2.1V17c0 .8-.7 1.5-1.5 1.5H5.5C4.7 18.5 4 17.8 4 17v-1.5Z" />
      <path d="M4.5 15.8h15.5" />
    </svg>
  );
}

/** Hiking boot icon */
function HikingBootIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M5 6.5h4.5l1 5.2 2.8 1.5 4.2.8c1.1.2 2 1.2 2 2.3V18H5V6.5Z" />
      <path d="M5 18h14.5" />
      <path d="M8.5 9.5h1.8" />
      <path d="M9 12h1.8" />
    </svg>
  );
}

/** Motorcycle / motorbike icon */
function MotorbikeIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="5.5" cy="16.5" r="3" />
      <circle cx="18.5" cy="16.5" r="3" />
      <path d="M8.5 16.5h4.8l2.2-5.5h-4l-2.5 2.5H6.5" />
      <path d="M14.5 8h2.5l1.5 5.5" />
      <path d="M9 11h2.5" />
    </svg>
  );
}

/** Racket / shuttlecock sport icon */
function RacketSportIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <ellipse cx="14.5" cy="9.5" rx="4.5" ry="5.5" transform="rotate(42 14.5 9.5)" />
      <path d="m10.5 13.5-5.5 5.5" />
      <path d="m4 18 2 2" />
      <circle cx="7" cy="7" r="1.4" />
    </svg>
  );
}

/** Ball / team sport icon */
function BallSportIcon({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5v17" />
      <path d="M5.5 7.5c2 2.2 2 6.8 0 9" />
      <path d="M18.5 7.5c-2 2.2-2 6.8 0 9" />
    </svg>
  );
}

export function renderMapActivityIcon(
  id?: string | null,
  size: number = 18,
  className?: string
) {
  const props = { size, strokeWidth: 1.85, className };

  if (id === 'multisport') {
    return <Activity {...props} />;
  }

  switch (id) {
    case 'running':
    case 'jogging':
    case 'sprint_track':
    case 'treadmill':
      return <RunningShoeIcon size={size} className={className} />;
    case 'trail_running':
      return <RunningShoeIcon size={size} className={className} trail />;
    case 'walking':
      return <WalkingShoeIcon size={size} className={className} />;
    case 'hiking':
    case 'snowshoeing':
      return <HikingBootIcon size={size} className={className} />;
    case 'cycling':
    case 'mountain_biking':
    case 'gravel_ride':
    case 'handcycle':
    case 'bmx':
    case 'indoor_cycling':
    case 'triathlon':
      return <Bike {...props} />;
    case 'ebike':
      return <Zap {...props} />;
    case 'bike_riding':
      return <MotorbikeIcon size={size} className={className} />;
    case 'skating':
    case 'skateboarding':
    case 'roller_skating':
    case 'wheelchair':
      return <Wind {...props} />;
    case 'driving':
      return <Car {...props} />;
    case 'badminton':
    case 'shuttlecock':
    case 'table_tennis':
    case 'tennis':
    case 'squash':
    case 'pickleball':
    case 'padel':
    case 'racquetball':
      return <RacketSportIcon size={size} className={className} />;
    case 'football':
    case 'cricket':
    case 'basketball':
    case 'volleyball':
    case 'baseball':
    case 'softball':
    case 'rugby':
    case 'american_football':
    case 'hockey':
    case 'ice_hockey':
    case 'handball':
    case 'kabaddi':
    case 'kho_kho':
    case 'futsal':
    case 'golf':
    case 'bowling':
    case 'lacrosse':
    case 'dodgeball':
    case 'sepak_takraw':
      return <BallSportIcon size={size} className={className} />;
    case 'arm_wrestling':
    case 'boxing':
    case 'wrestling':
    case 'mma':
    case 'kickboxing':
    case 'muay_thai':
    case 'karate':
    case 'taekwondo':
    case 'judo':
    case 'bjj':
    case 'fencing':
      return <Swords {...props} />;
    case 'strength':
    case 'weightlifting':
    case 'powerlifting':
    case 'bodybuilding':
    case 'crossfit':
      return <Dumbbell {...props} />;
    case 'bodyweight':
    case 'hiit':
    case 'jump_rope':
      return <Zap {...props} />;
    case 'weight_loss':
      return <Flame {...props} />;
    case 'core':
      return <Shield {...props} />;
    case 'swimming':
    case 'open_water_swim':
    case 'kayaking':
    case 'canoeing':
    case 'rowing':
    case 'paddleboarding':
    case 'surfing':
    case 'kitesurfing':
    case 'sailing':
    case 'water_polo':
    case 'diving':
      return <Waves {...props} />;
    case 'alpine_skiing':
    case 'backcountry_skiing':
    case 'nordic_skiing':
    case 'snowboarding':
    case 'ice_skating':
      return <Snowflake {...props} />;
    case 'rock_climbing':
    case 'bouldering':
    case 'horse_riding':
      return <Mountain {...props} />;
    case 'archery':
      return <Target {...props} />;
    case 'yoga':
    case 'pilates':
    case 'meditation':
    case 'dance':
    case 'aerobics':
    case 'gymnastics':
      return <Heart {...props} />;
    case 'elliptical':
    case 'stair_stepper':
      return <Trophy {...props} />;
    default:
      return <RunningShoeIcon size={size} className={className} />;
  }
}

interface MapActivityLogoButtonProps {
  value: MapActivityId;
  onClick: () => void;
  lockedForEvent?: boolean;
  disabled?: boolean;
}

/**
 * Circular sport logo button (e.g., running shoe icon + checkmark badge + activity label below)
 * designed to sit inside the Map Bottom Card beside the Start button.
 */
export function MapActivityLogoButton({
  value,
  onClick,
  lockedForEvent = false,
  disabled = false,
}: MapActivityLogoButtonProps) {
  const selected = getMapActivityMeta(value);

  return (
    <button
      type="button"
      data-haptic="selection"
      disabled={disabled || lockedForEvent}
      onClick={onClick}
      aria-label={`Selected activity: ${selected.label}. Tap to change activity.`}
      title={
        lockedForEvent
          ? 'Official Race · Running (locked)'
          : `Activity: ${selected.label} — tap to choose sport`
      }
      className="flex flex-col items-center gap-1 group cursor-pointer disabled:cursor-default active:scale-95 transition-transform shrink-0 min-w-[64px]"
    >
      <div className="relative">
        <div
          className={cn(
            'w-[50px] h-[50px] rounded-full flex items-center justify-center transition-colors border',
            lockedForEvent
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
              : 'bg-[#F25C3B]/18 border-[#F25C3B]/40 text-[#F25C3B] group-hover:bg-[#F25C3B]/25'
          )}
        >
          {renderMapActivityIcon(selected.id, 23)}
        </div>
        <span
          className={cn(
            'absolute -top-0.5 -right-0.5 w-[18px] h-[18px] rounded-full flex items-center justify-center border-2 border-[#121212]',
            lockedForEvent ? 'bg-emerald-500 text-[#0A0A0A]' : 'bg-[#F25C3B] text-[#0A0A0A]'
          )}
        >
          {lockedForEvent ? (
            <ShieldCheck size={10} strokeWidth={2.8} />
          ) : (
            <Check size={10} strokeWidth={3} />
          )}
        </span>
      </div>
      <span className="text-[11px] font-semibold text-[var(--color-rt-primary-text)] leading-tight max-w-[74px] truncate">
        {selected.shortLabel}
      </span>
    </button>
  );
}

interface MapActivitySearchModalProps {
  isOpen: boolean;
  value: MapActivityId;
  onSelect: (next: MapActivityId) => void;
  onClose: () => void;
}

/**
 * Full-screen searchable sport selector page triggered when tapping the sport logo button.
 * Includes every world & fitness sport (GPS Map sports + Start Timer sports).
 */
export function MapActivitySearchModal({
  isOpen,
  value,
  onSelect,
  onClose,
}: MapActivitySearchModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [topSports, setTopSports] = useState<MapActivityId[]>(() => loadTopSports());

  useEffect(() => {
    if (isOpen) {
      setSearchQuery('');
      setTopSports(loadTopSports());
    }
  }, [isOpen]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const groupedResults = useMemo(() => {
    return MAP_ACTIVITY_GROUPS.map((group) => {
      const items = MAP_ACTIVITY_OPTIONS.filter((opt) => {
        if (opt.group !== group) return false;
        if (!normalizedQuery) return true;
        return (
          opt.label.toLowerCase().includes(normalizedQuery) ||
          opt.shortLabel.toLowerCase().includes(normalizedQuery) ||
          opt.group.toLowerCase().includes(normalizedQuery) ||
          opt.keywords.some((kw) => kw.toLowerCase().includes(normalizedQuery))
        );
      });
      return { group, items };
    }).filter((section) => section.items.length > 0);
  }, [normalizedQuery]);

  const handleChoose = (id: MapActivityId) => {
    setTopSports(recordTopSport(id));
    onSelect(id);
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="fixed inset-0 z-[120] h-[100dvh] bg-[#0B0B0C] text-white flex flex-col select-none"
          role="dialog"
          aria-modal="true"
          aria-label="Choose activity"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 pt-[calc(1rem+var(--safe-top))] pb-3.5 border-b border-[#222225] shrink-0">
            <h2 className="text-[18px] font-bold tracking-tight text-white">
              Choose Activity
            </h2>
            <button
              type="button"
              data-haptic="selection"
              onClick={onClose}
              aria-label="Close activity selector"
              className="w-9 h-9 rounded-full flex items-center justify-center text-[#D4D4D8] hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
            >
              <X size={20} strokeWidth={2} />
            </button>
          </div>

          {/* Search Input */}
          <div className="px-4 pt-4 pb-3 shrink-0">
            <div className="relative flex items-center">
              <Search
                size={18}
                strokeWidth={2}
                className="absolute left-4 text-[#A1A1AA] pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search any sport (e.g. Run, Cycling, Badminton, Swimming...)"
                autoComplete="off"
                className="w-full h-12 pl-11 pr-10 rounded-full bg-[#242426] text-[14.5px] text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 focus:ring-[#F25C3B]/70 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 w-7 h-7 rounded-full flex items-center justify-center text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          </div>

          {/* Scrollable Content */}
          <div className="flex-1 overflow-y-auto no-scrollbar pb-[max(2rem,calc(var(--safe-bottom)+1.25rem))]">
            {/* Your Top Sports (visible when not searching) */}
            {!normalizedQuery && (
              <div className="px-5 pt-2 pb-5 border-b border-[#1E1E21]">
                <h3 className="text-[16px] font-bold tracking-tight text-white mb-4">
                  Your Top Sports
                </h3>
                <div className="flex items-start gap-4 overflow-x-auto no-scrollbar pb-1">
                  {topSports.map((sportId) => {
                    const meta = getMapActivityMeta(sportId);
                    const isSelected = value === sportId;
                    return (
                      <button
                        key={sportId}
                        type="button"
                        data-haptic="selection"
                        onClick={() => handleChoose(sportId)}
                        className="flex flex-col items-center gap-2 shrink-0 cursor-pointer active:scale-95 transition-transform w-[66px]"
                      >
                        <div className="relative">
                          <div
                            className={cn(
                              'w-14 h-14 rounded-full flex items-center justify-center transition-colors border',
                              isSelected
                                ? 'bg-[#F25C3B]/20 border-[#F25C3B] text-[#F25C3B]'
                                : 'bg-[#2C2C2E] border-transparent text-white hover:bg-[#3A3A3C]'
                            )}
                          >
                            {renderMapActivityIcon(sportId, 24)}
                          </div>
                          {isSelected && (
                            <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#F25C3B] text-[#0A0A0A] border-2 border-[#0B0B0C] flex items-center justify-center">
                              <Check size={11} strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <span
                          className={cn(
                            'text-[12px] font-medium leading-tight text-center truncate w-full',
                            isSelected ? 'text-[#F25C3B] font-semibold' : 'text-[#E4E4E7]'
                          )}
                        >
                          {meta.shortLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Categorized Sports List */}
            {groupedResults.length === 0 ? (
              <div className="px-5 py-14 text-center">
                <p className="text-[15px] font-semibold text-white">No activities found</p>
                <p className="text-[13px] text-[#8E8E93] mt-1">
                  Try searching for Running, Cycling, Badminton, Swimming, Football, or Arm Wrestling.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[#1E1E21]">
                {groupedResults.map(({ group, items }) => (
                  <section key={group} className="py-4">
                    <div className="px-5 pb-2 flex items-center justify-between gap-2">
                      <h3 className="text-[16px] font-bold tracking-tight text-white">
                        {group}
                      </h3>
                      <span className="text-[11px] font-medium text-[#8E8E93]">
                        {group === 'Foot Sports'
                          ? 'GPS · Vehicle check on'
                          : group === 'Cycle Sports' || group === 'Motor & Wheeled'
                            ? 'GPS · No vehicle alert'
                            : items.every((item) => item.trackingMode === 'timer')
                              ? 'Start Timer'
                              : 'GPS & Timer'}
                      </span>
                    </div>

                    <div className="flex flex-col">
                      {items.map((opt) => {
                        const isSelected = opt.id === value;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() => handleChoose(opt.id)}
                            className={cn(
                              'w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer active:bg-white/[0.08]',
                              isSelected ? 'bg-[#F25C3B]/10' : 'hover:bg-white/[0.04]'
                            )}
                          >
                            <div className="flex items-center gap-4 min-w-0">
                              <span
                                className={cn(
                                  'w-7 h-7 flex items-center justify-center shrink-0',
                                  isSelected ? 'text-[#F25C3B]' : 'text-white'
                                )}
                              >
                                {renderMapActivityIcon(opt.id, 22)}
                              </span>
                              <span
                                className={cn(
                                  'text-[15px] truncate',
                                  isSelected ? 'font-bold text-[#F25C3B]' : 'font-medium text-white'
                                )}
                              >
                                {opt.label}
                              </span>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {opt.trackingMode === 'timer' && !isSelected && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#71717A]">
                                  <Timer size={12} />
                                  <span>Timer</span>
                                </span>
                              )}
                              {isSelected && (
                                <span className="w-5 h-5 rounded-full bg-[#F25C3B] text-[#0A0A0A] flex items-center justify-center">
                                  <Check size={12} strokeWidth={3} />
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
