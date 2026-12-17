import React, { useEffect, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { auth, db } from '@/src/firebase/config';
import { onAuthStateChanged } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  deleteDoc,
} from 'firebase/firestore';
import { RtCard, RtAvatar } from '@/src/components/ui/CardsAndChips';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { detectUserCountry } from '@/src/utils/countryUtils';
import { isUserOnline } from '@/src/hooks/useGlobalPresence';
import { getTodayKey } from '@/src/data/dailyQuotes';
import {
  Users,
  Footprints,
  Trash2,
  ChevronRight,
  X,
  RotateCw,
  PlusSquare,
  Activity,
} from 'lucide-react';
import { RunDetailModal } from '@/src/components/run/RunDetailModal';
import { RunHistoryCard } from '@/src/components/run/RunHistoryCard';
import { TrainingRecordCard } from '@/src/components/train/TrainingRecordCard';
import { TrainingDetailModal } from '@/src/components/train/TrainingDetailModal';
import {
  computeTrainingSummary,
  deleteTrainingSession,
  formatHoldSeconds,
  formatTrainingDuration,
  subscribeToUserTrainings,
} from '@/src/services/trainingService';
import type { TrainingSessionRecord } from '@/src/types/training';
import { removeUserActivityFromJoinedClubs } from '@/src/services/clubActivityService';
import { MotivationalQuotesCard } from '@/src/components/home/MotivationalQuotesCard';
import { AthleteChronometerHero } from '@/src/components/home/AthleteChronometerHero';
import { KineticAuraGrid } from '@/src/components/home/KineticAuraGrid';
import { CrewChatButton } from '@/src/components/ui/CrewChatButton';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { CreatePostModal } from '@/src/components/feed/CreatePostModal';
import { RunMomentsFeed } from '@/src/components/feed/RunMomentsFeed';
import { AppToast } from '@/src/components/ui/AppToast';

