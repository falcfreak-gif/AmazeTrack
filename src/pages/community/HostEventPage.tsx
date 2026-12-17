import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  CreditCard,
  FileText,
  Globe,
  Image as ImageIcon,
  Info,
  Link2,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Search,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import { auth, db } from '@/src/firebase/config';
import { EventLocationMap } from '@/src/components/community/EventLocationMap';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';
import {
  DISTANCE_PRESETS,
  EVENT_CATEGORIES,
  EVENT_ENVIRONMENT_OPTIONS,
  EVENT_FORMAT_OPTIONS,
  EVENT_MODE_OPTIONS,
  EVENT_VISIBILITY_OPTIONS,
  SPORT_POSTER_PRESETS,
  getDefaultPosterForCategory,
  getEventCategoryMeta,
  type EventCategory,
  type EventEnvironment,
  type EventFormat,
  type EventMode,
  type EventVisibility,
  type EventWaitlistWindowHours,
} from '@/src/types/event';
import { type ClubItem, getLocalTimezone } from '@/src/types/club';
import { normalizeClubDoc } from '@/src/services/clubService';
import { compressPosterImage } from '@/src/utils/posterImage';
import {
  EVENT_SPORT_CATALOG,
  formatEventDateInTimezone,
  formatEventTimeInTimezone,
  getEventSportsForCategory,
  inferClubDefaultEventSport,
  resolveEventStartUtcMs,
  validateEventDraftInput,
} from '@/src/utils/eventNormalization';
import { createEventWithOptionalHostParticipation } from '@/src/services/eventService';
import { cn } from '@/src/lib/utils';

export interface ManagedCommunityOption {
  id: string;
  name: string;
  privacy?: string;
  timezone?: string;
  location?: string;
  isGlobal?: boolean;
  locationLat?: number | null;
  locationLng?: number | null;
}

export function categoryToSlug(cat: EventCategory): 'distance' | 'non-track' | 'sports' {
  if (cat === 'non_track') return 'non-track';
  if (cat === 'sports') return 'sports';
  return 'distance';
}

export function slugToCategory(slug?: string): EventCategory {
  if (slug === 'non-track' || slug === 'non_track' || slug === 'strength') return 'non_track';
  if (slug === 'sports' || slug === 'team-court') return 'sports';
  return 'distance';
}

export function getHostEventRoute(category: EventCategory, clubId?: string | null): string {
  const base = `/events/host/${categoryToSlug(category)}`;
  return clubId ? `${base}?clubId=${encodeURIComponent(clubId)}` : base;
}

const STEPS = [
  { id: 0, title: 'Sport' },
  { id: 1, title: 'Event Info' },
  { id: 2, title: 'Format' },
  { id: 3, title: 'When & Where' },
  { id: 4, title: 'Access & Signup' },
  { id: 5, title: 'Review' },
] as const;

