import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { auth, db } from '@/src/firebase/config';
import { doc, getDoc, setDoc, collection, getDocs } from 'firebase/firestore';
import { TopAppBar } from '@/src/components/layout/TopAppBar';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { AppToast } from '@/src/components/ui/AppToast';
import { LeaderboardView } from '@/src/components/tasks/LeaderboardView';
import { LivePoseTrackerModal, type LivePoseVerificationResult } from '@/src/components/tasks/LivePoseTrackerModal';
import { GuidedTimerModal, type GuidedTimerVerificationResult } from '@/src/components/tasks/GuidedTimerModal';
import { getTodayKey } from '@/src/data/dailyQuotes';
import {
  generateDailyRunnerTasks,
  generateWeeklyRunningTask,
  getDayMicrocycle,
  getWeekKey,
  getWeekRangeLabel,
  isTimestampInWeek,
  normalizeDateKey,
  parseLocalDateKey
} from '@/src/data/dailyTasksEngine';
import {
  CV_EXERCISES,
  formatTimerMMSS,
  resolveTaskVerification,
  type TaskVerificationPlan,
  type VerifiedProofRecord
} from '@/src/utils/taskVerification';
import {
  CheckCircle2,
  Flame,
  Zap,
  HeartPulse,
  Footprints,
  Dumbbell,
  ArrowRight,
  RotateCw,
  Trophy,
  Play,
  Calendar,
  Award,
  Camera,
  Timer,
  Navigation
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface DailyTaskItem {
  id: string;
  title: string;
  description: string;
  category: 'run' | 'warmup' | 'strength' | 'recovery' | string;
  targetDistanceKm?: number;
  targetMinutes?: number;
  xp: number;
  intensity: 'Easy' | 'Moderate' | 'Tempo' | 'Interval' | 'Active Recovery' | string;
  tips?: string;
}

export interface DailyTaskData {
  theme: string;
  subtitle: string;
  quote: string;
  focusTag: string;
  dayCycleLabel?: string;
  dateKey?: string;
  variantIndex?: number;
  tasks: DailyTaskItem[];
}

interface WeeklyRunTelemetry {
  runDistanceKm: number;
  runMinutes: number;
  runsCount: number;
}

const ALLOWED_DAILY_CATEGORIES = new Set(['warmup', 'strength', 'recovery']);
const RECENT_HISTORY_KEY = 'rt_recent_task_history_v2';

interface RecentTaskHistoryEntry {
  dateKey: string;
  titles: string[];
}

function loadRecentTaskTitles(currentDateKey: string): string[] {
  try {
    const raw = localStorage.getItem(RECENT_HISTORY_KEY);
    if (!raw) return [];
    const parsed: RecentTaskHistoryEntry[] = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const titles: string[] = [];
    parsed.forEach((entry) => {
      if (!entry || !Array.isArray(entry.titles)) return;
      if (entry.dateKey === currentDateKey) return;
      entry.titles.forEach((t) => {
        if (typeof t === 'string' && t.trim() && !titles.includes(t.trim())) {
          titles.push(t.trim());
        }
      });
    });
    return titles.slice(-18);
  } catch {
    return [];
  }
}

function recordTaskTitlesToHistory(dateKey: string, tasks: DailyTaskItem[]) {
  try {
    const raw = localStorage.getItem(RECENT_HISTORY_KEY);
    const parsed: RecentTaskHistoryEntry[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(parsed) ? parsed : [];
    const newTitles = tasks.map((t) => t.title).filter((t): t is string => Boolean(t));
    const existing = list.find((e) => e.dateKey === dateKey);
    if (existing) {
      newTitles.forEach((t) => {
        if (!existing.titles.includes(t)) existing.titles.push(t);
      });
      existing.titles = existing.titles.slice(-12);
    } else {
      list.push({ dateKey, titles: newTitles });
    }
    const trimmed = list.slice(-5);
    localStorage.setItem(RECENT_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage write errors
  }
}

export function DailyTasks() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'quests' | 'leaderboard'>(
    searchParams.get('tab') === 'leaderboard' ? 'leaderboard' : 'quests'
  );
  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());
  const weekKey = useMemo(() => getWeekKey(todayKey), [todayKey]);
  const weekRangeLabel = useMemo(() => getWeekRangeLabel(todayKey), [todayKey]);

  const [userName, setUserName] = useState('');
  const [runnerLevel, setRunnerLevel] = useState<string>('intermediate');
  const [weeklyGoalKm, setWeeklyGoalKm] = useState<number>(20);
  const [recentDistance, setRecentDistance] = useState<number>(0);
  const [loading, setLoading] = useState(false);

  // Weekly Running Task (1 task, refreshes weekly every Monday)
  const [weeklyTask, setWeeklyTask] = useState<DailyTaskItem | null>(null);
  const [weeklyCompleted, setWeeklyCompleted] = useState<boolean>(false);
  const [weeklyProof, setWeeklyProof] = useState<VerifiedProofRecord | null>(null);
  const [weeklyTelemetry, setWeeklyTelemetry] = useState<WeeklyRunTelemetry>({
    runDistanceKm: 0,
    runMinutes: 0,
    runsCount: 0
  });

  // Daily Tasks (3 workout & recovery tasks, refresh daily at midnight)
  const [taskData, setTaskData] = useState<DailyTaskData | null>(null);
  const [completedTaskIds, setCompletedTaskIds] = useState<string[]>([]);
  const [verifiedProofs, setVerifiedProofs] = useState<Record<string, VerifiedProofRecord>>({});
  const [awardedCategories, setAwardedCategories] = useState<string[]>([]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Active Verification Modals
  const [activePoseModal, setActivePoseModal] = useState<{
    task: DailyTaskItem;
    plan: TaskVerificationPlan;
  } | null>(null);
  const [activeTimerModal, setActiveTimerModal] = useState<{
    task: DailyTaskItem;
    plan: TaskVerificationPlan;
  } | null>(null);

  const dayMicrocycle = useMemo(() => getDayMicrocycle(todayKey), [todayKey]);

  const formattedDate = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric'
    }).format(parseLocalDateKey(todayKey));
  }, [todayKey]);

  const triggerToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 3600);
  }, []);

  // Automatic midnight daily rollover + Monday weekly rollover
  useEffect(() => {
    const checkDateRollover = () => {
      const current = getTodayKey();
      if (current !== todayKey) {
        const nextWeekKey = getWeekKey(current);
        setTodayKey(current);
        setCompletedTaskIds([]);
        setVerifiedProofs({});
        setAwardedCategories([]);
        setTaskData(null);
        if (nextWeekKey !== weekKey) {
          setWeeklyTask(null);
          setWeeklyCompleted(false);
          setWeeklyProof(null);
        }
      }
    };

    const interval = window.setInterval(checkDateRollover, 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkDateRollover();
    };
    window.addEventListener('focus', checkDateRollover);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', checkDateRollover);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [todayKey, weekKey]);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'leaderboard' && activeTab !== 'leaderboard') {
      setActiveTab('leaderboard');
    }
  }, [searchParams, activeTab]);

  // Fetch user profile + current week's cumulative GPS run telemetry
  const refreshRunTelemetry = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) return null;

    try {
      const docRef = doc(db, 'users', user.uid);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const uData = snap.data();
        setUserName(uData.name?.split(' ')[0] || 'Runner');
        if (typeof uData.runningLevel === 'string' && uData.runningLevel.trim()) {
          setRunnerLevel(uData.runningLevel);
        }
        if (typeof uData.weeklyGoalKm === 'number' && uData.weeklyGoalKm > 0) {
          setWeeklyGoalKm(uData.weeklyGoalKm);
        }
        if (uData.country) {
          localStorage.setItem('rt_user_country', uData.country);
        }
        const firestoreDateMatch =
          typeof uData.todayKey === 'string' &&
          normalizeDateKey(uData.todayKey) === todayKey;
        if (firestoreDateMatch && Array.isArray(uData.todayCompletedIds) && uData.todayCompletedIds.length > 0) {
          setCompletedTaskIds((prev) => Array.from(new Set([...prev, ...uData.todayCompletedIds])));
        }
      }

      const allRunsRef = collection(db, 'users', user.uid, 'runs');
      const allRunsSnap = await getDocs(allRunsRef);
      let totalDist = 0;
      let recentDist = 0;
      let soloRunsCount = 0;
      let duoRunsCount = 0;
      let soloDistance = 0;
      let duoDistance = 0;
      let totalDuration = 0;
      let totalSteps = 0;

      let weekRunDist = 0;
      let weekRunSec = 0;
      let weekRunsCount = 0;

      const now = Date.now();
      const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

      allRunsSnap.forEach((d) => {
        const rd = d.data();
        const runDist = typeof rd.distance === 'number' && isFinite(rd.distance) ? rd.distance : 0;
        const runDurSec = typeof rd.duration === 'number' && isFinite(rd.duration) ? rd.duration : 0;
        const isDuo = rd.mode === 'duo' || rd.type === 'duo' || Boolean(rd.duoPartnerId);
        totalDist += runDist;
        totalDuration += runDurSec;
        totalSteps += rd.steps || 0;
        if (isDuo) {
          duoRunsCount += 1;
          duoDistance += runDist;
        } else {
          soloRunsCount += 1;
          soloDistance += runDist;
        }
        if ((rd.date || 0) >= sevenDaysAgo) {
          recentDist += runDist;
        }

        // Count all valid human GPS runs inside the current Mon–Sun week
        if (isTimestampInWeek(rd.date, weekKey)) {
          const avgSpeedKmh = runDurSec > 30 ? runDist / (runDurSec / 3600) : 0;
          const isValidHumanRun = runDist <= 0.1 || avgSpeedKmh === 0 || avgSpeedKmh <= 26;
          if (isValidHumanRun) {
            weekRunDist += runDist;
            weekRunSec += runDurSec;
            weekRunsCount += 1;
          }
        }
      });

      setRecentDistance(Math.round(recentDist * 10) / 10);

      // Sync real aggregated records onto user document for leaderboard ranking
      await setDoc(
        doc(db, 'users', user.uid),
        {
          totalDistance: Math.round(totalDist * 100) / 100,
          runsCount: allRunsSnap.size,
          soloRunsCount,
          duoRunsCount,
          soloDistance: Math.round(soloDistance * 100) / 100,
          duoDistance: Math.round(duoDistance * 100) / 100,
          totalDuration: Math.round(totalDuration),
          totalSteps: Math.round(totalSteps)
        },
        { merge: true }
      ).catch(() => {});

      const telemetry: WeeklyRunTelemetry = {
        runDistanceKm: Math.round(weekRunDist * 100) / 100,
        runMinutes: Math.round(weekRunSec / 60),
        runsCount: weekRunsCount
      };
      setWeeklyTelemetry(telemetry);
      return telemetry;
    } catch {
      return null;
    }
  }, [todayKey, weekKey]);

  // Load locked Weekly Running Task (per weekKey) + locked 3 Daily Tasks (per todayKey)
  useEffect(() => {
    const user = auth.currentUser;
    if (!user) return;

    // 1. Weekly Running Task cache + completion
    const weeklyCacheKey = `rt_weekly_task_v1_${user.uid}_${weekKey}`;
    const weeklyDoneKey = `rt_weekly_completed_v1_${user.uid}_${weekKey}`;
    const weeklyProofKey = `rt_weekly_proof_v1_${user.uid}_${weekKey}`;

    try {
      const savedWeeklyTask = localStorage.getItem(weeklyCacheKey);
      if (savedWeeklyTask) {
        setWeeklyTask(JSON.parse(savedWeeklyTask));
      } else {
        const generatedWeekly = generateWeeklyRunningTask({
          runnerLevel,
          weeklyGoalKm,
          recentDistance,
          date: todayKey
        });
        setWeeklyTask(generatedWeekly);
        localStorage.setItem(weeklyCacheKey, JSON.stringify(generatedWeekly));
      }
    } catch {
      setWeeklyTask(
        generateWeeklyRunningTask({
          runnerLevel,
          weeklyGoalKm,
          recentDistance,
          date: todayKey
        })
      );
    }

    try {
      setWeeklyCompleted(localStorage.getItem(weeklyDoneKey) === '1');
    } catch {
      setWeeklyCompleted(false);
    }

    try {
      const savedProof = localStorage.getItem(weeklyProofKey);
      setWeeklyProof(savedProof ? JSON.parse(savedProof) : null);
    } catch {
      setWeeklyProof(null);
    }

    // 2. Daily Tasks completion & proofs
    try {
      const savedCompleted = localStorage.getItem(`rt_completed_tasks_v5_${user.uid}_${todayKey}`);
      setCompletedTaskIds(savedCompleted ? JSON.parse(savedCompleted) : []);
    } catch {
      setCompletedTaskIds([]);
    }

    try {
      const savedProofs = localStorage.getItem(`rt_verified_proofs_v5_${user.uid}_${todayKey}`);
      setVerifiedProofs(savedProofs ? JSON.parse(savedProofs) : {});
    } catch {
      setVerifiedProofs({});
    }

    try {
      const savedSlots = localStorage.getItem(`rt_awarded_slots_v5_${user.uid}_${todayKey}`);
      setAwardedCategories(savedSlots ? JSON.parse(savedSlots) : []);
    } catch {
      setAwardedCategories([]);
    }

    // 3. Daily Tasks cache (3 workout/recovery tasks for today)
    const cachedTasksKey = `rt_daily_tasks_v5_${user.uid}_${todayKey}`;
    try {
      const cached = localStorage.getItem(cachedTasksKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.data && normalizeDateKey(parsed.data.dateKey || todayKey) === todayKey) {
          setTaskData(parsed.data);
        }
      }
    } catch {
      // Ignore cache errors
    }

    refreshRunTelemetry();
  }, [todayKey, weekKey, refreshRunTelemetry]);

  // Refresh telemetry when returning to this tab/page so GPS runs auto-verify weekly run task
  useEffect(() => {
    const onFocus = () => {
      refreshRunTelemetry();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshRunTelemetry]);

  const isFetchingRef = useRef(false);

  // Generates 1 locked set of 3 daily workout & recovery tasks for today; refreshes tomorrow
  const loadDailyTasks = useCallback(async () => {
    const user = auth.currentUser;
    if (!user || isFetchingRef.current) return;

    const cachedTasksKey = `rt_daily_tasks_v5_${user.uid}_${todayKey}`;
    try {
      const cached = localStorage.getItem(cachedTasksKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.data && normalizeDateKey(parsed.data.dateKey || todayKey) === todayKey) {
          setTaskData(parsed.data);
          return;
        }
      }
    } catch {
      // ignore
    }

    const excludeTitles = loadRecentTaskTitles(todayKey);
    const recommendedVibe = dayMicrocycle.recommendedVibe;

    isFetchingRef.current = true;
    setLoading(true);

    try {
      const response = await fetch('/api/generate-daily-tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vibeId: recommendedVibe,
          runnerLevel,
          weeklyGoalKm,
          recentDistance,
          runnerName: userName || 'Runner',
          forceRefresh: false,
          refreshSeed: 0,
          excludeTitles,
          date: todayKey
        })
      });

      const resData = await response.json();
      if (resData && resData.data) {
        const filteredTasks = Array.isArray(resData.data.tasks)
          ? resData.data.tasks
              .filter((t: DailyTaskItem) => ALLOWED_DAILY_CATEGORIES.has((t.category || '').toLowerCase()))
              .slice(0, 3)
          : [];

        const cleanData: DailyTaskData =
          filteredTasks.length === 3
            ? { ...resData.data, tasks: filteredTasks }
            : generateDailyRunnerTasks({
                vibeId: recommendedVibe,
                runnerLevel,
                recentDistance,
                date: todayKey,
                refreshSeed: 0,
                excludeTitles
              });

        setTaskData(cleanData);
        recordTaskTitlesToHistory(todayKey, cleanData.tasks);
        try {
          localStorage.setItem(
            cachedTasksKey,
            JSON.stringify({
              data: cleanData,
              source: resData.source
            })
          );
        } catch {
          // ignore
        }
      }
    } catch {
      const offlinePlan = generateDailyRunnerTasks({
        vibeId: recommendedVibe,
        runnerLevel,
        recentDistance,
        date: todayKey,
        refreshSeed: 0,
        excludeTitles
      });
      setTaskData(offlinePlan);
      recordTaskTitlesToHistory(todayKey, offlinePlan.tasks);
      try {
        localStorage.setItem(
          cachedTasksKey,
          JSON.stringify({
            data: offlinePlan,
            source: 'curated'
          })
        );
      } catch {
        // ignore
      }
    } finally {
      setLoading(false);
      isFetchingRef.current = false;
    }
  }, [todayKey, dayMicrocycle.recommendedVibe, runnerLevel, weeklyGoalKm, recentDistance, userName]);

  useEffect(() => {
    if (!taskData && !loading) {
      loadDailyTasks();
    }
  }, [taskData, loading, loadDailyTasks]);

  /**
   * Commit verified completion for the Weekly Running Task (stays locked until next Monday).
   */
  const commitWeeklyRunCompletion = useCallback(
    async (task: DailyTaskItem, proof: VerifiedProofRecord) => {
      const user = auth.currentUser;
      if (!user || weeklyCompleted) return;

      setWeeklyCompleted(true);
      setWeeklyProof(proof);

      try {
        localStorage.setItem(`rt_weekly_completed_v1_${user.uid}_${weekKey}`, '1');
        localStorage.setItem(`rt_weekly_proof_v1_${user.uid}_${weekKey}`, JSON.stringify(proof));
      } catch {
        // ignore storage quota errors
      }

      const xpDelta = task.xp || 200;
      triggerToast(`Weekly Run Goal Completed! +${xpDelta} XP earned.`);

      try {
        const uRef = doc(db, 'users', user.uid);
        const uSnap = await getDoc(uRef);
        const uData = uSnap.exists() ? uSnap.data() : {};

        await setDoc(
          uRef,
          {
            totalXp: Math.max(0, (uData.totalXp || 0) + xpDelta),
            totalTasksCompleted: Math.max(0, (uData.totalTasksCompleted || 0) + 1)
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Failed to sync weekly task completion to firestore:', err);
      }
    },
    [weeklyCompleted, weekKey, triggerToast]
  );

  /**
   * Commit verified completion for one of today's 3 Daily Workout / Recovery Tasks.
   */
  const commitVerifiedDailyTask = useCallback(
    async (task: DailyTaskItem, proof: VerifiedProofRecord, silent = false) => {
      const user = auth.currentUser;
      if (!user) return;

      const catKey = (task.category || 'other').toLowerCase();
      const alreadyTaskDone = completedTaskIds.includes(task.id);
      const alreadyCategoryRewarded = awardedCategories.includes(catKey);

      if (alreadyTaskDone && verifiedProofs[task.id]) return;

      const updatedIds = alreadyTaskDone ? completedTaskIds : [...completedTaskIds, task.id];
      const updatedProofs: Record<string, VerifiedProofRecord> = {
        ...verifiedProofs,
        [task.id]: proof,
        [`slot:${catKey}`]: proof
      };
      const updatedSlots = alreadyCategoryRewarded
        ? awardedCategories
        : [...awardedCategories, catKey];

      setCompletedTaskIds(updatedIds);
      setVerifiedProofs(updatedProofs);
      setAwardedCategories(updatedSlots);

      try {
        localStorage.setItem(`rt_completed_tasks_v5_${user.uid}_${todayKey}`, JSON.stringify(updatedIds));
        localStorage.setItem(`rt_verified_proofs_v5_${user.uid}_${todayKey}`, JSON.stringify(updatedProofs));
        localStorage.setItem(`rt_awarded_slots_v5_${user.uid}_${todayKey}`, JSON.stringify(updatedSlots));
      } catch {
        // ignore storage quota errors
      }

      const xpDelta = alreadyCategoryRewarded ? 0 : (task.xp || 0);
      if (!silent && xpDelta > 0) {
        triggerToast(`Verified! +${xpDelta} Runner XP earned.`);
      }

      // Sync verified daily completion to Firestore for live leaderboard
      const dailyTasksNow = (taskData?.tasks || [])
        .filter((t) => ALLOWED_DAILY_CATEGORIES.has((t.category || '').toLowerCase()))
        .slice(0, 3);
      const dailyCompletedNow = dailyTasksNow.filter(
        (t) => updatedIds.includes(t.id) || updatedSlots.includes((t.category || '').toLowerCase())
      ).length;
      const dailyTotalNow = dailyTasksNow.length || 3;
      const isAllDailyDone = dailyCompletedNow >= dailyTotalNow && dailyTotalNow > 0;

      try {
        const uRef = doc(db, 'users', user.uid);
        const uSnap = await getDoc(uRef);
        const uData = uSnap.exists() ? uSnap.data() : {};

        const prevStreak = uData.taskStreak || 0;
        let newStreak = prevStreak;
        if (isAllDailyDone && uData.lastTaskDate !== todayKey) {
          newStreak = prevStreak + 1;
        }

        await setDoc(
          uRef,
          {
            todayCompletedCount: dailyCompletedNow,
            todayTotalTasks: dailyTotalNow,
            todayCompletedAll: isAllDailyDone,
            todayKey,
            todayCompletedIds: updatedIds,
            lastTaskDate: isAllDailyDone ? todayKey : (uData.lastTaskDate || ''),
            totalXp: Math.max(0, (uData.totalXp || 0) + xpDelta),
            totalTasksCompleted: Math.max(0, (uData.totalTasksCompleted || 0) + (xpDelta > 0 ? 1 : 0)),
            taskStreak: newStreak
          },
          { merge: true }
        );
      } catch (err) {
        console.error('Failed to sync verified task status to firestore:', err);
      }
    },
    [completedTaskIds, awardedCategories, verifiedProofs, todayKey, taskData, triggerToast]
  );

  // Auto-verify Weekly Running Task whenever cumulative Mon–Sun GPS distance reaches the weekly target
  useEffect(() => {
    const user = auth.currentUser;
    if (!user || !weeklyTask || weeklyCompleted) return;

    const targetKm = weeklyTask.targetDistanceKm || 5;
    if (targetKm > 0 && weeklyTelemetry.runDistanceKm >= targetKm * 0.95) {
      commitWeeklyRunCompletion(weeklyTask, {
        taskId: weeklyTask.id,
        category: 'run',
        method: 'gps_run',
        verifiedAt: Date.now(),
        distanceKm: weeklyTelemetry.runDistanceKm,
        durationSec: weeklyTelemetry.runMinutes * 60,
        summary: `${weeklyTelemetry.runDistanceKm.toFixed(2)} km covered this week`
      });
    }
  }, [weeklyTelemetry, weeklyTask, weeklyCompleted, commitWeeklyRunCompletion]);

  const handlePoseVerified = (result: LivePoseVerificationResult) => {
    if (!activePoseModal) return;
    const { task } = activePoseModal;
    setActivePoseModal(null);
    commitVerifiedDailyTask(task, {
      taskId: task.id,
      category: task.category,
      method: 'cv_pose',
      verifiedAt: Date.now(),
      exercise: result.exercise,
      reps: result.repsCompleted,
      holdSeconds: result.holdSeconds,
      durationSec: result.durationSec,
      summary: `${result.summary} • Live AI Vision`
    });
  };

  const handleTimerVerified = (result: GuidedTimerVerificationResult) => {
    if (!activeTimerModal) return;
    const { task } = activeTimerModal;
    setActiveTimerModal(null);
    commitVerifiedDailyTask(task, {
      taskId: task.id,
      category: task.category,
      method: 'guided_timer',
      verifiedAt: Date.now(),
      durationSec: result.durationSec,
      summary: result.summary
    });
  };

  const dailyTasksList = (taskData?.tasks || [])
    .filter((t) => ALLOWED_DAILY_CATEGORIES.has((t.category || '').toLowerCase()))
    .slice(0, 3);

  const isDailyTaskVerified = (task: DailyTaskItem): boolean => {
    const cat = (task.category || '').toLowerCase();
    return completedTaskIds.includes(task.id) || awardedCategories.includes(cat);
  };

  const getDailyTaskProof = (task: DailyTaskItem): VerifiedProofRecord | null => {
    const cat = (task.category || '').toLowerCase();
    return verifiedProofs[task.id] || verifiedProofs[`slot:${cat}`] || null;
  };

  const dailyCompletedCount = dailyTasksList.filter((t) => isDailyTaskVerified(t)).length;
  const dailyTotalCount = dailyTasksList.length || 3;
  const totalCompletedCount = dailyCompletedCount + (weeklyCompleted ? 1 : 0);
  const totalCount = dailyTotalCount + 1;
  const progressPercent = Math.round((totalCompletedCount / (totalCount || 1)) * 100);

  const earnedXp =
    dailyTasksList
      .filter((t) => isDailyTaskVerified(t))
      .reduce((sum, t) => sum + (t.xp || 0), 0) +
    (weeklyCompleted && weeklyTask ? weeklyTask.xp || 0 : 0);
  const totalPossibleXp =
    dailyTasksList.reduce((sum, t) => sum + (t.xp || 0), 0) + (weeklyTask?.xp || 0);

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'run':
        return <Footprints size={13} strokeWidth={1.6} className="text-[#A1A1AA]" />;
      case 'warmup':
        return <Zap size={13} strokeWidth={1.6} className="text-[#A1A1AA]" />;
      case 'strength':
        return <Dumbbell size={13} strokeWidth={1.6} className="text-[#A1A1AA]" />;
      case 'recovery':
        return <HeartPulse size={13} strokeWidth={1.6} className="text-[#A1A1AA]" />;
      default:
        return <Flame size={13} strokeWidth={1.6} className="text-[#A1A1AA]" />;
    }
  };

  const weeklyTargetKm = weeklyTask?.targetDistanceKm || 5;
  const weeklyRunRatio = weeklyTargetKm > 0 ? Math.min(1, weeklyTelemetry.runDistanceKm / weeklyTargetKm) : 0;

  return (
    <div className="flex flex-col min-h-full pb-10 bg-[#0A0A0A] text-white">
      <TopAppBar
        title="Tasks"
        rightElement={
          <div
            onClick={() => navigate('/profile')}
            className="cursor-pointer relative flex items-center group"
            title="Profile & Settings"
          >
            <RtAvatar src={auth.currentUser?.photoURL || ''} size={36} />
          </div>
        }
      />

      <div className="px-4 sm:px-6 mt-3">
        {/* Date & Daily Cycle Sub-header */}
        <div className="flex items-center justify-between gap-2 text-[12px] text-[#71717A] font-medium mb-3.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Calendar size={14} strokeWidth={1.6} className="text-[#A1A1AA] shrink-0" />
            <span className="truncate">{formattedDate}</span>
          </div>
          <span className="text-[11px] font-medium text-[#D4D4D8] truncate tracking-wide">
            {taskData?.dayCycleLabel || dayMicrocycle.cycleLabel}
          </span>
        </div>

        {/* Segmented Tabs: Quests vs Leaderboard */}
        <div className="grid grid-cols-2 p-1 rounded-full bg-[#141414] border border-[#262626] mb-5 gap-1">
          <button
            onClick={() => {
              setActiveTab('quests');
              setSearchParams({});
            }}
            className={`h-10 px-3 rounded-full text-[13px] transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
              activeTab === 'quests'
                ? 'bg-[#2554C6] text-white font-semibold'
                : 'text-[#A1A1AA] hover:text-white font-medium'
            }`}
          >
            <CheckCircle2 size={14} strokeWidth={1.75} className="shrink-0" />
            <span className="truncate">Quests</span>
            <span className="font-dotted text-[12px] font-bold opacity-80 shrink-0">
              {totalCompletedCount}/{totalCount}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('leaderboard');
              setSearchParams({ tab: 'leaderboard' });
            }}
            className={`h-10 px-3 rounded-full text-[13px] transition-colors flex items-center justify-center gap-1.5 min-w-0 cursor-pointer ${
              activeTab === 'leaderboard'
                ? 'bg-[#2554C6] text-white font-semibold'
                : 'text-[#A1A1AA] hover:text-white font-medium'
            }`}
          >
            <Trophy size={14} strokeWidth={1.75} className="shrink-0" />
            <span className="truncate">Leaderboard</span>
          </button>
        </div>

        {/* TAB 1: WEEKLY RUNNING TASK + 3 DAILY WORKOUT TASKS */}
        {activeTab === 'quests' ? (
          <>
            {/* Minimal Monochrome Quest Summary Card */}
            <div className="bg-[#141414] border border-[#262626] rounded-[20px] p-5 mb-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#71717A]">
                    Verified Progress
                  </p>
                  <h2 className="font-display text-[18px] font-semibold text-white leading-snug mt-0.5 truncate">
                    {taskData?.theme || 'Weekly Run & Daily Conditioning'}
                  </h2>
                </div>
                <span className="font-dotted text-[18px] font-bold text-white shrink-0">
                  {progressPercent}%
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-[14px] bg-[#1C1C1E] border border-[#262626] p-3">
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
                    <CheckCircle2 size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
                    <span>Completed</span>
                  </span>
                  <div className="font-dotted text-[16px] font-bold text-white mt-1 leading-none">
                    {totalCompletedCount}/{totalCount}
                  </div>
                </div>
                <div className="rounded-[14px] bg-[#1C1C1E] border border-[#262626] p-3">
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
                    <Footprints size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
                    <span>Weekly GPS</span>
                  </span>
                  <div className="font-dotted text-[16px] font-bold text-white mt-1 leading-none">
                    {weeklyTelemetry.runDistanceKm.toFixed(1)}
                    <span className="font-sans text-[10.5px] text-[#71717A] ml-0.5">km</span>
                  </div>
                </div>
                <div className="rounded-[14px] bg-[#1C1C1E] border border-[#262626] p-3">
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-[#71717A]">
                    <Zap size={11} strokeWidth={1.6} className="text-[#A1A1AA]" />
                    <span>Verified XP</span>
                  </span>
                  <div className="font-dotted text-[16px] font-bold text-white mt-1 leading-none">
                    {earnedXp}/{totalPossibleXp}
                  </div>
                </div>
              </div>

              <div className="w-full h-1.5 rounded-full bg-[#262626] overflow-hidden">
                <div
                  className="h-full rounded-full bg-white transition-all duration-500"
                  style={{
                    width: `${Math.max(progressPercent > 0 ? 5 : 0, progressPercent)}%`,
                  }}
                />
              </div>

              {taskData?.quote && (
                <p className="text-[12px] italic text-[#A1A1AA] pl-3 border-l-2 border-[#3F3F46] leading-relaxed">
                  &ldquo;{taskData.quote}&rdquo;
                </p>
              )}

              <button
                type="button"
                onClick={() => {
                  setActiveTab('leaderboard');
                  setSearchParams({ tab: 'leaderboard' });
                }}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[14px] bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 text-[12px] text-white font-medium min-w-0">
                  <Trophy size={14} strokeWidth={1.6} className="text-[#A1A1AA] shrink-0" />
                  <span className="truncate">
                    {totalCompletedCount === totalCount && totalCount > 0
                      ? 'All quests verified · View leaderboard'
                      : `Weekly ${weeklyCompleted ? 1 : 0}/1 · Daily ${dailyCompletedCount}/${dailyTotalCount}`}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-white shrink-0 ml-2">
                  <span>Ranks</span>
                  <ArrowRight size={13} strokeWidth={1.6} />
                </span>
              </button>
            </div>

            {/* All Daily Tasks Completed Celebration */}
            {dailyCompletedCount === dailyTotalCount && dailyTotalCount > 0 && (
              <motion.div
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                className="p-4 rounded-[18px] bg-[#141414] border border-[#3F3F46] mb-5 flex items-center gap-3.5"
              >
                <div className="w-10 h-10 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center shrink-0">
                  <Award size={18} strokeWidth={1.75} />
                </div>
                <div>
                  <h4 className="text-[14.5px] font-semibold text-white">
                    All 3 Daily Tasks Completed
                  </h4>
                  <p className="text-[12px] text-[#A1A1AA]">
                    +{earnedXp} XP synced. Fresh daily workout tasks unlock tomorrow.
                  </p>
                </div>
              </motion.div>
            )}

            {/* 1. WEEKLY TASK SECTION */}
            {weeklyTask && (
              <div className="space-y-3 mb-7">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <Footprints size={15} strokeWidth={1.6} className="text-white" />
                      <h3 className="font-display text-[16.5px] font-semibold text-white">
                        Weekly Task
                      </h3>
                    </div>
                    <p className="text-[11.5px] text-[#71717A] mt-0.5">
                      {weekRangeLabel} · Running goal refreshes every Monday
                    </p>
                  </div>
                </div>

                <div
                  className={`bg-[#141414] rounded-[20px] p-5 text-white border transition-colors ${
                    weeklyCompleted ? 'border-[#52525B]' : 'border-[#262626]'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`mt-0.5 w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                        weeklyCompleted
                          ? 'bg-white text-[#0A0A0A] border-white'
                          : 'bg-[#1C1C1E] text-white border-[#262626]'
                      }`}
                    >
                      {weeklyCompleted ? (
                        <CheckCircle2 size={18} strokeWidth={1.75} />
                      ) : (
                        <Footprints size={17} strokeWidth={1.6} />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-[11px] font-medium text-[#A1A1AA] inline-flex items-center gap-1.5">
                          <span>Weekly Run Goal</span>
                        </span>
                        <span className="font-dotted text-[13.5px] font-bold text-white">
                          +{weeklyTask.xp} XP
                        </span>
                      </div>

                      <h4 className="font-display text-[17.5px] font-semibold leading-snug text-white mb-1.5">
                        {weeklyTask.title}
                      </h4>

                      <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed mb-4">
                        {weeklyTask.description}
                      </p>

                      {weeklyCompleted && (
                        <div className="text-[12px] font-medium text-white bg-[#1C1C1E] border border-[#3F3F46] rounded-[14px] px-3.5 py-2.5 flex items-center gap-2">
                          <CheckCircle2 size={15} strokeWidth={1.75} className="shrink-0" />
                          <span>
                            {weeklyProof?.summary || 'Completed this week · New weekly run goal next Monday'}
                          </span>
                        </div>
                      )}

                      {!weeklyCompleted && (
                        <>
                          <div className="rounded-[14px] bg-[#1C1C1E] border border-[#262626] px-4 py-3 mb-3.5">
                            <div className="flex items-center justify-between text-[12px] mb-2">
                              <span className="text-[#A1A1AA]">
                                This Week&apos;s Distance
                              </span>
                              <span className="font-dotted text-[15px] font-bold text-white">
                                {weeklyTelemetry.runDistanceKm.toFixed(2)} / {weeklyTargetKm} km
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-[#262626] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-white transition-all duration-300"
                                style={{
                                  width: `${Math.round(weeklyRunRatio * 100)}%`,
                                }}
                              />
                            </div>
                          </div>

                          {weeklyTask.tips && (
                            <div className="text-[11.5px] text-[#A1A1AA] bg-[#1C1C1E] border border-[#262626] rounded-[14px] px-3.5 py-2.5 mb-4 flex items-start gap-1.5">
                              <span className="font-semibold text-white shrink-0">Tip:</span>
                              <span>{weeklyTask.tips}</span>
                            </div>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                            <span className="font-dotted text-[13px] font-bold text-[#71717A]">
                              {weeklyTargetKm} km target
                            </span>

                            <button
                              onClick={() => navigate(`/run?mode=solo&target=${weeklyTargetKm}km`)}
                              className="h-10 px-5 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[13px] font-semibold flex items-center gap-1.5 ml-auto cursor-pointer active:scale-[0.98] transition-all"
                            >
                              <Play size={12} fill="currentColor" />
                              <span>Start GPS Run</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2. DAILY TASKS SECTION */}
            <div className="space-y-3">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Flame size={15} strokeWidth={1.6} className="text-white" />
                    <h3 className="font-display text-[16.5px] font-semibold text-white">
                      Daily Tasks
                    </h3>
                  </div>
                  <p className="text-[11.5px] text-[#71717A] mt-0.5">
                    3 workout &amp; recovery tasks · Refreshes automatically every day
                  </p>
                </div>
                {loading && (
                  <span className="text-[11.5px] text-[#71717A] flex items-center gap-1 shrink-0">
                    <RotateCw size={12} strokeWidth={1.6} className="animate-spin text-white" />
                    <span>Syncing...</span>
                  </span>
                )}
              </div>

              {dailyTasksList.map((task, idx) => {
                const isCompleted = isDailyTaskVerified(task);
                const proof = getDailyTaskProof(task);
                const plan = resolveTaskVerification(task);
                const cat = (task.category || '').toLowerCase();
                const isPoseCategory = cat === 'warmup' || cat === 'strength';
                const isRecoveryCategory = cat === 'recovery';

                const cvSpec = plan.cvExercise ? CV_EXERCISES[plan.cvExercise] : null;
                const cvTargetLabel = cvSpec
                  ? cvSpec.mode === 'hold'
                    ? `${plan.targetHoldSec || cvSpec.defaultTarget}s ${cvSpec.shortLabel}`
                    : `${plan.targetReps || cvSpec.defaultTarget} ${cvSpec.shortLabel}`
                  : 'Live CV';

                return (
                  <div
                    key={task.id || idx}
                    className={`rounded-[20px] p-4 sm:p-5 bg-[#141414] border transition-colors ${
                      isCompleted ? 'border-[#3F3F46] opacity-90' : 'border-[#262626]'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <div
                        className={`mt-0.5 w-10 h-10 rounded-full flex items-center justify-center shrink-0 border ${
                          isCompleted
                            ? 'bg-white text-[#0A0A0A] border-white'
                            : 'bg-[#1C1C1E] text-white border-[#262626]'
                        }`}
                      >
                        {isCompleted ? (
                          <CheckCircle2 size={17} strokeWidth={1.75} />
                        ) : isPoseCategory ? (
                          <Camera size={16} strokeWidth={1.6} />
                        ) : (
                          <Timer size={16} strokeWidth={1.6} />
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium capitalize text-[#71717A]">
                            {getCategoryIcon(cat)}
                            <span>{cat}</span>
                          </span>

                          <span className="font-dotted text-[13px] font-bold text-[#D4D4D8]">
                            +{task.xp} XP
                          </span>
                        </div>

                        <h4 className="text-[15px] font-semibold leading-snug mb-1 text-white">
                          {task.title}
                        </h4>

                        <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed mb-3">
                          {task.description}
                        </p>

                        {isCompleted && (
                          <div className="text-[11.5px] font-medium text-white bg-[#1C1C1E] border border-[#3F3F46] rounded-[14px] px-3.5 py-2 flex items-center gap-2">
                            <CheckCircle2 size={14} strokeWidth={1.75} className="shrink-0" />
                            <span>{proof?.summary || 'Completed today · Next task tomorrow'}</span>
                          </div>
                        )}

                        {task.tips && !isCompleted && (
                          <div className="text-[11.5px] text-[#A1A1AA] bg-[#1C1C1E] border border-[#262626] rounded-[14px] px-3 py-2 mb-3 flex items-start gap-1.5">
                            <span className="font-semibold text-white shrink-0">Tip:</span>
                            <span>{task.tips}</span>
                          </div>
                        )}

                        {!isCompleted && (
                          <div className="flex items-center justify-between gap-2 pt-1.5 flex-wrap">
                            <div className="flex items-center font-dotted text-[12.5px] font-bold text-[#71717A]">
                              {isPoseCategory && <span>{cvTargetLabel}</span>}
                              {isRecoveryCategory && <span>{formatTimerMMSS(plan.timerDurationSec)} guided</span>}
                            </div>

                            {isPoseCategory && (
                              <div className="flex items-center gap-2 ml-auto flex-wrap justify-end">
                                <button
                                  onClick={() => setActiveTimerModal({ task, plan })}
                                  className="h-9 px-3.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#D4D4D8] hover:text-white text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer transition-colors"
                                  title="Verify with focus-locked guided timer"
                                >
                                  <Timer size={13} strokeWidth={1.6} />
                                  <span>Timer</span>
                                </button>
                                <button
                                  onClick={() => setActivePoseModal({ task, plan })}
                                  className="h-9 px-4 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                                >
                                  <Camera size={13} strokeWidth={1.75} />
                                  <span>Live AI Check</span>
                                </button>
                              </div>
                            )}

                            {isRecoveryCategory && (
                              <button
                                onClick={() => setActiveTimerModal({ task, plan })}
                                className="h-9 px-4 rounded-full bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold flex items-center gap-1.5 ml-auto cursor-pointer transition-colors"
                              >
                                <Timer size={13} strokeWidth={1.75} />
                                <span>Start Timer ({formatTimerMMSS(plan.timerDurationSec)})</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          /* TAB 2: ATHLETE LEADERBOARD */
          <LeaderboardView
            todayKey={todayKey}
            onSwitchToQuests={() => {
              setActiveTab('quests');
              setSearchParams({});
            }}
          />
        )}
      </div>

      {/* Live On-Device Computer Vision Rep & Plank Tracker Modal */}
      {activePoseModal && (
        <LivePoseTrackerModal
          isOpen={true}
          taskTitle={activePoseModal.task.title}
          xpAmount={activePoseModal.task.xp}
          initialExercise={activePoseModal.plan.cvExercise || 'squats'}
          targetReps={activePoseModal.plan.targetReps}
          targetHoldSec={activePoseModal.plan.targetHoldSec}
          allowExerciseSwitch={true}
          onClose={() => setActivePoseModal(null)}
          onVerified={handlePoseVerified}
          onSwitchToTimer={() => {
            const current = activePoseModal;
            setActivePoseModal(null);
            if (current) setActiveTimerModal(current);
          }}
        />
      )}

      {/* Focus-Locked Guided Live Timer Modal */}
      {activeTimerModal && (
        <GuidedTimerModal
          isOpen={true}
          taskTitle={activeTimerModal.task.title}
          categoryLabel={
            activeTimerModal.task.category === 'recovery' ? 'Guided Recovery' : 'Guided Training'
          }
          xpAmount={activeTimerModal.task.xp}
          totalDurationSec={activeTimerModal.plan.timerDurationSec}
          steps={activeTimerModal.plan.guidedSteps}
          onClose={() => setActiveTimerModal(null)}
          onVerified={handleTimerVerified}
        />
      )}

      {/* Floating Single-Line Toast */}
      <AppToast message={toastMessage} position="bottom" />
    </div>
  );
}
