import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  Clock,
  Flame,
  Loader2,
  Medal,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { auth } from '@/src/firebase/config';
import {
  type ClubActivityRecord,
  type ClubItem,
  type ClubMember,
  formatActiveDuration,
  formatClubPrimaryMetric,
  formatTimezoneShort,
  getClubSportMeta,
  getClubWeekWindow,
} from '@/src/types/club';
import {
  type ClubLeaderboardEntry,
  type ClubScatterPoint,
  computeClubWeeklyStats,
  fetchClubWeeklyActivities,
  syncUserActivitiesToClub,
} from '@/src/services/clubActivityService';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { cn } from '@/src/lib/utils';

interface ClubStatsSectionProps {
  club: ClubItem;
  members: ClubMember[];
  isMember: boolean;
  refreshSignal?: number;
}

export function ClubStatsSection({
  club,
  members,
  isMember,
  refreshSignal = 0,
}: ClubStatsSectionProps) {
  const [weekMode, setWeekMode] = useState<'current' | 'previous'>('current');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentWeekActs, setCurrentWeekActs] = useState<ClubActivityRecord[]>([]);
  const [previousWeekActs, setPreviousWeekActs] = useState<ClubActivityRecord[]>([]);
  const [showFullBoard, setShowFullBoard] = useState(false);
  const [hoveredPoint, setHoveredPoint] = useState<ClubScatterPoint | null>(null);

  const currentUserId = auth.currentUser?.uid || null;
  const sportMeta = getClubSportMeta(club.sport);
  const timezone = club.timezone || 'UTC';

  const currentWeekWindow = useMemo(() => getClubWeekWindow(timezone, 0), [timezone]);
  const previousWeekWindow = useMemo(() => getClubWeekWindow(timezone, -1), [timezone]);
  const activeWeekWindow = weekMode === 'current' ? currentWeekWindow : previousWeekWindow;

  const loadWeeklyData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isMember && auth.currentUser) {
        await syncUserActivitiesToClub(club, auth.currentUser).catch(() => {});
      }
      const [curRes, prevRes] = await Promise.all([
        fetchClubWeeklyActivities(club.id, currentWeekWindow.startAt, currentWeekWindow.endAt),
        fetchClubWeeklyActivities(club.id, previousWeekWindow.startAt, previousWeekWindow.endAt),
      ]);
      setCurrentWeekActs(curRes.items);
      setPreviousWeekActs(prevRes.items);
    } catch (err: any) {
      setError(err?.message || 'Unable to load weekly club stats.');
    } finally {
      setLoading(false);
    }
  }, [
    club.id,
    club.sport,
    isMember,
    currentWeekWindow.startAt,
    currentWeekWindow.endAt,
    previousWeekWindow.startAt,
    previousWeekWindow.endAt,
  ]);

  useEffect(() => {
    loadWeeklyData();
  }, [loadWeeklyData, refreshSignal]);

  const stats = useMemo(() => {
    return computeClubWeeklyStats({
      club,
      activities: weekMode === 'current' ? currentWeekActs : previousWeekActs,
      weekWindow: activeWeekWindow,
      currentUserId,
      members,
      previousWeekActivities: previousWeekActs,
      previousWeekWindow,
    });
  }, [
    club,
    weekMode,
    currentWeekActs,
    previousWeekActs,
    activeWeekWindow,
    currentUserId,
    members,
    previousWeekWindow,
  ]);

  const displayedRows = showFullBoard ? stats.leaderboard : stats.topTen;
  const tzBadge = formatTimezoneShort(timezone);

  const renderLeaderboardRow = (entry: ClubLeaderboardEntry, highlightSelf = true) => {
    const isSelf = Boolean(currentUserId && entry.userId === currentUserId);
    const rankColor =
      entry.rank === 1
        ? 'text-amber-300 bg-amber-500/15 border-amber-500/35'
        : entry.rank === 2
          ? 'text-zinc-200 bg-zinc-500/15 border-zinc-400/35'
          : entry.rank === 3
            ? 'text-orange-300 bg-orange-500/15 border-orange-500/35'
            : 'text-[#A1A1AA] bg-[#0A0A0A] border-[#262626]';

    return (
      <div
        key={`${weekMode}_${entry.userId}`}
        className={cn(
          'px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors',
          isSelf && highlightSelf ? 'bg-[#2554C6]/15' : 'bg-transparent'
        )}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={cn(
              'w-8 h-7 rounded-lg border text-[11.5px] font-bold tabular-nums flex items-center justify-center shrink-0',
              rankColor
            )}
            title={entry.isTied ? `Tied for #${entry.rank}` : `Rank #${entry.rank}`}
          >
            {entry.isTied ? `T${entry.rank}` : `#${entry.rank}`}
          </span>

          <RtAvatar src={entry.userPhotoUrl} alt={entry.userName} size={32} className="shrink-0" />

          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-white truncate flex items-center gap-1.5">
              <span className="truncate">{entry.userName}</span>
              {isSelf && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#2554C6] text-white shrink-0">
                  You
                </span>
              )}
            </p>
            <p className="text-[11px] text-[#71717A] tabular-nums">
              {entry.activityCount} {entry.activityCount === 1 ? 'activity' : 'activities'}
              {stats.primaryMetric === 'distance_km'
                ? ` · ${formatActiveDuration(entry.durationSec)}`
                : entry.distanceKm > 0
                  ? ` · ${entry.distanceKm.toFixed(1)} km`
                  : ''}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="font-dotted text-[15px] font-bold text-white tabular-nums">
            {formatClubPrimaryMetric(stats.primaryMetric, entry.primaryValue)}
          </p>
        </div>
      </div>
    );
  };

  // Scatterplot dimensions
  const scatterMaxX = useMemo(() => {
    return Math.max(2, ...stats.scatterplotPoints.map((p) => p.activityCount));
  }, [stats.scatterplotPoints]);
  const scatterMaxY = useMemo(() => {
    const rawMax = Math.max(1, ...stats.scatterplotPoints.map((p) => p.primaryValue));
    return rawMax * 1.15;
  }, [stats.scatterplotPoints]);

  return (
    <div className="space-y-4">
      {/* Week Switcher & Timezone Reset Notice */}
      <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5 space-y-2.5">
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#0A0A0A] border border-[#262626] gap-1">
          <button
            type="button"
            onClick={() => setWeekMode('current')}
            className={cn(
              'h-9 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer',
              weekMode === 'current'
                ? 'bg-[#2554C6] text-white'
                : 'text-[#A1A1AA] hover:text-white'
            )}
          >
            Current Week
          </button>
          <button
            type="button"
            onClick={() => setWeekMode('previous')}
            className={cn(
              'h-9 rounded-lg text-[12.5px] font-semibold transition-colors cursor-pointer',
              weekMode === 'previous'
                ? 'bg-[#2554C6] text-white'
                : 'text-[#A1A1AA] hover:text-white'
            )}
          >
            Previous Week
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#A1A1AA] px-0.5">
          <span className="inline-flex items-center gap-1.5 text-white font-medium">
            <Calendar size={12} className="text-[#93C5FD]" />
            <span>{activeWeekWindow.label}</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#71717A]">
            <Clock size={11} />
            <span>Resets Sun 11:59 PM · {tzBadge}</span>
          </span>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-[12.5px] text-[#A1A1AA]">
          <Loader2 size={15} className="animate-spin text-white" />
          <span>Calculating weekly club stats...</span>
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-[#141414] border border-rose-500/30 p-4 text-center space-y-2">
          <p className="text-[12.5px] text-rose-200">{error}</p>
          <button
            type="button"
            onClick={loadWeeklyData}
            className="h-8 px-3 rounded-lg bg-[#1C1C1E] border border-[#2E2E32] text-[12px] font-medium text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Club Summary KPI Grid */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                <Activity size={12} className="text-[#93C5FD]" />
                <span>Club {sportMeta.primaryMetric === 'distance_km' ? 'Distance' : 'Active Time'}</span>
              </span>
              <p className="font-dotted text-[22px] font-bold text-white mt-1 tabular-nums leading-tight">
                {formatClubPrimaryMetric(stats.primaryMetric, stats.clubTotalPrimary)}
              </p>
              <p className="text-[11px] text-[#A1A1AA] mt-1 tabular-nums">
                {stats.totalActivities} eligible {stats.totalActivities === 1 ? 'activity' : 'activities'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                <UserCheck size={12} className="text-[#93C5FD]" />
                <span>Your Weekly Total</span>
              </span>
              <p className="font-dotted text-[22px] font-bold text-white mt-1 tabular-nums leading-tight">
                {stats.currentUserEntry
                  ? formatClubPrimaryMetric(stats.primaryMetric, stats.currentUserEntry.primaryValue)
                  : formatClubPrimaryMetric(stats.primaryMetric, 0)}
              </p>
              <p className="text-[11px] text-[#A1A1AA] mt-1 tabular-nums">
                {stats.currentUserEntry
                  ? `Rank ${stats.currentUserEntry.isTied ? `T#${stats.currentUserEntry.rank}` : `#${stats.currentUserEntry.rank}`} · ${stats.currentUserEntry.activityCount} ${stats.currentUserEntry.activityCount === 1 ? 'session' : 'sessions'}`
                  : isMember
                    ? 'No eligible sessions yet'
                    : 'Join club to rank'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                <Trophy size={12} className="text-amber-400" />
                <span>Leading Member</span>
              </span>
              {stats.leader ? (
                <>
                  <p className="font-dotted text-[18px] font-bold text-white mt-1 tabular-nums truncate">
                    {formatClubPrimaryMetric(stats.primaryMetric, stats.leader.primaryValue)}
                  </p>
                  <p className="text-[11.5px] text-[#D4D4D8] mt-0.5 truncate">{stats.leader.userName}</p>
                </>
              ) : (
                <p className="text-[12.5px] text-[#71717A] mt-2">No leader yet</p>
              )}
            </div>

            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-3.5">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                <Flame size={12} className="text-[#93C5FD]" />
                <span>Most Active</span>
              </span>
              {stats.mostActive ? (
                <>
                  <p className="font-dotted text-[18px] font-bold text-white mt-1 tabular-nums">
                    {stats.mostActive.activityCount}{' '}
                    <span className="font-sans text-[11px] text-[#A1A1AA] font-normal">
                      {stats.mostActive.activityCount === 1 ? 'session' : 'sessions'}
                    </span>
                  </p>
                  <p className="text-[11.5px] text-[#D4D4D8] mt-0.5 truncate">{stats.mostActive.userName}</p>
                </>
              ) : (
                <p className="text-[12.5px] text-[#71717A] mt-2">No sessions yet</p>
              )}
            </div>
          </div>

          {/* Previous-Week Podium — ONLY shown when previous-week eligible data exists */}
          {weekMode === 'current' && stats.previousWeekPodium.length > 0 && (
            <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award size={15} className="text-amber-400" />
                  <h4 className="text-[13.5px] font-semibold text-white">Last Week&apos;s Podium</h4>
                </div>
                <span className="text-[11px] text-[#71717A]">{previousWeekWindow.label}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {stats.previousWeekPodium.map((p) => (
                  <div
                    key={`podium_${p.userId}`}
                    className="rounded-xl bg-[#0A0A0A] border border-[#222224] p-3 flex items-center gap-2.5"
                  >
                    <span
                      className={cn(
                        'w-7 h-7 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0',
                        p.rank === 1
                          ? 'bg-amber-500/20 text-amber-300'
                          : p.rank === 2
                            ? 'bg-zinc-500/20 text-zinc-200'
                            : 'bg-orange-500/20 text-orange-300'
                      )}
                    >
                      <Medal size={13} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[12.5px] font-semibold text-white truncate">
                        {p.isTied ? `T#${p.rank}` : `#${p.rank}`} {p.userName}
                      </p>
                      <p className="text-[11.5px] text-[#93C5FD] font-semibold tabular-nums">
                        {formatClubPrimaryMetric(stats.primaryMetric, p.primaryValue)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Weekly Leaderboard */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#222224] flex items-center justify-between gap-2">
              <div>
                <h4 className="text-[14px] font-semibold text-white">
                  {weekMode === 'current' ? 'This Week Leaderboard' : 'Previous Week Leaderboard'}
                </h4>
                <p className="text-[11px] text-[#71717A]">
                  Ranked by {sportMeta.primaryMetricLabel.toLowerCase()} · Ties share rank (1, 1, 3)
                </p>
              </div>
              <span className="text-[11.5px] text-[#A1A1AA] tabular-nums shrink-0">
                {stats.activeMemberCount} active
              </span>
            </div>

            {stats.leaderboard.length === 0 ? (
              <div className="p-6 text-center space-y-1">
                <p className="text-[13.5px] font-semibold text-white">No weekly rankings yet</p>
                <p className="text-[12px] text-[#A1A1AA]">
                  Log an eligible {sportMeta.shortLabel.toLowerCase()} session during {activeWeekWindow.label} to appear on the leaderboard.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-[#222224]">
                  {displayedRows.map((entry) => renderLeaderboardRow(entry))}
                </div>

                {/* Current member outside Top 10: show member above, current user, and member below */}
                {!showFullBoard && stats.currentUserNearby.length > 0 && (
                  <div className="border-t border-[#2E2E32] bg-[#101012]">
                    <div className="px-3.5 py-1.5 text-[10.5px] uppercase tracking-wider font-semibold text-[#93C5FD] border-b border-[#222224]">
                      Your Standing &amp; Nearby Athletes
                    </div>
                    <div className="divide-y divide-[#222224]">
                      {stats.currentUserNearby.map((entry) => renderLeaderboardRow(entry))}
                    </div>
                  </div>
                )}

                {stats.leaderboard.length > 10 && (
                  <div className="p-2.5 border-t border-[#222224] text-center">
                    <button
                      type="button"
                      onClick={() => setShowFullBoard((v) => !v)}
                      className="text-[12px] font-semibold text-[#93C5FD] hover:underline cursor-pointer"
                    >
                      {showFullBoard
                        ? 'Show Top 10'
                        : `View All ${stats.leaderboard.length} Ranked Members`}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Weekly Effort Scatterplot (clubs <= 500 members) */}
          <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BarChart3 size={15} className="text-[#93C5FD]" />
                <h4 className="text-[13.5px] font-semibold text-white">Weekly Effort Distribution</h4>
              </div>
              <span className="text-[11px] text-[#71717A]">
                Sessions vs. {stats.primaryMetric === 'distance_km' ? 'Distance (km)' : 'Active Time'}
              </span>
            </div>

            {stats.scatterplotDisabledForScale ? (
              <p className="text-[12px] text-[#A1A1AA] bg-[#0A0A0A] border border-[#222224] rounded-xl p-3">
                Individual member scatterplots are paused for clubs over 500 members to keep weekly stats fast. Summary totals and rankings remain active above.
              </p>
            ) : stats.scatterplotPoints.length === 0 ? (
              <p className="text-[12px] text-[#71717A] text-center py-4">
                Effort distribution will appear once members log eligible activities this week.
              </p>
            ) : (
              <div className="space-y-2">
                <div className="rounded-xl bg-[#0A0A0A] border border-[#222224] p-3">
                  <svg
                    viewBox="0 0 320 150"
                    className="w-full h-36 overflow-visible"
                    role="img"
                    aria-label="Weekly club effort scatterplot"
                  >
                    {/* Grid lines */}
                    {[0.25, 0.5, 0.75, 1].map((f) => {
                      const y = 125 - f * 105;
                      return (
                        <line
                          key={f}
                          x1={32}
                          y1={y}
                          x2={308}
                          y2={y}
                          stroke="#1F1F23"
                          strokeDasharray="3 3"
                        />
                      );
                    })}
                    {/* Axes */}
                    <line x1={32} y1={125} x2={308} y2={125} stroke="#3F3F46" />
                    <line x1={32} y1={18} x2={32} y2={125} stroke="#3F3F46" />

                    {/* Axis Labels */}
                    <text x={170} y={144} textAnchor="middle" fill="#71717A" fontSize="9.5">
                      Eligible Activities ({scatterMaxX} max)
                    </text>
                    <text x={28} y={24} textAnchor="end" fill="#71717A" fontSize="9">
                      {stats.primaryMetric === 'distance_km'
                        ? `${Math.round(scatterMaxY)}k`
                        : `${Math.round(scatterMaxY / 60)}m`}
                    </text>
                    <text x={28} y={128} textAnchor="end" fill="#71717A" fontSize="9">
                      0
                    </text>

                    {/* Scatter Points */}
                    {stats.scatterplotPoints.map((pt) => {
                      const cx = 42 + (pt.activityCount / scatterMaxX) * 256;
                      const cy = 125 - (pt.primaryValue / scatterMaxY) * 102;
                      return (
                        <g
                          key={pt.userId}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredPoint(pt)}
                          onMouseLeave={() => setHoveredPoint(null)}
                          onClick={() => setHoveredPoint(pt)}
                        >
                          <circle
                            cx={cx}
                            cy={cy}
                            r={pt.isCurrentUser ? 6.5 : 4.5}
                            fill={pt.isCurrentUser ? '#2554C6' : '#A1A1AA'}
                            stroke={pt.isCurrentUser ? '#FFFFFF' : '#141414'}
                            strokeWidth={pt.isCurrentUser ? 2 : 1.2}
                            opacity={0.92}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="flex items-center justify-between text-[11.5px] text-[#A1A1AA] min-h-[18px]">
                  {hoveredPoint ? (
                    <span className="text-white font-medium">
                      {hoveredPoint.userName}: {hoveredPoint.activityCount}{' '}
                      {hoveredPoint.activityCount === 1 ? 'session' : 'sessions'} ·{' '}
                      {formatClubPrimaryMetric(stats.primaryMetric, hoveredPoint.primaryValue)}
                    </span>
                  ) : (
                    <span>Tap any point to inspect a member&apos;s weekly effort.</span>
                  )}
                  <span className="inline-flex items-center gap-1.5 shrink-0">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2554C6] inline-block border border-white" />
                    <span>You</span>
                  </span>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
