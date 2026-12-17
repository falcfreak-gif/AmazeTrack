import React, { useCallback, useEffect, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  Activity,
  ChevronRight,
  Clock,
  Dumbbell,
  Flame,
  Footprints,
  Loader2,
  Mountain,
  RefreshCw,
  Shield,
  Zap,
} from 'lucide-react';
import { auth } from '@/src/firebase/config';
import {
  type ClubActivityRecord,
  type ClubItem,
  formatActiveDuration,
  getClubSportMeta,
} from '@/src/types/club';
import {
  fetchClubActivitiesPage,
  syncUserActivitiesToClub,
} from '@/src/services/clubActivityService';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { RunDetailModal } from '@/src/components/run/RunDetailModal';
import { TrainingDetailModal } from '@/src/components/train/TrainingDetailModal';
import type { TrainingCategory, TrainingSessionRecord } from '@/src/types/training';

interface ClubActivitiesSectionProps {
  club: ClubItem;
  isMember: boolean;
  previewLimit?: number;
  onViewAll?: () => void;
  onSyncComplete?: () => void;
}

function formatPaceDisplay(distanceKm: number, durationSec: number): string {
  if (!distanceKm || distanceKm <= 0.01 || !durationSec || durationSec <= 0) return '--:--';
  const secPerKm = Math.round(durationSec / distanceKm);
  if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 2700) return '--:--';
  const m = Math.floor(secPerKm / 60);
  const s = secPerKm % 60;
  return `${m}:${String(s).padStart(2, '0')}/km`;
}

function formatActivityDate(ms: number): string {
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today · ${timeStr}`;
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} · ${timeStr}`;
}

