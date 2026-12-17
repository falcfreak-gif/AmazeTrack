import React, { useEffect, useState } from 'react';
import { WifiOff, Radio } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

export const OfflineIndicator: React.FC = () => {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.96 }}
        className="fixed bottom-[calc(5.85rem+var(--safe-bottom))] left-3.5 right-3.5 z-40 max-w-sm mx-auto flex items-center justify-between gap-2.5 p-3.5 rounded-2xl bg-[#141414] border border-[#262626] text-white overflow-hidden"
      >
        <div className="flex items-center space-x-3 relative z-10 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center shrink-0">
            <WifiOff size={15} strokeWidth={1.75} />
          </div>
          <div className="text-[12px] font-medium leading-tight min-w-0">
            <span className="font-bold text-white block truncate">Offline Mode</span>
            <span className="text-[#A1A1AA] truncate block">GPS route tracking is active locally.</span>
          </div>
        </div>
        <span className="relative z-10 flex items-center text-[10.5px] font-semibold text-white shrink-0 whitespace-nowrap">
          <Radio size={11} strokeWidth={1.75} className="mr-1 animate-pulse" /> Local GPS
        </span>
      </motion.div>
    </AnimatePresence>
  );
};
