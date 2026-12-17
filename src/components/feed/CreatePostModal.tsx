import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Camera,
  Image as ImageIcon,
  Map as MapIcon,
  Globe,
  Lock,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Check,
  Loader2,
  MapPin,
  Layers,
  Dumbbell,
} from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import {
  renderRunShareCard,
  exportCanvasToFirestoreDataUrl,
  type RunShareData,
  type CardMapStyle,
} from '@/src/utils/routeCardCanvas';
import {
  renderTrainingShareCard,
  generateTrainingCardDataUrl,
} from '@/src/utils/trainingCardCanvas';
import { formatHoldSeconds, formatTrainingDuration } from '@/src/services/trainingService';
import {
  openHighClarityCameraStream,
  captureHighClarityPhoto,
  triggerTapToFocus,
  processImageFileHighClarity,
} from '@/src/utils/cameraCapture';
import { createSocialPost, fetchCrewmateIds } from '@/src/services/postService';
import type { PostSlide, PostVisibility, SocialPost } from '@/src/types/post';
import type { TrainingSessionRecord } from '@/src/types/training';
import { cn } from '@/src/lib/utils';

const MAX_SLIDES = 5;

const ROUTE_COLOR_OPTIONS = [
  { id: 'electric-purple', label: 'Electric Purple', value: '#B026FF' },
  { id: 'white', label: 'White', value: '#FFFFFF' },
  { id: 'silver', label: 'Silver', value: '#D4D4D8' },
  { id: 'slate', label: 'Ash', value: '#A1A1AA' },
];

interface CreatePostModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional pre-loaded recent runs from Home to avoid extra reads */
  runs?: any[];
  /** Optional specific run to pre-select in the map slide builder */
  initialRun?: any | null;
  /** Optional pre-loaded recent training sessions */
  trainings?: TrainingSessionRecord[];
  /** Optional specific training session to auto-attach as a shareable workout card */
  initialTraining?: TrainingSessionRecord | null;
  authorProfile: {
    uid: string;
    name: string;
    photoUrl: string;
    country?: string;
  };
  onPosted?: (post: SocialPost) => void;
}

function buildTrainingCaption(session: TrainingSessionRecord): string {
  const countStr =
    session.metricType === 'hold'
      ? `${formatHoldSeconds(session.totalHoldSec)} hold`
      : `${session.totalReps} reps`;
  const setsLabel = `${session.totalSets} ${session.totalSets === 1 ? 'set' : 'sets'}`;
  const timeLabel = formatTrainingDuration(session.durationSec);
  const volumeLabel = session.totalVolumeKg > 0 ? ` · ${session.totalVolumeKg.toLocaleString()} kg` : '';
  return `${session.exerciseName} · ${setsLabel} · ${countStr} · ${timeLabel}${volumeLabel}`;
}

function mapRawRunToShareData(r: any, athleteName?: string): RunShareData {
  const isDuo = r.type === 'duo' || r.mode === 'duo';
  const partnerName = r.duoPartnerName || r.partnerName || null;
  return {
    id: r.id,
    title:
      r.title ||
      (isDuo && partnerName
        ? `Duo Run with ${partnerName}`
        : `${(r.type || 'Solo').charAt(0).toUpperCase() + (r.type || 'solo').slice(1)} Run`),
    distance: typeof r.distance === 'number' ? r.distance : 0,
    duration: typeof r.duration === 'number' ? r.duration : 0,
    pace: typeof r.pace === 'number' ? r.pace : undefined,
    steps: typeof r.steps === 'number' ? r.steps : undefined,
    calories: typeof r.calories === 'number' ? r.calories : undefined,
    mode: isDuo ? 'duo' : r.type || r.mode || 'solo',
    partnerName,
    partnerDistance: typeof r.partnerDistance === 'number' ? r.partnerDistance : null,
    date: typeof r.date === 'number' ? r.date : Date.now(),
    route: Array.isArray(r.route) ? r.route : [],
    partnerRoute: Array.isArray(r.partnerRoute) ? r.partnerRoute : null,
    athleteName,
  };
}

