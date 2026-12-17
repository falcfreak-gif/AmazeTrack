export interface ScheduleTimeInput {
  targetDate: string;
  targetTime: string;
  scheduledAt?: number;
  status?: 'proposed' | 'accepted' | 'declined';
}

export type SchedulePhase = 'upcoming' | 'ready' | 'expired';

export interface ScheduleTimeState {
  phase: SchedulePhase;
  scheduledAtMs: number | null;
  msRemaining: number;
  canStartNow: boolean;
  countdownLabel: string;
  formattedTime: string;
  formattedDate: string;
}

/** How long after the scheduled start time the "Start Now" launch window remains active (2 hours) */
export const SCHEDULE_LAUNCH_WINDOW_MS = 2 * 60 * 60 * 1000;

/**
 * Computes exact local epoch timestamp (ms) for a schedule's date + time.
 * Prefers stored `scheduledAt` UTC epoch when present so both partners trigger
 * at the exact same real-world instant even across time zones.
 */
export function parseScheduleTimestamp(
  targetDate?: string,
  targetTime?: string,
  scheduledAt?: number
): number | null {
  if (typeof scheduledAt === 'number' && Number.isFinite(scheduledAt) && scheduledAt > 0) {
    return scheduledAt;
  }
  if (!targetDate || !targetTime) return null;

  const dateParts = targetDate.split('-').map(Number);
  const timeParts = targetTime.split(':').map(Number);
  if (dateParts.length !== 3 || timeParts.length < 2) return null;

  const [year, month, day] = dateParts;
  const [hours, minutes] = timeParts;
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes)
  ) {
    return null;
  }

  const dt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Formats "07:00" -> "7:00 AM", "19:30" -> "7:30 PM"
 */
export function formatTime12Hour(timeStr: string): string {
  if (!timeStr) return '';
  const parts = timeStr.split(':').map(Number);
  if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return timeStr;
  }
  const [h, m] = parts;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Formats "YYYY-MM-DD" relative to today ("Today", "Tomorrow", "In 2 Days", or short date).
 */
export function formatScheduleDateLabel(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const parts = dateStr.split('-').map(Number);
    if (parts.length === 3 && parts.every(Number.isFinite)) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const target = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
      const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 0) return 'Today';
      if (diffDays === 1) return 'Tomorrow';
      if (diffDays === 2) return 'In 2 Days';
      return target.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    }
  } catch {
    // fallback
  }
  return dateStr;
}

/**
 * Formats milliseconds remaining into a crisp athletic countdown string.
 */
export function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return 'Starting now';

  const totalSeconds = Math.ceil(msRemaining / 1000);
  if (totalSeconds < 60) {
    return `in ${totalSeconds}s`;
  }

  const totalMinutes = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (totalMinutes < 10) {
    return secs > 0 ? `in ${totalMinutes}m ${secs}s` : `in ${totalMinutes}m`;
  }

  if (totalMinutes < 60) {
    return `in ${totalMinutes}m`;
  }

  const totalHours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (totalHours < 24) {
    return mins > 0 ? `in ${totalHours}h ${mins}m` : `in ${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  return remHours > 0 ? `in ${days}d ${remHours}h` : `in ${days}d`;
}

/**
 * Evaluates whether a fixed run schedule is still upcoming, has reached its exact
 * scheduled start time (ready to launch), or has expired past the launch window.
 *
 * `canStartNow` is STRICTLY true ONLY when:
 * 1) schedule.status === 'accepted'
 * 2) current time has reached the fixed scheduled timestamp (`nowMs >= scheduledAtMs`)
 * 3) current time is still within the active 2-hour launch window.
 */
export function getScheduleTimeState(
  schedule: ScheduleTimeInput,
  nowMs: number = Date.now()
): ScheduleTimeState {
  const scheduledAtMs = parseScheduleTimestamp(
    schedule.targetDate,
    schedule.targetTime,
    schedule.scheduledAt
  );
  const formattedTime = formatTime12Hour(schedule.targetTime);
  const formattedDate = formatScheduleDateLabel(schedule.targetDate);

  if (scheduledAtMs === null) {
    return {
      phase: 'upcoming',
      scheduledAtMs: null,
      msRemaining: Number.POSITIVE_INFINITY,
      canStartNow: false,
      countdownLabel: `${formattedDate} at ${formattedTime}`,
      formattedTime,
      formattedDate,
    };
  }

  const msRemaining = scheduledAtMs - nowMs;

  if (msRemaining > 0) {
    return {
      phase: 'upcoming',
      scheduledAtMs,
      msRemaining,
      canStartNow: false,
      countdownLabel: `Starts ${formatCountdown(msRemaining)}`,
      formattedTime,
      formattedDate,
    };
  }

  if (nowMs <= scheduledAtMs + SCHEDULE_LAUNCH_WINDOW_MS) {
    return {
      phase: 'ready',
      scheduledAtMs,
      msRemaining: 0,
      canStartNow: schedule.status === 'accepted',
      countdownLabel: 'Time reached • Ready to run',
      formattedTime,
      formattedDate,
    };
  }

  return {
    phase: 'expired',
    scheduledAtMs,
    msRemaining,
    canStartNow: false,
    countdownLabel: 'Scheduled time passed',
    formattedTime,
    formattedDate,
  };
}

/**
 * Plays a gentle two-tone athletic notification chime when a scheduled run time arrives.
 */
export function playScheduleAlertChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5 crisp chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.3);
    });
  } catch {
    // Ignore autoplay restrictions
  }
}