function getRunTimestamp(dateVal: any): number {
  if (typeof dateVal === 'number' && !isNaN(dateVal)) return dateVal;
  if (dateVal && typeof dateVal.toMillis === 'function') return dateVal.toMillis();
  if (dateVal && typeof dateVal.seconds === 'number') return dateVal.seconds * 1000;
  if (dateVal) {
    const parsed = new Date(dateVal).getTime();
    return isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function toDayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function computeConsecutiveRunDays(runs: any[]): number {
  const activeDates = new Set<string>();
  runs.forEach((r) => {
    const t = getRunTimestamp(r.date);
    if (t > 0 && Number(r.distance || 0) > 0) {
      activeDates.add(toDayKey(new Date(t)));
    }
  });
  if (activeDates.size === 0) return 0;

  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  let cursor: Date;
  if (activeDates.has(toDayKey(today))) {
    cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  } else if (activeDates.has(toDayKey(yesterday))) {
    cursor = yesterday;
  } else {
    return 0;
  }

  let streak = 0;
  while (activeDates.has(toDayKey(cursor))) {
    streak += 1;
    cursor = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() - 1);
  }
  return streak;
}

export function Home() {
  const navigate = useNavigate();
  const [userName, setUserName] = useState<string>(() => {
    const cached = localStorage.getItem('rt_user_display_name');
    return cached ? cached.split(' ')[0] : '';
  });
  const [fullName, setFullName] = useState<string>(() => {
    return localStorage.getItem('rt_user_display_name') || auth.currentUser?.displayName || '';
  });
  const [userPhoto, setUserPhoto] = useState<string>(() => {
    return localStorage.getItem('rt_user_photo_url') || auth.currentUser?.photoURL || '';
  });
  const [stats, setStats] = useState({ distance: 0, runs: 0, time: 0 });
  const [historyRuns, setHistoryRuns] = useState<any[]>([]);
  const [trainingSessions, setTrainingSessions] = useState<TrainingSessionRecord[]>([]);
  const [weeklyGoalKm, setWeeklyGoalKm] = useState<number>(() => {
    const cached = localStorage.getItem('rt_user_weekly_goal');
    return cached ? Number(cached) : 15;
  });
  const [selectedRun, setSelectedRun] = useState<any | null>(null);
  const [selectedTraining, setSelectedTraining] = useState<TrainingSessionRecord | null>(null);
  const [userCountry, setUserCountry] = useState<string>(() => {
    return localStorage.getItem('rt_user_country') || detectUserCountry();
  });

  // Real user task & crew telemetry for the command deck
  const [taskStreak, setTaskStreak] = useState<number>(0);
  const [todayTasksDone, setTodayTasksDone] = useState<number>(0);
  const [todayTasksTotal, setTodayTasksTotal] = useState<number>(3);
  const [crewmateIds, setCrewmateIds] = useState<string[]>([]);
  const [onlineCrewCount, setOnlineCrewCount] = useState<number>(0);

  const [runPendingDelete, setRunPendingDelete] = useState<any | null>(null);
  const [trainingPendingDelete, setTrainingPendingDelete] = useState<TrainingSessionRecord | null>(null);
  const [isDeletingRun, setIsDeletingRun] = useState(false);
  const [deleteSuccessMessage, setDeleteSuccessMessage] = useState<string | null>(null);

  const [authUid, setAuthUid] = useState<string>(() => auth.currentUser?.uid || '');

  const [isCreatePostOpen, setIsCreatePostOpen] = useState(false);
  const [postInitialRun, setPostInitialRun] = useState<any | null>(null);
  const [postInitialTraining, setPostInitialTraining] = useState<TrainingSessionRecord | null>(null);

  const showFeedToast = (message: string) => {
    setDeleteSuccessMessage(message);
    setTimeout(() => setDeleteSuccessMessage(null), 3500);
  };

  const updateWeeklyGoal = (nextGoal: number) => {
    const clamped = Math.max(5, Math.min(100, Math.round(nextGoal)));
    setWeeklyGoalKm(clamped);
    try {
      localStorage.setItem('rt_user_weekly_goal', String(clamped));
    } catch {
      // ignore storage errors
    }
    if (auth.currentUser) {
      setDoc(
        doc(db, 'users', auth.currentUser.uid),
        { weeklyGoalKm: clamped, updatedAt: Date.now() },
        { merge: true }
      ).catch((err) => console.warn('Goal update notice:', err));
    }
  };

  useEffect(() => {
    let unsubRuns: (() => void) | null = null;
    let unsubTrainings: (() => void) | null = null;
    let unsubUserDoc: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setAuthUid('');
        setCrewmateIds([]);
        setOnlineCrewCount(0);
        setTrainingSessions([]);
        if (unsubRuns) {
          unsubRuns();
          unsubRuns = null;
        }
        if (unsubTrainings) {
          unsubTrainings();
          unsubTrainings = null;
        }
        if (unsubUserDoc) {
          unsubUserDoc();
          unsubUserDoc = null;
        }
        return;
      }
      const uid = user.uid;
      setAuthUid(uid);

      const applyUserDocData = (data: Record<string, any>) => {
        if (data.name) {
          setFullName(data.name);
          setUserName(data.name.split(' ')[0]);
          localStorage.setItem('rt_user_display_name', data.name);
        }
        if (data.photoUrl) {
          setUserPhoto(data.photoUrl);
          localStorage.setItem('rt_user_photo_url', data.photoUrl);
        }
        if (data.country) {
          setUserCountry(data.country);
          localStorage.setItem('rt_user_country', data.country);
        }
        if (data.weeklyGoalKm) {
          const goal = Number(data.weeklyGoalKm);
          if (Number.isFinite(goal) && goal > 0) {
            setWeeklyGoalKm(goal);
            localStorage.setItem('rt_user_weekly_goal', String(goal));
          }
        }
        setTaskStreak(typeof data.taskStreak === 'number' && data.taskStreak > 0 ? data.taskStreak : 0);

        const todayKey = getTodayKey();
        const altTodayKey = toDayKey(new Date());
        const docTodayKey = typeof data.todayKey === 'string' ? data.todayKey : '';
        const isSameDay = docTodayKey === todayKey || docTodayKey === altTodayKey;
        setTodayTasksDone(isSameDay && typeof data.todayCompletedCount === 'number' ? data.todayCompletedCount : 0);
        setTodayTasksTotal(
          typeof data.todayTotalTasks === 'number' && data.todayTotalTasks > 0
            ? data.todayTotalTasks
            : 3
        );

        const ids: string[] = Array.isArray(data.crewmates)
          ? data.crewmates
          : Array.isArray(data.crewmateIds)
            ? data.crewmateIds
            : [];
        setCrewmateIds(ids.slice(0, 12));
      };

      const docRef = doc(db, 'users', uid);
      if (unsubUserDoc) unsubUserDoc();
      unsubUserDoc = onSnapshot(
        docRef,
        (snap) => {
          if (snap.exists()) {
            applyUserDocData(snap.data());
          } else if (user.displayName) {
            setFullName(user.displayName);
            setUserName(user.displayName.split(' ')[0]);
            localStorage.setItem('rt_user_display_name', user.displayName);
          }
        },
        () => {
          getDoc(docRef)
            .then((snap) => {
              if (snap.exists()) applyUserDocData(snap.data());
            })
            .catch(() => {});
        }
      );

      if (unsubRuns) unsubRuns();
      const runsRef = collection(db, 'users', uid, 'runs');
      const q = query(runsRef, orderBy('date', 'desc'));

      unsubRuns = onSnapshot(
        q,
        (snapshot) => {
          let totalDist = 0;
          let totalTime = 0;
          let runCount = 0;
          const fetchedRuns: any[] = [];

          snapshot.forEach((r) => {
            const data = r.data();
            totalDist += typeof data.distance === 'number' ? data.distance : 0;
            totalTime += typeof data.duration === 'number' ? data.duration : 0;
            runCount++;
            fetchedRuns.push({ id: r.id, ...data });
          });

          setStats({ distance: totalDist, runs: runCount, time: totalTime });
          setHistoryRuns(fetchedRuns);
        },
        (error) => {
          console.warn('Ordered runs query notice in Home, trying fallback:', error);
          getDocs(runsRef)
            .then((snapshot) => {
              let totalDist = 0;
              let totalTime = 0;
              let runCount = 0;
              const fetchedRuns: any[] = [];
              snapshot.forEach((r) => {
                const data = r.data();
                totalDist += typeof data.distance === 'number' ? data.distance : 0;
                totalTime += typeof data.duration === 'number' ? data.duration : 0;
                runCount++;
                fetchedRuns.push({ id: r.id, ...data });
              });
              setStats({ distance: totalDist, runs: runCount, time: totalTime });
              setHistoryRuns(fetchedRuns);
            })
            .catch((err) => console.error('Fallback runs query error in Home:', err));
        }
      );

      if (unsubTrainings) unsubTrainings();
      unsubTrainings = subscribeToUserTrainings(uid, (list) => {
        setTrainingSessions(list);
      });
    });

    const handleProfileSync = (e: Event) => {
      const custom = e as CustomEvent<{ name?: string; photoUrl?: string; country?: string }>;
      if (custom.detail) {
        if (custom.detail.name) {
          setFullName(custom.detail.name);
          setUserName(custom.detail.name.split(' ')[0]);
        }
        if (custom.detail.photoUrl !== undefined) {
          setUserPhoto(custom.detail.photoUrl);
        }
        if (custom.detail.country) {
          setUserCountry(custom.detail.country);
        }
      }
    };
    window.addEventListener('run8_profile_updated', handleProfileSync);

    return () => {
      unsubAuth();
      if (unsubRuns) unsubRuns();
      if (unsubTrainings) unsubTrainings();
      if (unsubUserDoc) unsubUserDoc();
      window.removeEventListener('run8_profile_updated', handleProfileSync);
    };
  }, []);

  // Track real online crewmates count for the Duo Run launch companion
  useEffect(() => {
    if (!authUid || crewmateIds.length === 0) {
      setOnlineCrewCount(0);
      return;
    }

    const presenceMap = new Map<string, boolean>();
    const recompute = () => {
      let count = 0;
      presenceMap.forEach((online) => {
        if (online) count += 1;
      });
      setOnlineCrewCount(count);
    };

    const unsubs = crewmateIds.map((cid) =>
      onSnapshot(
        doc(db, 'users', cid),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data();
            presenceMap.set(cid, isUserOnline({ isOnline: data.isOnline, lastSeen: data.lastSeen }));
          } else {
            presenceMap.set(cid, false);
          }
          recompute();
        },
        () => {
          presenceMap.set(cid, false);
          recompute();
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authUid, crewmateIds]);

  const weeklyDistanceKm = useMemo(() => {
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return historyRuns.reduce((sum, r) => {
      const t = getRunTimestamp(r.date);
      if (t >= cutoff) {
        return sum + (typeof r.distance === 'number' ? r.distance : 0);
      }
      return sum;
    }, 0);
  }, [historyRuns]);

  const weeklyProgressPct = useMemo(() => {
    const goal = Math.max(1, weeklyGoalKm || 15);
    return Math.min(100, Math.round((weeklyDistanceKm / goal) * 100));
  }, [weeklyDistanceKm, weeklyGoalKm]);

  const activeStreakDays = useMemo(() => {
    const runStreak = computeConsecutiveRunDays(historyRuns);
    return Math.max(runStreak, taskStreak);
  }, [historyRuns, taskStreak]);

  const latestRunTelemetry = useMemo(() => {
    const latest = historyRuns[0];
    if (!latest) return { pace: 0, distance: 0 };
    const dist = typeof latest.distance === 'number' ? latest.distance : 0;
    const dur = typeof latest.duration === 'number' ? latest.duration : 0;
    const pace =
      typeof latest.pace === 'number' && latest.pace > 0
        ? latest.pace
        : dist >= 0.05 && dur >= 10
          ? dur / 60 / dist
          : 0;
    return { pace, distance: dist };
  }, [historyRuns]);

  const promptDeleteRun = (e: React.MouseEvent | null, run: any) => {
    if (e) e.stopPropagation();
    setRunPendingDelete(run);
  };

  const cancelDeleteRun = () => {
    if (isDeletingRun) return;
    setRunPendingDelete(null);
  };

  const trainingSummary = useMemo(
    () => computeTrainingSummary(trainingSessions),
    [trainingSessions]
  );

  const recentActivities = useMemo(() => {
    const runItems = historyRuns.map((r) => ({
      activityKind: 'run' as const,
      id: `run_${r.id}`,
      dateMs: getRunTimestamp(r.date),
      data: r,
    }));
    const trainingItems = trainingSessions.map((t) => ({
      activityKind: 'training' as const,
      id: `trn_${t.id}`,
      dateMs: getRunTimestamp(t.date),
      data: t,
    }));
    return [...runItems, ...trainingItems].sort((a, b) => b.dateMs - a.dateMs);
  }, [historyRuns, trainingSessions]);

  const executeDeleteTraining = async () => {
    if (!trainingPendingDelete || isDeletingRun) return;
    setIsDeletingRun(true);
    try {
      await deleteTrainingSession(trainingPendingDelete.id);
      if (selectedTraining?.id === trainingPendingDelete.id) {
        setSelectedTraining(null);
      }
      setDeleteSuccessMessage('Training record deleted');
      setTimeout(() => setDeleteSuccessMessage(null), 3200);
    } catch {
      setDeleteSuccessMessage('Failed to delete training record');
      setTimeout(() => setDeleteSuccessMessage(null), 3200);
    } finally {
      setIsDeletingRun(false);
      setTrainingPendingDelete(null);
    }
  };

  const executeDeleteRun = async () => {
    if (!runPendingDelete || !auth.currentUser || isDeletingRun) return;
    const run = runPendingDelete;
    const runId = run.id;
    const dist = Number(run.distance) || 0;
    const dur = Number(run.duration) || 0;

    setIsDeletingRun(true);

    try {
      await deleteDoc(doc(db, 'users', auth.currentUser.uid, 'runs', runId));
      removeUserActivityFromJoinedClubs(auth.currentUser.uid, 'run', runId).catch(() => {});

      setHistoryRuns((prev) => prev.filter((r) => r.id !== runId));
      setStats((prev) => ({
        distance: Math.max(0, prev.distance - dist),
        runs: Math.max(0, prev.runs - 1),
        time: Math.max(0, prev.time - dur),
      }));

      if (selectedRun?.id === runId) {
        setSelectedRun(null);
      }

      setDeleteSuccessMessage('Run deleted');
      setTimeout(() => setDeleteSuccessMessage(null), 3200);
    } catch (err) {
      console.error('Failed to delete run:', err);
      setDeleteSuccessMessage('Failed to delete run');
      setTimeout(() => setDeleteSuccessMessage(null), 3200);
    } finally {
      setIsDeletingRun(false);
      setRunPendingDelete(null);
    }
  };

  return (
    <div className="flex flex-col min-h-full pb-8 bg-[#0A0A0A]">
      {/* Seamless Top Bar — preserves dotted bold AmazeTrack wordmark, no logo, no theme toggle, no bar highlight */}
      <TopAppBar
        title="AmazeTrack"
        seamless
        showThemeToggle={false}
        leftElement={
          <div className="flex items-center min-w-0">
            <span className="font-dotted font-extrabold text-[22px] sm:text-[24px] tracking-[0.03em] text-white leading-none whitespace-nowrap">
              AmazeTrack
            </span>
          </div>
        }
        rightElement={
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton variant="header" />
            <button
              id="btn-home-create-post"
              type="button"
              onClick={() => {
                setPostInitialRun(null);
                setIsCreatePostOpen(true);
              }}
              className="w-9 h-9 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] border border-[#2554C6] text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
              title="New Post"
              aria-label="New Post"
            >
              <PlusSquare size={17} strokeWidth={1.6} />
            </button>
            <CrewChatButton />
            <button
              type="button"
              onClick={() => navigate('/connections')}
              className="w-9 h-9 rounded-lg bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#E4E4E7] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
              title="Crew & Friends"
              aria-label="Crew and Friends"
            >
              <Users size={17} strokeWidth={1.6} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="cursor-pointer relative flex items-center group shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              title="Profile"
              aria-label="Profile"
            >
              <RtAvatar
                src={userPhoto || auth.currentUser?.photoURL || ''}
                alt={userName || 'Athlete'}
                size={36}
              />
            </button>
          </div>
        }
      />

      <div className="px-4 sm:px-6 pt-2 space-y-6">
        <PWAInstallButton variant="banner" />

        {/* Daily Editorial Quote Dispatch (Top-Most Card) */}
        <MotivationalQuotesCard />

        {/* Precision Chronometer Hero + Asymmetric Launch Matrix + Live Telemetry Ledger */}
        <AthleteChronometerHero
          summary={{
            userName,
            weeklyDistanceKm,
            weeklyGoalKm,
            weeklyProgressPct,
            totalDistanceKm: stats.distance,
            totalRuns: stats.runs,
            totalTimeSec: stats.time,
            runningStreakDays: Math.max(activeStreakDays, trainingSummary.streakDays),
            todayTasksDone,
            todayTasksTotal,
            onlineCrewCount,
            lastRunPaceMinPerKm: latestRunTelemetry.pace,
            lastRunDistanceKm: latestRunTelemetry.distance,
            todayTrainingSets: trainingSummary.todaySets,
          }}
          onUpdateWeeklyGoal={updateWeeklyGoal}
          onStartSolo={() => navigate('/run?mode=solo')}
          onStartDuo={() => navigate('/run?mode=duo')}
          onOpenTrain={() => navigate('/train')}
          onOpenRuns={() => navigate('/runs')}
          onOpenTasks={() => navigate('/tasks')}
        />

        {/* Living 4x3 Flowing Color Aura Matrix */}
        <KineticAuraGrid />

        {/* Recent Activity (Runs + Training Sessions) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity size={16} strokeWidth={1.6} className="text-[#A1A1AA]" />
              <h2 className="text-[16px] font-semibold text-white tracking-tight font-display">
                Recent Activity
              </h2>
            </div>
            {recentActivities.length > 0 && (
              <button
                id="btn-recent-runs-show-all"
                type="button"
                onClick={() => navigate('/runs')}
                className="flex items-center gap-1 text-[12px] font-medium text-[#A1A1AA] hover:text-white active:scale-95 transition-colors cursor-pointer"
              >
                <span>View all</span>
                {recentActivities.length > 2 && (
                  <span className="font-dotted text-[11.5px] text-[#71717A]">
                    ({recentActivities.length})
                  </span>
                )}
                <ChevronRight size={14} strokeWidth={1.75} />
              </button>
            )}
          </div>

          {recentActivities.length > 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {recentActivities.slice(0, 4).map((item) =>
                  item.activityKind === 'run' ? (
                    <RunHistoryCard
                      key={item.id}
                      run={item.data}
                      onSelect={(run) => setSelectedRun(run)}
                      onPost={(e, run) => {
                        e.stopPropagation();
                        setPostInitialTraining(null);
                        setPostInitialRun(run);
                        setIsCreatePostOpen(true);
                      }}
                      onDelete={(e, run) => promptDeleteRun(e, run)}
                    />
                  ) : (
                    <TrainingRecordCard
                      key={item.id}
                      session={item.data}
                      onSelect={(session) => setSelectedTraining(session)}
                      onPost={(e, session) => {
                        e.stopPropagation();
                        setPostInitialRun(null);
                        setPostInitialTraining(session);
                        setIsCreatePostOpen(true);
                      }}
                      onDelete={(e, session) => {
                        e.stopPropagation();
                        setTrainingPendingDelete(session);
                      }}
                    />
                  )
                )}
              </div>

              {recentActivities.length > 4 && (
                <button
                  id="btn-recent-runs-show-all-footer"
                  type="button"
                  onClick={() => navigate('/runs')}
                  className="w-full h-11 px-4 rounded-xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white text-[13px] font-medium flex items-center justify-center gap-1.5 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <span>Show all {recentActivities.length} activities</span>
                  <ChevronRight size={14} strokeWidth={1.75} className="text-[#A1A1AA]" />
                </button>
              )}
            </div>
          ) : (
            <RtCard className="py-7 px-5 text-center flex flex-col items-center">
              <span className="w-10 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-[#A1A1AA] mb-3">
                <Footprints size={18} strokeWidth={1.5} />
              </span>
              <p className="text-[14px] font-semibold text-white">No activity logged yet</p>
              <p className="text-[12px] text-[#A1A1AA] mt-1 max-w-xs">
                Tap Start Solo, Start Duo, or Train above to record your first map activity or workout.
              </p>
            </RtCard>
          )}
        </section>

        {/* Run Moments Social Feed & Post Composer */}
        <RunMomentsFeed
          currentUser={{
            uid: authUid,
            name: fullName || userName || auth.currentUser?.displayName || 'Athlete',
            photoUrl: userPhoto || auth.currentUser?.photoURL || '',
          }}
          onCreatePost={() => {
            setPostInitialRun(null);
            setPostInitialTraining(null);
            setIsCreatePostOpen(true);
          }}
          onNotify={showFeedToast}
        />
      </div>

      {/* Full Interactive Satellite Map Detail Modal */}
      {selectedRun && (
        <RunDetailModal
          run={selectedRun}
          onClose={() => setSelectedRun(null)}
          onDelete={() => promptDeleteRun(null, selectedRun)}
        />
      )}

      {/* Training Detail Modal */}
      {selectedTraining && (
        <TrainingDetailModal
          session={selectedTraining}
          onClose={() => setSelectedTraining(null)}
          onPost={(session) => {
            setSelectedTraining(null);
            setPostInitialRun(null);
            setPostInitialTraining(session);
            setIsCreatePostOpen(true);
          }}
          onDelete={(session) => {
            setSelectedTraining(null);
            setTrainingPendingDelete(session);
          }}
        />
      )}

      {/* Multi-Slide Run Map, Training Card & Camera Post Composer */}
      {authUid && (
        <CreatePostModal
          isOpen={isCreatePostOpen}
          onClose={() => {
            setIsCreatePostOpen(false);
            setPostInitialRun(null);
            setPostInitialTraining(null);
          }}
          runs={historyRuns}
          trainings={trainingSessions}
          initialRun={postInitialRun}
          initialTraining={postInitialTraining}
          authorProfile={{
            uid: authUid,
            name: fullName || userName || auth.currentUser?.displayName || 'Athlete',
            photoUrl: userPhoto || auth.currentUser?.photoURL || '',
            country: userCountry,
          }}
          onPosted={(newPost) => {
            showFeedToast(
              newPost.visibility === 'private'
                ? 'Posted privately for your crewmates.'
                : 'Posted publicly to Run Moments.'
            );
          }}
        />
      )}

      {/* Delete Training Confirmation Modal */}
      {trainingPendingDelete &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 animate-in fade-in"
            onClick={() => !isDeletingRun && setTrainingPendingDelete(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-[#141414] border border-[#262626] p-5 text-white space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white shrink-0">
                    <Trash2 size={16} strokeWidth={1.6} />
                  </div>
                  <h3 className="text-[16px] font-semibold text-white leading-tight">
                    Delete Workout?
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => !isDeletingRun && setTrainingPendingDelete(null)}
                  className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center cursor-pointer text-[#A1A1AA] hover:text-white"
                  title="Cancel"
                >
                  <X size={15} strokeWidth={1.75} />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] space-y-2 text-[12px]">
                <div className="flex justify-between items-center">
                  <span className="text-[#71717A]">Exercise</span>
                  <span className="text-white font-medium">{trainingPendingDelete.exerciseName}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#71717A]">Sets &amp; Time</span>
                  <span className="text-white font-dotted font-bold">
                    {trainingPendingDelete.totalSets} sets ·{' '}
                    {trainingPendingDelete.metricType === 'hold'
                      ? formatHoldSeconds(trainingPendingDelete.totalHoldSec)
                      : `${trainingPendingDelete.totalReps} reps`}{' '}
                    · {formatTrainingDuration(trainingPendingDelete.durationSec)}
                  </span>
                </div>
              </div>

              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
                Permanently delete this training record from Recent Activity?
              </p>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setTrainingPendingDelete(null)}
                  disabled={isDeletingRun}
                  className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white font-medium text-[13px] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeDeleteTraining}
                  disabled={isDeletingRun}
                  className="flex-1 h-10 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] font-semibold text-[13px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isDeletingRun ? (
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

      {/* Delete Run Confirmation Modal */}
      {runPendingDelete && typeof document !== 'undefined' && createPortal(
        <div
          id="delete-run-confirmation-modal"
          className="fixed inset-0 z-[110] flex items-center justify-center p-4 bg-black/80 animate-in fade-in"
          onClick={cancelDeleteRun}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[#141414] border border-[#262626] p-5 text-white space-y-4 relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white shrink-0">
                  <Trash2 size={16} strokeWidth={1.6} />
                </div>
                <h3 className="text-[16px] font-semibold text-white leading-tight">
                  Delete Run?
                </h3>
              </div>
              <button
                id="btn-close-delete-modal"
                type="button"
                onClick={cancelDeleteRun}
                className="w-8 h-8 rounded-lg bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center cursor-pointer text-[#A1A1AA] hover:text-white"
                title="Cancel"
              >
                <X size={15} strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] space-y-2">
              <div className="flex justify-between items-center text-[12px]">
                <span className="text-[#71717A]">Activity</span>
                <span className="text-white font-medium capitalize">
                  {runPendingDelete.type === 'duo' || runPendingDelete.mode === 'duo'
                    ? `Duo with ${runPendingDelete.duoPartnerName || runPendingDelete.partnerName || 'Crewmate'}`
                    : `${runPendingDelete.type || 'Solo'} Run`}
                </span>
              </div>
              <div className="flex justify-between items-center text-[12px]">
                <span className="text-[#71717A]">Date</span>
                <span className="text-white font-medium">
                  {new Date(runPendingDelete.date).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex justify-between items-center text-[12px]">
                <span className="text-[#71717A]">Distance &amp; Time</span>
                <span className="text-white font-dotted font-bold">
                  {Number(runPendingDelete.distance || 0).toFixed(2)} km · {formatTime(runPendingDelete.duration || 0)}
                </span>
              </div>
            </div>

            <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
              Permanently delete this run from your activity history?
            </p>

            <div className="flex gap-2.5 pt-1">
              <button
                id="btn-delete-cancel"
                type="button"
                onClick={cancelDeleteRun}
                disabled={isDeletingRun}
                className="flex-1 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white font-medium text-[13px] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                id="btn-delete-confirm"
                type="button"
                onClick={executeDeleteRun}
                disabled={isDeletingRun}
                className="flex-1 h-10 rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.98] text-[#0A0A0A] font-semibold text-[13px] flex items-center justify-center gap-1.5 transition-all cursor-pointer"
              >
                {isDeletingRun ? (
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

      {/* Floating Success Toast */}
      <AppToast id="toast-run-deleted" message={deleteSuccessMessage} position="bottom" />
    </div>
  );
}

function formatTime(s: number) {
  if (!s) return '0:00';
  const m = Math.floor(s / 60);
  const ss = s % 60;
  return `${m}:${ss.toString().padStart(2, '0')}`;
}
