import { motion } from 'motion/react';
import { Run8AppIcon } from '@/src/components/ui/Run8AppIcon';

interface SplashProps {
  onFinish?: () => void;
}

export function Splash({ onFinish }: SplashProps) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      onClick={onFinish}
      className="flex flex-col items-center justify-center w-full h-app-viewport bg-[#0A0A0A] text-white px-6 relative overflow-hidden select-none cursor-pointer"
    >
      <motion.div
        initial={{ scale: 0.96, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[320px] rounded-2xl bg-[#141414] border border-[#262626] p-7 flex flex-col items-center text-center space-y-5"
      >
        <Run8AppIcon
          size={64}
          className="rounded-2xl border border-[#262626]"
        />

        <div className="space-y-1.5">
          <h1 className="font-dotted font-extrabold text-[28px] tracking-[0.04em] text-white leading-none">
            AmazeTrack
          </h1>
          <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
            Real-time GPS running, solo or side-by-side with your crew.
          </p>
        </div>

        <div className="w-10 h-[2px] rounded-full bg-[#262626] overflow-hidden">
          <div className="w-1/2 h-full bg-white rounded-full" />
        </div>
      </motion.div>
    </motion.div>
  );
}
