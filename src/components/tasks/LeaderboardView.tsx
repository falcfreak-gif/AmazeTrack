import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { auth, db } from '@/src/firebase/config';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, getDocs, doc, updateDoc, query, limit, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { CountryFlag } from '@/src/components/ui/CountryFlag';
import { CountryPickerModal } from '@/src/components/ui/CountryPickerModal';
import { detectUserCountry, getAthleteDeterministicCountry, getCountryName, CountryInfo } from '@/src/utils/countryUtils';
import { isRealAuthenticatedUserDoc } from '@/src/utils/userValidation';
import {
  aggregateRunDocs,
  calculateOverallLeaderboardScore,
  RunBreakdownStats,
} from '@/src/utils/leaderboardScore';
import { 
  Trophy, 
  Crown, 
  Flame, 
  Footprints, 
  CheckCircle2, 
  Zap, 
  Users, 
  UserPlus, 
  RotateCw,
  X,
  ChevronRight,
  ShieldCheck,
  Calendar,
  Globe
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface AthleteRecord {
  id: string;
  name: string;
  photoUrl?: string;
  country: string;
  createdAt?: number;
  totalTasksCompleted: number;
  totalXp: number;
  taskStreak: number;
  lastTaskDate?: string;
  todayCompletedCount: number;
  todayTotalTasks: number;
  todayCompletedAll: boolean;
  todayKey?: string;
  totalDistance: number;
  runsCount: number;
  soloRunsCount: number;
  duoRunsCount: number;
  eventFinishesCount: number;
  crewmatesCount: number;
  isCurrentUser: boolean;
}

type LeaderboardFilter = 'finishers' | 'xp' | 'distance';

function extractCrewmatesCount(data: Record<string, any>): number {
  const uniqueIds = new Set<string>();
  if (Array.isArray(data.crewmateIds)) {
    data.crewmateIds.forEach((id: unknown) => {
      if (typeof id === 'string' && id.trim()) uniqueIds.add(id.trim());
    });
  }
  if (Array.isArray(data.crewmates)) {
    data.crewmates.forEach((entry: any) => {
      if (typeof entry === 'string' && entry.trim()) {
        uniqueIds.add(entry.trim());
      } else if (entry && typeof entry.id === 'string' && entry.id.trim()) {
        uniqueIds.add(entry.id.trim());
      }
    });
  }
  return uniqueIds.size;
}

export function LeaderboardView({
  todayKey,
  onSwitchToQuests
}: {
  todayKey: string;
  onSwitchToQuests?: () => void;
}) {
  const navigate = useNavigate();
  const [athletes, setAthletes] = useState<AthleteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<LeaderboardFilter>('finishers');
  const [selectedAthlete, setSelectedAthlete] = useState<AthleteRecord | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);

  // Cache subcollection aggregations so periodic presence heartbeats do not cause redundant reads
  const runStatsCacheRef = useRef<Map<string, { key: string; stats: RunBreakdownStats }>>(new Map());
  const eventFinishesCacheRef = useRef<{ loaded: boolean; map: Map<string, number> }>({
    loaded: false,
    map: new Map(),
  });
  const selfCountryBackfilledRef = useRef<boolean>(false);

  const loadEventFinishesMap = useCallback(async (forceRefresh = false): Promise<Map<string, number>> => {
    if (eventFinishesCacheRef.current.loaded && !forceRefresh) {
      return eventFinishesCacheRef.current.map;
    }

    const finishesMap = new Map<string, number>();
    try {
      const eventsSnap = await getDocs(query(collection(db, 'events'), limit(40)));
      await Promise.all(
        eventsSnap.docs.map(async (eventDoc) => {
          try {
            const resultsSnap = await getDocs(collection(db, 'events', eventDoc.id, 'results'));
            resultsSnap.forEach((resDoc) => {
              const uid = resDoc.data()?.userId || resDoc.id;
              if (uid) {
                finishesMap.set(uid, (finishesMap.get(uid) || 0) + 1);
              }
            });
          } catch {
            // Skip inaccessible event results gracefully
          }
        })
      );
      eventFinishesCacheRef.current = { loaded: true, map: finishesMap };
    } catch {
      // Keep previous/empty map on transient failure
    }
    return eventFinishesCacheRef.current.map;
  }, []);

  const buildAthleteRecords = useCallback(
    async (
      docs: QueryDocumentSnapshot<DocumentData>[],
      forceRefreshSubcollections = false
    ): Promise<AthleteRecord[]> => {
      const currentUid = auth.currentUser?.uid;
      const detectedCountry = detectUserCountry();
      const eventFinishesMap = await loadEventFinishesMap(forceRefreshSubcollections);

      const validDocs = docs.filter((userDoc) =>
        isRealAuthenticatedUserDoc(userDoc.id, userDoc.data())
      );

      const records = await Promise.all(
        validDocs.map(async (userDoc): Promise<AthleteRecord> => {
          const data = userDoc.data();
          const userId = userDoc.id;
          const isSelf = userId === currentUid;

          const cachedRunsCount = typeof data.runsCount === 'number' ? data.runsCount : 0;
          const cachedTotalDist = typeof data.totalDistance === 'number' ? data.totalDistance : 0;
          const cachedSoloRuns = typeof data.soloRunsCount === 'number' ? data.soloRunsCount : 0;
          const cachedDuoRuns = typeof data.duoRunsCount === 'number' ? data.duoRunsCount : 0;
          const cachedSoloDist = typeof data.soloDistance === 'number' ? data.soloDistance : 0;
          const cachedDuoDist = typeof data.duoDistance === 'number' ? data.duoDistance : 0;
          const cachedDuration = typeof data.totalDuration === 'number' ? data.totalDuration : 0;
          const cachedSteps = typeof data.totalSteps === 'number' ? data.totalSteps : 0;

          const cacheKey = `${cachedRunsCount}:${Math.round(cachedTotalDist * 100)}:${cachedSoloRuns}:${cachedDuoRuns}:${cachedSteps}`;
          let runStats = runStatsCacheRef.current.get(userId);

          if (!runStats || runStats.key !== cacheKey || forceRefreshSubcollections) {
            try {
              const runsSnap = await getDocs(collection(db, 'users', userId, 'runs'));
              const aggregated = aggregateRunDocs(runsSnap.docs.map((rd) => rd.data()));
              runStats = { key: cacheKey, stats: aggregated };
              runStatsCacheRef.current.set(userId, runStats);
            } catch {
              runStats = {
                key: cacheKey,
                stats: {
                  soloRunsCount: cachedSoloRuns,
                  duoRunsCount: cachedDuoRuns,
                  soloDistanceKm: cachedSoloDist,
                  duoDistanceKm: cachedDuoDist,
                  totalDistanceKm: cachedTotalDist,
                  runsCount: cachedRunsCount,
                  totalDurationSec: cachedDuration,
                  totalSteps: cachedSteps,
                },
              };
            }
          }

          const s = runStats.stats;
          const soloRunsCount = Math.max(cachedSoloRuns, s.soloRunsCount);
          const duoRunsCount = Math.max(cachedDuoRuns, s.duoRunsCount);
          const soloDistanceKm = Math.max(cachedSoloDist, s.soloDistanceKm);
          const duoDistanceKm = Math.max(cachedDuoDist, s.duoDistanceKm);
          const totalDist = Math.round(
            Math.max(cachedTotalDist, s.totalDistanceKm, soloDistanceKm + duoDistanceKm) * 100
          ) / 100;
          const runsCnt = Math.max(cachedRunsCount, s.runsCount, soloRunsCount + duoRunsCount);
          const totalDurationSec = Math.max(cachedDuration, s.totalDurationSec);
          const totalSteps = Math.max(cachedSteps, s.totalSteps);

          const isToday = Boolean(data.todayKey) && (
            data.todayKey === todayKey ||
            data.todayKey.replace(/-(\d)(?=-|$)/g, '-0$1') === todayKey.replace(/-(\d)(?=-|$)/g, '-0$1')
          );
          const todayDone = isToday ? (data.todayCompletedCount || 0) : 0;
          const todayTotal = isToday ? (data.todayTotalTasks || 0) : 0;
          const todayAll = isToday
            ? (data.todayCompletedAll === true || (todayDone > 0 && todayDone >= todayTotal))
            : false;

          const totalTasksCompleted = Math.max(
            typeof data.totalTasksCompleted === 'number' ? data.totalTasksCompleted : 0,
            todayDone
          );
          const taskStreak = typeof data.taskStreak === 'number'
            ? data.taskStreak
            : (todayAll ? 1 : 0);
          const rawTaskXp = typeof data.totalXp === 'number' ? data.totalXp : (todayDone * 60);

          const eventFinishesCount = Math.max(
            typeof data.eventFinishesCount === 'number' ? data.eventFinishesCount : 0,
            eventFinishesMap.get(userId) || 0
          );
          const crewmatesCount = extractCrewmatesCount(data);

          // Unified all-activity leaderboard score combining Solo Runs, Duo Runs, Effort, Tasks, Events & Crew
          const overallScore = calculateOverallLeaderboardScore({
            soloRunsCount,
            duoRunsCount,
            soloDistanceKm,
            duoDistanceKm,
            totalDistanceKm: totalDist,
            runsCount: runsCnt,
            totalDurationSec,
            totalSteps,
            taskXp: rawTaskXp,
            totalTasksCompleted,
            taskStreak,
            todayCompletedCount: todayDone,
            todayCompletedAll: todayAll,
            eventFinishesCount,
            crewmatesCount,
          });

          const athleteCountry =
            data.country || (isSelf ? detectedCountry : getAthleteDeterministicCountry(userId));

          // Auto-persist detected country once if user doc doesn't have it saved yet
          if (isSelf && !data.country && currentUid && !selfCountryBackfilledRef.current) {
            selfCountryBackfilledRef.current = true;
            updateDoc(doc(db, 'users', currentUid), { country: athleteCountry }).catch(() => {});
          }

          return {
            id: userId,
            name: data.name || (isSelf ? (auth.currentUser?.displayName || 'Athlete') : 'Runner'),
            photoUrl: data.photoUrl || (isSelf ? (auth.currentUser?.photoURL || '') : ''),
            country: athleteCountry,
            createdAt: data.createdAt || 0,
            totalTasksCompleted,
            totalXp: overallScore,
            taskStreak,
            lastTaskDate: data.lastTaskDate || '',
            todayCompletedCount: todayDone,
            todayTotalTasks: todayTotal,
            todayCompletedAll: todayAll,
            todayKey: data.todayKey || '',
            totalDistance: totalDist,
            runsCount: runsCnt,
            soloRunsCount,
            duoRunsCount,
            eventFinishesCount,
            crewmatesCount,
            isCurrentUser: isSelf,
          };
        })
      );

      return records;
    },
    [todayKey, loadEventFinishesMap]
  );

  // Live real-time listener to genuine registered users from Firestore (gated strictly on auth readiness)
  useEffect(() => {
    let isMounted = true;
    let unsubUsers: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubUsers) {
        unsubUsers();
        unsubUsers = null;
      }

      if (!user) {
        if (isMounted) {
          setAthletes([]);
          setLoading(false);
        }
        return;
      }

      const usersCol = collection(db, 'users');
      unsubUsers = onSnapshot(
        usersCol,
        async (snapshot) => {
          const records = await buildAthleteRecords(snapshot.docs, false);
          if (isMounted) {
            setAthletes(records);
            setLoading(false);
          }
        },
        (error) => {
          console.warn("Error listening to leaderboard users:", error);
          if (isMounted) setLoading(false);
        }
      );
    });

    return () => {
      isMounted = false;
      unsubAuth();
      if (unsubUsers) unsubUsers();
    };
  }, [buildAthleteRecords]);

  // Sort athletes based on selected filter using unified all-app work scoring
  const sortedAthletes = useMemo(() => {
    const list = [...athletes];

    if (filter === 'finishers') {
      // Overall Podium ranking: combines ALL player work across the app (solo runs, duo runs, distance, effort, tasks, streaks, events, photos, crew)
      return list.sort((a, b) => {
        if (a.totalXp !== b.totalXp) {
          return b.totalXp - a.totalXp;
        }
        if (a.totalDistance !== b.totalDistance) {
          return b.totalDistance - a.totalDistance;
        }
        if (a.runsCount !== b.runsCount) {
          return b.runsCount - a.runsCount;
        }
        if (a.todayCompletedAll !== b.todayCompletedAll) {
          return a.todayCompletedAll ? -1 : 1;
        }
        if (a.todayCompletedCount !== b.todayCompletedCount) {
          return b.todayCompletedCount - a.todayCompletedCount;
        }
        return b.taskStreak - a.taskStreak;
      });
    }

    if (filter === 'xp') {
      return list.sort((a, b) => {
        if (a.totalXp !== b.totalXp) {
          return b.totalXp - a.totalXp;
        }
        if (a.runsCount !== b.runsCount) {
          return b.runsCount - a.runsCount;
        }
        if (a.totalTasksCompleted !== b.totalTasksCompleted) {
          return b.totalTasksCompleted - a.totalTasksCompleted;
        }
        return b.totalDistance - a.totalDistance;
      });
    }

    // Distance & Records (all Solo + Duo running combined)
    return list.sort((a, b) => {
      if (a.totalDistance !== b.totalDistance) {
        return b.totalDistance - a.totalDistance;
      }
      if (a.runsCount !== b.runsCount) {
        return b.runsCount - a.runsCount;
      }
      return b.totalXp - a.totalXp;
    });
  }, [athletes, filter]);

  // Current user's standing
  const currentUserStanding = useMemo(() => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) return null;
    const idx = sortedAthletes.findIndex((a) => a.id === currentUid);
    if (idx === -1) return null;
    return {
      rank: idx + 1,
      athlete: sortedAthletes[idx]
    };
  }, [sortedAthletes]);

  // Top 3 Podium athletes
  const podiumAthletes = useMemo(() => {
    return sortedAthletes.slice(0, 3);
  }, [sortedAthletes]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      const snap = await getDocs(collection(db, 'users'));
      const records = await buildAthleteRecords(snap.docs, true);
      setAthletes(records);
    } catch {
      // ignore
    } finally {
      setRefreshing(false);
    }
  };

  const handleCountrySelect = async (country: CountryInfo) => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) return;
    try {
      await updateDoc(doc(db, 'users', currentUid), { country: country.code });
      setAthletes(prev => prev.map(a => a.id === currentUid ? { ...a, country: country.code } : a));
      if (selectedAthlete && selectedAthlete.id === currentUid) {
        setSelectedAthlete(prev => prev ? { ...prev, country: country.code } : null);
      }
    } catch (err) {
      console.error("Failed to update country:", err);
    }
  };

  return (
    <div className="space-y-5 pb-6">
      {/* Category Tabs */}
      <div className="flex items-center justify-between gap-1 p-1 rounded-full bg-[#141414] border border-[#262626]">
        <button
          onClick={() => setFilter('finishers')}
          className={`flex-1 py-2 px-2.5 rounded-full text-[12px] transition-colors text-center flex items-center justify-center space-x-1.5 cursor-pointer whitespace-nowrap ${
            filter === 'finishers'
              ? 'bg-[#2554C6] text-white font-semibold'
              : 'text-[#A1A1AA] hover:text-white font-medium'
          }`}
        >
          <CheckCircle2 size={13} strokeWidth={1.75} className="shrink-0" />
          <span className="truncate">Finishers</span>
        </button>

        <button
          onClick={() => setFilter('xp')}
          className={`flex-1 py-2 px-2.5 rounded-full text-[12px] transition-colors text-center flex items-center justify-center space-x-1.5 cursor-pointer whitespace-nowrap ${
            filter === 'xp'
              ? 'bg-[#2554C6] text-white font-semibold'
              : 'text-[#A1A1AA] hover:text-white font-medium'
          }`}
        >
          <Zap size={13} strokeWidth={1.75} className="shrink-0" />
          <span className="truncate">XP</span>
        </button>

        <button
          onClick={() => setFilter('distance')}
          className={`flex-1 py-2 px-2.5 rounded-full text-[12px] transition-colors text-center flex items-center justify-center space-x-1.5 cursor-pointer whitespace-nowrap ${
            filter === 'distance'
              ? 'bg-[#2554C6] text-white font-semibold'
              : 'text-[#A1A1AA] hover:text-white font-medium'
          }`}
        >
          <Footprints size={13} strokeWidth={1.75} className="shrink-0" />
          <span className="truncate">Distance</span>
        </button>
      </div>

      {/* Current User Standings Deck */}
      {currentUserStanding && (
        <div className="bg-[#141414] border border-[#262626] rounded-[20px] p-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-full bg-white text-[#0A0A0A] font-bold text-[14px] flex items-center justify-center shrink-0 tabular-nums">
              #{currentUserStanding.rank}
            </div>
            <div>
              <div className="flex items-center space-x-1.5">
                <CountryFlag countryCode={currentUserStanding.athlete.country} size="sm" showCode />
                <span className="text-[13px] font-semibold text-white">Standing</span>
                <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-[#1C1C1E] border border-[#3F3F46] text-white font-semibold uppercase tracking-wider">
                  YOU
                </span>
              </div>
              <div className="text-[11px] text-[#A1A1AA] font-medium mt-0.5">
                {currentUserStanding.athlete.todayCompletedAll ? (
                  <span className="text-white font-medium flex items-center space-x-1">
                    <CheckCircle2 size={11} strokeWidth={1.75} className="inline mr-1" />
                    All tasks done
                  </span>
                ) : (
                  <span>
                    {currentUserStanding.athlete.todayCompletedCount}/{currentUserStanding.athlete.todayTotalTasks || 4} done
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-[16px] font-bold text-white tabular-nums font-dotted">
              {filter === 'distance'
                ? `${currentUserStanding.athlete.totalDistance.toFixed(1)} km`
                : `${currentUserStanding.athlete.totalXp} XP`}
            </div>
            <span className="text-[10px] uppercase font-medium tracking-wider text-[#71717A]">
              {filter === 'distance' ? `${currentUserStanding.athlete.runsCount} runs` : `${currentUserStanding.athlete.taskStreak}d streak`}
            </span>
          </div>
        </div>
      )}

      {/* Podium Display */}
      {!loading && sortedAthletes.length > 0 && (
        <div className="pt-2 pb-1">
          <div className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#71717A] text-center mb-4">
            Leaderboard Podium
          </div>

          <div className="flex items-end justify-center gap-2 sm:gap-3 px-2">
            {/* Rank 2 */}
            {podiumAthletes.length >= 2 && (
              <motion.div
                initial={{ y: 16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.08 }}
                onClick={() => setSelectedAthlete(podiumAthletes[1])}
                className="flex-1 flex flex-col items-center cursor-pointer group"
              >
                <div className="relative mb-2">
                  <RtAvatar src={podiumAthletes[1].photoUrl || ''} size={46} />
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#D4D4D8] text-[#0A0A0A] text-[10px] font-bold flex items-center justify-center border-2 border-[#0A0A0A]">
                    2
                  </div>
                </div>
                <div className="flex items-center justify-center space-x-1 mb-0.5 max-w-[95px]">
                  <CountryFlag countryCode={podiumAthletes[1].country} size="xs" />
                  <span className="text-[12px] font-semibold text-white text-center truncate">
                    {podiumAthletes[1].name.split(' ')[0]}
                  </span>
                </div>
                {podiumAthletes[1].todayCompletedAll && (
                  <span className="text-[9px] font-semibold text-white bg-[#1C1C1E] border border-[#3F3F46] px-1.5 py-0.5 rounded-full mb-1 flex items-center space-x-0.5">
                    <CheckCircle2 size={9} strokeWidth={1.75} />
                    <span>DONE</span>
                  </span>
                )}
                <div className="w-full bg-[#141414] border border-[#262626] rounded-t-[16px] p-2.5 flex flex-col items-center justify-center h-24">
                  <span className="text-[13px] font-bold text-white font-mono">
                    {filter === 'distance'
                      ? `${podiumAthletes[1].totalDistance.toFixed(1)} km`
                      : `${podiumAthletes[1].totalXp} XP`}
                  </span>
                  <span className="text-[10px] text-[#71717A] font-medium uppercase tracking-wider">
                    {filter === 'distance' ? `${podiumAthletes[1].runsCount} runs` : `${podiumAthletes[1].taskStreak}d streak`}
                  </span>
                </div>
              </motion.div>
            )}

            {/* Rank 1 */}
            {podiumAthletes.length >= 1 && (
              <motion.div
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                onClick={() => setSelectedAthlete(podiumAthletes[0])}
                className="flex-1 flex flex-col items-center cursor-pointer group -mt-3"
              >
                <div className="relative mb-2">
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-white">
                    <Crown size={18} strokeWidth={1.75} fill="currentColor" />
                  </div>
                  <div className="p-0.5 rounded-full ring-2 ring-white ring-offset-2 ring-offset-[#0A0A0A]">
                    <RtAvatar src={podiumAthletes[0].photoUrl || ''} size={54} />
                  </div>
                  <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-white text-[#0A0A0A] text-[11px] font-bold flex items-center justify-center border-2 border-[#0A0A0A]">
                    1
                  </div>
                </div>
                <div className="flex items-center justify-center space-x-1.5 mb-0.5 max-w-[110px]">
                  <CountryFlag countryCode={podiumAthletes[0].country} size="xs" />
                  <span className="text-[13px] font-semibold text-white text-center truncate">
                    {podiumAthletes[0].name.split(' ')[0]}
                  </span>
                </div>
                {podiumAthletes[0].todayCompletedAll && (
                  <span className="text-[9px] font-semibold text-[#0A0A0A] bg-white px-1.5 py-0.5 rounded-full mb-1 flex items-center space-x-0.5">
                    <CheckCircle2 size={9} strokeWidth={2} />
                    <span>100% DONE</span>
                  </span>
                )}
                <div className="w-full bg-[#1C1C1E] border border-[#3F3F46] rounded-t-[18px] p-3 flex flex-col items-center justify-center h-32">
                  <span className="text-[15px] font-bold text-white font-mono">
                    {filter === 'distance'
                      ? `${podiumAthletes[0].totalDistance.toFixed(1)} km`
                      : `${podiumAthletes[0].totalXp} XP`}
                  </span>
                  <span className="text-[10px] text-[#A1A1AA] font-medium uppercase tracking-wider">
                    {filter === 'distance' ? `${podiumAthletes[0].runsCount} runs` : `${podiumAthletes[0].taskStreak}d streak`}
                  </span>
                </div>
              </motion.div>
            )}

            {/* Rank 3 */}
            {podiumAthletes.length >= 3 && (
              <motion.div
                initial={{ y: 16, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.14 }}
                onClick={() => setSelectedAthlete(podiumAthletes[2])}
                className="flex-1 flex flex-col items-center cursor-pointer group"
              >
                <div className="relative mb-2">
                  <RtAvatar src={podiumAthletes[2].photoUrl || ''} size={46} />
                  <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#52525B] text-white text-[10px] font-bold flex items-center justify-center border-2 border-[#0A0A0A]">
                    3
                  </div>
                </div>
                <div className="flex items-center justify-center space-x-1 mb-0.5 max-w-[95px]">
                  <CountryFlag countryCode={podiumAthletes[2].country} size="xs" />
                  <span className="text-[12px] font-semibold text-white text-center truncate">
                    {podiumAthletes[2].name.split(' ')[0]}
                  </span>
                </div>
                {podiumAthletes[2].todayCompletedAll && (
                  <span className="text-[9px] font-semibold text-white bg-[#1C1C1E] border border-[#3F3F46] px-1.5 py-0.5 rounded-full mb-1 flex items-center space-x-0.5">
                    <CheckCircle2 size={9} strokeWidth={1.75} />
                    <span>DONE</span>
                  </span>
                )}
                <div className="w-full bg-[#141414] border border-[#262626] rounded-t-[16px] p-2.5 flex flex-col items-center justify-center h-20">
                  <span className="text-[13px] font-bold text-white font-mono">
                    {filter === 'distance'
                      ? `${podiumAthletes[2].totalDistance.toFixed(1)} km`
                      : `${podiumAthletes[2].totalXp} XP`}
                  </span>
                  <span className="text-[10px] text-[#71717A] font-medium uppercase tracking-wider">
                    {filter === 'distance' ? `${podiumAthletes[2].runsCount} runs` : `${podiumAthletes[2].taskStreak}d streak`}
                  </span>
                </div>
              </motion.div>
            )}
          </div>
        </div>
      )}

      {/* Solo Athlete Prompt */}
      {!loading && sortedAthletes.length === 1 && (
        <div className="p-5 rounded-[20px] bg-[#141414] border border-[#262626] text-center">
          <div className="w-11 h-11 rounded-2xl bg-[#1C1C1E] text-white border border-[#262626] flex items-center justify-center mx-auto mb-2.5">
            <Trophy size={19} strokeWidth={1.6} />
          </div>
          <h4 className="text-[14.5px] font-semibold text-white mb-1">
            Rank #1
          </h4>
          <p className="text-[12px] text-[#71717A] max-w-xs mx-auto mb-3.5">
            Invite crewmates to compete on tasks and distance.
          </p>
          <button
            onClick={() => navigate('/connections')}
            className="px-5 py-2 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E4E4E7] text-[12px] font-semibold inline-flex items-center space-x-2 transition-colors cursor-pointer"
          >
            <UserPlus size={14} strokeWidth={1.75} />
            <span>Invite Crew</span>
          </button>
        </div>
      )}

      {/* Full Leaderboard List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-1 mb-1">
          <h3 className="text-[14px] font-semibold text-white flex items-center space-x-1.5">
            <span>Standings</span>
            <span className="text-[11.5px] font-medium text-[#71717A]">({sortedAthletes.length})</span>
          </h3>

          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="p-1.5 rounded-full text-[#A1A1AA] hover:text-white hover:bg-[#1C1C1E] transition-colors cursor-pointer"
            title="Refresh Leaderboard"
          >
            <RotateCw size={14} strokeWidth={1.6} className={refreshing ? 'animate-spin text-white' : ''} />
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-[#71717A] text-[13px] flex items-center justify-center space-x-2">
            <RotateCw size={15} strokeWidth={1.6} className="animate-spin text-white" />
            <span>Loading...</span>
          </div>
        ) : sortedAthletes.length === 0 ? (
          <div className="p-6 text-center text-[#71717A] text-[13px]">
            No records yet. Complete tasks to rank.
          </div>
        ) : (
          sortedAthletes.map((athlete, index) => {
            const rank = index + 1;
            const isSelf = athlete.isCurrentUser;

            return (
              <motion.div
                key={athlete.id}
                onClick={() => setSelectedAthlete(athlete)}
                className={`p-3.5 rounded-[18px] flex items-center justify-between cursor-pointer transition-colors ${
                  isSelf
                    ? 'bg-[#1C1C1E] border border-[#3F3F46]'
                    : 'bg-[#141414] border border-[#262626] hover:border-[#3F3F46]'
                }`}
              >
                <div className="flex items-center space-x-3 min-w-0">
                  {/* Rank Badge */}
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 tabular-nums ${
                      rank === 1
                        ? 'bg-white text-[#0A0A0A]'
                        : rank === 2
                        ? 'bg-[#D4D4D8] text-[#0A0A0A]'
                        : rank === 3
                        ? 'bg-[#52525B] text-white'
                        : 'bg-[#1C1C1E] text-[#A1A1AA] border border-[#262626]'
                    }`}
                  >
                    {rank}
                  </div>

                  {/* Avatar */}
                  <div className="relative shrink-0 mr-2">
                    <RtAvatar src={athlete.photoUrl || ''} size={38} />
                  </div>

                  {/* Name & Task Badges */}
                  <div className="min-w-0">
                    <div className="flex items-center space-x-1.5">
                      <CountryFlag countryCode={athlete.country} size="sm" showCode />
                      <span className="text-[14px] font-semibold text-white truncate max-w-[120px] sm:max-w-[170px]">
                        {athlete.name}
                      </span>
                      {isSelf && (
                        <span className="px-2 py-0.5 rounded-full bg-white text-[#0A0A0A] text-[9px] font-bold uppercase tracking-wider shrink-0">
                          YOU
                        </span>
                      )}
                    </div>

                    <div className="flex items-center space-x-2 mt-0.5">
                      {athlete.todayCompletedAll ? (
                        <span className="text-[10.5px] font-medium text-[#D4D4D8] flex items-center space-x-1">
                          <CheckCircle2 size={11} strokeWidth={1.75} className="shrink-0" />
                          <span>Tasks Finished Today</span>
                        </span>
                      ) : athlete.todayCompletedCount > 0 ? (
                        <span className="text-[10.5px] font-medium text-[#71717A]">
                          {athlete.todayCompletedCount} / {athlete.todayTotalTasks || 4} Quests Done
                        </span>
                      ) : (
                        <span className="text-[10.5px] text-[#71717A]">No quests completed today</span>
                      )}

                      {athlete.taskStreak > 0 && (
                        <span className="text-[10.5px] font-medium text-[#A1A1AA] flex items-center space-x-0.5">
                          <Flame size={10} strokeWidth={1.6} />
                          <span>{athlete.taskStreak}d</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Performance Metrics */}
                <div className="text-right shrink-0 ml-3">
                  <div className="text-[14px] font-bold text-white font-mono">
                    {filter === 'distance' ? `${athlete.totalDistance.toFixed(1)} km` : `${athlete.totalXp} XP`}
                  </div>
                  <div className="text-[10px] text-[#71717A] uppercase font-medium">
                    {filter === 'distance' ? `${athlete.runsCount} runs` : `${athlete.totalDistance.toFixed(1)} km run`}
                  </div>
                </div>
              </motion.div>
            );
          })
        )}
      </div>

      {/* Athlete Detail Dialog Modal */}
      <AnimatePresence>
        {selectedAthlete && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80">
            <motion.div
              initial={{ y: 120, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 120, opacity: 0 }}
              className="bg-[#141414] border border-[#262626] rounded-t-[24px] sm:rounded-[24px] p-6 max-w-md w-full relative text-white overflow-hidden"
            >
              {/* Close Button */}
              <button
                onClick={() => setSelectedAthlete(null)}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X size={15} strokeWidth={1.6} />
              </button>

              <div className="flex items-center space-x-4 mb-5">
                <div className="relative shrink-0">
                  <RtAvatar src={selectedAthlete.photoUrl || ''} size={58} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center space-x-2">
                    <CountryFlag countryCode={selectedAthlete.country} size="md" />
                    <h3 className="text-[17px] font-semibold text-white truncate">
                      {selectedAthlete.name}
                    </h3>
                    {selectedAthlete.isCurrentUser && (
                      <span className="px-2 py-0.5 rounded-full bg-white text-[#0A0A0A] text-[10px] font-bold shrink-0">
                        YOU
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#71717A] flex items-center space-x-1.5 mt-0.5">
                    <span className="font-medium text-[#D4D4D8]">{getCountryName(selectedAthlete.country)}</span>
                    <span className="opacity-40">·</span>
                    <span className="text-[#A1A1AA] font-medium">Verified Athlete</span>
                  </p>
                  {selectedAthlete.isCurrentUser && (
                    <button
                      onClick={() => setIsCountryPickerOpen(true)}
                      className="mt-1 text-[11px] text-[#A1A1AA] hover:text-white hover:underline font-medium flex items-center space-x-1 cursor-pointer"
                    >
                      <Globe size={12} strokeWidth={1.6} />
                      <span>Change Country Flag</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Performance Grid */}
              <div className="grid grid-cols-2 gap-2.5 mb-5">
                <div className="p-3 rounded-[14px] bg-[#1C1C1E] border border-[#262626]">
                  <span className="text-[10.5px] text-[#71717A] uppercase font-medium block mb-1">Total Distance</span>
                  <span className="text-[17px] font-bold text-white font-mono">
                    {selectedAthlete.totalDistance.toFixed(2)} km
                  </span>
                  <span className="text-[10px] text-[#71717A] block mt-0.5">{selectedAthlete.runsCount} logged runs</span>
                </div>

                <div className="p-3 rounded-[14px] bg-[#1C1C1E] border border-[#262626]">
                  <span className="text-[10.5px] text-[#71717A] uppercase font-medium block mb-1">Runner XP</span>
                  <span className="text-[17px] font-bold text-white font-mono">
                    {selectedAthlete.totalXp} XP
                  </span>
                  <span className="text-[10px] text-[#71717A] block mt-0.5">From daily training</span>
                </div>

                <div className="p-3 rounded-[14px] bg-[#1C1C1E] border border-[#262626]">
                  <span className="text-[10.5px] text-[#71717A] uppercase font-medium block mb-1">Today&apos;s Missions</span>
                  <span className="text-[17px] font-bold text-white font-mono">
                    {selectedAthlete.todayCompletedCount} / {selectedAthlete.todayTotalTasks || 4}
                  </span>
                  <span className="text-[10px] text-[#71717A] block mt-0.5">
                    {selectedAthlete.todayCompletedAll ? '100% completed' : 'In progress'}
                  </span>
                </div>

                <div className="p-3 rounded-[14px] bg-[#1C1C1E] border border-[#262626]">
                  <span className="text-[10.5px] text-[#71717A] uppercase font-medium block mb-1">Daily Streak</span>
                  <span className="text-[17px] font-bold text-white font-mono flex items-center space-x-1">
                    <Flame size={15} strokeWidth={1.6} />
                    <span>{selectedAthlete.taskStreak} Days</span>
                  </span>
                  <span className="text-[10px] text-[#71717A] block mt-0.5">Consistent training</span>
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2">
                {selectedAthlete.isCurrentUser ? (
                  <button
                    onClick={() => {
                      setSelectedAthlete(null);
                      navigate('/profile');
                    }}
                    className="w-full py-3 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E4E4E7] text-[13.5px] font-semibold transition-colors cursor-pointer"
                  >
                    View My Full Profile &amp; Records
                  </button>
                ) : (
                  <button
                    onClick={() => {
                      setSelectedAthlete(null);
                      navigate('/connections');
                    }}
                    className="w-full py-3 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E4E4E7] text-[13.5px] font-semibold transition-colors flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    <UserPlus size={15} strokeWidth={1.75} />
                    <span>Connect In Crewmates</span>
                  </button>
                )}

                <button
                  onClick={() => setSelectedAthlete(null)}
                  className="w-full py-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white text-[13px] font-medium transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Country Picker Modal */}
      <CountryPickerModal
        isOpen={isCountryPickerOpen}
        currentCountry={
          auth.currentUser
            ? (athletes.find(a => a.id === auth.currentUser?.uid)?.country || 'US')
            : 'US'
        }
        onClose={() => setIsCountryPickerOpen(false)}
        onSelect={handleCountrySelect}
      />
    </div>
  );
}
