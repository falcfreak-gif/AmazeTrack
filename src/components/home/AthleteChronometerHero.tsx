import React, { useMemo } from 'react';
import {
  ArrowUpRight,
  Footprints,
  Minus,
  Plus,
  UserPlus,
  Dumbbell,
  CheckSquare,
  ChevronRight,
} from 'lucide-react';
import { formatPaceSafe } from '@/src/utils/runTelemetry';
import { cn } from '@/src/lib/utils';

export interface AthleteDashboardSummary {
  userName: string;
  weeklyDistanceKm: number;
  weeklyGoalKm: number;
  weeklyProgressPct: number;
  totalDistanceKm: number;
  totalRuns: number;
  totalTimeSec: number;
  runningStreakDays: number;
  todayTasksDone: number;
  todayTasksTotal: number;
  onlineCrewCount: number;
  lastRunPaceMinPerKm: number;
  lastRunDistanceKm: number;
  todayTrainingSets?: number;
}

interface AthleteChronometerHeroProps {
  summary: AthleteDashboardSummary;
  onUpdateWeeklyGoal: (nextGoalKm: number) => void;
  onStartSolo: () => void;
  onStartDuo: () => void;
  onOpenTrain: () => void;
  onOpenRuns: () => void;
  onOpenTasks: () => void;
}