export function CreatePostModal({
  isOpen,
  onClose,
  runs: providedRuns,
  initialRun,
  trainings: providedTrainings,
  initialTraining,
  authorProfile,
  onPosted,
}: CreatePostModalProps) {
  const [slides, setSlides] = useState<PostSlide[]>([]);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [visibility, setVisibility] = useState<PostVisibility>('public');
  const [accountIsPrivate, setAccountIsPrivate] = useState(false);
  const [crewmateCount, setCrewmateCount] = useState<number>(0);

  // Publishing state
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Map slide builder state
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [availableRuns, setAvailableRuns] = useState<RunShareData[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [selectedRun, setSelectedRun] = useState<RunShareData | null>(null);
  const mapStyle: CardMapStyle = 'satellite';
  const [routeColor, setRouteColor] = useState<string>('#B026FF');
  const [isRenderingMap, setIsRenderingMap] = useState(false);
  const [isCapturingMap, setIsCapturingMap] = useState(false);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);

  // Training card builder state
  const [showTrainingPicker, setShowTrainingPicker] = useState(false);
  const [availableTrainings, setAvailableTrainings] = useState<TrainingSessionRecord[]>([]);
  const [loadingTrainings, setLoadingTrainings] = useState(false);
  const [selectedTraining, setSelectedTraining] = useState<TrainingSessionRecord | null>(null);
  const [isCapturingTraining, setIsCapturingTraining] = useState(false);
  const trainingCanvasRef = useRef<HTMLCanvasElement>(null);

  // Live camera overlay state
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [isCapturingPhoto, setIsCapturingPhoto] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [focusPoint, setFocusPoint] = useState<{ x: number; y: number; key: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Gallery upload processing state
  const [isProcessingGallery, setIsProcessingGallery] = useState(false);

  // Visually-hidden file inputs (sr-only instead of display:none for mobile WebView/PWA compatibility)
  const galleryInputId = useId();
  const nativeCameraInputId = useId();
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  // Reset modal cleanly when opened
  useEffect(() => {
    if (!isOpen) {
      stopCameraStream();
      setIsCameraOpen(false);
      return;
    }

    setActiveSlideIndex(0);
    setLocation('');
    setVisibility('public');
    setErrorMsg(null);
    setShowMapPicker(Boolean(initialRun && !initialTraining));
    setShowTrainingPicker(false);

    if (initialTraining) {
      try {
        const cardDataUrl = generateTrainingCardDataUrl(initialTraining, {
          athleteName: authorProfile.name,
        });
        setSlides([
          {
            id: `trn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'photo',
            imageUrl: cardDataUrl,
            label: `${initialTraining.exerciseName} · Workout Card`,
          },
        ]);
      } catch {
        setSlides([]);
      }
      setCaption(buildTrainingCaption(initialTraining));
    } else {
      setSlides([]);
      setCaption('');
    }

    // Fetch confirmed follower/crewmate count and author account privacy
    if (authorProfile.uid) {
      fetchCrewmateIds(authorProfile.uid)
        .then((ids) => {
          setCrewmateCount(Math.max(0, ids.length - 1));
        })
        .catch(() => {});

      getDoc(doc(db, 'users', authorProfile.uid))
        .then((snap) => {
          const isPriv = snap.exists() && Boolean((snap.data() as any)?.isPrivateAccount);
          setAccountIsPrivate(isPriv);
          if (isPriv) {
            setVisibility('private');
          }
        })
        .catch(() => {});
    }

    // Prepare recent runs list
    if (providedRuns && providedRuns.length > 0) {
      const mapped = providedRuns.slice(0, 15).map((r) => mapRawRunToShareData(r, authorProfile.name));
      setAvailableRuns(mapped);
      if (initialRun) {
        setSelectedRun(mapRawRunToShareData(initialRun, authorProfile.name));
      } else {
        setSelectedRun(mapped[0] || null);
      }
    } else if (auth.currentUser) {
      setLoadingRuns(true);
      const q = query(
        collection(db, 'users', auth.currentUser.uid, 'runs'),
        orderBy('date', 'desc'),
        limit(12)
      );
      getDocs(q)
        .then((snap) => {
          const mapped = snap.docs.map((d) =>
            mapRawRunToShareData({ id: d.id, ...d.data() }, authorProfile.name)
          );
          setAvailableRuns(mapped);
          if (initialRun) {
            setSelectedRun(mapRawRunToShareData(initialRun, authorProfile.name));
          } else {
            setSelectedRun(mapped[0] || null);
          }
        })
        .catch(() => {})
        .finally(() => setLoadingRuns(false));
    }

    // Prepare recent training sessions list
    if (providedTrainings && providedTrainings.length > 0) {
      const list = providedTrainings.slice(0, 15);
      setAvailableTrainings(list);
      setSelectedTraining(initialTraining || list[0] || null);
    } else if (auth.currentUser) {
      setLoadingTrainings(true);
      const tq = query(
        collection(db, 'users', auth.currentUser.uid, 'trainings'),
        orderBy('date', 'desc'),
        limit(12)
      );
      getDocs(tq)
        .then((snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<TrainingSessionRecord, 'id'>),
          }));
          setAvailableTrainings(list);
          setSelectedTraining(initialTraining || list[0] || null);
        })
        .catch(() => {})
        .finally(() => setLoadingTrainings(false));
    } else if (initialTraining) {
      setAvailableTrainings([initialTraining]);
      setSelectedTraining(initialTraining);
    }
  }, [isOpen, initialRun, initialTraining, authorProfile.uid, authorProfile.name]);

  // Render preview canvas whenever map picker is open & run/style changes
  useEffect(() => {
    if (!isOpen || !showMapPicker || !selectedRun || !mapCanvasRef.current) return;
    let cancelled = false;
    const draw = async () => {
      setIsRenderingMap(true);
      try {
        await renderRunShareCard(
          mapCanvasRef.current!,
          {
            ...selectedRun,
            athleteName: authorProfile.name,
          },
          {
            backgroundMode: 'map',
            mapStyle,
            layout: 'classic',
            aspectRatio: '4:5',
            routeColor,
            customTitle: selectedRun.title || 'Solo Run',
            photoDataUrl: null,
            showPartnerRoute: true,
          }
        );
      } catch (err) {
        console.warn('Map slide render notice:', err);
      } finally {
        if (!cancelled) setIsRenderingMap(false);
      }
    };
    const timer = window.setTimeout(draw, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, showMapPicker, selectedRun, mapStyle, routeColor, authorProfile.name]);

  // Render preview canvas whenever training card picker is open & selected session changes
  useEffect(() => {
    if (!isOpen || !showTrainingPicker || !selectedTraining || !trainingCanvasRef.current) return;
    const timer = window.setTimeout(() => {
      if (trainingCanvasRef.current) {
        renderTrainingShareCard(trainingCanvasRef.current, selectedTraining, {
          athleteName: authorProfile.name,
        });
      }
    }, 40);
    return () => window.clearTimeout(timer);
  }, [isOpen, showTrainingPicker, selectedTraining, authorProfile.name]);

  // Start/stop camera stream when live camera overlay opens or flips
  useEffect(() => {
    if (!isCameraOpen) {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    const initCamera = async () => {
      setIsCameraStarting(true);
      setCameraError(null);
      stopCameraStream();
      try {
        const res = await openHighClarityCameraStream(facingMode);
        if (cancelled) {
          res.stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = res.stream;
        if (videoRef.current) {
          videoRef.current.srcObject = res.stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err: any) {
        if (!cancelled) {
          setCameraError(
            err?.name === 'NotAllowedError'
              ? 'Camera access was denied. You can still use your phone camera or gallery below.'
              : 'Could not open live viewfinder here. Use Device Camera or Gallery below.'
          );
        }
      } finally {
        if (!cancelled) setIsCameraStarting(false);
      }
    };

    initCamera();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [isCameraOpen, facingMode]);

  const handleAddMapSlide = async () => {
    if (!mapCanvasRef.current || !selectedRun) return;
    if (slides.length >= MAX_SLIDES) {
      setErrorMsg(`Maximum ${MAX_SLIDES} slides per post.`);
      return;
    }

    setIsCapturingMap(true);
    setErrorMsg(null);
    try {
      const dataUrl = exportCanvasToFirestoreDataUrl(mapCanvasRef.current, 240_000);
      const newSlide: PostSlide = {
        id: `map_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'map',
        imageUrl: dataUrl,
        label: selectedRun.title || 'Run Map',
        runSummary: {
          distance: selectedRun.distance || 0,
          duration: selectedRun.duration || 0,
          pace: selectedRun.pace,
          mode: selectedRun.mode,
          title: selectedRun.title,
          partnerName: selectedRun.partnerName || null,
        },
      };
      setSlides((prev) => {
        const next = [...prev, newSlide];
        setActiveSlideIndex(next.length - 1);
        return next;
      });
      setShowMapPicker(false);
    } catch {
      setErrorMsg('Could not render that run map. Please try again.');
    } finally {
      setIsCapturingMap(false);
    }
  };

  const handleAddTrainingSlide = () => {
    if (!selectedTraining) return;
    if (slides.length >= MAX_SLIDES) {
      setErrorMsg(`Maximum ${MAX_SLIDES} slides per post.`);
      return;
    }

    setIsCapturingTraining(true);
    setErrorMsg(null);
    try {
      const dataUrl = trainingCanvasRef.current
        ? exportCanvasToFirestoreDataUrl(trainingCanvasRef.current, 230_000)
        : generateTrainingCardDataUrl(selectedTraining, { athleteName: authorProfile.name });
      const newSlide: PostSlide = {
        id: `trn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'photo',
        imageUrl: dataUrl,
        label: `${selectedTraining.exerciseName} · Workout Card`,
      };
      setSlides((prev) => {
        const next = [...prev, newSlide];
        setActiveSlideIndex(next.length - 1);
        return next;
      });
      if (!caption.trim()) {
        setCaption(buildTrainingCaption(selectedTraining));
      }
      setShowTrainingPicker(false);
    } catch {
      setErrorMsg('Could not render that workout card. Please try again.');
    } finally {
      setIsCapturingTraining(false);
    }
  };

  const handleCaptureCameraPhoto = async () => {
    if (!videoRef.current || !streamRef.current || isCapturingPhoto) return;
    if (slides.length >= MAX_SLIDES) {
      setErrorMsg(`Maximum ${MAX_SLIDES} slides per post.`);
      setIsCameraOpen(false);
      return;
    }

    setIsCapturingPhoto(true);
    try {
      const result = await captureHighClarityPhoto(videoRef.current, streamRef.current, {
        facingMode,
        targetAspect: 4 / 5,
        maxDimension: 1080,
        initialQuality: 0.88,
        maxDataUrlLength: 230_000,
      });

      const newSlide: PostSlide = {
        id: `cam_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type: 'photo',
        imageUrl: result.dataUrl,
        label: 'Camera Moment',
      };
      setSlides((prev) => {
        const next = [...prev, newSlide];
        setActiveSlideIndex(next.length - 1);
        return next;
      });
      setIsCameraOpen(false);
    } catch {
      setCameraError('Could not capture photo. Try again or use Device Camera.');
    } finally {
      setIsCapturingPhoto(false);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    // Snapshot FileList synchronously BEFORE resetting e.target.value (live FileList empties on reset in WebKit/mobile browsers)
    const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    const remaining = MAX_SLIDES - slides.length;
    if (remaining <= 0) {
      setErrorMsg(`Maximum ${MAX_SLIDES} slides per post.`);
      return;
    }

    setErrorMsg(null);
    setIsProcessingGallery(true);
    const filesToProcess = selectedFiles.slice(0, remaining);
    const added: PostSlide[] = [];
    let hasUnsupportedFormat = false;

    try {
      for (const file of filesToProcess) {
        const lowerName = (file.name || '').toLowerCase();
        const isHeic =
          file.type === 'image/heic' ||
          file.type === 'image/heif' ||
          lowerName.endsWith('.heic') ||
          lowerName.endsWith('.heif');
        try {
          const dataUrl = await processImageFileHighClarity(file, {
            maxDimension: 1080,
            initialQuality: 0.86,
            maxDataUrlLength: 230_000,
          });
          added.push({
            id: `pic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            type: 'photo',
            imageUrl: dataUrl,
            label: 'Run Moment',
          });
        } catch {
          if (isHeic) {
            hasUnsupportedFormat = true;
          }
        }
      }

      if (added.length > 0) {
        setSlides((prev) => {
          const next = [...prev, ...added].slice(0, MAX_SLIDES);
          setActiveSlideIndex(next.length - 1);
          return next;
        });
        setIsCameraOpen(false);
        setShowMapPicker(false);
        setShowTrainingPicker(false);
      } else if (hasUnsupportedFormat) {
        setErrorMsg(
          'HEIC photos could not be decoded in this browser. Please select a JPG, PNG, or screenshot.'
        );
      } else {
        setErrorMsg('Could not read the selected photo. Please choose a valid JPG, PNG, or WebP image.');
      }
    } finally {
      setIsProcessingGallery(false);
    }
  };

  const handleRemoveSlide = (index: number) => {
    setSlides((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setActiveSlideIndex((curr) => Math.max(0, Math.min(curr, next.length - 1)));
      return next;
    });
  };

  const handleMoveSlide = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
    setActiveSlideIndex(target);
  };

  const handlePublish = async () => {
    if (isPublishing) return;
    if (slides.length === 0) {
      setErrorMsg('Add a run map, workout card, or photo first.');
      return;
    }

    setIsPublishing(true);
    setErrorMsg(null);
    try {
      const created = await createSocialPost({
        authorId: authorProfile.uid,
        authorName: authorProfile.name,
        authorPhotoUrl: authorProfile.photoUrl,
        authorCountry: authorProfile.country,
        visibility,
        caption,
        location,
        slides,
      });
      onPosted?.(created);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to publish post. Please try again.');
    } finally {
      setIsPublishing(false);
    }
  };

  if (!isOpen) return null;

  const activeSlide = slides[activeSlideIndex] || null;
  const remainingSlots = MAX_SLIDES - slides.length;

  return createPortal(
    <div
      className="fixed inset-0 z-[85] bg-black/80 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-[#141414] border border-[#262626] text-white rounded-t-[24px] sm:rounded-[24px] max-h-[94dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="relative z-10 flex items-center justify-between px-4 py-3.5 border-b border-[#262626] shrink-0">
          <button
            type="button"
            data-haptic="light"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Close composer"
          >
            <X size={17} strokeWidth={1.75} />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-[15px] font-bold tracking-tight text-white truncate">
              {initialTraining ? 'Share Workout' : 'New Post'}
            </h2>
          </div>

          <button
            type="button"
            data-haptic="success"
            onClick={handlePublish}
            disabled={isPublishing || isProcessingGallery || slides.length === 0}
            className={cn(
              'h-9 px-4 rounded-full text-[12.5px] font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap',
              slides.length > 0 && !isPublishing && !isProcessingGallery
                ? 'bg-[#2554C6] text-white hover:bg-[#1E46A8] active:scale-95'
                : 'bg-[#1C1C1E] border border-[#262626] text-[#71717A] cursor-not-allowed'
            )}
          >
            {isPublishing ? (
              <>
                <Loader2 size={14} strokeWidth={1.75} className="animate-spin" />
                <span>Posting</span>
              </>
            ) : (
              <span>Share</span>
            )}
          </button>
        </div>

        {/* Scrollable Composer Body */}
        <div className="relative z-10 flex-1 overflow-y-auto px-4 py-4 space-y-4 no-scrollbar pb-[max(1.25rem,var(--safe-bottom))]">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#1C1C1E] border border-[#52525B] text-white text-[12.5px] font-medium">
              {errorMsg}
            </div>
          )}

          {/* Media Source Toolbar (Run Map + Workout + Camera + Gallery) */}
          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              data-haptic="selection"
              disabled={remainingSlots <= 0}
              onClick={() => {
                setShowTrainingPicker(false);
                setShowMapPicker((prev) => !prev);
              }}
              className={cn(
                'h-11 px-2 rounded-xl text-[11.5px] font-semibold flex items-center justify-center gap-1 border transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-40',
                showMapPicker
                  ? 'bg-white text-[#0A0A0A] border-white'
                  : 'bg-[#1C1C1E] text-white border-[#262626] hover:border-[#3F3F46]'
              )}
            >
              <MapIcon size={14} strokeWidth={1.75} className="shrink-0" />
              <span className="truncate">Map</span>
            </button>

            <button
              type="button"
              data-haptic="selection"
              disabled={remainingSlots <= 0}
              onClick={() => {
                setShowMapPicker(false);
                setShowTrainingPicker((prev) => !prev);
              }}
              className={cn(
                'h-11 px-2 rounded-xl text-[11.5px] font-semibold flex items-center justify-center gap-1 border transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-40',
                showTrainingPicker
                  ? 'bg-[#2554C6] text-white border-[#2554C6]'
                  : 'bg-[#1C1C1E] text-white border-[#262626] hover:border-[#3F3F46]'
              )}
            >
              <Dumbbell
                size={14}
                strokeWidth={1.75}
                className={cn('shrink-0', showTrainingPicker ? 'text-white' : 'text-[#2554C6]')}
              />
              <span className="truncate">Workout</span>
            </button>

            <button
              type="button"
              data-haptic="light"
              disabled={remainingSlots <= 0}
              onClick={() => {
                setShowMapPicker(false);
                setShowTrainingPicker(false);
                setIsCameraOpen(true);
              }}
              className="h-11 px-2 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[11.5px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-[0.98] disabled:opacity-40"
            >
              <Camera size={14} strokeWidth={1.75} className="text-[#A1A1AA] shrink-0" />
              <span className="truncate">Camera</span>
            </button>

            <label
              htmlFor={remainingSlots <= 0 || isProcessingGallery ? undefined : galleryInputId}
              data-haptic="light"
              aria-disabled={remainingSlots <= 0 || isProcessingGallery}
              className={cn(
                'h-11 px-2 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[11.5px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer active:scale-[0.98] select-none',
                (remainingSlots <= 0 || isProcessingGallery) && 'opacity-40 pointer-events-none'
              )}
            >
              {isProcessingGallery ? (
                <Loader2 size={14} strokeWidth={1.75} className="text-[#A1A1AA] shrink-0 animate-spin" />
              ) : (
                <ImageIcon size={14} strokeWidth={1.75} className="text-[#A1A1AA] shrink-0" />
              )}
              <span className="truncate">{isProcessingGallery ? 'Loading' : 'Gallery'}</span>
            </label>
          </div>

          <input
            id={galleryInputId}
            ref={galleryInputRef}
            type="file"
            accept="image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
            multiple
            className="sr-only"
            onChange={handleFilesSelected}
          />
          <input
            id={nativeCameraInputId}
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            onChange={handleFilesSelected}
          />

          {/* Run Map Slide Builder Drawer */}
          {showMapPicker && (
            <div className="rounded-2xl bg-[#1C1C1E] border border-[#262626] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-white flex items-center gap-1.5">
                  <MapIcon size={14} strokeWidth={1.75} className="text-[#A1A1AA]" />
                  <span>Select Run Route Map</span>
                </span>
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => setShowMapPicker(false)}
                  className="text-[11px] font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>

              {loadingRuns ? (
                <div className="py-8 flex items-center justify-center gap-2 text-[12.5px] text-[#A1A1AA]">
                  <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-white" />
                  <span>Loading your recent runs...</span>
                </div>
              ) : availableRuns.length === 0 ? (
                <div className="py-6 text-center text-[12.5px] text-[#A1A1AA]">
                  No recorded runs yet. Complete a run first, or share photos from Camera / Gallery.
                </div>
              ) : (
                <>
                  {/* Horizontal Run Picker */}
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {availableRuns.map((run) => {
                      const isSel = selectedRun?.id === run.id;
                      return (
                        <button
                          key={run.id || run.date}
                          type="button"
                          onClick={() => setSelectedRun(run)}
                          className={cn(
                            'shrink-0 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer min-w-[128px]',
                            isSel
                              ? 'bg-white text-[#0A0A0A] border-white'
                              : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                          )}
                        >
                          <div className="text-[12px] font-bold tabular-nums">
                            {(run.distance || 0).toFixed(2)} km
                          </div>
                          <div
                            className={cn(
                              'text-[10.5px] truncate',
                              isSel ? 'text-[#52525B]' : 'text-[#71717A]'
                            )}
                          >
                            {new Date(run.date).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                            })}{' '}
                            · {run.mode === 'duo' ? 'Duo' : 'Solo'}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Route Canvas Preview */}
                  <div className="relative mx-auto w-full max-w-[230px] aspect-[4/5] rounded-2xl overflow-hidden bg-[#0A0A0A] border border-[#262626]">
                    <canvas ref={mapCanvasRef} className="w-full h-full object-cover" />
                    {isRenderingMap && (
                      <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                        <Loader2 size={20} strokeWidth={1.75} className="animate-spin text-white" />
                      </div>
                    )}
                  </div>

                  {/* Route Color */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11.5px] font-semibold text-[#A1A1AA]">
                      Satellite Route Color
                    </span>

                    <div className="flex items-center gap-1.5">
                      {ROUTE_COLOR_OPTIONS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setRouteColor(c.value)}
                          title={c.label}
                          className={cn(
                            'w-6 h-6 rounded-full border-2 transition-transform cursor-pointer',
                            routeColor === c.value
                              ? 'border-white scale-110'
                              : 'border-[#3F3F46]'
                          )}
                          style={{ backgroundColor: c.value }}
                        />
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddMapSlide}
                    disabled={isRenderingMap || isCapturingMap}
                    className="w-full h-10 rounded-xl bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] font-bold text-[12.5px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isCapturingMap ? (
                      <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
                    ) : (
                      <Plus size={15} strokeWidth={2} />
                    )}
                    <span>Add Map Slide to Post</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* Training Workout Card Picker Drawer */}
          {showTrainingPicker && (
            <div className="rounded-2xl bg-[#1C1C1E] border border-[#262626] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-white flex items-center gap-1.5">
                  <Dumbbell size={14} strokeWidth={1.75} className="text-[#2554C6]" />
                  <span>Select Training Record Card</span>
                </span>
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => setShowTrainingPicker(false)}
                  className="text-[11px] font-semibold text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  Close
                </button>
              </div>

              {loadingTrainings ? (
                <div className="py-8 flex items-center justify-center gap-2 text-[12.5px] text-[#A1A1AA]">
                  <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-white" />
                  <span>Loading your training records...</span>
                </div>
              ) : availableTrainings.length === 0 ? (
                <div className="py-6 text-center text-[12.5px] text-[#A1A1AA]">
                  No saved training workouts yet. Complete a workout in Train first, or share a photo.
                </div>
              ) : (
                <>
                  {/* Horizontal Training Picker */}
                  <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                    {availableTrainings.map((session) => {
                      const isSel = selectedTraining?.id === session.id;
                      const countText =
                        session.metricType === 'hold'
                          ? formatHoldSeconds(session.totalHoldSec)
                          : `${session.totalReps} reps`;
                      return (
                        <button
                          key={session.id || session.date}
                          type="button"
                          onClick={() => setSelectedTraining(session)}
                          className={cn(
                            'shrink-0 px-3 py-2 rounded-xl border text-left transition-colors cursor-pointer min-w-[144px] max-w-[180px]',
                            isSel
                              ? 'bg-[#2554C6] text-white border-[#2554C6]'
                              : 'bg-[#141414] text-white border-[#262626] hover:border-[#3F3F46]'
                          )}
                        >
                          <div className="text-[12px] font-bold truncate">
                            {session.exerciseName}
                          </div>
                          <div
                            className={cn(
                              'text-[10.5px] tabular-nums truncate mt-0.5',
                              isSel ? 'text-white/85' : 'text-[#A1A1AA]'
                            )}
                          >
                            {session.totalSets} sets · {countText} · {formatTrainingDuration(session.durationSec)}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Live Training Card Canvas Preview */}
                  <div className="relative mx-auto w-full max-w-[230px] aspect-[4/5] rounded-2xl overflow-hidden bg-[#0A0A0A] border border-[#262626]">
                    <canvas ref={trainingCanvasRef} className="w-full h-full object-cover" />
                  </div>

                  <button
                    type="button"
                    onClick={handleAddTrainingSlide}
                    disabled={isCapturingTraining || !selectedTraining}
                    className="w-full h-10 rounded-xl bg-[#2554C6] text-white hover:bg-[#1E46A8] font-bold text-[12.5px] flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isCapturingTraining ? (
                      <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
                    ) : (
                      <Plus size={15} strokeWidth={2} />
                    )}
                    <span>Add Workout Card to Post</span>
                  </button>
                </>
              )}
            </div>
          )}

          {/* Swipeable Slides Preview & Order Controls */}
          {slides.length > 0 ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#A1A1AA]">
                <span className="font-semibold flex items-center gap-1.5">
                  <Layers size={13} strokeWidth={1.75} className="text-white" />
                  <span>
                    Slide {activeSlideIndex + 1} of {slides.length} · Swipeable Deck
                  </span>
                </span>
                <span className="tabular-nums text-[#71717A]">{remainingSlots} left</span>
              </div>

              {/* Active Slide Preview */}
              {activeSlide && (
                <div className="relative w-full aspect-[4/5] max-h-[340px] rounded-2xl overflow-hidden bg-[#0A0A0A] border border-[#262626]">
                  <img
                    src={activeSlide.imageUrl}
                    alt={activeSlide.label || `Slide ${activeSlideIndex + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />

                  {/* Slide Type Indicator */}
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#0A0A0A]/90 border border-[#262626] text-[10.5px] font-bold text-white flex items-center gap-1.5">
                    {activeSlide.type === 'map' ? (
                      <MapIcon size={11} strokeWidth={1.75} className="text-[#A1A1AA]" />
                    ) : activeSlide.label?.includes('Workout Card') ? (
                      <Dumbbell size={11} strokeWidth={1.75} className="text-[#2554C6]" />
                    ) : (
                      <Camera size={11} strokeWidth={1.75} className="text-[#A1A1AA]" />
                    )}
                    <span>
                      {activeSlide.type === 'map'
                        ? 'Route Map'
                        : activeSlide.label?.includes('Workout Card')
                          ? 'Workout Card'
                          : 'Photo'}
                    </span>
                  </div>

                  {/* Delete current slide */}
                  <button
                    type="button"
                    onClick={() => handleRemoveSlide(activeSlideIndex)}
                    className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-[#0A0A0A]/90 hover:bg-white hover:text-[#0A0A0A] border border-[#262626] text-white flex items-center justify-center transition-colors cursor-pointer"
                    title="Remove slide"
                  >
                    <Trash2 size={14} strokeWidth={1.75} />
                  </button>

                  {/* Left / Right navigation */}
                  {slides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => setActiveSlideIndex((i) => Math.max(0, i - 1))}
                        disabled={activeSlideIndex === 0}
                        className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0A0A0A]/85 border border-[#262626] text-white flex items-center justify-center disabled:opacity-25 cursor-pointer"
                        aria-label="Previous slide"
                      >
                        <ChevronLeft size={16} strokeWidth={1.75} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSlideIndex((i) => Math.min(slides.length - 1, i + 1))}
                        disabled={activeSlideIndex === slides.length - 1}
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#0A0A0A]/85 border border-[#262626] text-white flex items-center justify-center disabled:opacity-25 cursor-pointer"
                        aria-label="Next slide"
                      >
                        <ChevronRight size={16} strokeWidth={1.75} />
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* Thumbnail Strip & Reorder Bar */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSlideIndex(idx)}
                      className={cn(
                        'relative w-12 h-14 rounded-lg overflow-hidden border-2 shrink-0 transition-all cursor-pointer',
                        idx === activeSlideIndex
                          ? 'border-white scale-105'
                          : 'border-[#262626] opacity-70'
                      )}
                    >
                      <img
                        src={s.imageUrl}
                        alt={`Thumbnail ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 right-0.5 text-[9px] font-bold bg-[#0A0A0A] text-white px-1 rounded">
                        {idx + 1}
                      </span>
                    </button>
                  ))}
                </div>

                {slides.length > 1 && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveSlide(activeSlideIndex, -1)}
                      disabled={activeSlideIndex === 0}
                      className="h-8 px-2 rounded-lg bg-[#1C1C1E] border border-[#262626] text-[11px] font-semibold text-[#A1A1AA] hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move slide left"
                    >
                      ← Move
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveSlide(activeSlideIndex, 1)}
                      disabled={activeSlideIndex === slides.length - 1}
                      className="h-8 px-2 rounded-lg bg-[#1C1C1E] border border-[#262626] text-[11px] font-semibold text-[#A1A1AA] hover:text-white disabled:opacity-30 cursor-pointer"
                      title="Move slide right"
                    >
                      Move →
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : (
            !showMapPicker && !showTrainingPicker && (
              <div className="rounded-2xl bg-[#1C1C1E] border border-dashed border-[#3F3F46] py-9 px-5 text-center space-y-2">
                <div className="flex items-center justify-center gap-3 mb-1 text-[#A1A1AA]">
                  <MapIcon size={18} strokeWidth={1.5} />
                  <Dumbbell size={18} strokeWidth={1.5} className="text-[#2554C6]" />
                  <Camera size={18} strokeWidth={1.5} />
                  <ImageIcon size={18} strokeWidth={1.5} />
                </div>
                <p className="text-[13.5px] font-bold text-white">
                  Share your Run Map, Workout Card & Photos
                </p>
                <p className="text-[12px] text-[#A1A1AA] leading-relaxed max-w-xs mx-auto">
                  Add up to {MAX_SLIDES} swipeable slides — attach a GPS Run Map, a Training Workout Card with sets & time, or photos from Camera & Gallery.
                </p>
              </div>
            )
          )}

          {/* Caption & Location */}
          <div className="space-y-2.5">
            <textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder="Write about your run, training sets, or the moment you captured..."
              className="w-full rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white px-3.5 py-3 text-[13.5px] text-white placeholder:text-[#71717A] focus:outline-none resize-none"
            />

            <div className="relative">
              <MapPin
                size={15}
                strokeWidth={1.75}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
              />
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                maxLength={120}
                placeholder="Add location (optional, e.g. Marina Beach, Central Park)"
                className="w-full h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white pl-9 pr-3.5 text-[12.5px] text-white placeholder:text-[#71717A] focus:outline-none"
              />
            </div>
          </div>

          {/* Privacy / Audience Control (Public vs Private to Crewmates) */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#71717A]">
              Who can see & interact with this post
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => {
                  if (accountIsPrivate) {
                    setErrorMsg('Your account is set to Private in Profile Settings — posts are visible only to Followers & Crew.');
                    return;
                  }
                  setVisibility('public');
                }}
                className={cn(
                  'p-3 rounded-xl text-left transition-colors cursor-pointer flex items-start gap-2.5 border',
                  accountIsPrivate
                    ? 'bg-[#141414]/60 border-[#262626] opacity-55'
                    : visibility === 'public'
                      ? 'bg-[#1C1C1E] border-white'
                      : 'bg-[#141414] border-[#262626] hover:border-[#3F3F46]'
                )}
              >
                <Globe
                  size={17}
                  strokeWidth={1.75}
                  className={cn(
                    'shrink-0 mt-0.5',
                    visibility === 'public' && !accountIsPrivate ? 'text-white' : 'text-[#71717A]'
                  )}
                />
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-white flex items-center gap-1.5">
                    <span>Public</span>
                    {visibility === 'public' && !accountIsPrivate && (
                      <Check size={13} strokeWidth={2} className="text-white" />
                    )}
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] leading-snug mt-0.5">
                    {accountIsPrivate ? 'Disabled on Private ID' : 'Every runner on AmazeTrack'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                data-haptic="selection"
                onClick={() => setVisibility('private')}
                className={cn(
                  'p-3 rounded-xl text-left transition-colors cursor-pointer flex items-start gap-2.5 border',
                  visibility === 'private'
                    ? 'bg-[#1C1C1E] border-white'
                    : 'bg-[#141414] border-[#262626] hover:border-[#3F3F46]'
                )}
              >
                <Lock
                  size={17}
                  strokeWidth={1.75}
                  className={cn(
                    'shrink-0 mt-0.5',
                    visibility === 'private' ? 'text-white' : 'text-[#71717A]'
                  )}
                />
                <div className="min-w-0">
                  <div className="text-[13px] font-bold text-white flex items-center gap-1.5">
                    <span>Followers & Crew</span>
                    {visibility === 'private' && (
                      <Check size={13} strokeWidth={2} className="text-white" />
                    )}
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] leading-snug mt-0.5">
                    Private · {crewmateCount} {crewmateCount === 1 ? 'person' : 'people'}
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Live Camera Viewfinder Overlay */}
      {isCameraOpen && (
        <div
          className="fixed inset-0 z-[95] bg-[#0A0A0A] flex flex-col justify-between"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between px-4 pt-[max(1rem,var(--safe-top))] pb-3 z-10">
            <button
              type="button"
              onClick={() => setIsCameraOpen(false)}
              className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center cursor-pointer"
              aria-label="Close camera"
            >
              <X size={20} strokeWidth={1.75} />
            </button>
            <span className="text-[13px] font-bold text-white">Capture Run Moment</span>
            <button
              type="button"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
              className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center cursor-pointer"
              title="Switch camera"
              aria-label="Switch camera"
            >
              <RefreshCw size={18} strokeWidth={1.75} />
            </button>
          </div>

          <div
            className="relative flex-1 mx-4 my-2 rounded-2xl overflow-hidden bg-[#141414] border border-[#262626] flex items-center justify-center"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width;
              const ny = (e.clientY - rect.top) / rect.height;
              setFocusPoint({ x: nx * 100, y: ny * 100, key: Date.now() });
              triggerTapToFocus(streamRef.current, nx, ny);
            }}
          >
            {cameraError ? (
              <div className="p-6 text-center space-y-3 max-w-xs">
                <Camera size={32} strokeWidth={1.5} className="mx-auto text-[#71717A]" />
                <p className="text-[13px] text-[#A1A1AA] leading-relaxed">{cameraError}</p>
                <div className="flex flex-col gap-2 pt-2">
                  <label
                    htmlFor={nativeCameraInputId}
                    className="h-10 px-4 rounded-xl bg-white text-[#0A0A0A] font-bold text-[12.5px] cursor-pointer flex items-center justify-center"
                  >
                    Open Device Camera
                  </label>
                  <label
                    htmlFor={galleryInputId}
                    className="h-10 px-4 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white font-bold text-[12.5px] cursor-pointer flex items-center justify-center"
                  >
                    Choose from Gallery
                  </label>
                </div>
              </div>
            ) : (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={cn(
                    'w-full h-full object-cover',
                    facingMode === 'user' && 'scale-x-[-1]'
                  )}
                />
                {isCameraStarting && (
                  <div className="absolute inset-0 bg-black/75 flex items-center justify-center">
                    <Loader2 size={24} strokeWidth={1.75} className="animate-spin text-white" />
                  </div>
                )}
                {focusPoint && (
                  <div
                    key={focusPoint.key}
                    className="absolute w-12 h-12 rounded-xl border-2 border-white pointer-events-none -translate-x-1/2 -translate-y-1/2 animate-ping"
                    style={{ left: `${focusPoint.x}%`, top: `${focusPoint.y}%` }}
                  />
                )}
              </>
            )}
          </div>

          {/* Shutter Controls */}
          <div className="px-6 pt-3 pb-[max(1.75rem,var(--safe-bottom))] flex items-center justify-between">
            <label
              htmlFor={galleryInputId}
              className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center cursor-pointer"
              title="Gallery"
            >
              <ImageIcon size={20} strokeWidth={1.75} />
            </label>

            <button
              type="button"
              disabled={isCameraStarting || isCapturingPhoto || Boolean(cameraError)}
              onClick={handleCaptureCameraPhoto}
              className="w-18 h-18 rounded-full border-4 border-white p-1.5 active:scale-90 transition-transform disabled:opacity-35 cursor-pointer"
              aria-label="Take photo"
            >
              <div className="w-full h-full rounded-full bg-white" />
            </button>

            <label
              htmlFor={nativeCameraInputId}
              className="w-11 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center cursor-pointer"
              title="Device Camera"
            >
              <Camera size={20} strokeWidth={1.75} />
            </label>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
}
