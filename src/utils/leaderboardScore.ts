export interface RunBreakdownStats {
  soloRunsCount: number;
  duoRunsCount: number;
  soloDistanceKm: number;
  duoDistanceKm: number;
  totalDistanceKm: number;
  runsCount: number;
  totalDurationSec: number;
  totalSteps: number;
}

export interface PlayerWorkMetrics extends RunBreakdownStats {
  taskXp: number;
  totalTasksCompleted: number;
  taskStreak: number;
  todayCompletedCount: number;
  todayCompletedAll: boolean;
  eventFinishesCount: number;
  crewmatesCount: number;
}

function nonNeg(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Inspects a single Firestore run document and classifies it as Duo or Solo.
 */
export function isDuoRunRecord(runData: Record<string, any>): boolean {
  if (!runData) return false;
  return (
    runData.mode === 'duo' ||
    runData.type === 'duo' ||
    runData.activityMode === 'duo' ||
    Boolean(runData.duoPartnerId) ||
    Boolean(runData.duoPartnerName)
  );
}

/**
 * Aggregates a user's `users/{uid}/runs` documents into Solo vs Duo run counts,
 * distances, active duration, and steps.
 */
export function aggregateRunDocs(runDocs: Array<Record<string, any>>): RunBreakdownStats {
  let soloRunsCount = 0;
  let duoRunsCount = 0;
  let soloDistanceKm = 0;
  let duoDistanceKm = 0;
  let totalDurationSec = 0;
  let totalSteps = 0;

  for (const data of runDocs) {
    const dist = nonNeg(data?.distance);
    const dur = nonNeg(data?.duration);
    const steps = nonNeg(data?.steps);

    totalDurationSec += dur;
    totalSteps += steps;

    if (isDuoRunRecord(data)) {
      duoRunsCount += 1;
      duoDistanceKm += dist;
    } else {
      soloRunsCount += 1;
      soloDistanceKm += dist;
    }
  }

  const totalDistanceKm = Math.round((soloDistanceKm + duoDistanceKm) * 100) / 100;

  return {
    soloRunsCount,
    duoRunsCount,
    soloDistanceKm: Math.round(soloDistanceKm * 100) / 100,
    duoDistanceKm: Math.round(duoDistanceKm * 100) / 100,
    totalDistanceKm,
    runsCount: soloRunsCount + duoRunsCount,
    totalDurationSec: Math.round(totalDurationSec),
    totalSteps: Math.round(totalSteps),
  };
}

/**
 * Unified all-activity leaderboard score (XP) combining EVERY piece of work a player
 * performs in the app:
 *  - Solo Running (runs + distance)
 *  - Duo Running (runs + distance + teamwork bonus)
 *  - Active Moving Time & Steps
 *  - Daily Tasks / Quests & Streaks
 *  - Community Event Race Finishes
 *  - Crewmate Connections
 */
export function calculateOverallLeaderboardScore(metrics: PlayerWorkMetrics): number {
  const duoRuns = nonNeg(metrics.duoRunsCount);
  const soloRunsBase = nonNeg(metrics.soloRunsCount);
  const totalRuns = Math.max(nonNeg(metrics.runsCount), soloRunsBase + duoRuns);
  // If cached runsCount exceeds known solo+duo breakdown, credit the difference as solo runs
  const effectiveSoloRuns = Math.max(soloRunsBase, totalRuns - duoRuns);

  const duoDist = nonNeg(metrics.duoDistanceKm);
  const soloDistBase = nonNeg(metrics.soloDistanceKm);
  const totalDist = Math.max(nonNeg(metrics.totalDistanceKm), soloDistBase + duoDist);
  const effectiveSoloDist = Math.max(soloDistBase, Math.max(0, totalDist - duoDist));

  const durationMinutes = nonNeg(metrics.totalDurationSec) / 60;
  const totalSteps = nonNeg(metrics.totalSteps);

  const tasksCompleted = nonNeg(metrics.totalTasksCompleted);
  const rawTaskXp = nonNeg(metrics.taskXp);
  const effectiveTaskXp = rawTaskXp > 0 ? rawTaskXp : tasksCompleted * 60;
  const taskStreak = nonNeg(metrics.taskStreak);
  const todayDone = nonNeg(metrics.todayCompletedCount);
  const todayAllBonus = metrics.todayCompletedAll ? 50 : todayDone * 10;

  const eventFinishes = nonNeg(metrics.eventFinishesCount);
  const crewmates = nonNeg(metrics.crewmatesCount);

  // 1. Solo Running work
  const soloRunScore = effectiveSoloRuns * 45 + effectiveSoloDist * 60;

  // 2. Duo Running work (includes crew coordination bonus)
  const duoRunScore = duoRuns * 80 + duoDist * 85;

  // 3. Active physical effort (moving minutes + step volume)
  const effortScore = durationMinutes * 2 + totalSteps / 250;

  // 4. Daily Tasks, Quests & Consistency Streaks
  const taskScore = effectiveTaskXp + tasksCompleted * 15 + taskStreak * 40 + todayAllBonus;

  // 5. Out-of-task app engagement (Events, Crewmates)
  const eventScore = eventFinishes * 150;
  const crewScore = crewmates * 25;

  return Math.round(
    soloRunScore +
      duoRunScore +
      effortScore +
      taskScore +
      eventScore +
      crewScore
  );
}
