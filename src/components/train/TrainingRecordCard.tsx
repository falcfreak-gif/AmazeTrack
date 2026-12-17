import React from 'react';
import {
  ChevronRight,
  Clock,
  Dumbbell,
  Layers,
  PlusSquare,
} from 'lucide-react';
import { RtCard } from '@/src/components/ui/CardsAndChips';
import type { TrainingSessionRecord } from '@/src/types/training';
import { TRAINING_CATEGORY_LABELS } from '@/src/data/trainingExercises';
import { formatHoldSeconds, formatTrainingDuration } from '@/src/services/trainingService';

interface TrainingRecordCardProps {
  session: TrainingSessionRecord;
  onSelect: (session: TrainingSessionRecord) => void;
  onPost: (e: React.MouseEvent, session: TrainingSessionRecord) => void;
  onDelete?: (e: React.MouseEvent, session: TrainingSessionRecord) => void;
}

export function TrainingRecordCard({
  session,
  onSelect,
  onPost,
}: TrainingRecordCardProps) {
  const isHold = session.metricType === 'hold';
  const categoryLabel = TRAINING_CATEGORY_LABELS[session.category] || 'Training';

  const countDisplay = isHold
    ? `${formatHoldSeconds(session.totalHoldSec)} hold`
    : `${session.totalReps} ${session.totalReps === 1 ? 'rep' : 'reps'}`;

  return (
    <RtCard
      tappable
      onClick={() => onSelect(session)}
      className="flex flex-col p-0 overflow-hidden relative group cursor-pointer rounded-2xl transition-all"
    >
      {/* Top Visual Strip: Clean Dark Athletic Header with Set Bars */}
      <div className="h-20 bg-[#0A0A0A] relative flex flex-col justify-between px-3.5 py-2.5 overflow-hidden border-b border-[#262626]">
        {/* Subtle royal-blue top radial wash */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 12% 18%, rgba(37, 84, 198, 0.24), transparent 62%)',
          }}
        />

        {/* Top Row: Icon + Quick Actions */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-[#2554C6] text-white flex items-center justify-center shrink-0">
              <Dumbbell size={14} strokeWidth={1.8} />
            </span>
            <span className="text-[11px] font-medium text-[#D4D4D8] truncate">
              {categoryLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => onPost(e, session)}
              title="Post this training record"
              aria-label="Post this training record"
              className="h-7 px-2.5 rounded-lg bg-[#2554C6] hover:bg-[#1E46A8] border border-[#2554C6] text-white text-[10.5px] font-medium flex items-center gap-1 active:scale-95 transition-all cursor-pointer"
            >
              <PlusSquare size={11} strokeWidth={1.8} />
              <span>Post</span>
            </button>
          </div>
        </div>

        {/* Bottom Visual Set Rhythm Bars */}
        <div className="relative z-10 flex items-end gap-1.5 h-5">
          {session.sets.slice(0, 8).map((s, idx) => {
            const maxVal = Math.max(
              1,
              ...session.sets.map((item) => (isHold ? item.holdSec : item.reps))
            );
            const val = isHold ? s.holdSec : s.reps;
            const pct = Math.max(25, Math.round((val / maxVal) * 100));
            return (
              <div
                key={`${session.id}_set_${idx}`}
                className="flex-1 max-w-[28px] bg-[#2554C6]/80 rounded-t-[3px] transition-all"
                style={{ height: `${pct}%` }}
                title={`Set ${s.setNumber}: ${isHold ? formatHoldSeconds(s.holdSec) : `${s.reps} reps`}`}
              />
            );
          })}
          {session.sets.length > 8 && (
            <span className="text-[10px] text-[#71717A] ml-1 tabular-nums">
              +{session.sets.length - 8}
            </span>
          )}
        </div>
      </div>

      {/* Telemetry Footer */}
      <div className="px-4 py-3 text-white">
        <div className="flex justify-between items-center mb-1 gap-2">
          <span className="text-[14px] font-semibold text-white truncate">
            {session.exerciseName}
          </span>
          <span className="text-[11px] font-medium text-[#71717A] shrink-0 tabular-nums">
            {new Date(session.date).toLocaleDateString()}
          </span>
        </div>

        <div className="flex justify-between items-center text-[12.5px] text-[#A1A1AA]">
          <div className="flex items-center gap-2 font-medium overflow-hidden">
            <span className="inline-flex items-center gap-1 font-dotted font-bold text-[15px] text-white tabular-nums shrink-0">
              <Layers size={12} strokeWidth={1.7} className="text-[#93C5FD]" />
              {session.totalSets} {session.totalSets === 1 ? 'set' : 'sets'}
            </span>
            <span aria-hidden="true" className="text-[#3F3F46]">·</span>
            <span className="font-dotted font-bold text-[14px] text-white tabular-nums truncate">
              {countDisplay}
            </span>
            <span aria-hidden="true" className="text-[#3F3F46]">·</span>
            <span className="inline-flex items-center gap-1 font-dotted text-[12.5px] tabular-nums shrink-0">
              <Clock size={11.5} strokeWidth={1.6} className="text-[#A1A1AA]" />
              {formatTrainingDuration(session.durationSec)}
            </span>
          </div>
          <ChevronRight
            size={15}
            strokeWidth={1.75}
            className="text-[#71717A] group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0"
          />
        </div>
      </div>
    </RtCard>
  );
}
