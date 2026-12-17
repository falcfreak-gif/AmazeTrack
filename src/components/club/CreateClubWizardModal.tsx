import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Globe,
  Image as ImageIcon,
  Info,
  Loader2,
  LocateFixed,
  Mail,
  MapPin,
  Pencil,
  Search,
  X,
} from 'lucide-react';
import { auth } from '@/src/firebase/config';
import {
  CLUB_SPORT_OPTIONS,
  CLUB_TAG_OPTIONS,
  type ClubPrivacy,
  type ClubSportId,
  getAvailableTimezones,
  getLocalTimezone,
} from '@/src/types/club';
import { MAP_ACTIVITY_GROUPS } from '@/src/types/mapActivity';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';
import { DEFAULT_EMBER_COVER_URL } from '@/src/types/event';
import { createClub } from '@/src/services/clubService';
import { compressPosterImage } from '@/src/utils/posterImage';
import { EventLocationMap } from '@/src/components/community/EventLocationMap';
import { cn } from '@/src/lib/utils';

interface CreateClubWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (clubId: string, clubName: string) => void;
}

const STEPS = [
  { id: 0, title: 'Sport' },
  { id: 1, title: 'Club Type' },
  { id: 2, title: 'Club Name' },
  { id: 3, title: 'Privacy' },
  { id: 4, title: 'Location' },
] as const;