function getTomorrowDateStr(): string {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const y = tomorrow.getFullYear();
  const m = String(tomorrow.getMonth() + 1).padStart(2, '0');
  const d = String(tomorrow.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function HostEventPage({ forcedCategory }: { forcedCategory?: EventCategory }) {
  const navigate = useNavigate();
  const params = useParams<{ category?: string }>();
  const [searchParams] = useSearchParams();
  const clubIdParam = searchParams.get('clubId')?.trim() || '';

  const activeCategory: EventCategory = forcedCategory || slugToCategory(params.category);
  const categoryMeta = getEventCategoryMeta(activeCategory);

  const [currentUser, setCurrentUser] = useState<User | null>(auth.currentUser);
  const [loadingContext, setLoadingContext] = useState<boolean>(true);
  const [lockedClub, setLockedClub] = useState<ClubItem | null>(null);
  const [userCommunities, setUserCommunities] = useState<ManagedCommunityOption[]>([]);
  const [contextNotice, setContextNotice] = useState<string>('');

  // Multi-page wizard step (0..5)
  const [step, setStep] = useState<number>(0);

  // Step 0: Sport Selection
  const [sportId, setSportId] = useState<string | null>(() => {
    const first = getEventSportsForCategory(activeCategory)[0];
    return first?.id || null;
  });
  const [sportName, setSportName] = useState<string>(() => {
    const first = getEventSportsForCategory(activeCategory)[0];
    return first?.label || categoryMeta.sports[0];
  });
  const [customSport, setCustomSport] = useState<string>('');
  const [sportSearch, setSportSearch] = useState<string>('');
  const [showAllCatalogSports, setShowAllCatalogSports] = useState<boolean>(false);

  // Step 1: Event Info & Poster
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [posterUrl, setPosterUrl] = useState<string>(getDefaultPosterForCategory(activeCategory));
  const [uploadingPoster, setUploadingPoster] = useState<boolean>(false);
  const [posterError, setPosterError] = useState<string>('');
  const posterInputRef = useRef<HTMLInputElement>(null);

  // Step 2: Format, Setting & Category Setup
  const [eventFormat, setEventFormat] = useState<EventFormat>('social');
  const [environment, setEnvironment] = useState<EventEnvironment>(
    activeCategory === 'distance' ? 'outdoor' : 'indoor'
  );
  const [formatDetails, setFormatDetails] = useState<string>(categoryMeta.formatPresets[0]);
  const [selectedDistance, setSelectedDistance] = useState<number>(activeCategory === 'distance' ? 5 : 0);
  const [customDistanceInput, setCustomDistanceInput] = useState<string>('');
  const [surface, setSurface] = useState<string>('');
  const [paceGroups, setPaceGroups] = useState<string>('');
  const [routeSummary, setRouteSummary] = useState<string>('');
  const [showExtraRouteFields, setShowExtraRouteFields] = useState<boolean>(false);

  // Step 3: When & Where (timezone is automatic in background — no visible timezone input)
  const [dateStr, setDateStr] = useState<string>(getTomorrowDateStr);
  const [time24, setTime24] = useState<string>('06:30');
  const [resolvedTimezone, setResolvedTimezone] = useState<string>(() => getLocalTimezone());
  const [eventMode, setEventMode] = useState<EventMode>('in_person');
  const [location, setLocation] = useState<string>('');
  const [meetingPoint, setMeetingPoint] = useState<string>('');
  const [locationLat, setLocationLat] = useState<number | null>(null);
  const [locationLng, setLocationLng] = useState<number | null>(null);
  const [showMapPicker, setShowMapPicker] = useState<boolean>(false);
  const [virtualPlatform, setVirtualPlatform] = useState<string>('');
  const [virtualMeetingUrl, setVirtualMeetingUrl] = useState<string>('');
  const [virtualMeetingDetails, setVirtualMeetingDetails] = useState<string>('');

  // Step 4: Access, Host, Registration & Waiver
  const [hostType, setHostType] = useState<'community' | 'organization'>('organization');
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>('');
  const [orgName, setOrgName] = useState<string>('');
  const [visibility, setVisibility] = useState<EventVisibility>('public');
  const [maxParticipants, setMaxParticipants] = useState<string>('');
  const [waitlistEnabled, setWaitlistEnabled] = useState<boolean>(false);
  const [waitlistWindowHours, setWaitlistWindowHours] = useState<EventWaitlistWindowHours>(6);
  const [requiresApproval, setRequiresApproval] = useState<boolean>(false);
  const [registrationDeadlineDate, setRegistrationDeadlineDate] = useState<string>('');
  const [registrationDeadlineTime, setRegistrationDeadlineTime] = useState<string>('23:59');
  const [hostIsParticipating, setHostIsParticipating] = useState<boolean>(false);
  const [waiverEnabled, setWaiverEnabled] = useState<boolean>(false);
  const [waiverText, setWaiverText] = useState<string>('');

  // Submission
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => setCurrentUser(u));
    return unsub;
  }, []);

  // Sync category defaults when navigating between the 3 separate category routes
  useEffect(() => {
    const meta = getEventCategoryMeta(activeCategory);
    const first = getEventSportsForCategory(activeCategory)[0];
    setSportId(first?.id || null);
    setSportName(first?.label || meta.sports[0]);
    setCustomSport('');
    setSportSearch('');
    setShowAllCatalogSports(false);
    setEnvironment(first?.defaultEnvironment || (activeCategory === 'distance' ? 'outdoor' : 'indoor'));
    setFormatDetails(meta.formatPresets[0]);
    setPosterUrl(getDefaultPosterForCategory(activeCategory));
    if (activeCategory === 'distance') {
      setSelectedDistance((prev) => (prev > 0 ? prev : 5));
    } else {
      setSelectedDistance(0);
      setCustomDistanceInput('');
    }
    setError('');
  }, [activeCategory]);

  // Load locked club (when ?clubId=... is present) + user's managed clubs
  useEffect(() => {
    if (!currentUser) {
      setLoadingContext(false);
      return;
    }

    let cancelled = false;
    setLoadingContext(true);
    setContextNotice('');

    (async () => {
      try {
        if (clubIdParam) {
          const clubSnap = await getDoc(doc(db, 'communities', clubIdParam));
          if (cancelled) return;
          if (clubSnap.exists()) {
            const clubItem = normalizeClubDoc(clubSnap.id, clubSnap.data());
            let isAuthorized = clubItem.ownerId === currentUser.uid;
            if (!isAuthorized) {
              const memberSnap = await getDoc(
                doc(db, 'communities', clubItem.id, 'members', currentUser.uid)
              ).catch(() => null);
              const role = memberSnap?.exists() ? memberSnap.data()?.role : null;
              isAuthorized = role === 'owner' || role === 'admin';
            }

            if (isAuthorized) {
              setLockedClub(clubItem);
              setHostType('community');
              setSelectedCommunityId(clubItem.id);
              setResolvedTimezone(clubItem.timezone || getLocalTimezone());
              setVisibility(clubItem.privacy === 'public' ? 'public' : 'members_only');
              if (!clubItem.isGlobal && clubItem.location && clubItem.location !== 'Global') {
                setLocation(clubItem.location);
                setLocationLat(clubItem.locationLat ?? null);
                setLocationLng(clubItem.locationLng ?? null);
              }
              const inferred = inferClubDefaultEventSport(clubItem.sport);
              if (inferred.category === activeCategory) {
                setSportId(inferred.sportId);
                setSportName(inferred.sportName);
                setEnvironment(inferred.environment);
              }
              setLoadingContext(false);
              return;
            } else {
              setContextNotice('You must be a club owner or admin to host for that club. Hosting as an independent organizer.');
            }
          } else {
            setContextNotice('Club not found. Hosting as an independent organizer.');
          }
        }

        const [ownedSnap, indexSnap] = await Promise.all([
          getDocs(query(collection(db, 'communities'), where('ownerId', '==', currentUser.uid))).catch(() => null),
          getDocs(collection(db, 'users', currentUser.uid, 'clubMemberships')).catch(() => null),
        ]);
        if (cancelled) return;

        const managedMap = new Map<string, ManagedCommunityOption>();
        ownedSnap?.forEach((d) => {
          const c = normalizeClubDoc(d.id, d.data());
          managedMap.set(c.id, {
            id: c.id,
            name: c.name,
            privacy: c.privacy,
            timezone: c.timezone,
            location: c.location,
            isGlobal: c.isGlobal,
            locationLat: c.locationLat,
            locationLng: c.locationLng,
          });
        });

        const adminIds: string[] = [];
        indexSnap?.forEach((d) => {
          const dt = d.data() as any;
          if ((dt?.role === 'owner' || dt?.role === 'admin') && !managedMap.has(d.id)) {
            adminIds.push(d.id);
          }
        });

        if (adminIds.length > 0) {
          const results = await Promise.allSettled(
            adminIds.map((cid) => getDoc(doc(db, 'communities', cid)))
          );
          results.forEach((res) => {
            if (res.status === 'fulfilled' && res.value.exists()) {
              const c = normalizeClubDoc(res.value.id, res.value.data());
              managedMap.set(c.id, {
                id: c.id,
                name: c.name,
                privacy: c.privacy,
                timezone: c.timezone,
                location: c.location,
                isGlobal: c.isGlobal,
                locationLat: c.locationLat,
                locationLng: c.locationLng,
              });
            }
          });
        }

        if (cancelled) return;
        const managedList = Array.from(managedMap.values());
        setUserCommunities(managedList);
        if (managedList.length > 0) {
          const first = managedList[0];
          setHostType('community');
          setSelectedCommunityId(first.id);
          if (first.timezone) setResolvedTimezone(first.timezone);
          setVisibility(first.privacy && first.privacy !== 'public' ? 'members_only' : 'public');
        } else {
          setHostType('organization');
          setVisibility('public');
          setResolvedTimezone(getLocalTimezone());
        }
      } catch (err) {
        console.warn('Notice loading event host context:', err);
      } finally {
        if (!cancelled) setLoadingContext(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentUser, clubIdParam, activeCategory]);

  const visibleCatalogSports = useMemo(() => {
    const q = sportSearch.trim().toLowerCase();
    const base =
      q || showAllCatalogSports
        ? EVENT_SPORT_CATALOG
        : getEventSportsForCategory(activeCategory);
    if (!q) return base;
    return base.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.shortLabel.toLowerCase().includes(q) ||
        s.group.toLowerCase().includes(q) ||
        s.keywords.some((k) => k.includes(q))
    );
  }, [activeCategory, sportSearch, showAllCatalogSports]);

  const selectedClubInfo = useMemo(() => {
    if (lockedClub) {
      return { id: lockedClub.id, name: lockedClub.name, privacy: lockedClub.privacy };
    }
    const found = userCommunities.find((c) => c.id === selectedCommunityId);
    if (found) {
      return {
        id: found.id,
        name: found.name,
        privacy: (found.privacy as 'public' | 'private' | 'invite_only' | undefined) || 'public',
      };
    }
    return null;
  }, [lockedClub, userCommunities, selectedCommunityId]);

  const resolvedSchedulePreview = useMemo(
    () => resolveEventStartUtcMs(dateStr, time24, resolvedTimezone),
    [dateStr, time24, resolvedTimezone]
  );

  const categoryPresets = SPORT_POSTER_PRESETS.filter((p) => p.category === activeCategory);
  const allPresetsOrdered = [
    ...categoryPresets,
    ...SPORT_POSTER_PRESETS.filter((p) => p.category !== activeCategory),
  ];

  const resolvedSportDisplay = customSport.trim() || sportName || categoryMeta.sports[0];
  const parsedCapNumber = parseInt(maxParticipants, 10);
  const hasCapacityLimit = Number.isFinite(parsedCapNumber) && parsedCapNumber >= 2;
  const effectiveVisibilityOptions =
    hostType === 'community'
      ? EVENT_VISIBILITY_OPTIONS
      : EVENT_VISIBILITY_OPTIONS.filter((v) => v.id !== 'members_only');
  const isPrivateClubHostingPublic =
    hostType === 'community' &&
    selectedClubInfo &&
    selectedClubInfo.privacy !== 'public' &&
    visibility === 'public';

  const closeToHub = () => {
    if (lockedClub) {
      navigate(`/community/${lockedClub.id}?tab=events`);
    } else if (clubIdParam) {
      navigate(`/community/${clubIdParam}?tab=events`);
    } else {
      navigate('/community?tab=events');
    }
  };

  const handleBack = () => {
    setError('');
    if (step === 0) {
      closeToHub();
    } else {
      setStep((s) => Math.max(0, s - 1));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSelectCatalogSport = (item: (typeof EVENT_SPORT_CATALOG)[number]) => {
    setSportId(item.id);
    setSportName(item.label);
    setCustomSport('');
    setEnvironment(item.defaultEnvironment);
    setError('');
    if (item.eventCategory !== activeCategory) {
      navigate(getHostEventRoute(item.eventCategory, lockedClub?.id || clubIdParam || null), {
        replace: true,
      });
    }
  };

  const handlePosterFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPosterError('');
    setUploadingPoster(true);
    try {
      const compressed = await compressPosterImage(file);
      setPosterUrl(compressed);
    } catch (err: any) {
      setPosterError(err?.message || 'Could not process poster image.');
    } finally {
      setUploadingPoster(false);
      if (posterInputRef.current) posterInputRef.current.value = '';
    }
  };

  const buildValidationInput = (isDraft: boolean) => ({
    title,
    eventCategory: activeCategory,
    sportName,
    customSport,
    eventFormat,
    eventMode,
    visibility: hostType === 'organization' && visibility === 'members_only' ? 'unlisted' : visibility,
    environment,
    registrationType: 'free' as const,
    hostType,
    communityId: hostType === 'community' ? selectedClubInfo?.id || null : null,
    dateStr,
    timeInput: time24,
    timezone: resolvedTimezone,
    location,
    locationLat,
    locationLng,
    virtualPlatform,
    virtualMeetingUrl,
    maxParticipantsRaw: maxParticipants,
    registrationDeadlineDateStr: registrationDeadlineDate,
    registrationDeadlineTimeInput: registrationDeadlineTime,
    waiverText: waiverEnabled ? waiverText : '',
    isDraft,
  });

  const validateCurrentStep = (targetStep: number): string | null => {
    if (targetStep === 0) {
      if (!resolvedSportDisplay.trim()) return 'Please select a sport or enter a custom sport name.';
      if (customSport.trim().length > 40) return 'Custom sport name must be 40 characters or fewer.';
      return null;
    }
    if (targetStep === 1) {
      if (title.trim().length < 3) return 'Please enter an event title (at least 3 characters).';
      return null;
    }
    if (targetStep === 2) {
      if (activeCategory === 'distance' && customDistanceInput.trim()) {
        const km = parseFloat(customDistanceInput);
        if (!Number.isFinite(km) || km < 0.5 || km > 500) {
          return 'Custom distance must be between 0.5 km and 500 km.';
        }
      }
      return null;
    }
    if (targetStep === 3) {
      if (!dateStr || !time24) return 'Please select a start date and time.';
      const schedule = resolveEventStartUtcMs(dateStr, time24, resolvedTimezone);
      if (!schedule) return 'Enter a valid date and time.';
      if (schedule.startAtUtc <= Date.now()) return 'Start date and time must be in the future.';
      if (eventMode !== 'virtual' && !location.trim() && (locationLat == null || locationLng == null)) {
        return 'Add a venue name or pin a location on the map.';
      }
      if (eventMode === 'virtual' && !virtualPlatform.trim() && !virtualMeetingUrl.trim()) {
        return 'Enter a virtual platform or meeting link.';
      }
      return null;
    }
    if (targetStep === 4) {
      if (maxParticipants.trim()) {
        const cap = parseInt(maxParticipants, 10);
        if (!Number.isFinite(cap) || cap < 2 || cap > 5000) {
          return 'Capacity must be between 2 and 5,000 (or leave blank for unlimited).';
        }
      }
      if (waiverEnabled && waiverText.trim().length > 1500) {
        return 'Waiver text must be 1,500 characters or fewer.';
      }
      return null;
    }
    return null;
  };

  const isStepReady = (targetStep: number): boolean => {
    if (targetStep === 0) return Boolean(resolvedSportDisplay.trim());
    if (targetStep === 1) return title.trim().length >= 3;
    if (targetStep === 2) return true;
    if (targetStep === 3) {
      if (!dateStr || !time24) return false;
      if (eventMode !== 'virtual' && !location.trim() && (locationLat == null || locationLng == null)) {
        return false;
      }
      if (eventMode === 'virtual' && !virtualPlatform.trim() && !virtualMeetingUrl.trim()) {
        return false;
      }
      return true;
    }
    return true;
  };

  const handleNext = () => {
    const stepErr = validateCurrentStep(step);
    if (stepErr) {
      setError(stepErr);
      return;
    }
    setError('');
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (saveAsDraft: boolean) => {
    if (!currentUser) {
      navigate('/login');
      return;
    }

    const check = validateEventDraftInput(buildValidationInput(saveAsDraft));
    if (!check.valid) {
      setError(check.error || 'Please check the event details.');
      if (!saveAsDraft) {
        if (!title.trim() || title.trim().length < 3) setStep(1);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const parsedCustomKm = parseFloat(customDistanceInput);
    const finalDistance =
      activeCategory === 'distance'
        ? Number.isFinite(parsedCustomKm) && parsedCustomKm > 0
          ? Math.round(parsedCustomKm * 10) / 10
          : selectedDistance
        : 0;

    setSubmitting(true);
    setError('');
    try {
      const result = await createEventWithOptionalHostParticipation(
        {
          title,
          description,
          posterUrl,
          eventCategory: activeCategory,
          sportId,
          sportName,
          customSport,
          formatDetails,
          environment,
          eventFormat,
          eventMode,
          visibility: hostType === 'organization' && visibility === 'members_only' ? 'unlisted' : visibility,
          registrationType: 'free',
          hostType,
          communityId: hostType === 'community' ? selectedClubInfo?.id || null : null,
          communityName: hostType === 'community' ? selectedClubInfo?.name || null : null,
          clubPrivacy: hostType === 'community' ? selectedClubInfo?.privacy || 'public' : null,
          organizationName: hostType === 'organization' ? orgName : null,
          dateStr,
          timeInput: time24,
          timezone: resolvedTimezone,
          location,
          locationLat,
          locationLng,
          meetingPoint,
          virtualPlatform,
          virtualMeetingUrl,
          virtualMeetingDetails,
          distanceKm: finalDistance,
          surface,
          paceGroups,
          routeSummary,
          maxParticipantsRaw: maxParticipants,
          waitlistEnabled,
          waitlistWindowHours,
          requiresApproval,
          registrationDeadlineDateStr: registrationDeadlineDate,
          registrationDeadlineTimeInput: registrationDeadlineTime,
          hostIsParticipating,
          waiverText: waiverEnabled ? waiverText : '',
          saveAsDraft,
        },
        currentUser
      );

      if (lockedClub) {
        navigate(
          `/community/${lockedClub.id}?tab=events&eventCreated=${encodeURIComponent(result.status)}`,
          { replace: true }
        );
      } else {
        navigate(
          `/community?tab=events&eventCreated=${encodeURIComponent(result.status)}`,
          { replace: true }
        );
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to save event. Please try again.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  };

  const ready = isStepReady(step);
  const canSaveDraft = title.trim().length >= 3 && !submitting && !uploadingPoster && !loadingContext;

  return (
    <div className="min-h-app-viewport w-full bg-[#0B0B0C] text-white flex flex-col">
      {/* Top Bar: Back arrow + Step Title + Close */}
      <header className="sticky top-0 z-30 bg-[#0B0B0C]/95 backdrop-blur-md pt-[var(--safe-top)] shrink-0">
        <div className="max-w-xl mx-auto px-4 pt-3 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              disabled={submitting}
              onClick={handleBack}
              aria-label={step === 0 ? 'Close' : 'Back'}
              className="w-11 h-11 -ml-1.5 rounded-full hover:bg-white/10 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft size={21} strokeWidth={2} />
            </button>
            <div className="min-w-0">
              <h1 className="text-[18px] font-bold tracking-tight text-white truncate">
                {STEPS[step].title}
              </h1>
              {lockedClub && (
                <p className="text-[11.5px] text-[#A1A1AA] truncate">
                  {lockedClub.name} · {categoryMeta.shortLabel}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {step >= 1 && (
              <button
                type="button"
                disabled={!canSaveDraft}
                onClick={() => handleSubmit(true)}
                className="min-h-[40px] px-3 rounded-full text-[12px] font-semibold text-[#D4D4D8] hover:text-white hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer transition-colors whitespace-nowrap"
              >
                Save Draft
              </button>
            )}
            <button
              type="button"
              disabled={submitting}
              onClick={closeToHub}
              aria-label="Close"
              className="w-10 h-10 rounded-full hover:bg-white/10 text-white/85 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <X size={19} strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* 6-Segment Progress Bar (matching CreateClubWizardModal) */}
        <div className="max-w-xl mx-auto px-4 pb-4">
          <div className="grid grid-cols-6 gap-1.5">
            {STEPS.map((s) => {
              const isFinalStep = step === STEPS.length - 1;
              const isCompleted = isFinalStep || s.id < step;
              const isCurrent = !isFinalStep && s.id === step;
              return (
                <div
                  key={s.id}
                  className={cn(
                    'h-[3px] rounded-full transition-colors duration-200',
                    isCurrent
                      ? 'bg-[#2554C6]'
                      : isCompleted
                      ? 'bg-white'
                      : 'bg-[#3A3A3C]'
                  )}
                />
              );
            })}
          </div>
        </div>
      </header>

      {/* Scrollable Focused Step Content */}
      <main className="flex-1 w-full max-w-xl mx-auto px-5 pt-2 pb-36">
        {loadingContext ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-[#A1A1AA]">
            <Loader2 size={24} className="animate-spin text-[#2554C6]" />
            <p className="text-[13.5px]">Preparing event host...</p>
          </div>
        ) : (
          <>
            {contextNotice && (
              <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200 text-[12.5px]">
                {contextNotice}
              </div>
            )}

            {error && (
              <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-200 text-[13px]">
                {error}
              </div>
            )}

            {/* STEP 0: SPORT */}
            {step === 0 && (
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                  Choose your event&apos;s sport
                </h2>
                <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                  Pick from {categoryMeta.label.toLowerCase()} sports or switch categories below.
                </p>

                {/* Minimal Category Page Switcher */}
                <div className="mt-5 grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#161618] border border-[#262629]">
                  {EVENT_CATEGORIES.map((cat) => {
                    const active = cat.id === activeCategory;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          if (!active) {
                            navigate(getHostEventRoute(cat.id, lockedClub?.id || clubIdParam || null));
                          }
                        }}
                        className={cn(
                          'min-h-[40px] px-2 rounded-lg text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap truncate',
                          active
                            ? 'bg-[#2554C6] text-white font-semibold'
                            : 'text-[#A1A1AA] hover:text-white'
                        )}
                      >
                        {cat.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {/* Rounded Search Bar */}
                <div className="relative mt-4">
                  <Search
                    size={16}
                    strokeWidth={1.8}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
                  />
                  <input
                    type="text"
                    value={sportSearch}
                    onChange={(e) => setSportSearch(e.target.value)}
                    placeholder="Search Running, Cycling, Weightlifting, Badminton..."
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

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-[12px] text-[#A1A1AA]">
                    Selected: <span className="text-white font-medium">{resolvedSportDisplay}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllCatalogSports((v) => !v)}
                    className="text-[12px] font-medium text-[#93C5FD] hover:text-white cursor-pointer py-1"
                  >
                    {showAllCatalogSports
                      ? `${categoryMeta.shortLabel} only`
                      : `Browse all ${EVENT_SPORT_CATALOG.length} sports`}
                  </button>
                </div>

                {/* Clean Radio Sport List */}
                <div className="mt-2 divide-y divide-[#1A1A1D]">
                  {visibleCatalogSports.length === 0 ? (
                    <p className="py-8 text-center text-[13.5px] text-[#71717A]">
                      No sports matched &ldquo;{sportSearch}&rdquo;. Enter a custom sport below.
                    </p>
                  ) : (
                    visibleCatalogSports.slice(0, 40).map((item) => {
                      const selected =
                        !customSport.trim() && (sportId === item.id || sportName === item.label);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectCatalogSport(item)}
                          className="w-full py-3.5 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] px-1.5 -mx-1.5 rounded-xl transition-colors cursor-pointer min-h-[56px]"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <span className="w-7 h-7 flex items-center justify-center text-white shrink-0">
                              {renderMapActivityIcon(item.id, 21)}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[15px] font-medium text-white truncate">
                                {item.label}
                              </p>
                              <p className="text-[12px] text-[#71717A] truncate">
                                {item.group} · {item.defaultEnvironment === 'mixed' ? 'Indoor & Outdoor' : item.defaultEnvironment}
                              </p>
                            </div>
                          </div>

                          <span
                            className={cn(
                              'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                              selected ? 'border-[#2554C6]' : 'border-white/60'
                            )}
                          >
                            {selected && <span className="w-3 h-3 rounded-full bg-[#2554C6]" />}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Custom Sport Input */}
                <div className="mt-6 pt-5 border-t border-[#1F1F23]">
                  <label className="text-[12.5px] font-medium text-[#A1A1AA] block mb-2">
                    Or enter a custom sport name
                  </label>
                  <input
                    type="text"
                    value={customSport}
                    onChange={(e) => {
                      setCustomSport(e.target.value.slice(0, 40));
                      if (e.target.value.trim()) setSportId('custom');
                      if (error) setError('');
                    }}
                    maxLength={40}
                    placeholder="Custom sport name (max 40 chars)"
                    className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14.5px] text-white placeholder-[#71717A] focus:outline-none transition-colors"
                  />
                </div>
              </div>
            )}

            {/* STEP 1: EVENT INFO & POSTER */}
            {step === 1 && (
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                  Customize your event
                </h2>
                <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                  Add a cover poster, give your event a clear title, and share the key details.
                </p>

                {/* Poster Preview + Upload Pencil */}
                <div className="mt-7 mb-5">
                  <input
                    ref={posterInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePosterFileChange}
                    className="hidden"
                  />
                  <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-[#1C1C1E] border border-[#2C2C2E]">
                    <img
                      src={posterUrl}
                      alt="Event poster preview"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute left-4 bottom-3.5 right-14 pointer-events-none">
                      <p className="text-[11.5px] text-[#D4D4D8] truncate">{resolvedSportDisplay}</p>
                      <p className="text-[16px] font-semibold text-white truncate">
                        {title.trim() || 'Your Event Title'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingPoster}
                      onClick={() => posterInputRef.current?.click()}
                      aria-label="Upload poster image"
                      className="absolute bottom-3 right-3 w-11 h-11 rounded-full bg-[#1C1C1E]/95 hover:bg-[#2C2C2E] border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {uploadingPoster ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <Pencil size={16} strokeWidth={2} />
                      )}
                    </button>
                  </div>
                  {posterError && <p className="text-[12px] text-rose-300 mt-1.5">{posterError}</p>}

                  {/* Preset Poster Strip */}
                  <div className="flex gap-2 overflow-x-auto pt-3 pb-1 no-scrollbar">
                    {allPresetsOrdered.map((preset) => {
                      const isSelected = posterUrl === preset.url;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setPosterUrl(preset.url)}
                          title={preset.label}
                          className={cn(
                            'relative w-20 h-12 rounded-lg overflow-hidden shrink-0 border transition-all cursor-pointer',
                            isSelected
                              ? 'border-white ring-1 ring-white'
                              : 'border-[#2C2C2E] opacity-70 hover:opacity-100'
                          )}
                        >
                          <img src={preset.url} alt={preset.label} className="w-full h-full object-cover" />
                          {isSelected && (
                            <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#2554C6] text-white flex items-center justify-center">
                              <Check size={10} strokeWidth={3} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Outlined Title & Description Inputs */}
                <div className="space-y-4">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      if (error) setError('');
                    }}
                    maxLength={120}
                    placeholder={
                      activeCategory === 'distance'
                        ? 'Event Title (e.g., Sunday 10K Sunrise Run)'
                        : activeCategory === 'non_track'
                        ? 'Event Title (e.g., Open Weightlifting & Boxing Meet)'
                        : 'Event Title (e.g., Saturday 5v5 Turf Cup)'
                    }
                    className="w-full h-14 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[15px] text-white placeholder-[#A1A1AA] focus:outline-none transition-colors"
                  />

                  <textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={1000}
                    placeholder="Description & Rules (Optional)"
                    className="w-full px-4 py-3.5 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[15px] text-white placeholder-[#A1A1AA] focus:outline-none resize-none transition-colors"
                  />

                  <div className="flex items-start gap-3 pt-1">
                    <Info size={17} className="text-[#D4D4D8] shrink-0 mt-0.5" />
                    <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                      Share equipment needed, check-in timing, or competition rules so attendees show up prepared.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: FORMAT & CATEGORY SETUP */}
            {step === 2 && (
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                  Set format &amp; setup
                </h2>
                <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                  Choose whether this is a social session, structured workout, or competition.
                </p>

                {/* Event Format Radio Rows */}
                <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                  FORMAT
                </p>
                <div className="mt-3 space-y-3">
                  {EVENT_FORMAT_OPTIONS.map((opt) => {
                    const selected = eventFormat === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEventFormat(opt.id)}
                        className="w-full py-2.5 flex items-center justify-between gap-4 text-left cursor-pointer min-h-[52px]"
                      >
                        <div className="min-w-0">
                          <p className="text-[15.5px] font-semibold text-white">{opt.label}</p>
                          <p className="text-[13px] text-[#B4B4BC] mt-0.5 leading-snug">
                            {opt.description}
                          </p>
                        </div>
                        <span
                          className={cn(
                            'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                            selected ? 'border-[#2554C6]' : 'border-white/70'
                          )}
                        >
                          {selected && <span className="w-3 h-3 rounded-full bg-[#2554C6]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Setting (Indoor / Outdoor) */}
                <div className="mt-8 pt-6 border-t border-[#1F1F23]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA] mb-3">
                    SETTING
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {EVENT_ENVIRONMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setEnvironment(opt.id)}
                        className={cn(
                          'min-h-[46px] rounded-xl text-[13px] font-semibold border transition-colors cursor-pointer',
                          environment === opt.id
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#18181A] border-[#2C2C2E] text-[#D4D4D8] hover:border-[#52525B]'
                        )}
                      >
                        {opt.id === 'mixed' ? 'Both' : opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category-Specific Configuration */}
                <div className="mt-8 pt-6 border-t border-[#1F1F23] space-y-5">
                  {activeCategory === 'distance' && (
                    <div className="space-y-3">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                        TARGET DISTANCE
                      </p>
                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {DISTANCE_PRESETS.map((p) => {
                          const active = !customDistanceInput && selectedDistance === p.distance;
                          return (
                            <button
                              key={p.label}
                              type="button"
                              onClick={() => {
                                setSelectedDistance(p.distance);
                                setCustomDistanceInput('');
                                setError('');
                              }}
                              className={cn(
                                'min-h-[44px] rounded-xl text-[13px] font-mono font-semibold border transition-colors cursor-pointer tabular-nums',
                                active
                                  ? 'bg-[#2554C6] text-white border-[#2554C6]'
                                  : 'bg-[#18181A] border-[#2C2C2E] text-[#D4D4D8] hover:border-[#52525B]'
                              )}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="number"
                        step="0.1"
                        min="0.5"
                        max="500"
                        placeholder="Custom distance in km (e.g., 15)"
                        value={customDistanceInput}
                        onChange={(e) => {
                          setCustomDistanceInput(e.target.value);
                          if (error) setError('');
                        }}
                        className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                      />
                    </div>
                  )}

                  <div className="space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                      {categoryMeta.formatLabel}
                    </p>
                    <div className="space-y-2">
                      {categoryMeta.formatPresets.map((preset) => {
                        const selected = formatDetails === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setFormatDetails(preset)}
                            className={cn(
                              'w-full min-h-[48px] px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer',
                              selected
                                ? 'bg-white text-[#0A0A0A] font-semibold'
                                : 'bg-[#1C1C1E] hover:bg-[#27272A] text-white font-medium'
                            )}
                          >
                            <span className="text-[14px]">{preset}</span>
                            {selected && <Check size={17} strokeWidth={2.5} className="shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={formatDetails}
                      onChange={(e) => setFormatDetails(e.target.value)}
                      maxLength={120}
                      placeholder={categoryMeta.formatPlaceholder}
                      className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                    />
                  </div>

                  {activeCategory === 'distance' && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowExtraRouteFields((v) => !v)}
                        className="text-[13px] font-medium text-[#93C5FD] hover:underline cursor-pointer py-1"
                      >
                        {showExtraRouteFields
                          ? 'Hide surface, pace & route notes'
                          : '+ Add surface, pace groups or route notes (optional)'}
                      </button>

                      {showExtraRouteFields && (
                        <div className="mt-3 space-y-3">
                          <input
                            type="text"
                            placeholder="Surface / Terrain (e.g., Road, Trail, Track)"
                            value={surface}
                            onChange={(e) => setSurface(e.target.value)}
                            maxLength={60}
                            className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Pace Groups (e.g., 5:00/km, 6:00/km, Social)"
                            value={paceGroups}
                            onChange={(e) => setPaceGroups(e.target.value)}
                            maxLength={120}
                            className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Route Summary (e.g., Coastal loop with water station at 5K)"
                            value={routeSummary}
                            onChange={(e) => setRouteSummary(e.target.value)}
                            maxLength={200}
                            className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 3: WHEN & WHERE (NO TIMEZONE UI) */}
            {step === 3 && (
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                  When &amp; where is it?
                </h2>
                <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                  Set the date, start time, and venue or virtual link.
                </p>

                {/* Date & Start Time Only */}
                <div className="mt-7 grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-[#A1A1AA] block">Date</label>
                    <input
                      type="date"
                      value={dateStr}
                      onChange={(e) => {
                        setDateStr(e.target.value);
                        if (error) setError('');
                      }}
                      className="w-full h-12 rounded-xl bg-[#18181A] text-white px-3.5 text-[14px] border border-[#2C2C2E] focus:outline-none focus:border-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[12px] font-medium text-[#A1A1AA] block">Start Time</label>
                    <input
                      type="time"
                      value={time24}
                      onChange={(e) => {
                        setTime24(e.target.value);
                        if (error) setError('');
                      }}
                      className="w-full h-12 rounded-xl bg-[#18181A] text-white px-3.5 text-[14px] border border-[#2C2C2E] focus:outline-none focus:border-white"
                    />
                  </div>
                </div>

                {resolvedSchedulePreview && (
                  <p className="mt-2.5 text-[12.5px] text-[#93C5FD] tabular-nums">
                    Starts {formatEventDateInTimezone(resolvedSchedulePreview.startAtUtc, resolvedTimezone)} at{' '}
                    {formatEventTimeInTimezone(
                      resolvedSchedulePreview.startAtUtc,
                      resolvedTimezone,
                      resolvedSchedulePreview.time12
                    )}
                  </p>
                )}

                {/* Event Mode */}
                <div className="mt-8 pt-6 border-t border-[#1F1F23]">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA] mb-3">
                    MODE
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {EVENT_MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setEventMode(opt.id);
                          if (error) setError('');
                        }}
                        className={cn(
                          'min-h-[46px] rounded-xl text-[13px] font-semibold border transition-colors cursor-pointer',
                          eventMode === opt.id
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#18181A] border-[#2C2C2E] text-[#D4D4D8] hover:border-[#52525B]'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Physical Venue & Map Picker */}
                {(eventMode === 'in_person' || eventMode === 'hybrid') && (
                  <div className="mt-6 space-y-3">
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => {
                        setLocation(e.target.value);
                        if (error) setError('');
                      }}
                      maxLength={160}
                      placeholder={categoryMeta.locationPlaceholder}
                      className="w-full h-13 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14.5px] text-white placeholder-[#71717A] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={meetingPoint}
                      onChange={(e) => setMeetingPoint(e.target.value)}
                      maxLength={160}
                      placeholder={`${categoryMeta.meetingPointLabel} (Optional)`}
                      className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowMapPicker((v) => !v)}
                      className="text-[13px] text-[#93C5FD] hover:underline inline-flex items-center gap-1.5 cursor-pointer py-1"
                    >
                      <MapPin size={14} />
                      <span>
                        {showMapPicker
                          ? 'Hide map picker'
                          : locationLat != null
                          ? 'Edit pinned spot on map'
                          : 'Pin exact spot on map'}
                      </span>
                    </button>
                    {showMapPicker && (
                      <div className="rounded-2xl overflow-hidden border border-[#2C2C2E]">
                        <EventLocationMap
                          mode="picker"
                          lat={locationLat}
                          lng={locationLng}
                          isStartLine={activeCategory === 'distance'}
                          heightClass="h-56"
                          onChangeLocation={({ lat, lng, resolvedName }) => {
                            setLocationLat(lat);
                            setLocationLng(lng);
                            if (resolvedName) setLocation(resolvedName);
                          }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Protected Virtual Details */}
                {(eventMode === 'virtual' || eventMode === 'hybrid') && (
                  <div className="mt-6 pt-5 border-t border-[#1F1F23] space-y-3">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-white">
                      <Video size={15} className="text-[#93C5FD]" />
                      <span>Virtual Access Details (attendees only)</span>
                    </div>
                    <input
                      type="text"
                      value={virtualPlatform}
                      onChange={(e) => {
                        setVirtualPlatform(e.target.value);
                        if (error) setError('');
                      }}
                      maxLength={80}
                      placeholder="Platform (e.g., Zoom, Google Meet, Live Stream)"
                      className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                    />
                    <input
                      type="url"
                      value={virtualMeetingUrl}
                      onChange={(e) => {
                        setVirtualMeetingUrl(e.target.value);
                        if (error) setError('');
                      }}
                      maxLength={300}
                      placeholder="Meeting URL (https://... — shown after signup)"
                      className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      value={virtualMeetingDetails}
                      onChange={(e) => setVirtualMeetingDetails(e.target.value)}
                      maxLength={600}
                      placeholder="Passcode or check-in instructions (attendees only)"
                      className="w-full px-4 py-3 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none resize-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* STEP 4: ACCESS, HOST, VISIBILITY, CAPACITY & WAIVER */}
            {step === 4 && (
              <div>
                <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                  Access &amp; signup
                </h2>
                <p className="text-[14.5px] text-[#B4B4BC] mt-2 leading-snug">
                  Set who can find your event and manage capacity or approvals.
                </p>

                {/* Host */}
                <div className="mt-7 space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                    HOST
                  </p>
                  {lockedClub ? (
                    <div className="px-4 py-3.5 rounded-xl bg-[#18181A] border border-[#2C2C2E] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11.5px] text-[#71717A] block">Hosting Club</span>
                        <span className="text-[15px] font-semibold text-white truncate block">
                          {lockedClub.name}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono uppercase text-[#A1A1AA] shrink-0">
                        {lockedClub.privacy.replace('_', ' ')}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {userCommunities.length > 0 && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setHostType('community')}
                            className={cn(
                              'min-h-[46px] rounded-xl text-[13px] font-semibold border cursor-pointer transition-colors',
                              hostType === 'community'
                                ? 'bg-white border-white text-[#0A0A0A]'
                                : 'bg-[#18181A] border-[#2C2C2E] text-[#D4D4D8]'
                            )}
                          >
                            Club I Manage
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHostType('organization');
                              if (visibility === 'members_only') setVisibility('public');
                            }}
                            className={cn(
                              'min-h-[46px] rounded-xl text-[13px] font-semibold border cursor-pointer transition-colors',
                              hostType === 'organization'
                                ? 'bg-white border-white text-[#0A0A0A]'
                                : 'bg-[#18181A] border-[#2C2C2E] text-[#D4D4D8]'
                            )}
                          >
                            Independent
                          </button>
                        </div>
                      )}

                      {hostType === 'community' && userCommunities.length > 0 ? (
                        <select
                          value={selectedCommunityId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSelectedCommunityId(nextId);
                            const c = userCommunities.find((x) => x.id === nextId);
                            if (c?.timezone) setResolvedTimezone(c.timezone);
                            if (c?.privacy) {
                              setVisibility(c.privacy === 'public' ? 'public' : 'members_only');
                            }
                          }}
                          className="w-full h-12 px-3.5 rounded-xl bg-[#18181A] border border-[#2C2C2E] text-[14px] text-white focus:outline-none focus:border-white"
                        >
                          {userCommunities.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={orgName}
                          onChange={(e) => setOrgName(e.target.value)}
                          maxLength={100}
                          placeholder="Organizer or brand name (optional)"
                          className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Visibility Radio Rows */}
                <div className="mt-8 pt-6 border-t border-[#1F1F23] space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                    VISIBILITY
                  </p>
                  {effectiveVisibilityOptions.map((opt) => {
                    const selected = visibility === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisibility(opt.id)}
                        className="w-full py-2.5 flex items-center justify-between gap-4 text-left cursor-pointer min-h-[52px]"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="mt-0.5 text-[#D4D4D8] shrink-0">
                            {opt.id === 'public' ? (
                              <Globe size={17} />
                            ) : opt.id === 'unlisted' ? (
                              <Link2 size={17} />
                            ) : (
                              <Lock size={17} />
                            )}
                          </span>
                          <div className="min-w-0">
                            <p className="text-[15px] font-semibold text-white">
                              {opt.id === 'public'
                                ? 'Public'
                                : opt.id === 'unlisted'
                                ? 'Unlisted'
                                : 'Club Members Only'}
                            </p>
                            <p className="text-[12.5px] text-[#A1A1AA] mt-0.5 leading-snug">
                              {opt.description}
                            </p>
                          </div>
                        </div>
                        <span
                          className={cn(
                            'w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
                            selected ? 'border-[#2554C6]' : 'border-white/70'
                          )}
                        >
                          {selected && <span className="w-3 h-3 rounded-full bg-[#2554C6]" />}
                        </span>
                      </button>
                    );
                  })}
                  {isPrivateClubHostingPublic && (
                    <p className="text-[12px] text-[#93C5FD]">
                      Appears in Events discovery without exposing your club&apos;s private members or posts.
                    </p>
                  )}
                </div>

                {/* Registration & Capacity */}
                <div className="mt-8 pt-6 border-t border-[#1F1F23] space-y-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                    REGISTRATION &amp; CAPACITY
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-[#2554C6]/15 border border-[#2554C6]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[13px] font-semibold text-white">Free RSVP</span>
                        <span className="text-[10.5px] font-mono uppercase text-[#93C5FD]">Active</span>
                      </div>
                      <p className="text-[11px] text-[#D4D4D8] mt-1">Instant free signup</p>
                    </div>
                    <div
                      aria-disabled="true"
                      className="p-3 rounded-xl bg-[#18181A] border border-[#2C2C2E] opacity-65 cursor-not-allowed"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[13px] font-semibold text-[#D4D4D8] inline-flex items-center gap-1">
                          <CreditCard size={12} />
                          <span>Paid</span>
                        </span>
                        <span className="text-[10px] font-mono uppercase text-amber-300">Updated Soon</span>
                      </div>
                      <p className="text-[11px] text-[#71717A] mt-1">Coming soon</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[12px] text-[#A1A1AA] block">
                        Capacity (blank = unlimited)
                      </label>
                      <input
                        type="number"
                        min="2"
                        max="5000"
                        placeholder="Unlimited"
                        value={maxParticipants}
                        onChange={(e) => setMaxParticipants(e.target.value)}
                        className="w-full h-12 px-4 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[14px] text-white placeholder-[#71717A] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[12px] text-[#A1A1AA] block">
                        Signup Deadline (Optional)
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="date"
                          value={registrationDeadlineDate}
                          onChange={(e) => setRegistrationDeadlineDate(e.target.value)}
                          className="h-12 px-2.5 rounded-xl bg-[#18181A] border border-[#2C2C2E] text-[12.5px] text-white"
                        />
                        <input
                          type="time"
                          value={registrationDeadlineTime}
                          onChange={(e) => setRegistrationDeadlineTime(e.target.value)}
                          disabled={!registrationDeadlineDate}
                          className="h-12 px-2.5 rounded-xl bg-[#18181A] border border-[#2C2C2E] text-[12.5px] text-white disabled:opacity-45"
                        />
                      </div>
                    </div>
                  </div>

                  {hasCapacityLimit && (
                    <div className="p-3.5 rounded-xl bg-[#18181A] border border-[#2C2C2E] space-y-2.5">
                      <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[40px]">
                        <div>
                          <p className="text-[13.5px] font-medium text-white">Enable Ordered Waitlist</p>
                          <p className="text-[11.5px] text-[#8E8E93]">
                            Offer opened seats in order when someone cancels.
                          </p>
                        </div>
                        <input
                          type="checkbox"
                          checked={waitlistEnabled}
                          onChange={(e) => setWaitlistEnabled(e.target.checked)}
                          className="w-5 h-5 accent-[#2554C6] cursor-pointer shrink-0"
                        />
                      </label>

                      {waitlistEnabled && (
                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#242428]">
                          <span className="text-[12px] text-[#A1A1AA]">Offer window</span>
                          <div className="flex gap-1.5">
                            {([1, 6, 24] as const).map((hrs) => (
                              <button
                                key={hrs}
                                type="button"
                                onClick={() => setWaitlistWindowHours(hrs)}
                                className={cn(
                                  'min-h-[36px] px-3 rounded-lg text-[12px] font-semibold border cursor-pointer',
                                  waitlistWindowHours === hrs
                                    ? 'bg-[#2554C6] border-[#2554C6] text-white'
                                    : 'bg-[#111113] border-[#2C2C2E] text-[#A1A1AA]'
                                )}
                              >
                                {hrs}h
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <label className="flex items-center justify-between gap-3 py-2 cursor-pointer min-h-[48px]">
                    <div>
                      <p className="text-[14px] font-medium text-white">Require Organizer Approval</p>
                      <p className="text-[12px] text-[#8E8E93]">
                        Signups stay pending until you approve them.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={requiresApproval}
                      onChange={(e) => setRequiresApproval(e.target.checked)}
                      className="w-5 h-5 accent-[#2554C6] cursor-pointer shrink-0"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-3 py-2 cursor-pointer min-h-[48px]">
                    <div>
                      <p className="text-[14px] font-medium text-white">
                        Count me as a participating attendee
                      </p>
                      <p className="text-[12px] text-[#8E8E93]">
                        {hostIsParticipating
                          ? 'Reserves a participant seat for you.'
                          : 'Leave unchecked to host without taking a spot.'}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={hostIsParticipating}
                      onChange={(e) => setHostIsParticipating(e.target.checked)}
                      className="w-5 h-5 accent-[#2554C6] cursor-pointer shrink-0"
                    />
                  </label>

                  <div className="pt-2 border-t border-[#1F1F23] space-y-3">
                    <label className="flex items-center justify-between gap-3 py-1 cursor-pointer min-h-[48px]">
                      <div className="flex items-start gap-2.5">
                        <FileText size={16} className="text-[#A1A1AA] mt-0.5 shrink-0" />
                        <div>
                          <p className="text-[14px] font-medium text-white">
                            Participant Waiver / Consent
                          </p>
                          <p className="text-[12px] text-[#8E8E93]">
                            Require attendees to accept custom terms before joining.
                          </p>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={waiverEnabled}
                        onChange={(e) => setWaiverEnabled(e.target.checked)}
                        className="w-5 h-5 accent-[#2554C6] cursor-pointer shrink-0"
                      />
                    </label>

                    {waiverEnabled && (
                      <textarea
                        rows={4}
                        value={waiverText}
                        onChange={(e) => setWaiverText(e.target.value)}
                        maxLength={1500}
                        placeholder="Paste your organizer waiver or consent text (max 1,500 chars)..."
                        className="w-full px-4 py-3 rounded-xl bg-transparent border border-[#3F3F46] focus:border-white text-[13.5px] text-white placeholder-[#71717A] focus:outline-none resize-none"
                      />
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 5: REVIEW & PUBLISH */}
            {step === 5 && (
              <div className="space-y-5">
                <h2 className="text-[26px] font-semibold tracking-tight text-white leading-tight">
                  Ready to publish?
                </h2>

                <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-[#18181A] border border-[#2C2C2E]">
                  <img src={posterUrl} alt={title} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4 space-y-1">
                    <p className="text-[12px] font-medium text-[#D4D4D8]">
                      {resolvedSportDisplay} · {eventFormat} ·{' '}
                      {environment === 'mixed' ? 'indoor & outdoor' : environment}
                    </p>
                    <h3 className="text-[19px] font-bold text-white leading-tight">
                      {title.trim() || 'Untitled Event'}
                    </h3>
                  </div>
                </div>

                <div className="rounded-2xl bg-[#141416] border border-[#262629] divide-y divide-[#202024] text-[13.5px]">
                  <div className="p-4 flex justify-between gap-3">
                    <span className="text-[#A1A1AA]">Host</span>
                    <span className="font-medium text-white text-right">
                      {hostType === 'community'
                        ? selectedClubInfo?.name || 'Club'
                        : orgName.trim() || currentUser?.displayName || 'Independent Organizer'}
                    </span>
                  </div>
                  <div className="p-4 flex justify-between gap-3">
                    <span className="text-[#A1A1AA]">When</span>
                    <span className="font-medium text-white text-right tabular-nums">
                      {resolvedSchedulePreview
                        ? `${formatEventDateInTimezone(resolvedSchedulePreview.startAtUtc, resolvedTimezone)} · ${formatEventTimeInTimezone(
                            resolvedSchedulePreview.startAtUtc,
                            resolvedTimezone,
                            resolvedSchedulePreview.time12
                          )}`
                        : `${dateStr} · ${time24}`}
                    </span>
                  </div>
                  <div className="p-4 flex justify-between gap-3">
                    <span className="text-[#A1A1AA]">Where</span>
                    <span className="font-medium text-white text-right">
                      {eventMode === 'virtual'
                        ? `Virtual · ${virtualPlatform.trim() || 'Online'}`
                        : `${eventMode === 'hybrid' ? 'Hybrid · ' : ''}${location.trim() || 'Pinned Location'}`}
                    </span>
                  </div>
                  {eventMode !== 'in_person' && (virtualMeetingUrl.trim() || virtualMeetingDetails.trim()) && (
                    <div className="p-4 flex justify-between gap-3">
                      <span className="text-[#A1A1AA]">Virtual Link</span>
                      <span className="font-medium text-[#93C5FD] text-right">Protected (Attendees Only)</span>
                    </div>
                  )}
                  <div className="p-4 flex justify-between gap-3">
                    <span className="text-[#A1A1AA]">Visibility</span>
                    <span className="font-medium text-white text-right capitalize">
                      {visibility.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="p-4 flex justify-between gap-3">
                    <span className="text-[#A1A1AA]">Signup</span>
                    <span className="font-medium text-white text-right">
                      Free RSVP ·{' '}
                      {hasCapacityLimit
                        ? `${parsedCapNumber} spots${waitlistEnabled ? ` + Waitlist (${waitlistWindowHours}h)` : ''}`
                        : 'Unlimited'}
                      {requiresApproval ? ' · Approval required' : ''}
                    </span>
                  </div>
                  <div className="p-4 flex justify-between gap-3">
                    <span className="text-[#A1A1AA]">Your Seat</span>
                    <span className="font-medium text-white text-right">
                      {hostIsParticipating ? 'Participating attendee' : 'Organizer only'}
                    </span>
                  </div>
                  {waiverEnabled && waiverText.trim() && (
                    <div className="p-4 flex justify-between gap-3">
                      <span className="text-[#A1A1AA]">Waiver</span>
                      <span className="font-medium text-white text-right">Required at signup</span>
                    </div>
                  )}
                </div>

                <div className="flex items-start gap-2.5 text-[12.5px] text-[#A1A1AA] px-1">
                  <ShieldCheck size={16} className="text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    You can publish immediately or tap &ldquo;Save Draft&rdquo; at the top to finish later.
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Bottom Pinned Pill CTA Footer (matching CreateClubWizardModal) */}
      <footer className="fixed bottom-0 inset-x-0 z-30 bg-[#0B0B0C]/95 backdrop-blur-md border-t border-[#1C1C1F]">
        <div className="max-w-xl mx-auto px-5 pt-3 pb-[max(1.25rem,var(--safe-bottom))]">
          {step < STEPS.length - 1 && (
            <p className="text-center text-[12px] text-[#A1A1AA] mb-2.5">
              You can always change this before the event starts
            </p>
          )}
          <button
            type="button"
            disabled={!ready || submitting || loadingContext}
            onClick={step === STEPS.length - 1 ? () => handleSubmit(false) : handleNext}
            className={cn(
              'w-full h-12 rounded-full text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition-colors',
              ready && !submitting && !loadingContext
                ? 'bg-[#2554C6] hover:bg-[#1E46A8] text-white cursor-pointer'
                : 'bg-[#2554C6]/30 text-white/40 cursor-not-allowed'
            )}
          >
            {submitting && <Loader2 size={16} className="animate-spin" />}
            <span>
              {step === STEPS.length - 1
                ? submitting
                  ? 'Publishing Event...'
                  : 'Publish Event'
                : 'Next'}
            </span>
          </button>
        </div>
      </footer>
    </div>
  );
}
