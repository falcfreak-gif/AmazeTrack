import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { auth } from '@/src/firebase/config';
import { resetAllUserActivity, type ActivityResetSummary } from '@/src/utils/resetUserActivity';

interface ResetActivityModalProps {
  isOpen: boolean;
  onClose: () => void;
  onResetComplete: (summary: ActivityResetSummary) => void;
}

export const ResetActivityModal: React.FC<ResetActivityModalProps> = ({
  isOpen,
  onClose,
  onResetComplete,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [acknowledged, setAcknowledged] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [isResetting, setIsResetting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressPercent, setProgressPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setAcknowledged(false);
      setConfirmText('');
      setIsResetting(false);
      setProgressLabel('');
      setProgressPercent(0);
      setErrorMsg(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isConfirmPhraseValid = confirmText.trim().toUpperCase() === 'RESET';

  const handleConfirmReset = async () => {
    if (!auth.currentUser || !isConfirmPhraseValid || isResetting) return;

    setIsResetting(true);
    setErrorMsg(null);
    setProgressLabel('Preparing activity reset...');
    setProgressPercent(5);

    try {
      const summary = await resetAllUserActivity(auth.currentUser.uid, (label, pct) => {
        setProgressLabel(label);
        setProgressPercent(pct);
      });
      onResetComplete(summary);
      onClose();
    } catch (err: any) {
      console.error('Activity reset failed:', err);
      setErrorMsg(err?.message || 'Could not complete reset. Please try again.');
      setIsResetting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 animate-in fade-in duration-150"
      onClick={() => {
        if (!isResetting) onClose();
      }}
    >
      <div
        className="w-full max-w-[400px] max-h-[calc(100dvh-2rem-var(--safe-top)-var(--safe-bottom))] overflow-y-auto no-scrollbar rounded-[24px] bg-[#141414] border border-[#262626] text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative z-10 flex items-center justify-between px-5 pt-5 pb-3.5 border-b border-[#262626]">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center shrink-0">
              {step === 1 ? <AlertTriangle size={17} strokeWidth={1.75} /> : <ShieldAlert size={17} strokeWidth={1.75} />}
            </div>
            <div>
              <h3 className="text-[16px] font-bold tracking-tight text-white leading-tight">
                Reset All Activity
              </h3>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA] mt-0.5">
                Step {step} of 2 · {step === 1 ? 'Review & Acknowledge' : 'Final Verification'}
              </p>
            </div>
          </div>

          {!isResetting && (
            <button
              type="button"
              data-haptic="light"
              onClick={onClose}
              className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] text-[#A1A1AA] hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close"
            >
              <X size={15} strokeWidth={1.75} />
            </button>
          )}
        </div>

        {/* Step Indicator Bar */}
        <div className="relative z-10 px-5 pt-3.5">
          <div className="grid grid-cols-2 gap-2">
            <div className="h-1 rounded-full bg-white transition-all" />
            <div
              className={`h-1 rounded-full transition-all ${
                step === 2 ? 'bg-white' : 'bg-[#262626]'
              }`}
            />
          </div>
        </div>

        {/* Body */}
        <div className="relative z-10 p-5 space-y-4">
          {step === 1 ? (
            <>
              {/* What will be erased */}
              <div className="rounded-2xl bg-[#1C1C1E] border border-[#262626] p-3.5 space-y-2">
                <div className="flex items-center space-x-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                  <Trash2 size={12} strokeWidth={1.75} />
                  <span>Will Be Permanently Erased</span>
                </div>
                <ul className="text-[12.5px] text-[#A1A1AA] space-y-1.5 leading-snug">
                  <li className="flex items-start space-x-2">
                    <span className="text-white font-bold mt-0.5">•</span>
                    <span>All logged runs, distance, pace, calories & records</span>
                  </li>
                  <li className="flex items-start space-x-2">
                    <span className="text-white font-bold mt-0.5">•</span>
                    <span>All daily tasks, XP, streaks & completed level (reset to Level 1)</span>
                  </li>
                  <li className="flex items-start space-x-2">
                    <span className="text-white font-bold mt-0.5">•</span>
                    <span>All groups/communities & events you created (plus your RSVPs & results)</span>
                  </li>
                  <li className="flex items-start space-x-2">
                    <span className="text-white font-bold mt-0.5">•</span>
                    <span>All connected crewmates, pending requests &amp; 1-on-1 chats</span>
                  </li>
                  <li className="flex items-start space-x-2">
                    <span className="text-white font-bold mt-0.5">•</span>
                    <span>All food scan history & daily nutrition logs</span>
                  </li>
                </ul>
              </div>

              {/* What will be preserved */}
              <div className="rounded-2xl bg-[#1C1C1E] border border-[#262626] p-3.5 space-y-1.5">
                <div className="flex items-center space-x-1.5 text-[11px] font-bold uppercase tracking-wider text-[#D4D4D8]">
                  <ShieldCheck size={13} strokeWidth={1.75} />
                  <span>Will Be Kept Safe</span>
                </div>
                <p className="text-[12.5px] text-[#A1A1AA] leading-snug">
                  Your personal profile details — name, photo, country flag, age, height, weight, gender, weekly goal & login — will remain unchanged.
                </p>
              </div>

              {/* Step 1 Acknowledgment Checkbox */}
              <button
                type="button"
                data-haptic="selection"
                role="checkbox"
                aria-checked={acknowledged}
                onClick={() => setAcknowledged((v) => !v)}
                className="w-full flex items-start space-x-3 p-3 rounded-2xl bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] cursor-pointer select-none transition-colors text-left"
              >
                <span
                  className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                    acknowledged
                      ? 'bg-white border-white text-[#0A0A0A]'
                      : 'bg-[#141414] border-[#3F3F46] text-transparent'
                  }`}
                >
                  <Check size={13} strokeWidth={2.5} />
                </span>
                <span className="text-[12.5px] font-semibold text-white leading-snug">
                  I understand this action cannot be undone and will permanently reset all my activity.
                </span>
              </button>

              {/* Step 1 Footer */}
              <div className="flex items-center space-x-2.5 pt-1">
                <button
                  type="button"
                  data-haptic="light"
                  onClick={onClose}
                  className="flex-1 py-3 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[13.5px] font-bold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-haptic="warning"
                  disabled={!acknowledged}
                  onClick={() => setStep(2)}
                  className="flex-1 py-3 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] text-[13.5px] font-bold active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  Continue to Step 2
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-2xl bg-[#1C1C1E] border border-[#262626] p-3.5 text-center space-y-1.5">
                <p className="text-[13px] font-bold text-white">
                  Final Verification Required
                </p>
                <p className="text-[12px] text-[#A1A1AA] leading-relaxed">
                  Type <span className="font-mono font-bold text-white px-1.5 py-0.5 rounded bg-[#141414] border border-[#3F3F46]">RESET</span> below to permanently erase your runs, tasks, level, connected crewmates, created groups, and created events.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#A1A1AA] mb-1.5">
                  Confirmation Phrase
                </label>
                <input
                  type="text"
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  disabled={isResetting}
                  placeholder="Type RESET to confirm"
                  autoComplete="off"
                  autoCapitalize="characters"
                  className="w-full px-4 py-3 rounded-xl bg-[#1C1C1E] border border-[#262626] focus:border-white text-white placeholder:text-[#71717A] focus:outline-none text-[14px] font-mono font-bold tracking-widest placeholder:tracking-normal placeholder:font-sans transition-colors disabled:opacity-50"
                />
              </div>

              {isResetting && (
                <div className="rounded-xl bg-[#1C1C1E] border border-[#262626] p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="flex items-center space-x-2 text-white font-semibold">
                      <Loader2 size={14} strokeWidth={1.75} className="animate-spin text-white" />
                      <span>{progressLabel || 'Resetting activity...'}</span>
                    </span>
                    <span className="font-dotted font-bold text-white">{progressPercent}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#262626] overflow-hidden">
                    <div
                      className="h-full bg-white rounded-full transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl bg-[#1C1C1E] border border-[#52525B] px-3.5 py-2.5 text-[12px] font-semibold text-white">
                  {errorMsg}
                </div>
              )}

              {/* Step 2 Footer */}
              <div className="flex items-center space-x-2.5 pt-1">
                <button
                  type="button"
                  data-haptic="light"
                  disabled={isResetting}
                  onClick={() => {
                    setStep(1);
                    setConfirmText('');
                    setErrorMsg(null);
                  }}
                  className="px-4 py-3 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white text-[13px] font-bold flex items-center space-x-1.5 transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <ArrowLeft size={14} strokeWidth={1.75} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  data-haptic="heavy"
                  disabled={!isConfirmPhraseValid || isResetting}
                  onClick={handleConfirmReset}
                  className="flex-1 py-3 rounded-full bg-white text-[#0A0A0A] hover:bg-[#E5E5E5] text-[13.5px] font-bold active:scale-[0.98] disabled:opacity-35 disabled:cursor-not-allowed transition-all flex items-center justify-center space-x-2 cursor-pointer"
                >
                  {isResetting ? (
                    <>
                      <Loader2 size={15} strokeWidth={1.75} className="animate-spin" />
                      <span>Resetting...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw size={14} strokeWidth={2} />
                      <span>Confirm Full Reset</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
