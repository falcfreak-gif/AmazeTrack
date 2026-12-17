import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock,
  Dumbbell,
  Eye,
  EyeOff,
  Flame,
  Layers,
  PlusSquare,
  Trash2,
  X,
} from 'lucide-react';
import type { TrainingSessionRecord } from '@/src/types/training';
import { TRAINING_CATEGORY_LABELS } from '@/src/data/trainingExercises';
import {
  formatHoldSeconds,
  formatTrainingDuration,
  updateTrainingVisibility,
} from '@/src/services/trainingService';

interface TrainingDetailModalProps {
  session: TrainingSessionRecord;
  onClose: () => void;
  onPost?: (session: TrainingSessionRecord) => void;
  onDelete?: (session: TrainingSessionRecord) => void;
  readOnly?: boolean;
  athleteName?: string;
}

export function TrainingDetailModal({
  session,
  onClose,
  onPost,
  onDelete,
  readOnly = false,
  athleteName,
}: TrainingDetailModalProps) {
  const [visibility, setVisibility] = useState<'public' | 'private'>(
    session.visibility === 'private' ? 'private' : 'public'
  );
  const [savingVisibility, setSavingVisibility] = useState(false);

  useEffect(() => {
    setVisibility(session.visibility === 'private' ? 'private' : 'public');
  }, [session.id, session.visibility]);

  if (typeof document === 'undefined') return null;

  const isHold = session.metricType === 'hold';
  const categoryLabel = TRAINING_CATEGORY_LABELS[session.category] || 'Training';

  const handleToggleVisibility = async () => {
    if (savingVisibility || readOnly) return;
    const next: 'public' | 'private' = visibility === 'private' ? 'public' : 'private';
    setSavingVisibility(true);
    try {
      await updateTrainingVisibility(session.id, next);
      setVisibility(next);
    } catch (err) {
      console.error('Failed to update training visibility:', err);
    } finally {
      setSavingVisibility(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-[#141414] border border-[#262626] text-white max-h-[90dvh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#262626] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#2554C6] text-white flex items-center justify-center shrink-0">
              <Dumbbell size={18} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-white truncate">
                {session.exerciseName}
              </h2>
              <p className="text-[12px] text-[#A1A1AA] truncate">
                {athleteName ? `${athleteName} · ` : ''}
                {categoryLabel} ·{' '}
                {new Date(session.date).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close training details"
            className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5 no-scrollbar">
          {/* Primary Summary Metrics */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                <Layers size={11} className="text-[#93C5FD]" />
                Sets
              </span>
              <p className="font-dotted text-[22px] font-bold text-white mt-1 tabular-nums">
                {session.totalSets}
              </p>
            </div>

            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
              <span className="text-[11px] text-[#71717A] block">
                {isHold ? 'Total Hold' : 'Total Reps'}
              </span>
              <p className="font-dotted text-[22px] font-bold text-white mt-1 tabular-nums">
                {isHold ? formatHoldSeconds(session.totalHoldSec) : session.totalReps}
              </p>
            </div>

            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3">
              <span className="text-[11px] text-[#71717A] flex items-center gap-1">
                <Clock size={11} className="text-[#A1A1AA]" />
                Duration
              </span>
              <p className="font-dotted text-[22px] font-bold text-white mt-1 tabular-nums">
                {formatTrainingDuration(session.durationSec)}
              </p>
            </div>
          </div>

          {/* Secondary Info Line */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#A1A1AA] px-1">
            <span>{session.muscleGroup}</span>
            {session.totalVolumeKg > 0 && (
              <>
                <span aria-hidden="true" className="text-[#3F3F46]">·</span>
                <span className="text-white font-medium tabular-nums">
                  {session.totalVolumeKg.toLocaleString()} kg volume
                </span>
              </>
            )}
            {session.estimatedCalories > 0 && (
              <>
                <span aria-hidden="true" className="text-[#3F3F46]">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Flame size={12} className="text-[#A1A1AA]" />
                  ~{session.estimatedCalories} kcal
                </span>
              </>
            )}
          </div>

          {/* Set-by-Set Ledger (only when set logs exist) */}
          {session.sets.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[12px] text-[#A1A1AA]">
                <span className="font-semibold text-white">Set Breakdown</span>
                <span className="tabular-nums">{session.sets.length} logged</span>
              </div>

              <div className="divide-y divide-[#222224] rounded-xl bg-[#0A0A0A] border border-[#262626] overflow-hidden">
                {session.sets.map((s) => (
                  <div
                    key={`${session.id}_detail_set_${s.setNumber}`}
                    className="flex items-center justify-between px-3.5 py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-dotted font-bold text-[#93C5FD] tabular-nums w-12">
                        Set {s.setNumber}
                      </span>
                      <span className="font-semibold text-white tabular-nums">
                        {isHold
                          ? `${formatHoldSeconds(s.holdSec)} hold`
                          : `${s.reps} ${s.reps === 1 ? 'rep' : 'reps'}`}
                      </span>
                      {s.weightKg ? (
                        <span className="text-[12px] text-[#A1A1AA] tabular-nums">
                          · {s.weightKg} kg
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11.5px] text-[#A1A1AA] tabular-nums">
                      <Clock size={11.5} className="text-[#71717A]" />
                      <span>{formatTrainingDuration(s.durationSec)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {session.notes ? (
            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] p-3.5">
              <p className="text-[11px] font-medium text-[#71717A] mb-1">Session Notes</p>
              <p className="text-[13px] text-[#E4E4E7] leading-relaxed">{session.notes}</p>
            </div>
          ) : null}

          {/* Owner Club Visibility Toggle */}
          {!readOnly && (
            <div className="rounded-xl bg-[#0A0A0A] border border-[#262626] px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[12px] font-semibold text-white flex items-center gap-1.5">
                  {visibility === 'private' ? (
                    <EyeOff size={13} className="text-[#A1A1AA]" />
                  ) : (
                    <Eye size={13} className="text-[#93C5FD]" />
                  )}
                  <span>{visibility === 'private' ? 'Only You (Hidden from Clubs)' : 'Shared with Joined Clubs'}</span>
                </p>
                <p className="text-[11px] text-[#71717A] mt-0.5">
                  {visibility === 'private'
                    ? 'Excluded from club activity feeds and weekly stats.'
                    : 'Counted in clubs matching this training sport.'}
                </p>
              </div>
              <button
                type="button"
                disabled={savingVisibility}
                onClick={handleToggleVisibility}
                className="px-3 py-1.5 rounded-lg bg-[#1C1C1E] border border-[#3F3F46] hover:border-white text-[11.5px] font-semibold text-white shrink-0 cursor-pointer disabled:opacity-50"
              >
                {savingVisibility ? 'Saving...' : visibility === 'private' ? 'Share' : 'Make Private'}
              </button>
            </div>
          )}
        </div>

        {/* Sticky Action Footer (always visible above bottom nav) */}
        <div className="px-5 py-4 border-t border-[#262626] bg-[#141414] pb-[max(1rem,var(--safe-bottom))] flex items-center gap-2.5 shrink-0">
          {!readOnly && onPost ? (
            <button
              type="button"
              onClick={() => onPost(session)}
              className="flex-1 h-12 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white font-semibold text-[13.5px] flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
            >
              <PlusSquare size={16} strokeWidth={1.8} />
              <span>Post Workout Card</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white font-semibold text-[13.5px] flex items-center justify-center active:scale-[0.98] transition-all cursor-pointer"
            >
              Close
            </button>
          )}

          {!readOnly && onDelete && (
            <button
              type="button"
              onClick={() => onDelete(session)}
              aria-label="Delete training session"
              className="w-12 h-12 rounded-xl bg-[#1C1C1E] border border-[#262626] hover:border-rose-500/50 text-[#A1A1AA] hover:text-rose-400 flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Trash2 size={16} strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
