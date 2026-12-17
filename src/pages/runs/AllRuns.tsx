import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, onSnapshot, orderBy, query } from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { RtCard } from '@/src/components/ui/CardsAndChips';
import { RunDetailModal } from '@/src/components/run/RunDetailModal';
import { RunHistoryCard, formatRunDurationShort } from '@/src/components/run/RunHistoryCard';
import { TrainingRecordCard } from '@/src/components/train/TrainingRecordCard';
import { TrainingDetailModal } from '@/src/components/train/TrainingDetailModal';
import { CreatePostModal } from '@/src/components/feed/CreatePostModal';
import {
  deleteTrainingSession,
  subscribeToUserTrainings,
} from '@/src/services/trainingService';
import { syncAllJoinedClubChallengesForUser } from '@/src/services/clubChallengeService';
import { removeUserActivityFromJoinedClubs } from '@/src/services/clubActivityService';
import type { TrainingSessionRecord } from '@/src/types/training';
import { detectUserCountry } from '@/src/utils/countryUtils';
import {
  Clock,
  Dumbbell,
  Footprints,
  Loader2,
  Play,
  RotateCw,
  Route,
  Trash2,
  X,
} from 'lucide-react';
import { AppToast } from '@/src/components/ui/AppToast';
import { cn } from '@/src/lib/utils';

type ActivityFilter = 'all' | 'runs' | 'training';

