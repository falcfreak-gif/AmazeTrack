import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { formatTimerMMSS, type GuidedStep } from '@/src/utils/taskVerification';
import {
  X,
  Play,
  Pause,
  Volume2,
  VolumeX,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ChevronRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export interface GuidedTimerVerificationResult {
  durationSec: number;
  summary: string;
}

interface GuidedTimerModalProps {
  isOpen: boolean;
  taskTitle: string;
  categoryLabel: string;
  xpAmount: number;
  totalDurationSec: number;
  steps: GuidedStep[];
  onClose: () => void;
  onVerified: (result: GuidedTimerVerificationResult) => void;
}

function playStepChime(isFinal = false) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = isFinal ? [523.25, 659.25, 783.99] : [587.33, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const startAt = ctx.currentTime + idx * 0.12;
      gain.gain.setValueAtTime(0.08, startAt);
      gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.19);
    });
    setTimeout(() => ctx.close().catch(() => {}), 800);
  } catch {
    // ignore audio restrictions
  }
}

export function GuidedTimerModal({
  isOpen,
  taskTitle,
  categoryLabel,
  xpAmount,
  totalDurationSec,
  steps,
  onClose,
  onVerified
}: GuidedTimerModalProps) {
  const safeSteps = useMemo<GuidedStep[]>(() => {
    if (steps && steps.length > 0) return steps;
    return [
      {
        title: 'Guided Session',
        instruction: 'Stay present and complete your mobility routine at a calm, controlled pace.',
        durationSec: Math.max(60, totalDurationSec),
        breatheCue: 'Steady nasal breathing'
      }
    ];
  }, [steps, totalDurationSec]);

  const totalSec = useMemo(
    () => Math.max(30, safeSteps.reduce((sum, s) => sum + s.durationSec, 0)),
    [safeSteps]
  );

  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [pauseReason, setPauseReason] = useState<'none' | 'manual' | 'focus_lost'>('none');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [confirmExitOpen, setConfirmExitOpen] = useState<boolean>(false);
  const [isComplete, setIsComplete] = useState<boolean>(false);

  const lastTickMsRef = useRef<number>(0);
  const lastStepIndexRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const soundEnabledRef = useRef<boolean>(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const speakCue = useCallback((text: string) => {
    if (!soundEnabledRef.current) return;
    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 1.02;
        utter.volume = 0.85;
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // ignore
    }
  }, []);

  // Reset state whenever modal opens for a task
  useEffect(() => {
    if (!isOpen) return;
    setElapsedSec(0);
    setIsRunning(false);
    setPauseReason('none');
    setConfirmExitOpen(false);
    setIsComplete(false);
    lastStepIndexRef.current = 0;
    completedRef.current = false;
    lastTickMsRef.current = 0;

    return () => {
      try {
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    };
  }, [isOpen, taskTitle, totalSec]);

  // Strict Anti-Cheat Focus Lock: auto-pause immediately if user switches tab, minimizes app, or blurs window
  useEffect(() => {
    if (!isOpen || isComplete) return;

    const handleFocusLoss = () => {
      setIsRunning((wasRunning) => {
        if (wasRunning) {
          setPauseReason('focus_lost');
          return false;
        }
        return wasRunning;
      });
    };

    const handleVisibility = () => {
      if (document.hidden || document.visibilityState !== 'visible') {
        handleFocusLoss();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleFocusLoss);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleFocusLoss);
    };
  }, [isOpen, isComplete]);

  // Foreground-only monotonic countdown loop (clamped delta prevents system clock manipulation)
  useEffect(() => {
    if (!isOpen || !isRunning || isComplete) return;

    lastTickMsRef.current = performance.now();
    const interval = window.setInterval(() => {
      if (document.hidden || document.visibilityState !== 'visible') {
        setIsRunning(false);
        setPauseReason('focus_lost');
        return;
      }

      const now = performance.now();
      const rawDeltaSec = (now - lastTickMsRef.current) / 1000;
      lastTickMsRef.current = now;
      // Clamp per-interval advancement so background throttling / clock jumps can never fast-forward
      const safeDelta = Math.max(0, Math.min(rawDeltaSec, 0.45));

      setElapsedSec((prev) => {
        const next = Math.min(totalSec, prev + safeDelta);
        return next;
      });
    }, 200);

    return () => window.clearInterval(interval);
  }, [isOpen, isRunning, isComplete, totalSec]);

  // Compute current active step & remaining time within step
  const stepInfo = useMemo(() => {
    let accumulated = 0;
    for (let i = 0; i < safeSteps.length; i++) {
      const s = safeSteps[i];
      if (elapsedSec < accumulated + s.durationSec || i === safeSteps.length - 1) {
        const stepElapsed = Math.max(0, elapsedSec - accumulated);
        const stepRemaining = Math.max(0, s.durationSec - stepElapsed);
        return {
          index: i,
          current: s,
          next: safeSteps[i + 1] || null,
          stepRemaining,
          stepProgress: Math.min(1, stepElapsed / Math.max(1, s.durationSec))
        };
      }
      accumulated += s.durationSec;
    }
    return {
      index: 0,
      current: safeSteps[0],
      next: safeSteps[1] || null,
      stepRemaining: safeSteps[0].durationSec,
      stepProgress: 0
    };
  }, [elapsedSec, safeSteps]);

  // Announce step transitions cleanly
  useEffect(() => {
    if (!isOpen || !isRunning || isComplete) return;
    if (stepInfo.index !== lastStepIndexRef.current) {
      lastStepIndexRef.current = stepInfo.index;
      if (soundEnabledRef.current) {
        playStepChime(false);
        speakCue(`Next step: ${stepInfo.current.title}`);
      }
    }
  }, [stepInfo.index, stepInfo.current.title, isOpen, isRunning, isComplete, speakCue]);

  // Unlock task ONLY once the full timer reaches 00:00
  useEffect(() => {
    if (!isOpen || completedRef.current) return;
    if (elapsedSec >= totalSec) {
      completedRef.current = true;
      setIsRunning(false);
      setIsComplete(true);
      setPauseReason('none');
      if (soundEnabledRef.current) {
        playStepChime(true);
        speakCue('Guided session complete! Mission verified.');
      }

      const minsLabel = `${Math.max(1, Math.round(totalSec / 60))}m`;
      setTimeout(() => {
        onVerified({
          durationSec: totalSec,
          summary: `${minsLabel} guided timer verified`
        });
      }, 1500);
    }
  }, [elapsedSec, totalSec, isOpen, onVerified, speakCue]);

  if (!isOpen) return null;

  const remainingSec = Math.max(0, totalSec - elapsedSec);
  const overallProgress = Math.min(1, elapsedSec / Math.max(1, totalSec));
  const ringRadius = 86;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - overallProgress);

  const handleRequestClose = () => {
    if (elapsedSec > 3 && !isComplete) {
      setIsRunning(false);
      setPauseReason('manual');
      setConfirmExitOpen(true);
    } else {
      onClose();
    }
  };

  const handleTogglePlay = () => {
    if (isComplete) return;
    if (!isRunning) {
      if (elapsedSec === 0 && soundEnabledRef.current) {
        playStepChime(false);
        speakCue(`Starting ${stepInfo.current.title}`);
      }
      setPauseReason('none');
      setIsRunning(true);
    } else {
      setIsRunning(false);
      setPauseReason('manual');
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[130] h-app-viewport w-full bg-[#0A0A0A] text-white flex flex-col overflow-hidden">
      {/* Top Header */}
      <div className="relative z-10 pt-[calc(0.75rem+var(--safe-top))] px-4 pb-2 flex items-center justify-between gap-2">
        <button
          onClick={handleRequestClose}
          data-haptic="light"
          className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center active:scale-95 transition-colors cursor-pointer shrink-0"
          title="Close guided timer"
        >
          <X size={18} strokeWidth={1.75} />
        </button>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#141414] border border-[#262626] text-white text-[11px] font-semibold">
          <ShieldCheck size={13} strokeWidth={1.75} className="shrink-0 text-[#D4D4D8]" />
          <span>Focus-Locked Verification</span>
        </div>

        <button
          onClick={() => setSoundEnabled((s) => !s)}
          data-haptic="selection"
          className="w-10 h-10 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] flex items-center justify-center active:scale-95 transition-colors cursor-pointer shrink-0"
          title={soundEnabled ? 'Mute voice & chimes' : 'Enable voice & chimes'}
        >
          {soundEnabled ? <Volume2 size={17} strokeWidth={1.75} /> : <VolumeX size={17} strokeWidth={1.75} className="text-[#71717A]" />}
        </button>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 py-3 flex flex-col items-center justify-between max-w-md w-full mx-auto">
        {/* Title & Reward */}
        <div className="text-center w-full mb-2">
          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-[#A1A1AA] mb-1">
            <Clock size={11} strokeWidth={1.75} />
            <span>{categoryLabel} • +{xpAmount} Verified XP</span>
          </span>
          <h2 className="text-[19px] sm:text-[21px] font-bold leading-snug text-white">
            {taskTitle}
          </h2>
        </div>

        {/* Focus-Lost Anti-Cheat Banner */}
        <AnimatePresence>
          {pauseReason === 'focus_lost' && !isComplete && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="w-full rounded-xl bg-[#141414] border border-[#3F3F46] px-3.5 py-2.5 mb-2 flex items-start gap-2.5 text-left"
            >
              <AlertTriangle size={16} strokeWidth={1.75} className="text-white shrink-0 mt-0.5" />
              <div className="text-[12px] leading-snug">
                <span className="font-bold text-white block">
                  Timer Paused — Screen Left
                </span>
                <span className="text-[#A1A1AA]">
                  Stay on this screen until 00:00 so your full session can be verified.
                </span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Circular Countdown Ring OR Verified Celebration */}
        {isComplete ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="my-4 w-full rounded-2xl bg-[#141414] border border-white p-6 flex flex-col items-center text-center"
          >
            <div className="w-16 h-16 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center mb-3">
              <CheckCircle2 size={36} strokeWidth={1.75} />
            </div>
            <h3 className="text-[20px] font-bold text-white mb-1">
              Session Verified
            </h3>
            <p className="text-[13px] text-[#A1A1AA] mb-3">
              Full {formatTimerMMSS(totalSec)} guided routine completed with uninterrupted focus.
            </p>
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#1C1C1E] border border-[#3F3F46] text-white text-[12px] font-bold">
              <CheckCircle2 size={13} strokeWidth={1.75} />
              <span>+{xpAmount} Verified XP Unlocked</span>
            </div>
          </motion.div>
        ) : (
          <div className="relative w-[212px] h-[212px] my-2 rounded-full bg-[#141414] border border-[#262626] flex items-center justify-center shrink-0">
            <svg className="w-[196px] h-[196px] -rotate-90" viewBox="0 0 200 200">
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke="#262626"
                strokeWidth="10"
              />
              <circle
                cx="100"
                cy="100"
                r={ringRadius}
                fill="none"
                stroke={isRunning ? '#FFFFFF' : '#71717A'}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-all duration-200"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-dotted text-[40px] font-bold tracking-tight tabular-nums text-white leading-none">
                {formatTimerMMSS(remainingSec)}
              </span>
              <span className="text-[10.5px] font-bold text-[#A1A1AA] mt-1.5 uppercase tracking-wider">
                {isRunning ? 'Counting Live' : elapsedSec > 0 ? 'Paused' : 'Ready to Start'}
              </span>
              <span className="text-[10.5px] font-mono font-bold text-[#D4D4D8] mt-0.5 tabular-nums">
                {Math.round(overallProgress * 100)}% verified
              </span>
            </div>
          </div>
        )}

        {/* Active Guided Step Card */}
        {!isComplete && (
          <div className="w-full rounded-2xl bg-[#141414] border border-[#262626] p-4 my-2">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-white">
                  Step {stepInfo.index + 1} of {safeSteps.length}
                </span>
                <span className="text-[11px] font-mono font-bold tabular-nums text-[#A1A1AA]">
                  {formatTimerMMSS(stepInfo.stepRemaining)} left
                </span>
              </div>

              <h3 className="text-[16px] font-bold text-white mb-1">
                {stepInfo.current.title}
              </h3>
              <p className="text-[13px] text-[#A1A1AA] leading-relaxed mb-2.5">
                {stepInfo.current.instruction}
              </p>

              {stepInfo.current.breatheCue && (
                <div className="text-[11px] font-semibold text-[#D4D4D8] bg-[#1C1C1E] border border-[#262626] rounded-xl px-2.5 py-1.5 mb-2.5">
                  Cue: {stepInfo.current.breatheCue}
                </div>
              )}

              {/* Step progress bar */}
              <div className="w-full h-1.5 rounded-full bg-[#262626] overflow-hidden mb-2.5">
                <div
                  className="h-full bg-white rounded-full transition-all duration-200"
                  style={{ width: `${Math.round(stepInfo.stepProgress * 100)}%` }}
                />
              </div>

              {stepInfo.next ? (
                <div className="flex items-center justify-between text-[11px] text-[#71717A] pt-1 border-t border-[#262626]">
                  <span className="flex items-center gap-1 truncate">
                    <ChevronRight size={12} strokeWidth={1.75} className="shrink-0" />
                    <span className="truncate">Up next: {stepInfo.next.title}</span>
                  </span>
                  <span className="font-mono shrink-0 ml-2">{formatTimerMMSS(stepInfo.next.durationSec)}</span>
                </div>
              ) : (
                <div className="text-[11px] font-semibold text-[#D4D4D8] pt-1 border-t border-[#262626]">
                  Final step — finish countdown to unlock +{xpAmount} XP
                </div>
              )}
            </div>
          </div>
        )}

        {/* Bottom Primary Control */}
        {!isComplete && (
          <div className="w-full pt-2 pb-[calc(0.75rem+var(--safe-bottom))]">
            <button
              onClick={handleTogglePlay}
              data-haptic="medium"
              className={`w-full py-3.5 rounded-full font-bold text-[14px] flex items-center justify-center gap-2 active:scale-[0.98] transition-colors cursor-pointer ${
                isRunning
                  ? 'bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white'
                  : 'bg-white hover:bg-[#E4E4E7] text-[#0A0A0A]'
              }`}
            >
              {isRunning ? (
                <>
                  <Pause size={17} fill="currentColor" />
                  <span>Pause Timer</span>
                </>
              ) : (
                <>
                  <Play size={17} fill="currentColor" />
                  <span>
                    {elapsedSec > 0 ? 'Resume Guided Timer' : 'Start Guided Timer'}
                  </span>
                </>
              )}
            </button>
            <p className="text-center text-[11px] text-[#71717A] mt-2">
              Timer automatically pauses if you leave this screen. Unlocks at 00:00.
            </p>
          </div>
        )}
      </div>

      {/* Custom In-App Exit Confirmation Modal (no window.confirm) */}
      <AnimatePresence>
        {confirmExitOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-30 bg-black/80 flex items-center justify-center px-5"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className="w-full max-w-xs rounded-2xl bg-[#141414] border border-[#262626] p-5"
            >
              <div>
                <h4 className="text-[16px] font-bold text-white mb-1.5">
                  Leave Guided Session?
                </h4>
                <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed mb-4">
                  Leaving now resets your unverified timer progress ({formatTimerMMSS(remainingSec)} remaining).
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      setConfirmExitOpen(false);
                      setIsRunning(true);
                      setPauseReason('none');
                    }}
                    data-haptic="medium"
                    className="flex-1 py-2.5 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[12.5px] font-bold cursor-pointer"
                  >
                    Keep Going
                  </button>
                  <button
                    onClick={onClose}
                    data-haptic="heavy"
                    className="px-4 py-2.5 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    Exit
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body
  );
}
