import React, { useState, useEffect } from 'react';
import { Calendar, Clock, MapPin, Gauge, CheckCircle2, Play, Check, ListTodo, Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/src/lib/utils';
import { auth } from '@/src/firebase/config';
import { getScheduleTimeState } from '@/src/utils/scheduleTiming';

export interface RunScheduleData {
  id: string;
  title: string;
  targetDate: string; // e.g. "2026-09-22"
  targetTime: string; // e.g. "07:00"
  scheduledAt?: number; // Exact UTC epoch ms for synced notifications across devices
  distanceKm: number;
  targetPace?: string;
  meetingPoint?: string;
  note?: string;
  proposedBy: string;
  proposedByName: string;
  status: 'proposed' | 'accepted' | 'declined';
  acceptedAt?: number;
}

interface ScheduleProposalCardProps {
  schedule: RunScheduleData;
  partnerId: string;
  partnerName: string;
  onAccept: (scheduleId: string) => Promise<void>;
  onDecline: (scheduleId: string) => Promise<void>;
}

export function ScheduleProposalCard({
  schedule,
  partnerId,
  partnerName,
  onAccept,
  onDecline
}: ScheduleProposalCardProps) {
  const navigate = useNavigate();
  const currentUid = auth.currentUser?.uid || '';
  const isProposedByMe = schedule.proposedBy === currentUid;
  const isAccepted = schedule.status === 'accepted';
  const isDeclined = schedule.status === 'declined';
  const [actionLoading, setActionLoading] = useState(false);
  const [taskAddedToast, setTaskAddedToast] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick live countdown smoothly (every 1s when within 10 minutes, otherwise every 15s)
  useEffect(() => {
    if (!isAccepted) return;
    const state = getScheduleTimeState(schedule, Date.now());
    if (state.phase === 'expired') return;

    const intervalMs = state.phase === 'upcoming' && state.msRemaining <= 10 * 60 * 1000 ? 1000 : 15000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [isAccepted, schedule.targetDate, schedule.targetTime, schedule.scheduledAt, nowMs]);

  const timeState = getScheduleTimeState(schedule, nowMs);
  const isReadyToStart = isAccepted && timeState.canStartNow;
  const isExpired = isAccepted && timeState.phase === 'expired';

  const handleAcceptClick = async () => {
    setActionLoading(true);
    try {
      await onAccept(schedule.id);
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeclineClick = async () => {
    setActionLoading(true);
    try {
      await onDecline(schedule.id);
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartDuo = () => {
    navigate(`/run?mode=duo&partnerId=${partnerId}&targetDist=${schedule.distanceKm}`);
  };

  const handleAddToDailyTasks = () => {
    try {
      const existing = JSON.parse(localStorage.getItem('rt_scheduled_crew_runs') || '[]');
      const alreadySaved = Array.isArray(existing) && existing.some((item: { id?: string }) => item?.id === schedule.id);
      if (!alreadySaved) {
        existing.push({
          ...schedule,
          partnerId,
          partnerName,
          savedAt: Date.now()
        });
        localStorage.setItem('rt_scheduled_crew_runs', JSON.stringify(existing));
      }
      setTaskAddedToast(true);
      setTimeout(() => setTaskAddedToast(false), 3000);
    } catch {
      setTaskAddedToast(true);
      setTimeout(() => setTaskAddedToast(false), 3000);
    }
  };

  return (
    <div className={cn(
      "w-full max-w-[285px] sm:max-w-[305px] rounded-2xl p-3.5 my-1 bg-[#141414] border transition-colors text-left text-white",
      isReadyToStart
        ? "border-white"
        : isAccepted
          ? "border-[#52525B]"
          : isDeclined
            ? "border-[#262626] opacity-70"
            : "border-[#262626]"
    )}>
      <div className="relative z-10">
      {/* Header Badge */}
      <div className="flex items-center justify-between gap-1.5 mb-2">
        <div className="flex items-center space-x-1.5">
          <div className={cn(
            "w-6 h-6 rounded-full flex items-center justify-center shrink-0 border",
            isReadyToStart
              ? "bg-white text-[#0A0A0A] border-white"
              : "bg-[#1C1C1E] text-white border-[#262626]"
          )}>
            <Calendar size={12} strokeWidth={1.75} />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
            {isReadyToStart ? "It's Run Time" : isAccepted ? 'Scheduled Run' : isDeclined ? 'Declined' : 'Run Proposal'}
          </span>
        </div>

        {/* Status indicator */}
        {isReadyToStart && (
          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[9px] font-bold bg-white text-[#0A0A0A]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0A0A0A] animate-ping" />
            <span>LIVE NOW</span>
          </span>
        )}
        {isAccepted && !isReadyToStart && !isExpired && (
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#1C1C1E] text-white border border-[#3F3F46]">
            <CheckCircle2 size={10} strokeWidth={1.75} className="text-white" />
            <span>FIXED</span>
          </span>
        )}
        {isExpired && (
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#1C1C1E] text-[#71717A] border border-[#262626]">
            <span>PASSED</span>
          </span>
        )}
        {!isAccepted && !isDeclined && (
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-[#1C1C1E] text-[#D4D4D8] border border-[#262626]">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span>PENDING</span>
          </span>
        )}
      </div>

      {/* Run Title */}
      <div className="mb-2">
        <h4 className="text-[13.5px] font-bold text-white tracking-tight leading-snug">
          {schedule.title || 'Crew Duo Run'}
        </h4>
        <div className="flex items-center space-x-1 text-[11px] font-medium text-[#A1A1AA] mt-0.5">
          <Clock size={11} strokeWidth={1.75} className="text-[#71717A]" />
          <span>{timeState.formattedDate} at {timeState.formattedTime}</span>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626] mb-2 text-[11px]">
        <div>
          <span className="text-[9px] uppercase font-bold text-[#71717A] block">Distance</span>
          <span className="font-dotted text-[15px] font-bold text-white tabular-nums">
            {schedule.distanceKm} km
          </span>
        </div>
        <div>
          <span className="text-[9px] uppercase font-bold text-[#71717A] block">Target Pace</span>
          <span className="text-[12px] font-bold text-white flex items-center gap-1 truncate mt-0.5">
            <Gauge size={11} strokeWidth={1.75} className="text-[#A1A1AA] shrink-0" />
            <span className="truncate">{schedule.targetPace || 'Casual'}</span>
          </span>
        </div>
      </div>

      {/* Meeting Point / Location if specified */}
      {schedule.meetingPoint && (
        <div className="flex items-center space-x-1 text-[10px] text-[#A1A1AA] mb-2 px-0.5">
          <MapPin size={11} strokeWidth={1.75} className="shrink-0 text-white" />
          <span className="truncate">{schedule.meetingPoint}</span>
        </div>
      )}

      {/* Note if specified */}
      {schedule.note && (
        <p className="text-[10px] italic text-[#A1A1AA] bg-[#1C1C1E] border-[#262626] p-2 rounded-xl mb-2 border leading-tight">
          "{schedule.note}"
        </p>
      )}

      {/* Action Area: Pending */}
      {!isAccepted && !isDeclined && (
        <div className="mt-1.5 pt-2 border-t border-[#262626]">
          {!isProposedByMe ? (
            <div className="flex items-center space-x-1.5">
              <button
                onClick={handleAcceptClick}
                disabled={actionLoading}
                data-haptic="success"
                className="flex-1 py-1.5 px-2.5 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] font-bold text-[11px] flex items-center justify-center space-x-1 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                <Check size={12} strokeWidth={2.5} />
                <span>Fix & Confirm</span>
              </button>
              <button
                onClick={handleDeclineClick}
                disabled={actionLoading}
                data-haptic="light"
                className="py-1.5 px-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white text-[11px] font-semibold active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                Decline
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-[#A1A1AA]">
                <span className="flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                  <span>Waiting for {partnerName.split(' ')[0]}</span>
                </span>
                <button
                  onClick={handleDeclineClick}
                  disabled={actionLoading}
                  className="text-[9px] text-[#A1A1AA] hover:text-white underline cursor-pointer"
                >
                  Cancel
                </button>
              </div>

              <button
                onClick={handleAcceptClick}
                disabled={actionLoading}
                data-haptic="medium"
                className="w-full py-1.5 px-2 rounded-full bg-[#1C1C1E] border border-[#3F3F46] hover:border-white text-white font-bold text-[11px] flex items-center justify-center space-x-1 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
                title="Confirm this schedule for both runners"
              >
                <Check size={12} strokeWidth={2.5} />
                <span>Lock In Schedule</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Fixed State: STRICTLY time-gated! Start Now appears ONLY when scheduled time is reached */}
      {isAccepted && (
        <div className="mt-1.5 pt-2 border-t border-[#262626] space-y-1.5">
          {isReadyToStart ? (
            <div className="flex items-center space-x-1.5">
              <button
                onClick={handleStartDuo}
                data-haptic="medium"
                className="flex-1 py-2 px-3 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] font-bold text-[11.5px] flex items-center justify-center space-x-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <Play size={11} fill="currentColor" />
                <span>Start Now</span>
              </button>

              <button
                onClick={handleAddToDailyTasks}
                data-haptic="light"
                className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
                title="Add to Daily Tasks"
              >
                <ListTodo size={13} strokeWidth={1.75} />
              </button>
            </div>
          ) : isExpired ? (
            <div className="flex items-center justify-between text-[10.5px] text-[#A1A1AA] px-1 py-0.5">
              <span>Scheduled time passed</span>
              <span className="text-[10px] text-[#71717A]">Reschedule anytime</span>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1 rounded-xl bg-[#1C1C1E] border border-[#262626] px-2.5 py-1.5">
                <div className="flex items-center space-x-1.5 text-[10.5px] font-bold text-white tabular-nums">
                  <Bell size={11} strokeWidth={1.75} className="shrink-0 text-white" />
                  <span className="truncate">{timeState.countdownLabel}</span>
                </div>
                <p className="text-[9.5px] text-[#A1A1AA] mt-0.5 leading-tight">
                  Alerts both runners at {timeState.formattedTime}
                </p>
              </div>

              <button
                onClick={handleAddToDailyTasks}
                data-haptic="light"
                className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-white hover:border-[#3F3F46] flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0"
                title="Add to Daily Tasks"
              >
                <ListTodo size={13} strokeWidth={1.75} />
              </button>
            </div>
          )}

          {taskAddedToast && (
            <div className="text-[9px] text-white bg-[#1C1C1E] border border-[#3F3F46] py-0.5 px-1.5 rounded text-center font-medium animate-in fade-in">
              Added to your Daily Tasks
            </div>
          )}
        </div>
      )}

      {isDeclined && (
        <div className="mt-1.5 text-[10px] text-[#71717A] italic text-center">
          Schedule proposal declined. Send a message to agree on another time.
        </div>
      )}
      </div>
    </div>
  );
}
