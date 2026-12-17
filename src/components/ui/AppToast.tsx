import React from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface AppToastProps {
  message: string | null;
  position?: 'top' | 'bottom';
  onDismiss?: () => void;
  id?: string;
}

export function AppToast({
  message,
  position = 'bottom',
  onDismiss,
  id,
}: AppToastProps) {
  if (typeof document === 'undefined') return null;

  const positionClass =
    position === 'top'
      ? 'top-[calc(4rem+var(--safe-top))]'
      : 'bottom-[calc(5.65rem+var(--safe-bottom))]';

  return createPortal(
    <AnimatePresence>
      {message && (
        <div
          className={`fixed inset-x-4 ${positionClass} z-[120] flex justify-center pointer-events-none`}
        >
          <motion.div
            id={id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: position === 'top' ? -14 : 14, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: position === 'top' ? -10 : 10, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.7 }}
            className="pointer-events-auto inline-flex items-center gap-2 max-w-full"
          >
            <div className="inline-flex items-center gap-2.5 pl-2.5 pr-4 py-2.5 rounded-full bg-[#141414] border border-[#262626] text-white text-[13px] font-semibold max-w-full overflow-hidden">
              <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] flex items-center justify-center shrink-0">
                <Check size={11} strokeWidth={2.5} />
              </span>
              <span className="whitespace-nowrap truncate leading-none tracking-tight">
                {message}
              </span>
            </div>
            {onDismiss && (
              <button
                type="button"
                data-haptic="light"
                onClick={onDismiss}
                aria-label="Dismiss notification"
                className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all"
              >
                <X size={14} strokeWidth={1.75} />
              </button>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
