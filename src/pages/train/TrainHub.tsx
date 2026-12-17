import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/src/firebase/config';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { AppToast } from '@/src/components/ui/AppToast';
import { TrainingRecordCard } from '@/src/components/train/TrainingRecordCard';
import { TrainingDetailModal } from '@/src/components/train/TrainingDetailModal';
import { CreatePostModal } from '@/src/components/feed/CreatePostModal';
import {
  TRAINING_CATEGORIES,
  TRAINING_CATEGORY_LABELS,
  TRAINING_EXERCISES,
} from '@/src/data/trainingExercises';
import {
  computeTrainingSummary,
  deleteTrainingSession,
  formatHoldSeconds,
  formatTrainingDuration,
  subscribeToUserTrainings,
} from '@/src/services/trainingService';
import type { TrainingCategory, TrainingExercise, TrainingSessionRecord } from '@/src/types/training';
import { detectUserCountry } from '@/src/utils/countryUtils';
import {
  Camera,
  ChevronRight,
  Dumbbell,
  Layers,
  Plus,
  RotateCw,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { cn } from '@/src/lib/utils';

type CategoryFilter = 'all' | 'cv' | TrainingCategory;

export function TrainHub() {
  const navigate = useNavigate();
  const [uid, setUid] = useState<string>(() => auth.currentUser?.uid || '');
  const [sessions, setSessions] = useState<TrainingSessionRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');
  const [showAllExercises, setShowAllExercises] = useState(false);

  const [selectedSession, setSelectedSession] = useState<TrainingSessionRecord | null>(null);
  const [sessionPendingDelete, setSessionPendingDelete] = useState<TrainingSessionRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [postInitialTraining, setPostInitialTraining] = useState<TrainingSessionRecord | null>(null);
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);

  const displayName =
    localStorage.getItem('rt_user_display_name') || auth.currentUser?.displayName || 'Athlete';
  const photoUrl =
    localStorage.getItem('rt_user_photo_url') || auth.currentUser?.photoURL || '';
  const country = localStorage.getItem('rt_user_country') || detectUserCountry();

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  useEffect(() => {
    let unsubTrainings: (() => void) | null = null;
    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setUid('');
        setSessions([]);
        setLoadingLogs(false);
        if (unsubTrainings) {
          unsubTrainings();
          unsubTrainings = null;
        }
        return;
      }
      setUid(user.uid);
      if (unsubTrainings) unsubTrainings();
      unsubTrainings = subscribeToUserTrainings(user.uid, (list) => {
        setSessions(list);
        setLoadingLogs(false);
      });
    });

    return () => {
      unsubAuth();
      if (unsubTrainings) unsubTrainings();
    };
  }, []);

  const summary = useMemo(() => computeTrainingSummary(sessions), [sessions]);

  const filteredExercises = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TRAINING_EXERCISES.filter((ex) => {
      if (activeCategory === 'cv' && ex.trackingMode !== 'cv') return false;
      if (
        activeCategory !== 'all' &&
        activeCategory !== 'cv' &&
        ex.category !== activeCategory
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${ex.name} ${ex.shortName} ${ex.muscleGroup} ${TRAINING_CATEGORY_LABELS[ex.category]} ${ex.keywords.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [searchQuery, activeCategory]);

  const isSearching = searchQuery.trim().length > 0;
  const isMinimized = !showAllExercises && !isSearching && activeCategory === 'all';
  const PREVIEW_EXERCISE_LIMIT = 4;
  const displayedExercises = isMinimized
    ? filteredExercises.slice(0, PREVIEW_EXERCISE_LIMIT)
    : filteredExercises;

  const launchExercise = (ex: TrainingExercise) => {
    navigate(`/train/session/${encodeURIComponent(ex.id)}`);
  };

  const launchCustomExercise = (customName: string) => {
    const trimmed = customName.trim();
    if (!trimmed) return;
    navigate(`/train/session/custom?name=${encodeURIComponent(trimmed)}`);
  };

  const handleConfirmDelete = async () => {
    if (!sessionPendingDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteTrainingSession(sessionPendingDelete.id);
      if (selectedSession?.id === sessionPendingDelete.id) {
        setSelectedSession(null);
      }
      showToast('Training record deleted');
    } catch {
      showToast('Could not delete training record');
    } finally {
      setIsDeleting(false);
      setSessionPendingDelete(null);
    }
  };

  const summaryMetrics = [
    { label: 'Sessions', value: String(summary.totalSessions) },
    { label: 'Sets', value: String(summary.totalSets) },
    { label: 'Reps', value: summary.totalReps.toLocaleString() },
    { label: 'Time', value: formatTrainingDuration(summary.totalDurationSec) },
  ];

  return (
    <div className="flex flex-col min-h-full bg-[#0A0A0A] text-white">
      <TopAppBar
        title="Train"
        showBack
        rightElement={
          <button
            type="button"
            onClick={() => navigate('/runs')}
            className="h-9 px-3 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[12px] font-medium text-[#D4D4D8] hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
          >
            <span>Activity</span>
            <ChevronRight size={14} strokeWidth={1.75} />
          </button>
        }
      />

      <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 pt-4 pb-8 space-y-7">
        {/* Minimal Symmetrical Training Record Card */}
        <section
          aria-label="Training record summary"
          className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden"
        >
          <div className="px-5 py-4 flex items-center justify-between gap-3 border-b border-[#222224]">
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                <Dumbbell size={17} strokeWidth={1.85} />
              </span>
              <h1 className="font-display text-[16px] font-semibold text-white tracking-tight truncate">
                Training Record
              </h1>
            </div>

            <span className="text-[12px] text-[#A1A1AA] tabular-nums shrink-0">
              Today ·{' '}
              <strong className="font-semibold text-white">
                {summary.todaySets} {summary.todaySets === 1 ? 'set' : 'sets'}
              </strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4">
            {summaryMetrics.map((metric, idx) => (
              <div
                key={metric.label}
                className={cn(
                  'py-4 px-4 flex flex-col items-center justify-center text-center',
                  idx < 2 && 'border-b border-[#222224] sm:border-b-0',
                  idx % 2 === 0 && 'border-r border-[#222224]',
                  idx > 0 && 'sm:border-l sm:border-[#222224]',
                  idx === 1 && 'sm:border-r-0'
                )}
              >
                <span className="font-dotted text-[22px] font-bold text-white leading-none tabular-nums">
                  {metric.value}
                </span>
                <span className="text-[11px] text-[#71717A] mt-1.5">{metric.label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Minimal Exercise Selector */}
        <section aria-label="Exercise library" className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-[15px] font-semibold text-white tracking-tight">
              Exercises
            </h2>
            <span className="text-[12px] text-[#71717A] tabular-nums">
              {isMinimized
                ? `${displayedExercises.length} of ${filteredExercises.length}`
                : filteredExercises.length}
            </span>
          </div>

          {/* Clean Search Input */}
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.8}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#0F766E] pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search exercises..."
              aria-label="Search exercises"
              className="w-full h-11 pl-10 pr-10 rounded-xl bg-[#141414] border border-[#262626] focus:border-white/50 text-[13.5px] text-white placeholder:text-[#71717A] outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Minimized Filter Strip with Show all toggle */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {!showAllExercises && activeCategory === 'all' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setShowAllExercises(false);
                  }}
                  className="h-9 px-3.5 rounded-xl text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border bg-white text-[#0A0A0A] border-white"
                >
                  <span>Featured</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('cv');
                    setShowAllExercises(true);
                  }}
                  className="h-9 px-3.5 rounded-xl text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border bg-[#141414] text-[#A1A1AA] border-[#262626] hover:border-[#3F3F46] hover:text-white"
                >
                  <Camera size={13} strokeWidth={1.9} className="text-[#0F766E]" />
                  <span>AI Camera</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setShowAllExercises(true);
                  }}
                  className="h-9 px-3.5 rounded-xl text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border bg-[#141414] text-white border-[#3F3F46] hover:border-white"
                >
                  <span>Show all ({TRAINING_EXERCISES.length})</span>
                </button>
              </>
            ) : (
              <>
                {TRAINING_CATEGORIES.map((cat) => {
                  const isActive = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setActiveCategory(cat.id);
                        setShowAllExercises(true);
                      }}
                      className={cn(
                        'h-9 px-3.5 rounded-xl text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border',
                        isActive
                          ? 'bg-white text-[#0A0A0A] border-white font-semibold'
                          : 'bg-[#141414] text-[#A1A1AA] border-[#262626] hover:border-[#3F3F46] hover:text-white'
                      )}
                    >
                      {cat.id === 'cv' && (
                        <Camera
                          size={13}
                          strokeWidth={1.9}
                          className={isActive ? 'text-[#0A0A0A]' : 'text-[#0F766E]'}
                        />
                      )}
                      <span>{cat.id === 'all' ? `All (${TRAINING_EXERCISES.length})` : cat.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setShowAllExercises(false);
                  }}
                  className="h-9 px-3.5 rounded-xl text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border bg-[#141414] text-[#A1A1AA] border-[#262626] hover:border-[#3F3F46] hover:text-white"
                >
                  <span>Minimize</span>
                </button>
              </>
            )}
          </div>

          {/* Custom Exercise Quick Launch */}
          {searchQuery.trim().length >= 2 && (
            <button
              type="button"
              onClick={() => launchCustomExercise(searchQuery)}
              className="w-full h-[68px] px-4 rounded-2xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-between gap-3 text-left transition-all active:scale-[0.99] cursor-pointer group"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                  <Plus size={18} strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-white truncate leading-snug">
                    {searchQuery.trim()}
                  </p>
                  <p className="text-[11.5px] text-[#A1A1AA] truncate mt-0.5">
                    Custom · Start Timer
                  </p>
                </div>
              </div>
              <ChevronRight
                size={16}
                strokeWidth={1.75}
                className="text-[#52525B] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
              />
            </button>
          )}

          {/* Symmetrical 2-Column Exercise Grid */}
          {displayedExercises.length > 0 ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {displayedExercises.map((ex) => {
                  const isCV = ex.trackingMode === 'cv';
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      data-haptic="selection"
                      onClick={() => launchExercise(ex)}
                      className="w-full h-[68px] px-4 rounded-2xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-left flex items-center justify-between gap-3 active:scale-[0.99] transition-all cursor-pointer group"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                          {isCV ? (
                            <Camera size={17} strokeWidth={1.85} />
                          ) : (
                            <Timer size={17} strokeWidth={1.85} />
                          )}
                        </span>

                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-white truncate leading-snug">
                            {ex.name}
                          </p>
                          <p className="text-[11.5px] text-[#71717A] truncate mt-0.5">
                            <span>{isCV ? 'AI Camera' : 'Timer'}</span>
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            <span>{ex.muscleGroup}</span>
                          </p>
                        </div>
                      </div>

                      <ChevronRight
                        size={16}
                        strokeWidth={1.75}
                        className="text-[#52525B] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
                      />
                    </button>
                  );
                })}
              </div>

              {isMinimized && filteredExercises.length > PREVIEW_EXERCISE_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllExercises(true)}
                  className="w-full h-10 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[12.5px] font-medium text-[#D4D4D8] hover:text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>Show all {filteredExercises.length} exercises</span>
                  <ChevronRight size={14} strokeWidth={1.75} />
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#141414] border border-[#262626] py-8 px-5 text-center flex flex-col items-center">
              <span className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center mb-3">
                <Dumbbell size={18} strokeWidth={1.8} />
              </span>
              <p className="text-[14px] font-semibold text-white">No preset match</p>
              <p className="text-[12px] text-[#71717A] mt-1 max-w-xs">
                Tap above to train &ldquo;{searchQuery.trim()}&rdquo; with Start Timer.
              </p>
            </div>
          )}
        </section>

        {/* Recent Training Logs */}
        <section aria-label="Recent training logs" className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[15px] font-semibold text-white tracking-tight">
              Recent Training
            </h2>
            {sessions.length > 0 && (
              <button
                type="button"
                onClick={() => navigate('/runs')}
                className="text-[12px] font-medium text-[#A1A1AA] hover:text-white flex items-center gap-1 cursor-pointer transition-colors"
              >
                <span>All activity</span>
                <ChevronRight size={14} />
              </button>
            )}
          </div>

          {loadingLogs ? (
            <div className="py-6 text-center text-[12px] text-[#71717A]">
              Loading records...
            </div>
          ) : sessions.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sessions.slice(0, 6).map((session) => (
                <TrainingRecordCard
                  key={session.id}
                  session={session}
                  onSelect={(s) => setSelectedSession(s)}
                  onPost={(e, s) => {
                    e.stopPropagation();
                    setPostInitialTraining(s);
                    setIsCreatePostOpen(true);
                  }}
                  onDelete={(e, s) => {
                    e.stopPropagation();
                    setSessionPendingDelete(s);
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-[#141414] border border-[#262626] py-8 px-5 text-center flex flex-col items-center">
              <span className="w-10 h-10 rounded-xl bg-[#0F766E] text-white flex items-center justify-center mb-3">
                <Layers size={18} strokeWidth={1.8} />
              </span>
              <p className="text-[14px] font-semibold text-white">No workouts saved yet</p>
              <p className="text-[12px] text-[#71717A] mt-1 max-w-xs">
                Select any exercise above to start counting sets.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Training Detail Modal */}
      {selectedSession && (
        <TrainingDetailModal
          session={selectedSession}
          onClose={() => setSelectedSession(null)}
          onPost={(s) => {
            setSelectedSession(null);
            setPostInitialTraining(s);
            setIsCreatePostOpen(true);
          }}
          onDelete={(s) => {
            setSelectedSession(null);
            setSessionPendingDelete(s);
          }}
        />
      )}

      {/* Shareable Training Post Composer */}
      {uid && (
        <CreatePostModal
          isOpen={isCreatePostOpen}
          onClose={() => {
            setIsCreatePostOpen(false);
            setPostInitialTraining(null);
          }}
          trainings={sessions}
          initialTraining={postInitialTraining}
          authorProfile={{
            uid,
            name: displayName,
            photoUrl,
            country,
          }}
          onPosted={(newPost) => {
            showToast(
              newPost.visibility === 'private'
                ? 'Training card posted privately for crewmates.'
                : 'Training card posted to Run Moments.'
            );
          }}
        />
      )}

      {/* Delete Training Confirmation Modal */}
      {sessionPendingDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 animate-in fade-in"
            onClick={() => !isDeleting && setSessionPendingDelete(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#141414] border border-[#262626] p-5 text-white space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white">
                    <Trash2 size={16} />
                  </span>
                  <h3 className="text-[16px] font-semibold">Delete Workout?</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSessionPendingDelete(null)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] space-y-1.5 text-[12px]">
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Exercise</span>
                  <span className="font-medium text-white">{sessionPendingDelete.exerciseName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#71717A]">Summary</span>
                  <span className="font-dotted font-bold text-white tabular-nums">
                    {sessionPendingDelete.totalSets} sets ·{' '}
                    {sessionPendingDelete.metricType === 'hold'
                      ? formatHoldSeconds(sessionPendingDelete.totalHoldSec)
                      : `${sessionPendingDelete.totalReps} reps`}{' '}
                    · {formatTrainingDuration(sessionPendingDelete.durationSec)}
                  </span>
                </div>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setSessionPendingDelete(null)}
                  disabled={isDeleting}
                  className="flex-1 h-11 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white text-[13px] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDelete}
                  disabled={isDeleting}
                  className="flex-1 h-11 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isDeleting ? (
                    <>
                      <RotateCw size={14} className="animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <AppToast message={toastMsg} position="bottom" />
    </div>
  );
}
