import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Map as MapIcon,
  Image as ImageIcon,
  Share2,
  Download,
  Camera,
  Upload,
  Check,
  Users,
  Layers,
  Loader2,
} from 'lucide-react';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { processImageFileHighClarity } from '@/src/utils/cameraCapture';
import {
  renderRunShareCard,
  exportCanvasToBlob,
  exportCanvasToFirestoreDataUrl,
  type RunShareData,
  type CardBackgroundMode,
  type CardMapStyle,
  type CardLayoutStyle,
  type CardAspectRatio,
} from '@/src/utils/routeCardCanvas';
import { formatPaceSafe } from '@/src/utils/runTelemetry';
import { cn } from '@/src/lib/utils';

interface JoinedCommunityOption {
  id: string;
  name: string;
}

interface RunShareCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Pre-selected run (e.g. from Run Summary or Run Detail Modal). If omitted, lets user pick from recent runs. */
  run?: RunShareData | null;
  /** Optional pre-selected community ID when launched from a Crew chat. */
  defaultCommunityId?: string;
  /** Optional callback after successfully posting to a Crew. */
  onPosted?: (target: 'community', communityName?: string) => void;
}

const ROUTE_COLORS = [
  { id: 'electric-purple', label: 'Electric Purple', value: '#B026FF' },
  { id: 'white', label: 'Pure White', value: '#FFFFFF' },
  { id: 'silver', label: 'Silver', value: '#D4D4D8' },
  { id: 'slate', label: 'Ash Grey', value: '#A1A1AA' },
];