export function ClubActivitiesSection({
  club,
  isMember,
  previewLimit,
  onViewAll,
  onSyncComplete,
}: ClubActivitiesSectionProps) {
  const [items, setItems] = useState<ClubActivityRecord[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedRunAct, setSelectedRunAct] = useState<ClubActivityRecord | null>(null);
  const [selectedTrainingAct, setSelectedTrainingAct] = useState<ClubActivityRecord | null>(null);

  const sportMeta = getClubSportMeta(club.sport);
  const pageSize = previewLimit || 15;

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchClubActivitiesPage(club.id, pageSize, null);
      setItems(page.items);
      setCursor(page.lastCursor);
      setHasMore(page.hasMore);
    } catch (err: any) {
      setError(err?.message || 'Unable to load club activities.');
    } finally {
      setLoading(false);
    }
  }, [club.id, pageSize]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (isMember && auth.currentUser) {
        await syncUserActivitiesToClub(club, auth.currentUser).catch(() => {});
        if (active) onSyncComplete?.();
      }
      if (active) {
        await loadInitial();
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [club.id, club.sport, isMember, loadInitial]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    try {
      const page = await fetchClubActivitiesPage(club.id, pageSize, cursor);
      setItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const next = page.items.filter((x) => !seen.has(x.id));
        return [...prev, ...next];
      });
      setCursor(page.lastCursor);
      setHasMore(page.hasMore);
    } catch {
      setError('Could not load more activities.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleManualSync = async () => {
    if (!isMember || !auth.currentUser || syncing) return;
    setSyncing(true);
    setError(null);
    try {
      await syncUserActivitiesToClub(club, auth.currentUser);
      await loadInitial();
      onSyncComplete?.();
    } catch {
      setError('Failed to sync activities.');
    } finally {
      setSyncing(false);
    }
  };

  const toSafeTrainingModalRecord = (act: ClubActivityRecord): TrainingSessionRecord => {
    const validCat: TrainingCategory =
      act.activityType === 'bodyweight' ||
      act.activityType === 'strength' ||
      act.activityType === 'weight_loss' ||
      act.activityType === 'core'
        ? act.activityType
        : 'strength';

    return {
      id: act.sourceId,
      userId: act.userId,
      exerciseId: act.sourceId,
      exerciseName: act.exerciseName || act.title || 'Training Session',
      category: validCat,
      muscleGroup: act.muscleGroup || 'Full Body',
      trackingMode: 'timer',
      metricType: act.metricType === 'hold' ? 'hold' : 'reps',
      sets: [],
      totalSets: act.totalSets,
      totalReps: act.totalReps,
      totalHoldSec: act.totalHoldSec,
      totalVolumeKg: 0,
      durationSec: act.durationSec,
      estimatedCalories: act.calories,
      notes: '',
      date: act.date,
      dayKey: act.dayKey,
    };
  };

  return (
    <div className="space-y-3">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-white">
            {previewLimit ? 'Recent Club Activities' : 'Club Activities'}
          </h3>
          <p className="text-[11.5px] text-[#71717A]">
            Automatic {sportMeta.shortLabel.toLowerCase()} feed · GPS routes hidden for privacy
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!previewLimit && isMember && (
            <button
              type="button"
              disabled={syncing}
              onClick={handleManualSync}
              className="h-8 px-2.5 rounded-lg bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[11.5px] font-medium text-[#D4D4D8] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
              <span>{syncing ? 'Syncing' : 'Sync'}</span>
            </button>
          )}
          {previewLimit && onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="text-[12px] font-medium text-[#93C5FD] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>View all</span>
              <ChevronRight size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Privacy Notice Banner (full tab only) */}
      {!previewLimit && (
        <div className="rounded-xl bg-[#101012] border border-[#222224] px-3.5 py-2.5 flex items-start gap-2.5 text-[11.5px] text-[#A1A1AA]">
          <Shield size={14} className="text-[#93C5FD] shrink-0 mt-0.5" />
          <span>
            Only completed, public {sportMeta.shortLabel.toLowerCase()} activities appear here. Private (&quot;Only You&quot;) sessions, flagged vehicle runs, and precise GPS maps are excluded.
          </span>
        </div>
      )}

      {/* States */}
      {loading ? (
        <div className="py-10 flex items-center justify-center gap-2 text-[12.5px] text-[#A1A1AA]">
          <Loader2 size={15} className="animate-spin text-white" />
          <span>Loading club activities...</span>
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-[#141414] border border-rose-500/30 p-4 text-center space-y-2">
          <p className="text-[12.5px] text-rose-200">{error}</p>
          <button
            type="button"
            onClick={loadInitial}
            className="h-8 px-3 rounded-lg bg-[#1C1C1E] border border-[#2E2E32] text-[12px] font-medium text-white cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-6 text-center space-y-1.5">
          <span className="w-10 h-10 rounded-xl bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] inline-flex items-center justify-center">
            {club.sport === 'running' ? <Footprints size={17} /> : club.sport === 'multisport' ? <Activity size={17} /> : <Dumbbell size={17} />}
          </span>
          <p className="text-[13.5px] font-semibold text-white">No eligible club activities yet</p>
          <p className="text-[12px] text-[#A1A1AA] max-w-xs mx-auto">
            Completed {sportMeta.shortLabel.toLowerCase()} sessions from club members automatically appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((act) => {
            const isRun = act.sourceKind === 'run';
            return (
              <div
                key={act.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (isRun) setSelectedRunAct(act);
                  else setSelectedTrainingAct(act);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isRun) setSelectedRunAct(act);
                    else setSelectedTrainingAct(act);
                  }
                }}
                className="rounded-2xl bg-[#141414] border border-[#262626] hover:border-[#3F3F46] p-3.5 transition-colors cursor-pointer space-y-3"
              >
                <div className="flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RtAvatar
                      src={act.userPhotoUrl}
                      alt={act.userName}
                      size={32}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-white truncate">
                        {act.userName}
                      </p>
                      <p className="text-[11px] text-[#71717A] truncate">
                        {formatActivityDate(act.date)}
                      </p>
                    </div>
                  </div>

                  <span className="px-2 py-0.5 rounded-md bg-[#1C1C1E] border border-[#262626] text-[10.5px] font-medium text-[#D4D4D8] inline-flex items-center gap-1 shrink-0">
                    {isRun ? <Footprints size={11} className="text-[#93C5FD]" /> : <Dumbbell size={11} className="text-[#93C5FD]" />}
                    <span>{isRun ? (act.isDuo ? 'Duo Run' : 'Run') : act.title}</span>
                  </span>
                </div>

                {isRun ? (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] px-2.5 py-2">
                      <span className="text-[10px] text-[#71717A] block">Distance</span>
                      <span className="font-dotted text-[16px] font-bold text-white tabular-nums">
                        {act.distanceKm.toFixed(2)} <span className="font-sans text-[10.5px] text-[#71717A]">km</span>
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] px-2.5 py-2">
                      <span className="text-[10px] text-[#71717A] flex items-center gap-0.5">
                        <Clock size={10} /> Time
                      </span>
                      <span className="font-dotted text-[16px] font-bold text-white tabular-nums">
                        {formatActiveDuration(act.durationSec)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] px-2.5 py-2">
                      <span className="text-[10px] text-[#71717A] flex items-center gap-0.5">
                        <Zap size={10} /> Pace
                      </span>
                      <span className="font-dotted text-[15px] font-bold text-white tabular-nums">
                        {formatPaceDisplay(act.distanceKm, act.durationSec)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] px-2.5 py-2">
                      <span className="text-[10px] text-[#71717A] flex items-center gap-0.5">
                        <Clock size={10} /> Active Time
                      </span>
                      <span className="font-dotted text-[16px] font-bold text-white tabular-nums">
                        {formatActiveDuration(act.durationSec)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] px-2.5 py-2">
                      <span className="text-[10px] text-[#71717A] block">Sets</span>
                      <span className="font-dotted text-[16px] font-bold text-white tabular-nums">
                        {act.totalSets}
                      </span>
                    </div>
                    <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] px-2.5 py-2">
                      <span className="text-[10px] text-[#71717A] flex items-center gap-0.5">
                        <Flame size={10} /> Calories
                      </span>
                      <span className="font-dotted text-[15px] font-bold text-white tabular-nums">
                        {act.calories} kcal
                      </span>
                    </div>
                  </div>
                )}

                {isRun && act.elevationGainM > 0 && (
                  <div className="flex items-center gap-3 text-[11px] text-[#A1A1AA]">
                    <span className="inline-flex items-center gap-1">
                      <Mountain size={11} /> {act.elevationGainM} m elev
                    </span>
                    {act.calories > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Flame size={11} /> {act.calories} kcal
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {!previewLimit && hasMore && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={handleLoadMore}
              className="w-full h-11 rounded-xl bg-[#141414] hover:bg-[#1C1C1E] border border-[#262626] text-[13px] font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {loadingMore && <Loader2 size={14} className="animate-spin" />}
              <span>{loadingMore ? 'Loading more...' : 'Load More Activities'}</span>
            </button>
          )}
        </div>
      )}

      {/* Reused Run Detail Modal with precise GPS routes strictly hidden */}
      {selectedRunAct && (
        <RunDetailModal
          hidePreciseRoute={true}
          athleteName={selectedRunAct.userName}
          run={{
            id: selectedRunAct.sourceId,
            userId: selectedRunAct.userId,
            type: selectedRunAct.isDuo ? 'duo' : 'solo',
            mode: selectedRunAct.isDuo ? 'duo' : 'solo',
            isDuo: selectedRunAct.isDuo,
            distance: selectedRunAct.distanceKm,
            duration: selectedRunAct.durationSec,
            pace: selectedRunAct.pace,
            steps: selectedRunAct.steps,
            calories: selectedRunAct.calories,
            elevationGain: selectedRunAct.elevationGainM,
            date: selectedRunAct.date,
          }}
          onClose={() => setSelectedRunAct(null)}
        />
      )}

      {/* Reused Training Detail Modal in read-only mode */}
      {selectedTrainingAct && (
        <TrainingDetailModal
          readOnly={true}
          athleteName={selectedTrainingAct.userName}
          session={toSafeTrainingModalRecord(selectedTrainingAct)}
          onClose={() => setSelectedTrainingAct(null)}
        />
      )}
    </div>
  );
}
