import React, { useState, useEffect } from 'react';
import { Bell, X, ShieldCheck, Smartphone, Check } from 'lucide-react';
import { 
  getNotificationPermissionState, 
  requestMobileNotificationPermission,
  scheduleTestMobileNotification,
  NotificationStatus 
} from '@/src/utils/mobileNotifications';

interface MobileNotificationPromptProps {
  onDismiss?: () => void;
}

export function MobileNotificationPrompt({ onDismiss }: MobileNotificationPromptProps) {
  const [status, setStatus] = useState<NotificationStatus>('default');
  const [isVisible, setIsVisible] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [showiOSGuide, setShowiOSGuide] = useState(false);
  const [testingCountdown, setTestingCountdown] = useState<number | null>(null);

  useEffect(() => {
    const current = getNotificationPermissionState();
    setStatus(current);

    // If already granted or unsupported, do not show prompt banner automatically
    if (current === 'granted' || current === 'unsupported') {
      return;
    }

    const dismissed = localStorage.getItem('tg_notification_prompt_dismissed');
    if (!dismissed) {
      // Delay showing banner slightly for smooth app entrance
      const timer = setTimeout(() => {
        setIsVisible(true);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, []);

  const handleEnable = async () => {
    setIsRequesting(true);
    const result = await requestMobileNotificationPermission();
    setStatus(result);
    setIsRequesting(false);

    if (result === 'granted') {
      setTimeout(() => {
        setIsVisible(false);
        if (onDismiss) onDismiss();
      }, 1000);
    } else if (result === 'default') {
      // Likely iOS user before adding to home screen
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as any).MSStream;
      if (isIOS) {
        setShowiOSGuide(true);
      }
    }
  };

  const handleDismiss = () => {
    setIsVisible(false);
    localStorage.setItem('tg_notification_prompt_dismissed', 'true');
    if (onDismiss) onDismiss();
  };

  const handleTestNotification = async () => {
    setTestingCountdown(4);
    await scheduleTestMobileNotification(4);

    let count = 4;
    const interval = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        clearInterval(interval);
        setTestingCountdown(null);
      } else {
        setTestingCountdown(count);
      }
    }, 1000);
  };

  if (!isVisible && !showiOSGuide) {
    return null;
  }

  return (
    <>
      {isVisible && (
        <div className="fixed bottom-[calc(5.85rem+var(--safe-bottom))] left-3.5 right-3.5 max-w-md mx-auto z-50 animate-in slide-in-from-bottom-5 duration-300">
          <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 text-white relative overflow-hidden">
            <div className="flex items-start space-x-3.5 relative z-10">
              <div className="w-11 h-11 rounded-full bg-[#1C1C1E] border border-[#262626] flex items-center justify-center text-white shrink-0">
                <Bell size={18} strokeWidth={1.75} />
              </div>

              <div className="flex-1 min-w-0 pr-6">
                <div className="flex items-center space-x-2">
                  <h4 className="text-[14px] font-bold tracking-tight text-white">
                    Get Mobile Notifications
                  </h4>
                  <span className="text-[#71717A] text-[10px]" aria-hidden="true">·</span>
                  <span className="text-[10px] font-semibold text-[#A1A1AA]">
                    Live
                  </span>
                </div>
                <p className="text-[12px] text-[#A1A1AA] mt-1 leading-snug">
                  Receive run invitations, schedule alerts, and crew messages even when AmazeTrack is minimized.
                </p>

                <div className="flex items-center space-x-2 mt-3.5">
                  <button
                    type="button"
                    data-haptic="medium"
                    onClick={handleEnable}
                    disabled={isRequesting}
                    className="px-4 py-2 rounded-full bg-white hover:bg-[#E4E4E7] active:scale-95 text-[#0A0A0A] text-[12px] font-bold transition-all cursor-pointer flex items-center space-x-1.5"
                  >
                    {isRequesting ? (
                      <span className="w-3.5 h-3.5 border-2 border-[#0A0A0A] border-t-transparent rounded-full animate-spin" />
                    ) : (
                      <ShieldCheck size={14} strokeWidth={1.75} />
                    )}
                    <span>{status === 'granted' ? 'Enabled!' : 'Enable on Mobile'}</span>
                  </button>

                  <button
                    type="button"
                    data-haptic="light"
                    onClick={handleDismiss}
                    className="px-3.5 py-2 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white active:scale-95 text-[12px] font-semibold transition-colors cursor-pointer"
                  >
                    Later
                  </button>
                </div>
              </div>

              <button
                type="button"
                data-haptic="light"
                onClick={handleDismiss}
                aria-label="Dismiss notification prompt"
                className="absolute top-0 right-0 w-7 h-7 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer active:scale-95 transition-all"
              >
                <X size={13} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iOS Safari Home Screen Guide Modal */}
      {showiOSGuide && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-[#262626] rounded-2xl max-w-sm w-full p-5 text-center relative overflow-hidden text-white">
            <div className="w-12 h-12 rounded-full bg-[#1C1C1E] border border-[#262626] flex items-center justify-center mx-auto mb-3 text-white relative z-10">
              <Smartphone size={20} strokeWidth={1.75} />
            </div>

            <h3 className="text-[17px] font-bold text-white relative z-10">Enable on iPhone / iOS</h3>
            <p className="text-[12px] text-[#A1A1AA] mt-1.5 leading-relaxed relative z-10">
              Apple requires web apps to be added to your Home Screen before sending background notifications:
            </p>

            <div className="my-4 text-left space-y-2.5 text-[12px] bg-[#1C1C1E] border border-[#262626] p-3.5 rounded-xl relative z-10">
              <div className="flex items-center space-x-2.5 text-[#A1A1AA]">
                <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0">1</span>
                <span>Tap the <strong className="text-white">Share</strong> button at bottom of Safari.</span>
              </div>
              <div className="flex items-center space-x-2.5 text-[#A1A1AA]">
                <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0">2</span>
                <span>Select <strong className="text-white">&quot;Add to Home Screen&quot;</strong>.</span>
              </div>
              <div className="flex items-center space-x-2.5 text-[#A1A1AA]">
                <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0">3</span>
                <span>Open AmazeTrack from your Home Screen &amp; allow notifications.</span>
              </div>
            </div>

            <button
              type="button"
              data-haptic="medium"
              onClick={() => setShowiOSGuide(false)}
              className="w-full py-2.5 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] cursor-pointer active:scale-95 transition-all relative z-10"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