export function RunShareCardModal({
  isOpen,
  onClose,
  run: initialRun,
  defaultCommunityId,
  onPosted,
}: RunShareCardModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Available runs when opened without a pre-selected run
  const [recentRuns, setRecentRuns] = useState<RunShareData[]>([]);
  const [loadingRuns, setLoadingRuns] = useState(false);
  const [activeRun, setActiveRun] = useState<RunShareData | null>(initialRun || null);

  // Composer visual controls
  const [backgroundMode, setBackgroundMode] = useState<CardBackgroundMode>('map');
  const mapStyle: CardMapStyle = 'satellite';
  const [layout, setLayout] = useState<CardLayoutStyle>('classic');
  const [aspectRatio, setAspectRatio] = useState<CardAspectRatio>('4:5');
  const [routeColor, setRouteColor] = useState<string>('#B026FF');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);

  // Post targets (Communities)
  const [communities, setCommunities] = useState<JoinedCommunityOption[]>([]);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string>(defaultCommunityId || '');
  const [isPostingCommunity, setIsPostingCommunity] = useState(false);
  const [isSharingImage, setIsSharingImage] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Sync incoming run prop
  useEffect(() => {
    if (!isOpen) return;
    if (initialRun) {
      setActiveRun(initialRun);
      const isDuo = initialRun.mode === 'duo' && initialRun.partnerName;
      setCustomTitle(
        initialRun.title ||
          (isDuo ? `Duo Run with ${initialRun.partnerName}` : 'Morning Run')
      );
    } else {
      setActiveRun(null);
    }
    setStatusBanner(null);
  }, [isOpen, initialRun]);

  // Fetch recent runs if modal opened without a pre-selected run
  useEffect(() => {
    if (!isOpen || initialRun || !auth.currentUser) return;
    let cancelled = false;
    const loadRuns = async () => {
      setLoadingRuns(true);
      try {
        const q = query(
          collection(db, 'users', auth.currentUser!.uid, 'runs'),
          orderBy('date', 'desc'),
          limit(12)
        );
        const snap = await getDocs(q);
        if (cancelled) return;
        const list: RunShareData[] = snap.docs.map((d) => {
          const data = d.data() as any;
          return {
            id: d.id,
            title:
              data.mode === 'duo' && data.duoPartnerName
                ? `Duo Run with ${data.duoPartnerName}`
                : `${(data.type || 'Solo').charAt(0).toUpperCase() + (data.type || 'solo').slice(1)} Run`,
            distance: typeof data.distance === 'number' ? data.distance : 0,
            duration: typeof data.duration === 'number' ? data.duration : 0,
            pace: typeof data.pace === 'number' ? data.pace : undefined,
            steps: typeof data.steps === 'number' ? data.steps : undefined,
            calories: typeof data.calories === 'number' ? data.calories : undefined,
            mode: data.mode || data.type || 'solo',
            partnerName: data.duoPartnerName || data.partnerName || null,
            partnerDistance: typeof data.partnerDistance === 'number' ? data.partnerDistance : null,
            date: typeof data.date === 'number' ? data.date : Date.now(),
            route: Array.isArray(data.route) ? data.route : [],
            partnerRoute: Array.isArray(data.partnerRoute) ? data.partnerRoute : null,
            athleteName: auth.currentUser?.displayName || undefined,
          };
        });
        setRecentRuns(list);
        if (list.length > 0) {
          setActiveRun(list[0]);
          setCustomTitle(list[0].title || 'Solo Run');
        }
      } catch (err) {
        console.warn('Could not load recent runs for map poster:', err);
      } finally {
        if (!cancelled) setLoadingRuns(false);
      }
    };
    loadRuns();
    return () => {
      cancelled = true;
    };
  }, [isOpen, initialRun]);

  // Load communities user can post to
  useEffect(() => {
    if (!isOpen || !auth.currentUser) return;
    let cancelled = false;
    const loadCommunities = async () => {
      try {
        const snap = await getDocs(query(collection(db, 'communities'), limit(25)));
        if (cancelled) return;
        const list: JoinedCommunityOption[] = snap.docs.map((d) => ({
          id: d.id,
          name: (d.data() as any).name || 'Running Crew',
        }));
        setCommunities(list);
        if (defaultCommunityId && list.some((c) => c.id === defaultCommunityId)) {
          setSelectedCommunityId(defaultCommunityId);
        } else if (list.length > 0 && !selectedCommunityId) {
          setSelectedCommunityId(list[0].id);
        }
      } catch {
        // non-fatal
      }
    };
    loadCommunities();
    return () => {
      cancelled = true;
    };
  }, [isOpen, defaultCommunityId]);

  // Re-render high-resolution Strava route image on canvas whenever options change
  useEffect(() => {
    if (!isOpen || !activeRun || !canvasRef.current) return;
    let cancelled = false;

    const draw = async () => {
      setIsRendering(true);
      try {
        await renderRunShareCard(
          canvasRef.current!,
          {
            ...activeRun,
            athleteName: activeRun.athleteName || auth.currentUser?.displayName || undefined,
          },
          {
            backgroundMode,
            mapStyle,
            layout,
            aspectRatio,
            routeColor,
            customTitle,
            photoDataUrl,
            showPartnerRoute: true,
          }
        );
      } catch (err) {
        console.error('Error rendering run share card:', err);
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    };

    const debounce = window.setTimeout(draw, 90);
    return () => {
      cancelled = true;
      window.clearTimeout(debounce);
    };
  }, [
    isOpen,
    activeRun,
    backgroundMode,
    mapStyle,
    layout,
    aspectRatio,
    routeColor,
    customTitle,
    photoDataUrl,
  ]);

  const handlePhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const processed = await processImageFileHighClarity(file, {
        maxDimension: 1600,
        initialQuality: 0.92,
        maxDataUrlLength: 950_000,
      });
      setPhotoDataUrl(processed);
      setBackgroundMode('photo');
      setStatusBanner(null);
    } catch {
      setStatusBanner({ type: 'error', text: 'Could not load that image. Please try another photo.' });
    }
  };

  const handleShareOrDownload = async () => {
    if (!canvasRef.current || !activeRun) return;
    setIsSharingImage(true);
    setStatusBanner(null);
    try {
      const blob = await exportCanvasToBlob(canvasRef.current);
      if (!blob) throw new Error('Unable to export image');

      const distLabel = (activeRun.distance || 0).toFixed(2).replace('.', '_');
      const fileName = `amazetrack-run-${distLabel}km.png`;
      const file = new File([blob], fileName, { type: 'image/png' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: customTitle.trim() || 'My Run on AmazeTrack',
          text: `${(activeRun.distance || 0).toFixed(2)} km run tracked on AmazeTrack`,
          files: [file],
        });
        setStatusBanner({ type: 'success', text: 'Shared your run map image!' });
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        setStatusBanner({ type: 'success', text: 'Run map image saved to your device.' });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setStatusBanner({ type: 'error', text: 'Could not export image. Please try again.' });
      }
    } finally {
      setIsSharingImage(false);
    }
  };

  const handlePostToCommunity = async () => {
    if (!canvasRef.current || !activeRun || !auth.currentUser || !selectedCommunityId) return;
    setIsPostingCommunity(true);
    setStatusBanner(null);
    try {
      const imageDataUrl = exportCanvasToFirestoreDataUrl(canvasRef.current, 540_000);
      const dist = Number((activeRun.distance || 0).toFixed(2));
      const dur = Math.round(activeRun.duration || 0);
      const paceVal =
        activeRun.pace && activeRun.pace > 0
          ? activeRun.pace
          : dist > 0.005 && dur > 0
          ? dur / 60 / dist
          : 0;
      const postTitle = customTitle.trim() || `${dist.toFixed(2)} km Run`;
      const targetCommunity = communities.find((c) => c.id === selectedCommunityId);

      await addDoc(collection(db, 'communities', selectedCommunityId, 'messages'), {
        senderId: auth.currentUser.uid,
        senderName: auth.currentUser.displayName || 'Runner',
        type: 'run_post',
        text: `${postTitle} · ${dist.toFixed(2)} km at ${formatPaceSafe(paceVal, "'", "--'--\"")}/km`,
        imageUrl: imageDataUrl,
        runMeta: {
          distance: dist,
          duration: dur,
          pace: paceVal,
          mode: activeRun.mode || 'solo',
          title: postTitle,
          partnerName: activeRun.partnerName || null,
        },
        createdAt: Date.now(),
      });

      setStatusBanner({
        type: 'success',
        text: `Posted to ${targetCommunity?.name || 'your Crew'}!`,
      });
      onPosted?.('community', targetCommunity?.name);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `communities/${selectedCommunityId}/messages`);
      setStatusBanner({ type: 'error', text: 'Failed to post to Crew. Please try again.' });
    } finally {
      setIsPostingCommunity(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-[#0A0A0A] text-white overflow-hidden"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      {/* Hidden File Inputs for Gallery & Native Camera */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePhotoSelected}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handlePhotoSelected}
      />

      {/* Compact Top Bar */}
      <header className="h-14 px-4 flex items-center justify-between border-b border-[#262626] bg-[#141414] shrink-0">
        <div className="min-w-0">
          <h2 className="text-[16px] font-bold tracking-tight text-white truncate">
            Post Run Map Image
          </h2>
          <p className="text-[11px] text-[#A1A1AA] truncate">
            Overlay your covered distance & route on a map or photo
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          data-haptic="light"
          aria-label="Close composer"
          className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
        >
          <X size={18} strokeWidth={1.75} />
        </button>
      </header>

      {/* Scrollable Main Studio Area */}
      <div className="flex-1 min-h-0 overflow-y-auto scroll-touch px-4 py-3.5">
        <div className="max-w-md mx-auto space-y-4">
          {/* Status Feedback Banner */}
          {statusBanner && (
            <div
              className={cn(
                'px-3.5 py-2.5 rounded-xl bg-[#141414] border text-[12.5px] font-semibold flex items-center justify-between gap-2',
                statusBanner.type === 'success'
                  ? 'border-white text-white'
                  : 'border-[#3F3F46] text-[#D4D4D8]'
              )}
            >
              <div className="flex items-center gap-2 min-w-0">
                {statusBanner.type === 'success' ? (
                  <Check size={15} strokeWidth={1.75} className="text-white shrink-0" />
                ) : (
                  <X size={15} strokeWidth={1.75} className="text-[#A1A1AA] shrink-0" />
                )}
                <span className="truncate">{statusBanner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="p-1 text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                <X size={13} strokeWidth={1.75} />
              </button>
            </div>
          )}

          {/* Run Selector (when opened without a specific run) */}
          {!initialRun && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11.5px] text-[#A1A1AA] font-semibold">
                <span>Select Recorded Run</span>
                <span className="tabular-nums">{recentRuns.length} saved</span>
              </div>
              {loadingRuns ? (
                <div className="h-12 rounded-xl bg-[#141414] border border-[#262626] flex items-center justify-center text-[12px] text-[#A1A1AA] gap-2">
                  <Loader2 size={14} strokeWidth={1.75} className="animate-spin text-white" />
                  <span>Loading your runs...</span>
                </div>
              ) : recentRuns.length === 0 ? (
                <div className="p-4 rounded-xl bg-[#141414] border border-[#262626] text-center space-y-1">
                  <p className="text-[13px] font-bold text-white">No recorded runs yet</p>
                  <p className="text-[11.5px] text-[#71717A]">
                    Complete a Solo or Duo run first to generate a route map image.
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                  {recentRuns.map((r) => {
                    const isSelected = activeRun?.id === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          setActiveRun(r);
                          setCustomTitle(r.title || 'Solo Run');
                        }}
                        className={cn(
                          'px-3 py-2 rounded-xl border text-left transition-colors shrink-0 cursor-pointer',
                          isSelected
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-white'
                        )}
                      >
                        <div className="text-[12.5px] font-bold tabular-nums">
                          {r.distance.toFixed(2)} km
                        </div>
                        <div className="text-[10px] opacity-75 whitespace-nowrap">
                          {new Date(r.date || Date.now()).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Live Rendered Route Image Canvas Preview */}
          {activeRun && (
            <>
              <div className="relative w-full flex items-center justify-center">
                <div
                  className={cn(
                    'relative w-full overflow-hidden rounded-2xl border border-[#262626] bg-[#141414]',
                    aspectRatio === '9:16' ? 'max-w-[235px] aspect-[9/16]' : 'max-w-[300px] aspect-[4/5]'
                  )}
                >
                  <canvas
                    ref={canvasRef}
                    className="w-full h-full object-contain block"
                  />
                  {isRendering && (
                    <div className="absolute inset-0 bg-black/60 flex items-center justify-center">
                      <div className="px-3 py-1.5 rounded-full bg-[#141414] border border-[#262626] text-[11.5px] font-semibold flex items-center gap-2 text-white">
                        <Loader2 size={13} strokeWidth={1.75} className="animate-spin text-white" />
                        <span>Rendering map...</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Background Source Switcher: Map | Photo | Poster */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#141414] border border-[#262626]">
                  <button
                    type="button"
                    onClick={() => setBackgroundMode('map')}
                    data-haptic="selection"
                    className={cn(
                      'h-10 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                      backgroundMode === 'map'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    )}
                  >
                    <MapIcon size={14} strokeWidth={1.75} />
                    <span>Live Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBackgroundMode('photo');
                      if (!photoDataUrl) {
                        galleryInputRef.current?.click();
                      }
                    }}
                    data-haptic="selection"
                    className={cn(
                      'h-10 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                      backgroundMode === 'photo'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    )}
                  >
                    <ImageIcon size={14} strokeWidth={1.75} />
                    <span>Photo + Map</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBackgroundMode('poster')}
                    data-haptic="selection"
                    className={cn(
                      'h-10 rounded-lg text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap',
                      backgroundMode === 'poster'
                        ? 'bg-white text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-white'
                    )}
                  >
                    <Layers size={14} strokeWidth={1.75} />
                    <span>Dark Card</span>
                  </button>
                </div>

                {/* Contextual Controls for Photo Picker */}
                {backgroundMode === 'photo' && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      data-haptic="light"
                      className="h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Upload size={14} strokeWidth={1.75} className="text-[#A1A1AA]" />
                      <span>{photoDataUrl ? 'Change Photo' : 'Choose Photo'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      data-haptic="light"
                      className="h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Camera size={14} strokeWidth={1.75} className="text-[#A1A1AA]" />
                      <span>Take Photo</span>
                    </button>
                  </div>
                )}

                {/* Layout + Aspect Ratio Row */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#141414] border border-[#262626]">
                    {(
                      [
                        { id: 'classic', label: 'Classic' },
                        { id: 'story', label: 'Story' },
                        { id: 'compact', label: 'Compact' },
                      ] as Array<{ id: CardLayoutStyle; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLayout(opt.id)}
                        data-haptic="selection"
                        className={cn(
                          'h-8 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                          layout === opt.id
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#141414] border border-[#262626]">
                    {(['4:5', '9:16'] as CardAspectRatio[]).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => setAspectRatio(ratio)}
                        data-haptic="selection"
                        className={cn(
                          'h-8 px-2.5 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer whitespace-nowrap',
                          aspectRatio === ratio
                            ? 'bg-white text-[#0A0A0A]'
                            : 'text-[#A1A1AA] hover:text-white'
                        )}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Route Line Color + Editable Title */}
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 shrink-0">
                    {ROUTE_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setRouteColor(c.value)}
                        data-haptic="selection"
                        title={c.label}
                        aria-label={c.label}
                        className={cn(
                          'w-7 h-7 rounded-full border-2 transition-transform cursor-pointer',
                          routeColor === c.value
                            ? 'border-white ring-2 ring-white/30 scale-110'
                            : 'border-[#3F3F46] opacity-80 hover:opacity-100'
                        )}
                        style={{ backgroundColor: c.value }}
                      />
                    ))}
                  </div>
                  <input
                    type="text"
                    value={customTitle}
                    maxLength={40}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder="Run title (e.g. Morning 5K)"
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[13px] text-white placeholder:text-[#71717A] focus:outline-none focus:border-white"
                  />
                </div>

                {/* Crew / Community Picker (for posting directly to a Crew feed) */}
                {communities.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11.5px] text-[#A1A1AA] font-semibold">
                      <span className="flex items-center gap-1.5">
                        <Users size={12} strokeWidth={1.75} className="text-white" />
                        Post to Crew Feed
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                      {communities.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setSelectedCommunityId(c.id)}
                          data-haptic="selection"
                          className={cn(
                            'h-8 px-3 rounded-full text-[11.5px] font-semibold border transition-colors shrink-0 cursor-pointer whitespace-nowrap',
                            selectedCommunityId === c.id
                              ? 'bg-white text-[#0A0A0A] border-white'
                              : 'bg-[#141414] border-[#262626] text-[#A1A1AA] hover:text-white'
                          )}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Thumb-Zone Sticky Action Bar */}
      <div
        className="shrink-0 px-4 pt-3 border-t border-[#262626] bg-[#141414]"
        style={{ paddingBottom: 'calc(0.85rem + var(--safe-bottom))' }}
      >
        <div className="max-w-md mx-auto grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={!activeRun || !selectedCommunityId || isPostingCommunity || isRendering}
            onClick={handlePostToCommunity}
            data-haptic="medium"
            className="h-11 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white font-semibold text-[12.5px] flex items-center justify-center gap-1.5 active:scale-[0.98] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isPostingCommunity ? (
              <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
            ) : (
              <Users size={15} strokeWidth={1.75} className="text-[#A1A1AA]" />
            )}
            <span>Post to Crew</span>
          </button>

          <button
            type="button"
            disabled={!activeRun || isSharingImage || isRendering}
            onClick={handleShareOrDownload}
            data-haptic="medium"
            className="h-11 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSharingImage ? (
              <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
            ) : typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
              <Share2 size={15} strokeWidth={1.75} />
            ) : (
              <Download size={15} strokeWidth={1.75} />
            )}
            <span>Share / Save</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
