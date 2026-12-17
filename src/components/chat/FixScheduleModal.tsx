import React, { useState, useMemo } from 'react';
import { X, Check, AlertCircle, Bell } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { RunScheduleData } from './ScheduleProposalCard';
import { auth } from '@/src/firebase/config';
import {
  parseScheduleTimestamp,
  formatTime12Hour,
  formatCountdown,
} from '@/src/utils/scheduleTiming';

interface FixScheduleModalProps {
  isOpen: boolean;
  onClose: () => void;
  partnerId: string;
  partnerName: string;
  onSendSchedule: (
    schedule: Omit<RunScheduleData, 'id' | 'status' | 'acceptedAt'>,
    instantFix?: boolean
  ) => Promise<void>;
}

const formatLocalDate = (d: Date): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const QUICK_DISTANCES = [3, 5, 10, 15];

export function FixScheduleModal({
  isOpen,
  onClose,
  partnerName,
  onSendSchedule,
}: FixScheduleModalProps) {
  const todayObj = useMemo(() => new Date(), [isOpen]);
  const todayDateStr = formatLocalDate(todayObj);
  const tomorrowDateStr = formatLocalDate(
    new Date(todayObj.getFullYear(), todayObj.getMonth(), todayObj.getDate() + 1)
  );

  const [title, setTitle] = useState('Morning Duo Run');
  const [targetDate, setTargetDate] = useState(tomorrowDateStr);
  const [targetTime, setTargetTime] = useState('07:00');
  const [distanceKm, setDistanceKm] = useState<number>(5);
  const [meetingPoint, setMeetingPoint] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const currentUid = auth.currentUser?.uid || '';
  const currentName = auth.currentUser?.displayName || 'Athlete';

  const scheduledAtMs = parseScheduleTimestamp(targetDate, targetTime);
  const msUntilStart = scheduledAtMs !== null ? scheduledAtMs - Date.now() : 0;
  const isPastTime = scheduledAtMs !== null && msUntilStart < -30_000;

  const handleConfirmOrPropose = async (instantFix: boolean) => {
    if (!targetDate || !targetTime || isPastTime || submitting) return;
    const computedScheduledAt = parseScheduleTimestamp(targetDate, targetTime);

    setSubmitting(true);
    try {
      const payload: Omit<RunScheduleData, 'id' | 'status' | 'acceptedAt'> = {
        title: title.trim() || `${distanceKm}K Duo Run`,
        targetDate,
        targetTime,
        distanceKm: Number(distanceKm) || 5,
        meetingPoint: meetingPoint.trim() || 'Virtual GPS Duo Run',
        proposedBy: currentUid,
        proposedByName: currentName,
        ...(computedScheduledAt !== null ? { scheduledAt: computedScheduledAt } : {}),
      };
      await onSendSchedule(payload, instantFix);
      onClose();
    } catch (err) {
      console.error('Failed to submit schedule:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleConfirmOrPropose(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 animate-in fade-in duration-150"
      onClick={() => !submitting && onClose()}
    >
      <div
        className="w-full sm:max-w-[380px] rounded-t-[24px] sm:rounded-[24px] bg-[#141414] border border-[#262626] text-white overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Header */}
        <div className="relative z-10 flex items-center justify-between px-5 pt-4 pb-3 border-b border-[#262626]">
          <div className="min-w-0">
            <h3 className="text-[16px] font-bold tracking-tight text-white leading-tight">
              Fix Run Schedule
            </h3>
            <p className="text-[12px] text-[#A1A1AA] truncate mt-0.5">
              With {partnerName}
            </p>
          </div>
          <button
            type="button"
            data-haptic="light"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>

        {/* Minimal Essential Form */}
        <form onSubmit={handleSubmit} className="relative z-10 px-5 pt-4 pb-[max(1.25rem,var(--safe-bottom))] space-y-4">
          {/* 1. Run Name */}
          <div>
            <label className="block text-[12px] font-semibold text-[#A1A1AA] mb-1.5">
              Run Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Morning 5K Run"
              maxLength={80}
              className="w-full h-11 px-3.5 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white text-white placeholder:text-[#71717A] text-[14px] font-medium focus:outline-none transition-colors"
            />
          </div>

          {/* 2. Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[12px] font-semibold text-[#A1A1AA]">
                  Date
                </label>
                <div className="flex items-center gap-2 text-[11px] font-semibold">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setTargetDate(todayDateStr)}
                    className={cn(
                      'cursor-pointer transition-colors',
                      targetDate === todayDateStr
                        ? 'text-white underline underline-offset-2'
                        : 'text-[#71717A] hover:text-white'
                    )}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setTargetDate(tomorrowDateStr)}
                    className={cn(
                      'cursor-pointer transition-colors',
                      targetDate === tomorrowDateStr
                        ? 'text-white underline underline-offset-2'
                        : 'text-[#71717A] hover:text-white'
                    )}
                  >
                    Tmrw
                  </button>
                </div>
              </div>
              <input
                type="date"
                min={todayDateStr}
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white text-white text-[13.5px] font-medium focus:outline-none cursor-pointer tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[12px] font-semibold text-[#A1A1AA] mb-1.5">
                Time
              </label>
              <input
                type="time"
                value={targetTime}
                onChange={(e) => setTargetTime(e.target.value)}
                required
                className="w-full h-11 px-3 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white text-white text-[13.5px] font-medium focus:outline-none cursor-pointer tabular-nums"
              />
            </div>
          </div>

          {/* 3. Distance (Quick Tap + Custom Input) */}
          <div>
            <label className="block text-[12px] font-semibold text-[#A1A1AA] mb-1.5">
              Distance (km)
            </label>
            <div className="flex items-center gap-2">
              <div className="grid grid-cols-4 gap-1.5 flex-1">
                {QUICK_DISTANCES.map((d) => (
                  <button
                    key={d}
                    type="button"
                    data-haptic="selection"
                    onClick={() => setDistanceKm(d)}
                    className={cn(
                      'h-10 rounded-full text-[12.5px] font-dotted font-bold transition-colors cursor-pointer border',
                      distanceKm === d
                        ? 'bg-white text-[#0A0A0A] border-white'
                        : 'bg-[#1C1C1E] text-white border-[#262626] hover:border-[#3F3F46]'
                    )}
                  >
                    {d}k
                  </button>
                ))}
              </div>
              <input
                type="number"
                step="0.5"
                min="1"
                max="100"
                aria-label="Custom distance in kilometers"
                value={distanceKm}
                onChange={(e) => setDistanceKm(parseFloat(e.target.value) || 5)}
                required
                className="w-20 h-10 px-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white text-white text-[13.5px] font-dotted font-bold text-center focus:outline-none"
              />
            </div>
          </div>

          {/* 4. Optional Location */}
          <div>
            <label className="block text-[12px] font-semibold text-[#A1A1AA] mb-1.5">
              Location <span className="font-normal text-[#71717A]">(optional)</span>
            </label>
            <input
              type="text"
              value={meetingPoint}
              onChange={(e) => setMeetingPoint(e.target.value)}
              placeholder="Virtual GPS Duo Run"
              maxLength={80}
              className="w-full h-11 px-3.5 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white text-white placeholder:text-[#71717A] text-[13.5px] font-medium focus:outline-none transition-colors"
            />
          </div>

          {/* Quiet 1-line timing status */}
          {isPastTime ? (
            <p className="flex items-center gap-1.5 text-[12px] text-[#D4D4D8]">
              <AlertCircle size={14} strokeWidth={1.75} className="shrink-0 text-white" />
              <span>Pick an upcoming time for this date.</span>
            </p>
          ) : scheduledAtMs !== null ? (
            <p className="flex items-center gap-1.5 text-[12px] text-[#A1A1AA] tabular-nums">
              <Bell size={13} strokeWidth={1.75} className="shrink-0 text-white" />
              <span>
                Reminder at <strong className="text-white">{formatTime12Hour(targetTime)}</strong> · {formatCountdown(msUntilStart)}
              </span>
            </p>
          ) : null}

          {/* Primary Action + Quiet Secondary Option */}
          <div className="pt-1 space-y-2.5">
            <button
              type="submit"
              data-haptic="success"
              disabled={submitting || isPastTime}
              className="w-full h-11 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] active:scale-[0.98] font-bold text-[14px] flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Check size={16} strokeWidth={2.25} />
              <span>{submitting ? 'Scheduling...' : 'Fix Schedule'}</span>
            </button>

            <button
              type="button"
              data-haptic="light"
              onClick={() => handleConfirmOrPropose(false)}
              disabled={submitting || isPastTime}
              className="w-full py-1.5 text-[12.5px] font-semibold text-[#A1A1AA] hover:text-white transition-colors cursor-pointer disabled:opacity-45"
            >
              Send for {partnerName.split(' ')[0]}&apos;s approval instead
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