const GOAL_PRESETS = [15, 25, 40];

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number
): string {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function getTrainingWindowLabel(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Morning window';
  if (hour < 16) return 'Midday block';
  if (hour < 21) return 'Evening stride';
  return 'Night session';
}

function formatTotalDurationCompact(totalSec: number): string {
  if (!totalSec || totalSec <= 0) return '0m';
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

export function AthleteChronometerHero({
  summary,
  onUpdateWeeklyGoal,
  onStartSolo,
  onStartDuo,
  onOpenTrain,
  onOpenRuns,
  onOpenTasks,
}: AthleteChronometerHeroProps) {
  const {
    userName,
    weeklyDistanceKm,
    weeklyGoalKm,
    weeklyProgressPct,
    totalDistanceKm,
    totalRuns,
    totalTimeSec,
    runningStreakDays,
    todayTasksDone,
    todayTasksTotal,
    onlineCrewCount,
    lastRunPaceMinPerKm,
    lastRunDistanceKm,
    todayTrainingSets = 0,
  } = summary;

  const remainingKm = Math.max(0, weeklyGoalKm - weeklyDistanceKm);
  const goalCleared = weeklyDistanceKm >= weeklyGoalKm && weeklyGoalKm > 0;
  const trainingWindow = useMemo(() => getTrainingWindowLabel(), []);

  const lifetimeAvgPace = useMemo(() => {
    if (totalDistanceKm < 0.05 || totalTimeSec < 10) return "--'--\"";
    return formatPaceSafe(totalTimeSec / 60 / totalDistanceKm);
  }, [totalDistanceKm, totalTimeSec]);

  const lastRunPaceLabel = useMemo(() => {
    if (!lastRunPaceMinPerKm || lastRunPaceMinPerKm <= 0) return null;
    return formatPaceSafe(lastRunPaceMinPerKm);
  }, [lastRunPaceMinPerKm]);

  // 240-degree precision telemetry chronometer geometry (-120deg to +120deg from top)
  const dialGeometry = useMemo(() => {
    const cx = 120;
    const cy = 114;
    const startAngle = -120;
    const endAngle = 120;
    const sweepTotal = endAngle - startAngle; // 240 deg
    const clampedRatio = Math.max(0, Math.min(1, weeklyDistanceKm / Math.max(1, weeklyGoalKm)));
    const activeEndAngle = startAngle + sweepTotal * clampedRatio;

    const totalTicks = 40;
    const ticks = Array.from({ length: totalTicks + 1 }, (_, i) => {
      const frac = i / totalTicks;
      const angle = startAngle + sweepTotal * frac;
      const isMajor = i % 10 === 0;
      const outerR = 98;
      const innerR = isMajor ? 84 : 89.5;
      const p1 = polarToCartesian(cx, cy, innerR, angle);
      const p2 = polarToCartesian(cx, cy, outerR, angle);
      const lit = clampedRatio > 0 && frac <= clampedRatio + 0.004;
      return { i, p1, p2, isMajor, lit };
    });

    const trackPath = describeArc(cx, cy, 74, startAngle, endAngle);
    const activeArcPath =
      clampedRatio > 0.008
        ? describeArc(cx, cy, 74, startAngle, Math.min(endAngle, Math.max(startAngle + 2, activeEndAngle)))
        : '';

    const needleAngle = startAngle + sweepTotal * clampedRatio;
    const needleTip = polarToCartesian(cx, cy, 74, needleAngle);
    const needleOuter = polarToCartesian(cx, cy, 102, needleAngle);

    return {
      cx,
      cy,
      ticks,
      trackPath,
      activeArcPath,
      needleTip,
      needleOuter,
      clampedRatio,
    };
  }, [weeklyDistanceKm, weeklyGoalKm]);

  const tasksComplete = todayTasksTotal > 0 && todayTasksDone >= todayTasksTotal;

  return (
    <section aria-label="Athlete command deck" className="space-y-4">
      {/* Primary Single-Elevation Architectural Instrument Deck */}
      <div className="rounded-2xl bg-[#141414] border border-[#262626] p-4 sm:p-6">
        {/* Top Editorial Greeting & Unboxed Metadata */}
        <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-[#222224]">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[12px] text-[#A1A1AA]">
              <span>{trainingWindow}</span>
              <span aria-hidden="true" className="text-[#52525B]">·</span>
              <span className="tabular-nums">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            </div>
            <h1 className="font-display text-[24px] sm:text-[28px] font-semibold text-white tracking-tight leading-tight mt-1 truncate">
              Hello, {userName || 'Athlete'}
            </h1>
          </div>

          {/* Interactive Weekly Target Presets + Stepper */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div
              className="hidden xs:flex items-center gap-0.5 p-0.5 rounded-lg bg-[#0A0A0A] border border-[#262626]"
              role="group"
              aria-label="Weekly distance goal presets"
            >
              {GOAL_PRESETS.map((preset) => {
                const active = weeklyGoalKm === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    data-haptic="selection"
                    onClick={() => onUpdateWeeklyGoal(preset)}
                    className={cn(
                      'h-8 px-2.5 rounded-md text-[11px] font-medium tabular-nums transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white',
                      active
                        ? 'bg-white text-[#0A0A0A] font-semibold'
                        : 'text-[#A1A1AA] hover:text-white'
                    )}
                  >
                    {preset}K
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => onUpdateWeeklyGoal(weeklyGoalKm - 5)}
                className="w-9 h-9 rounded-lg bg-[#0A0A0A] border border-[#262626] hover:border-[#3F3F46] text-[#E4E4E7] hover:text-white flex items-center justify-center cursor-pointer active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
                aria-label="Decrease weekly goal by 5 km"
              >
                <Minus size={14} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                data-haptic="selection"
                onClick={() => onUpdateWeeklyGoal(weeklyGoalKm + 5)}
                className="w-9 h-9 rounded-lg bg-[#0A0A0A] border border-[#262626] hover:border-[#3F3F46] text-[#E4E4E7] hover:text-white flex items-center justify-center cursor-pointer active:scale-95 transition-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
                aria-label="Increase weekly goal by 5 km"
              >
                <Plus size={14} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>

        {/* Asymmetric Split: 240° Chronometer Gauge (Left) + Kinetic Launch Matrix (Right) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-5 items-center">
          {/* Precision Radial Chronometer */}
          <div className="md:col-span-5 flex flex-col items-center justify-center">
            <div className="relative w-[224px] h-[182px] select-none">
              <svg
                viewBox="0 0 240 198"
                className="w-full h-full overflow-visible"
                role="img"
                aria-label={`Weekly target progress: ${weeklyDistanceKm.toFixed(1)} of ${weeklyGoalKm} kilometers (${weeklyProgressPct}%)`}
              >
                {/* Graduated 40-Tick Instrument Scale */}
                {dialGeometry.ticks.map((t) => (
                  <line
                    key={t.i}
                    x1={t.p1.x}
                    y1={t.p1.y}
                    x2={t.p2.x}
                    y2={t.p2.y}
                    stroke={t.lit ? '#FFFFFF' : t.isMajor ? '#3F3F46' : '#262626'}
                    strokeWidth={t.isMajor ? 1.75 : 1.15}
                    strokeLinecap="round"
                  />
                ))}

                {/* Inner Track Rail */}
                <path
                  d={dialGeometry.trackPath}
                  fill="none"
                  stroke="#222224"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />

                {/* Active High-Contrast Progress Arc */}
                {dialGeometry.activeArcPath && (
                  <path
                    d={dialGeometry.activeArcPath}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    style={{ transition: 'all 450ms cubic-bezier(0.16, 1, 0.3, 1)' }}
                  />
                )}

                {/* Precision Radial Indicator Tip */}
                <circle
                  cx={dialGeometry.needleTip.x}
                  cy={dialGeometry.needleTip.y}
                  r={4.2}
                  fill="#FFFFFF"
                  stroke="#0A0A0A"
                  strokeWidth="2"
                />
                {dialGeometry.clampedRatio > 0 && (
                  <line
                    x1={dialGeometry.needleTip.x}
                    y1={dialGeometry.needleTip.y}
                    x2={dialGeometry.needleOuter.x}
                    y2={dialGeometry.needleOuter.y}
                    stroke="#FFFFFF"
                    strokeWidth="1.25"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                )}

                {/* Scale Endpoints */}
                <text
                  x="34"
                  y="174"
                  fill="#71717A"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                >
                  0
                </text>
                <text
                  x="120"
                  y="13"
                  fill="#71717A"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                >
                  {Math.round(weeklyGoalKm / 2)}K
                </text>
                <text
                  x="206"
                  y="174"
                  fill="#A1A1AA"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                  textAnchor="middle"
                >
                  {weeklyGoalKm}K
                </text>
              </svg>

              {/* Center Telemetry Readout */}
              <div className="absolute inset-x-0 top-[54px] flex flex-col items-center text-center pointer-events-none">
                <span className="text-[11px] font-medium text-[#A1A1AA]">
                  Weekly volume
                </span>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="font-dotted text-[34px] font-extrabold text-white leading-none tabular-nums">
                    {weeklyDistanceKm.toFixed(1)}
                  </span>
                  <span className="text-[12px] font-medium text-[#A1A1AA]">km</span>
                </div>
                <div className="flex items-center gap-1.5 mt-2 text-[11.5px] text-[#A1A1AA] tabular-nums">
                  <span className="text-white font-semibold">{weeklyProgressPct}%</span>
                  <span aria-hidden="true" className="text-[#52525B]">·</span>
                  <span>
                    {goalCleared
                      ? 'Target cleared'
                      : `${remainingKm.toFixed(1)} km left`}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Asymmetric Focal Launch Matrix */}
          <div className="md:col-span-7 flex flex-col gap-3">
            {/* Single Dominant Primary CTA: Solo Run */}
            <button
              type="button"
              data-haptic="medium"
              onClick={onStartSolo}
              className="w-full rounded-xl bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] px-4 py-4 text-left flex items-center justify-between gap-3 active:scale-[0.99] transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#141414]"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <span className="w-11 h-11 rounded-lg bg-[#0A0A0A] text-white flex items-center justify-center shrink-0">
                  <Footprints size={19} strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <div className="font-display text-[16px] font-semibold tracking-tight leading-tight text-[#0A0A0A]">
                    Start Solo
                  </div>
                  <div className="text-[12px] text-[#52525B] mt-0.5 truncate tabular-nums">
                    {lastRunPaceLabel && lastRunDistanceKm > 0
                      ? `Last ${lastRunDistanceKm.toFixed(1)} km · ${lastRunPaceLabel}/km`
                      : 'Run, jog, cycle, bike & GPS map'}
                  </div>
                </div>
              </div>
              <ArrowUpRight
                size={18}
                strokeWidth={2}
                className="text-[#0A0A0A] shrink-0 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform"
              />
            </button>

            {/* Secondary Companion Pair: Duo Sync + Groups & Races */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-haptic="medium"
                onClick={onStartDuo}
                className="rounded-xl bg-[#0A0A0A] border border-[#262626] hover:border-white/50 px-3.5 py-3.5 text-left flex flex-col justify-between min-h-[88px] active:scale-[0.98] transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
              >
                <div className="flex items-center justify-between w-full">
                  <UserPlus size={16} strokeWidth={1.6} className="text-white" />
                  <ArrowUpRight
                    size={14}
                    strokeWidth={1.6}
                    className="text-[#71717A] group-hover:text-white transition-colors"
                  />
                </div>
                <div className="mt-3 min-w-0">
                  <p className="text-[14px] font-semibold text-white leading-tight truncate">
                    Start Duo
                  </p>
                  <p className="text-[11.5px] text-[#A1A1AA] mt-0.5 truncate tabular-nums">
                    {onlineCrewCount > 0
                      ? `${onlineCrewCount} crew active now`
                      : 'Live partner GPS sync'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                data-haptic="selection"
                onClick={onOpenTrain}
                className="rounded-xl bg-[#0A0A0A] border border-[#262626] hover:border-white/50 px-3.5 py-3.5 text-left flex flex-col justify-between min-h-[88px] active:scale-[0.98] transition-all cursor-pointer group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white"
              >
                <div className="flex items-center justify-between w-full">
                  <span className="w-7 h-7 rounded-lg bg-[#0F766E] text-white flex items-center justify-center shrink-0">
                    <Dumbbell size={14} strokeWidth={1.85} />
                  </span>
                  <ArrowUpRight
                    size={14}
                    strokeWidth={1.6}
                    className="text-[#71717A] group-hover:text-white transition-colors"
                  />
                </div>
                <div className="mt-3 min-w-0">
                  <p className="text-[14px] font-semibold text-white leading-tight truncate">
                    Train
                  </p>
                  <p className="text-[11.5px] text-[#A1A1AA] mt-0.5 truncate tabular-nums">
                    {todayTrainingSets > 0
                      ? `${todayTrainingSets} ${todayTrainingSets === 1 ? 'set' : 'sets'} logged today`
                      : 'AI camera & timer'}
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Unboxed Hairline-Divided Live Telemetry Ledger (No nested cards) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 gap-x-4 pt-5 mt-5 border-t border-[#222224]">
          <button
            type="button"
            onClick={onOpenRuns}
            className="text-left cursor-pointer group min-h-[44px] flex flex-col justify-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white rounded-md"
          >
            <span className="text-[11.5px] text-[#71717A] block">Lifetime distance</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="font-dotted text-[18px] font-bold text-white tabular-nums group-hover:text-[#D4D4D8] transition-colors">
                {totalDistanceKm.toFixed(1)}
              </span>
              <span className="text-[11px] text-[#71717A]">km</span>
              <span aria-hidden="true" className="text-[#3F3F46] mx-0.5">·</span>
              <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                {totalRuns} {totalRuns === 1 ? 'run' : 'runs'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenRuns}
            className="text-left cursor-pointer group min-h-[44px] flex flex-col justify-center sm:pl-4 sm:border-l sm:border-[#222224] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white rounded-md"
          >
            <span className="text-[11.5px] text-[#71717A] block">Average pace</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="font-dotted text-[18px] font-bold text-white tabular-nums group-hover:text-[#D4D4D8] transition-colors">
                {lifetimeAvgPace}
              </span>
              <span className="text-[11px] text-[#71717A]">/km</span>
              <span aria-hidden="true" className="text-[#3F3F46] mx-0.5">·</span>
              <span className="text-[11px] text-[#A1A1AA] tabular-nums">
                {formatTotalDurationCompact(totalTimeSec)}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTasks}
            className="text-left cursor-pointer group min-h-[44px] flex flex-col justify-center sm:pl-4 sm:border-l sm:border-[#222224] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white rounded-md"
          >
            <span className="text-[11.5px] text-[#71717A] block">Active streak</span>
            <div className="flex items-baseline gap-1 mt-1">
              <span className="font-dotted text-[18px] font-bold text-white tabular-nums group-hover:text-[#D4D4D8] transition-colors">
                {runningStreakDays}
              </span>
              <span className="text-[11px] text-[#71717A]">
                {runningStreakDays === 1 ? 'day' : 'days'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenTasks}
            className="text-left cursor-pointer group min-h-[44px] flex flex-col justify-center sm:pl-4 sm:border-l sm:border-[#222224] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white rounded-md"
          >
            <span className="text-[11.5px] text-[#71717A] flex items-center justify-between">
              <span>Daily tasks</span>
              <ChevronRight
                size={13}
                strokeWidth={1.75}
                className="text-[#71717A] group-hover:text-white group-hover:translate-x-0.5 transition-all"
              />
            </span>
            <div className="flex items-center gap-1.5 mt-1">
              <CheckSquare
                size={14}
                strokeWidth={1.75}
                className={tasksComplete ? 'text-white' : 'text-[#A1A1AA]'}
              />
              <span className="font-dotted text-[18px] font-bold text-white tabular-nums">
                {todayTasksDone}/{todayTasksTotal}
              </span>
              <span className="text-[11px] text-[#A1A1AA]">
                {tasksComplete ? 'done' : 'today'}
              </span>
            </div>
          </button>
        </div>
      </div>
    </section>
  );
}