export function CreateClubWizardModal({
  isOpen,
  onClose,
  onCreated,
}: CreateClubWizardModalProps) {
  const [step, setStep] = useState(0);

  // Step 1: Sport
  const [sport, setSport] = useState<ClubSportId | null>(null);
  const [sportSearch, setSportSearch] = useState('');

  // Step 2: Club Type Tags (1 to 3)
  const [tags, setTags] = useState<string[]>([]);

  // Step 3: Club Identity
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverPhotoUrl, setCoverPhotoUrl] = useState<string>('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 4: Privacy
  const [privacyChoice, setPrivacyChoice] = useState<'public' | 'private'>('public');
  const [hideFromDiscovery, setHideFromDiscovery] = useState(false);

  // Step 5: Location & Timezone
  const [isGlobal, setIsGlobal] = useState(true);
  const [location, setLocation] = useState('');
  const [locationLat, setLocationLat] = useState<number | null>(null);
  const [locationLng, setLocationLng] = useState<number | null>(null);
  const [editingLocation, setEditingLocation] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [timezone, setTimezone] = useState(() => getLocalTimezone());

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const timezones = useMemo(() => getAvailableTimezones(), []);

  const normalizedSportQuery = sportSearch.trim().toLowerCase();

  const filteredSports = useMemo(() => {
    if (!normalizedSportQuery) return CLUB_SPORT_OPTIONS;
    return CLUB_SPORT_OPTIONS.filter((opt) => {
      if (opt.label.toLowerCase().includes(normalizedSportQuery)) return true;
      if (opt.shortLabel.toLowerCase().includes(normalizedSportQuery)) return true;
      if (opt.group.toLowerCase().includes(normalizedSportQuery)) return true;
      if (opt.description.toLowerCase().includes(normalizedSportQuery)) return true;
      return opt.keywords.some((kw) => kw.toLowerCase().includes(normalizedSportQuery));
    });
  }, [normalizedSportQuery]);

  const groupedFilteredSports = useMemo(() => {
    const groups: { title: string | null; items: typeof CLUB_SPORT_OPTIONS }[] = [];
    const allSportsOpt = filteredSports.find((o) => o.id === 'multisport');
    if (allSportsOpt) {
      groups.push({ title: null, items: [allSportsOpt] });
    }
    for (const groupName of MAP_ACTIVITY_GROUPS) {
      const items = filteredSports.filter((o) => o.id !== 'multisport' && o.group === groupName);
      if (items.length > 0) {
        groups.push({ title: groupName, items });
      }
    }
    return groups;
  }, [filteredSports]);

  const effectivePrivacy: ClubPrivacy =
    privacyChoice === 'public'
      ? 'public'
      : hideFromDiscovery
        ? 'invite_only'
        : 'private';

  if (!isOpen || typeof document === 'undefined') return null;

  const resetAndClose = () => {
    if (submitting) return;
    setStep(0);
    setSport(null);
    setSportSearch('');
    setTags([]);
    setName('');
    setDescription('');
    setCoverPhotoUrl('');
    setPrivacyChoice('public');
    setHideFromDiscovery(false);
    setIsGlobal(true);
    setLocation('');
    setLocationLat(null);
    setLocationLng(null);
    setEditingLocation(false);
    setShowMapPicker(false);
    setTimezone(getLocalTimezone());
    setError('');
    onClose();
  };

  const toggleTag = (tag: string) => {
    setError('');
    setTags((prev) => {
      if (prev.includes(tag)) return prev.filter((t) => t !== tag);
      if (prev.length >= 3) {
        setError('Pick up to 3 tags that best describe your club.');
        return prev;
      }
      return [...prev, tag];
    });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setUploadingImage(true);
    try {
      const compressed = await compressPosterImage(file);
      setCoverPhotoUrl(compressed);
    } catch (err: any) {
      setError(err?.message || 'Could not process image.');
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const isStepReady = (targetStep: number): boolean => {
    if (targetStep === 0) return sport !== null;
    if (targetStep === 1) return tags.length >= 1 && tags.length <= 3;
    if (targetStep === 2) return name.trim().length >= 3 && description.trim().length >= 10;
    if (targetStep === 3) return true;
    if (targetStep === 4) return isGlobal || location.trim().length >= 2;
    return false;
  };

  const validateStep = (targetStep: number): string | null => {
    if (targetStep === 0 && !sport) {
      return 'Please select a sport for your club.';
    }
    if (targetStep === 1) {
      if (tags.length === 0) return 'Select at least 1 tag (up to 3).';
      if (tags.length > 3) return 'You can pick up to 3 tags.';
    }
    if (targetStep === 2) {
      if (name.trim().length < 3) return 'Club name must be at least 3 characters.';
      if (name.trim().length > 100) return 'Club name must be 100 characters or fewer.';
      if (description.trim().length < 10) return 'Description must be at least 10 characters.';
      if (description.trim().length > 500) return 'Description must be 500 characters or fewer.';
    }
    if (targetStep === 4 && !isGlobal && location.trim().length < 2) {
      return 'Enter your city or area, or pick Global.';
    }
    return null;
  };

  const handleNext = () => {
    const err = validateStep(step);
    if (err) {
      setError(err);
      return;
    }
    setError('');
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleBack = () => {
    setError('');
    if (step === 0) {
      resetAndClose();
    } else {
      setStep((s) => Math.max(0, s - 1));
    }
  };

  const handleCreate = async () => {
    for (let i = 0; i < STEPS.length; i++) {
      const err = validateStep(i);
      if (err) {
        setStep(i);
        setError(err);
        return;
      }
    }
    const user = auth.currentUser;
    if (!user) {
      setError('Please sign in before creating a club.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const clubId = await createClub(
        {
          name: name.trim(),
          description: description.trim(),
          sport: sport || 'running',
          tags,
          privacy: effectivePrivacy,
          discoverable: effectivePrivacy !== 'invite_only',
          isGlobal,
          location: isGlobal ? 'Global' : location.trim(),
          locationLat: isGlobal ? null : locationLat,
          locationLng: isGlobal ? null : locationLng,
          timezone,
          coverPhotoUrl: coverPhotoUrl || DEFAULT_EMBER_COVER_URL,
        },
        user
      );
      const createdName = name.trim();
      setSubmitting(false);
      onCreated(clubId, createdName);
      resetAndClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to create club. Please try again.');
      setSubmitting(false);
    }
  };

  const ready = isStepReady(step);

  const primaryCtaLabel =
    step === 1 && tags.length === 0
      ? 'Select at least 1'
      : step === STEPS.length - 1
        ? submitting
          ? 'Creating Club...'
          : 'Create Club'
        : 'Next';

  return createPortal(
    <div
      className="fixed inset-0 z-[120] bg-black/85 sm:backdrop-blur-sm flex items-center justify-center sm:p-4"
      onClick={resetAndClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full sm:h-[92dvh] sm:max-w-[460px] bg-[#0B0B0C] sm:rounded-3xl sm:border sm:border-[#242426] text-white flex flex-col overflow-hidden"
      >
        {/* Top Bar: Back arrow + Step Title + CLOSE */}
        <header className="px-4 pt-[max(0.85rem,var(--safe-top))] pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              disabled={submitting}
              onClick={handleBack}
              aria-label={step === 0 ? 'Close' : 'Back'}
              className="w-10 h-10 -ml-1.5 rounded-full hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={21} strokeWidth={2} />
            </button>
            <h1 className="text-[19px] font-bold tracking-tight text-white truncate">
              {STEPS[step].title}
            </h1>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={resetAndClose}
            className="px-2 py-2 text-[13px] font-semibold tracking-wider uppercase text-white/90 hover:text-white cursor-pointer shrink-0"
          >
            CLOSE
          </button>
        </header>

        {/* 5-Segment Horizontal Progress Bar */}
        <div className="px-4 pb-5 shrink-0">
          <div className="grid grid-cols-5 gap-1.5">
            {STEPS.map((s) => {
              const isFinalStepAllComplete = step === STEPS.length - 1;
              const isCompleted = isFinalStepAllComplete || s.id < step;
              const isCurrent = !isFinalStepAllComplete && s.id === step;
              return (
                <div
                  key={s.id}
                  className={cn(
                    'h-[3px] rounded-full transition-colors duration-200',
                    isCurrent
                      ? 'bg-[#84CC16]'
                      : isCompleted
                        ? 'bg-white'
                        : 'bg-[#3A3A3C]'
                  )}
                />
              );
            })}
          </div>
        </div>

        {/* Scrollable Step Content */}
        <div className="flex-1 overflow-y-auto px-5 pb-6 no-scrollbar">
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[13px]">
              {error}
            </div>
          )}

          {/* STEP 1: Sport */}
          {step === 0 && (
            <div>
              <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                Choose your club&apos;s sport
              </h2>
              <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                Go broad with &ldquo;All Sports&rdquo; or pick any sport from around the world.
              </p>

              {/* Search Bar across all world sports */}
              <div className="relative mt-5">
                <Search
                  size={16}
                  strokeWidth={1.8}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
                />
                <input
                  type="text"
                  value={sportSearch}
                  onChange={(e) => setSportSearch(e.target.value)}
                  placeholder="Search Running, Cycling, Swimming, Badminton, Football..."
                  className="w-full h-11 pl-10 pr-9 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] focus:border-white text-[13.5px] text-white placeholder-[#71717A] focus:outline-none transition-colors"
                />
                {sportSearch && (
                  <button
                    type="button"
                    onClick={() => setSportSearch('')}
                    aria-label="Clear sport search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-[#71717A] hover:text-white cursor-pointer"
                  >
                    <X size={14} strokeWidth={2} />
                  </button>
                )}
              </div>

              <div className="mt-5 space-y-5">
                {groupedFilteredSports.length === 0 ? (
                  <div className="py-10 text-center text-[13.5px] text-[#71717A]">
                    No sports matched &ldquo;{sportSearch}&rdquo;. Try another keyword.
                  </div>
                ) : (
                  groupedFilteredSports.map((section) => (
                    <div key={section.title || 'all_sports'}>
                      {section.title && (
                        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#71717A] mb-1.5">
                          {section.title}
                        </p>
                      )}
                      <div className="space-y-0.5">
                        {section.items.map((opt) => {
                          const selected = sport === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setSport(opt.id);
                                setError('');
                              }}
                              className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] rounded-xl px-1.5 -mx-1.5 transition-colors cursor-pointer"
                            >
                              <div className="flex items-start gap-3.5 min-w-0">
                                <span className="w-7 h-7 flex items-center justify-center text-white shrink-0 mt-0.5">
                                  {renderMapActivityIcon(opt.id, 21)}
                                </span>
                                <div className="min-w-0">
                                  <p className="text-[15px] font-medium text-white leading-snug">
                                    {opt.label}
                                  </p>
                                  <p className="text-[12.5px] text-[#A1A1AA] mt-0.5 leading-snug line-clamp-2">
                                    {opt.description}
                                  </p>
                                </div>
                              </div>

                              <span
                                className={cn(
                                  'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                                  selected ? 'border-[#2554C6]' : 'border-white/75'
                                )}
                              >
                                {selected && (
                                  <span className="w-3 h-3 rounded-full bg-[#2554C6]" />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* STEP 2: Club Type */}
          {step === 1 && (
            <div>
              <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                How would you describe your club?
              </h2>
              <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                Pick <span className="font-semibold text-white">up to 3 tags</span> that fit best. Let others know what you&apos;re all about.
              </p>

              <div className="mt-7 space-y-3">
                {CLUB_TAG_OPTIONS.map((tag) => {
                  const selected = tags.includes(tag);
                  const maxReached = !selected && tags.length >= 3;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className={cn(
                        'w-full min-h-[54px] px-5 py-3.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer',
                        selected
                          ? 'bg-white text-[#0A0A0A] font-semibold'
                          : maxReached
                            ? 'bg-[#222224] text-[#71717A]'
                            : 'bg-[#353538] hover:bg-[#404044] text-white font-medium'
                      )}
                    >
                      <span className="text-[15px]">{tag}</span>
                      {selected && <Check size={18} strokeWidth={2.5} className="shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: Club Name & Identity */}
          {step === 2 && (
            <div>
              <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                Customize Your Club
              </h2>
              <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                Choose a club name, add a photo and write a description.
              </p>

              {/* Centered Square Upload Photo Tile with Bottom-Right Edit Pencil */}
              <div className="mt-8 mb-7 flex justify-center">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <div className="relative">
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-36 h-36 rounded-2xl bg-[#3A3A3C] hover:bg-[#464649] overflow-hidden flex flex-col items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    {coverPhotoUrl ? (
                      <img
                        src={coverPhotoUrl}
                        alt="Club logo preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <>
                        {uploadingImage ? (
                          <Loader2 size={26} className="animate-spin text-white" />
                        ) : (
                          <ImageIcon size={28} strokeWidth={1.75} className="text-white" />
                        )}
                        <span className="text-[13.5px] font-semibold text-white">
                          {uploadingImage ? 'Uploading...' : 'Upload Photo'}
                        </span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Edit club photo"
                    className="absolute -bottom-2 -right-2 w-10 h-10 rounded-full bg-[#1C1C1E] hover:bg-[#2C2C2E] border-2 border-[#0B0B0C] text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Pencil size={15} strokeWidth={2} />
                  </button>
                </div>
              </div>

              {/* Outlined Club Name & Description Inputs */}
              <div className="space-y-4">
                <div>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError('');
                    }}
                    maxLength={100}
                    placeholder="Club Name"
                    className="w-full h-14 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[15px] text-white placeholder-[#A1A1AA] focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => {
                      setDescription(e.target.value);
                      if (error) setError('');
                    }}
                    maxLength={500}
                    placeholder="Description"
                    className="w-full px-4 py-3.5 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[15px] text-white placeholder-[#A1A1AA] focus:outline-none resize-none transition-colors"
                  />
                </div>

                <div className="flex items-start gap-3 pt-1">
                  <Info size={18} className="text-[#D4D4D8] shrink-0 mt-0.5" />
                  <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                    Help us keep AmazeTrack safe and fun. Your club&apos;s name and description must follow our{' '}
                    <span className="font-semibold text-white">Community Standards.</span>
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Privacy */}
          {step === 3 && (
            <div>
              <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                Private or public?
              </h2>

              <p className="mt-10 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                PRIVACY
              </p>

              <div className="mt-4 space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setPrivacyChoice('public');
                    setHideFromDiscovery(false);
                    setError('');
                  }}
                  className="w-full py-2 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-semibold text-white">Public</p>
                    <p className="text-[13.5px] text-[#B4B4BC] mt-1 leading-snug">
                      Anyone on AmazeTrack can join your club and view recent activity and content.
                    </p>
                  </div>
                  <span
                    className={cn(
                      'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                      privacyChoice === 'public' ? 'border-[#2554C6]' : 'border-white/75'
                    )}
                  >
                    {privacyChoice === 'public' && (
                      <span className="w-3 h-3 rounded-full bg-[#2554C6]" />
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPrivacyChoice('private');
                    setError('');
                  }}
                  className="w-full py-2 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[15.5px] font-semibold text-white">Private</p>
                    <p className="text-[13.5px] text-[#B4B4BC] mt-1 leading-snug">
                      People must request permission to join your club. Only admins can approve new members.
                    </p>
                  </div>
                  <span
                    className={cn(
                      'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                      privacyChoice === 'private' ? 'border-[#2554C6]' : 'border-white/75'
                    )}
                  >
                    {privacyChoice === 'private' && (
                      <span className="w-3 h-3 rounded-full bg-[#2554C6]" />
                    )}
                  </span>
                </button>

                {privacyChoice === 'private' && (
                  <label className="mt-2 flex items-center justify-between gap-3 p-4 rounded-xl bg-[#18181A] border border-[#2C2C2E] cursor-pointer">
                    <div className="flex items-start gap-3">
                      <Mail size={16} className="text-[#A1A1AA] mt-0.5 shrink-0" />
                      <div>
                        <p className="text-[13.5px] font-medium text-white">
                          Hide from public discovery (Invite-only)
                        </p>
                        <p className="text-[12px] text-[#8E8E93] mt-0.5">
                          Leave off so athletes can discover your club and request approval.
                        </p>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={hideFromDiscovery}
                      onChange={(e) => setHideFromDiscovery(e.target.checked)}
                      className="w-4 h-4 accent-[#2554C6] rounded cursor-pointer shrink-0"
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {/* STEP 5: Location */}
          {step === 4 && (
            <div>
              <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                Where is your club located?
              </h2>
              <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                Pick &ldquo;Global&rdquo; if your club isn&apos;t tied to one spot.
              </p>

              <div className="mt-9 space-y-3">
                {/* Global Card */}
                <button
                  type="button"
                  onClick={() => {
                    setIsGlobal(true);
                    setEditingLocation(false);
                    setShowMapPicker(false);
                    setError('');
                  }}
                  className={cn(
                    'w-full min-h-[64px] px-5 py-4 rounded-2xl flex items-center gap-4 text-left transition-colors cursor-pointer',
                    isGlobal
                      ? 'bg-white text-[#0A0A0A]'
                      : 'bg-[#353538] hover:bg-[#404044] text-white'
                  )}
                >
                  <Globe size={22} strokeWidth={1.8} className="shrink-0" />
                  <span className="text-[16px] font-semibold">Global</span>
                </button>

                {/* Local Area Card */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setIsGlobal(false);
                    if (!location.trim()) setEditingLocation(true);
                    setError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setIsGlobal(false);
                      if (!location.trim()) setEditingLocation(true);
                    }
                  }}
                  className={cn(
                    'w-full min-h-[68px] px-5 py-4 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer',
                    !isGlobal
                      ? 'bg-white text-[#0A0A0A]'
                      : 'bg-[#353538] hover:bg-[#404044] text-white'
                  )}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <LocateFixed size={22} strokeWidth={1.8} className="shrink-0" />
                    <div className="min-w-0">
                      <p className="text-[16px] font-semibold truncate">
                        {location.trim() || 'Set Local City'}
                      </p>
                      <p
                        className={cn(
                          'text-[12.5px]',
                          !isGlobal ? 'text-[#52525B]' : 'text-[#A1A1AA]'
                        )}
                      >
                        Your Location
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsGlobal(false);
                      setEditingLocation((v) => !v);
                    }}
                    className={cn(
                      'px-2 py-1 text-[13.5px] font-semibold shrink-0 cursor-pointer',
                      !isGlobal ? 'text-[#0A0A0A]' : 'text-white/90'
                    )}
                  >
                    {editingLocation ? 'Done' : 'Change'}
                  </button>
                </div>

                {/* Inline Location Editor & Optional Map Picker */}
                {!isGlobal && (editingLocation || !location.trim()) && (
                  <div className="pt-2 space-y-2.5">
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => {
                        setLocation(e.target.value);
                        if (error) setError('');
                      }}
                      maxLength={120}
                      placeholder="City or area (e.g. Tiruchirapalli, Tamil Nadu)"
                      className="w-full h-12 px-4 rounded-xl bg-[#18181A] border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMapPicker((v) => !v)}
                      className="text-[12.5px] text-[#93C5FD] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin size={13} />
                      <span>{showMapPicker ? 'Hide map picker' : 'Pin exact spot on map'}</span>
                    </button>
                    {showMapPicker && (
                      <div className="rounded-xl overflow-hidden border border-[#2C2C2E]">
                        <EventLocationMap
                          mode="picker"
                          lat={locationLat}
                          lng={locationLng}
                          locationName={location}
                          heightClass="h-44"
                          onChangeLocation={({ lat, lng, resolvedName }) => {
                            setLocationLat(lat);
                            setLocationLng(lng);
                            if (resolvedName && !location.trim()) {
                              setLocation(resolvedName);
                            }
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Subtle Timezone Selector for Weekly Stats Reset */}
                <div className="pt-5">
                  <label className="flex items-center gap-1.5 text-[12px] text-[#A1A1AA] mb-1.5">
                    <Clock size={12} />
                    <span>Weekly stats reset timezone (Sunday 11:59 PM)</span>
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#18181A] border border-[#2C2C2E] text-[13.5px] text-white focus:outline-none focus:border-white"
                  >
                    {timezones.map((tz) => (
                      <option key={tz} value={tz} className="bg-[#141414]">
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Pinned Footer: Helper Note + Full-Width Pill CTA */}
        <footer className="px-5 pt-3 pb-[max(1.25rem,var(--safe-bottom))] bg-[#0B0B0C] shrink-0">
          {step !== 3 && (
            <p className="text-center text-[12.5px] text-[#A1A1AA] mb-3">
              You can always change this later
            </p>
          )}
          <button
            type="button"
            disabled={!ready || submitting}
            onClick={step === STEPS.length - 1 ? handleCreate : handleNext}
            className={cn(
              'w-full h-12 rounded-full text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors',
              ready && !submitting
                ? 'bg-[#2554C6] hover:bg-[#1E46A8] text-white cursor-pointer'
                : 'bg-[#2554C6]/30 text-white/40 cursor-not-allowed'
            )}
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            <span>{primaryCtaLabel}</span>
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