export function AllRuns() {
  const navigate = useNavigate();
  const [runs, setRuns] = useState<any[]>([]);
  const [trainings, setTrainings] = useState<TrainingSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const [selectedRun, setSelectedRun] = useState<any | null>(null);
  const [selectedTraining, setSelectedTraining] = useState<TrainingSessionRecord | null>(null);

  const [runPendingDelete, setRunPendingDelete] = useState<any | null>(null);
  const [trainingPendingDelete, setTrainingPendingDelete] = useState<TrainingSessionRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [postInitialRun, setPostInitialRun] = useState<any | null>(null);
  const [postInitialTraining, setPostInitialTraining] = useState<TrainingSessionRecord | null>(null);
  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);

  const displayName =
    localStorage.getItem('rt_user_display_name') || auth.currentUser?.displayName || 'Athlete';
  const photoUrl =
    localStorage.getItem('rt_user_photo_url') || auth.currentUser?.photoURL || '';
  const country = localStorage.getItem('rt_user_country') || detectUserCountry();

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  useEffect(() => {
    let unsubRuns: (() => void) | null = null;
    let unsubTrainings: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setLoading(false);
        return;
      }

      if (unsubRuns) unsubRuns();
      const runsRef = collection(db, 'users', user.uid, 'runs');
      const q = query(runsRef, orderBy('date', 'desc'));

      unsubRuns = onSnapshot(
        q,
        (snapshot) => {
          const list: any[] = [];
          snapshot.forEach((d) => list.push({ id: d.id, ...d.data() }));
          setRuns(list);
          setLoading(false);
        },
        () => {
          getDocs(runsRef)
            .then((snap) => {
              const list: any[] = [];
              snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
              list.sort((a, b) => (b.date || 0) - (a.date || 0));
              setRuns(list);
            })
            .catch(() => {})
            .finally(() => setLoading(false));
        }
      );

      if (unsubTrainings) unsubTrainings();
      unsubTrainings = subscribeToUserTrainings(user.uid, (list) => {
        setTrainings(list);
      });
    });

    return () => {
      unsubAuth();
      if (unsubRuns) unsubRuns();
      if (unsubTrainings) unsubTrainings();
    };
  }, []);

  const stats = useMemo(() => {
    let totalDistance = 0;
    let totalDuration = 0;

    runs.forEach((r) => {
      totalDistance += typeof r.distance === 'number' ? r.distance : 0;
      totalDuration += typeof r.duration === 'number' ? r.duration : 0;
    });

    let totalTrainingSets = 0;
    trainings.forEach((t) => {
      totalTrainingSets += t.totalSets || 0;
      totalDuration += t.durationSec || 0;
    });

    return {
      totalActivities: runs.length + trainings.length,
      totalRuns: runs.length,
      totalTrainings: trainings.length,
      totalTrainingSets,
      totalDistance,
      totalDuration,
    };
  }, [runs, trainings]);

  const filteredActivities = useMemo(() => {
    const runItems = runs.map((r) => ({
      activityKind: 'run' as const,
      id: `run_${r.id}`,
      dateMs: typeof r.date === 'number' ? r.date : 0,
      data: r,
    }));
    const trainingItems = trainings.map((t) => ({
      activityKind: 'training' as const,
      id: `trn_${t.id}`,
      dateMs: typeof t.date === 'number' ? t.date : 0,
      data: t,
    }));

    if (filter === 'runs') return runItems.sort((a, b) => b.dateMs - a.dateMs);
    if (filter === 'training') return trainingItems.sort((a, b) => b.dateMs - a.dateMs);
    return [...runItems, ...trainingItems].sort((a, b) => b.dateMs - a.dateMs);
  }, [runs, trainings, filter]);

  const executeDeleteRun = async () => {
    if (!runPendingDelete || !auth.currentUser || isDeleting) return;
    const runId = runPendingDelete.id;
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'runs', runId));
      setRuns((prev) => prev.filter((r) => r.id !== runId));
      if (selectedRun?.id === runId) setSelectedRun(null);
      syncAllJoinedClubChallengesForUser(auth.currentUser).catch(() => {});
      removeUserActivityFromJoinedClubs(auth.currentUser.uid, 'run', runId).catch(() => {});
      showToast('Run deleted');
    } catch {
      showToast('Failed to delete run');
    } finally {
      setIsDeleting(false);
      setRunPendingDelete(null);
    }
  };

  const executeDeleteTraining = async () => {
    if (!trainingPendingDelete || isDeleting) return;
    setIsDeleting(true);
    try {
      await deleteTrainingSession(trainingPendingDelete.id);
      if (selectedTraining?.id === trainingPendingDelete.id) setSelectedTraining(null);
      showToast('Training record deleted');
    } catch {
      showToast('Failed to delete training record');
    } finally {
      setIsDeleting(false);
      setTrainingPendingDelete(null);
    }
  };

  return (
    <div className="flex flex-col w-full pb-16 bg-[#0A0A0A] text-white">
      <TopAppBar
        title={`Recent Activity (${stats.totalActivities})`}
        showBack
        rightElement={
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/train')}
              className="h-9 px-3 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white active:scale-95 text-[12px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Dumbbell size={13} />
              <span>Train</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/run?mode=solo')}
              className="h-9 px-3 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] active:scale-95 text-[12px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            >
              <Play size={11} className="fill-current" />
              <span>Run</span>
            </button>
          </div>
        }
      />

      <div className="px-4 sm:px-6 pt-3 space-y-4">
        {/* Lifetime Stats + Filter */}
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
                <Route size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
                <span>Run Dist.</span>
              </span>
              <p className="font-dotted text-[16px] font-bold text-white mt-1 leading-none tabular-nums">
                {stats.totalDistance.toFixed(1)}
                <span className="font-sans text-[10px] text-[#71717A] ml-0.5">km</span>
              </p>
            </div>

            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
                <Dumbbell size={11} strokeWidth={1.6} className="text-[#93C5FD]" />
                <span>Train Sets</span>
              </span>
              <p className="font-dotted text-[16px] font-bold text-white mt-1 leading-none tabular-nums">
                {stats.totalTrainingSets}
              </p>
            </div>

            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
              <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
                <Clock size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
                <span>Total Time</span>
              </span>
              <p className="font-dotted text-[16px] font-bold text-white mt-1 leading-none tabular-nums">
                {formatRunDurationShort(stats.totalDuration)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 p-1 rounded-xl bg-[#0A0A0A] border border-[#262626] gap-1">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={cn(
                'h-9 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap',
                filter === 'all'
                  ? 'bg-[#2554C6] text-white font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              )}
            >
              <span>All</span>
              <span className="opacity-80 tabular-nums">{stats.totalActivities}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilter('runs')}
              className={cn(
                'h-9 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap',
                filter === 'runs'
                  ? 'bg-[#2554C6] text-white font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              )}
            >
              <Footprints size={12} strokeWidth={1.75} />
              <span>Runs</span>
              <span className="opacity-80 tabular-nums">{stats.totalRuns}</span>
            </button>

            <button
              type="button"
              onClick={() => setFilter('training')}
              className={cn(
                'h-9 rounded-lg text-[12px] font-medium transition-colors flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap',
                filter === 'training'
                  ? 'bg-[#2554C6] text-white font-semibold'
                  : 'text-[#A1A1AA] hover:text-white'
              )}
            >
              <Dumbbell size={12} strokeWidth={1.75} />
              <span>Training</span>
              <span className="opacity-80 tabular-nums">{stats.totalTrainings}</span>
            </button>
          </div>
        </div>

        {/* Activity Feed */}
        {loading ? (
          <div className="py-16 flex items-center justify-center gap-2 text-[13px] text-[#A1A1AA]">
            <Loader2 size={16} className="animate-spin text-white" />
            <span>Loading recent activity...</span>
          </div>
        ) : filteredActivities.length === 0 ? (
          <RtCard className="rounded-2xl">
            <div className="text-center py-8 flex flex-col items-center">
              <span className="w-10 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#A1A1AA] mb-3">
                {filter === 'training' ? (
                  <Dumbbell size={18} strokeWidth={1.5} />
                ) : (
                  <Footprints size={18} strokeWidth={1.5} />
                )}
              </span>
              <p className="text-[14px] font-semibold text-white">
                {filter === 'training'
                  ? 'No training workouts yet'
                  : filter === 'runs'
                    ? 'No runs recorded yet'
                    : 'No activity recorded yet'}
              </p>
              <p className="text-[12px] text-[#A1A1AA] mt-1">
                Start a run or open Train to build your athletic history.
              </p>
            </div>
          </RtCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredActivities.map((item) =>
              item.activityKind === 'run' ? (
                <RunHistoryCard
                  key={item.id}
                  run={item.data}
                  onSelect={(r) => setSelectedRun(r)}
                  onPost={(e, r) => {
                    e.stopPropagation();
                    setPostInitialTraining(null);
                    setPostInitialRun(r);
                    setIsCreatePostOpen(true);
                  }}
                  onDelete={(e, r) => {
                    e.stopPropagation();
                    setRunPendingDelete(r);
                  }}
                />
              ) : (
                <TrainingRecordCard
                  key={item.id}
                  session={item.data}
                  onSelect={(s) => setSelectedTraining(s)}
                  onPost={(e, s) => {
                    e.stopPropagation();
                    setPostInitialRun(null);
                    setPostInitialTraining(s);
                    setIsCreatePostOpen(true);
                  }}
                  onDelete={(e, s) => {
                    e.stopPropagation();
                    setTrainingPendingDelete(s);
                  }}
                />
              )
            )}
          </div>
        )}
      </div>

      {/* Run Detail Modal */}
      {selectedRun && (
        <RunDetailModal
          run={selectedRun}
          onClose={() => setSelectedRun(null)}
          onDelete={() => setRunPendingDelete(selectedRun)}
        />
      )}

      {/* Training Detail Modal */}
      {selectedTraining && (
        <TrainingDetailModal
          session={selectedTraining}
          onClose={() => setSelectedTraining(null)}
          onPost={(s) => {
            setSelectedTraining(null);
            setPostInitialRun(null);
            setPostInitialTraining(s);
            setIsCreatePostOpen(true);
          }}
          onDelete={(s) => {
            setSelectedTraining(null);
            setTrainingPendingDelete(s);
          }}
        />
      )}

      {/* Create Post Modal */}
      {auth.currentUser?.uid && (
        <CreatePostModal
          isOpen={isCreatePostOpen}
          onClose={() => {
            setIsCreatePostOpen(false);
            setPostInitialRun(null);
            setPostInitialTraining(null);
          }}
          runs={runs}
          trainings={trainings}
          initialRun={postInitialRun}
          initialTraining={postInitialTraining}
          authorProfile={{
            uid: auth.currentUser.uid,
            name: displayName,
            photoUrl,
            country,
          }}
          onPosted={(newPost) => {
            showToast(
              newPost.visibility === 'private'
                ? 'Posted privately for your crewmates.'
                : 'Posted publicly to Run Moments.'
            );
          }}
        />
      )}

      {/* Delete Run Confirmation Modal */}
      {runPendingDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80"
            onClick={() => !isDeleting && setRunPendingDelete(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#141414] border border-[#262626] p-5 text-white space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white">
                    <Trash2 size={16} strokeWidth={1.6} />
                  </div>
                  <h3 className="text-[16px] font-semibold text-white">Delete Run?</h3>
                </div>
                <button
                  type="button"
                  onClick={() => !isDeleting && setRunPendingDelete(null)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <X size={15} strokeWidth={1.75} />
                </button>
              </div>

              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
                Permanently delete this {Number(runPendingDelete.distance || 0).toFixed(2)} km run from your history?
              </p>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setRunPendingDelete(null)}
                  className="flex-1 py-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white font-medium text-[13px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={executeDeleteRun}
                  className="flex-1 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isDeleting ? (
                    <>
                      <RotateCw size={14} className="animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} strokeWidth={1.75} />
                      <span>Delete</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Delete Training Confirmation Modal */}
      {trainingPendingDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80"
            onClick={() => !isDeleting && setTrainingPendingDelete(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#141414] border border-[#262626] p-5 text-white space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white">
                    <Trash2 size={16} strokeWidth={1.6} />
                  </div>
                  <h3 className="text-[16px] font-semibold text-white">Delete Workout?</h3>
                </div>
                <button
                  type="button"
                  onClick={() => !isDeleting && setTrainingPendingDelete(null)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <X size={15} strokeWidth={1.75} />
                </button>
              </div>

              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
                Permanently delete your {trainingPendingDelete.exerciseName} record ({trainingPendingDelete.totalSets} sets)?
              </p>

              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setTrainingPendingDelete(null)}
                  className="flex-1 py-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white font-medium text-[13px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={executeDeleteTraining}
                  className="flex-1 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isDeleting ? (
                    <>
                      <RotateCw size={14} className="animate-spin" />
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} strokeWidth={1.75} />
                      <span>Delete</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      <AppToast message={toastMessage} position="bottom" />
    </div>
  );
}
