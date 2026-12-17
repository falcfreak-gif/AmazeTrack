import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Smartphone,
  Share,
  PlusSquare,
  MoreVertical,
  X,
  Check,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { usePWAInstall } from '@/src/hooks/usePWAInstall';
import { Run8AppIcon } from '@/src/components/ui/Run8AppIcon';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'settings' | 'login';
  className?: string;
}

const BANNER_DISMISS_KEY = 'tandem_go_install_banner_dismissed';

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [dismissedBanner, setDismissedBanner] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem(BANNER_DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });

  // Automatically suppress when already running as an installed Home Screen PWA
  if (isInstalled) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      setInstalling(true);
      const accepted = await install();
      setInstalling(false);
      if (!accepted) {
        // User dismissed or browser blocked; keep button available
      }
      return;
    }

    // Open platform-tailored Home Screen install guide (iOS Safari, Android manual menu, or iframe notice)
    setShowGuideModal(true);
  };

  const handleDismissBanner = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDismissedBanner(true);
    try {
      sessionStorage.setItem(BANNER_DISMISS_KEY, 'true');
    } catch {
      // ignore storage restrictions
    }
  };

  const modal =
    showGuideModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/80 flex items-end sm:items-center justify-center p-4"
            onClick={() => setShowGuideModal(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-[#141414] border border-[#262626] rounded-2xl max-w-sm w-full p-5 text-white relative overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            >
              <button
                type="button"
                data-haptic="light"
                onClick={() => setShowGuideModal(false)}
                aria-label="Close install instructions"
                className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X size={15} strokeWidth={1.75} />
              </button>

              <div className="flex flex-col items-center text-center pt-1 relative z-10">
                <Run8AppIcon size={64} className="mb-3 rounded-[20px]" />
                <h3 className="text-[19px] font-bold tracking-tight text-white">
                  Install AmazeTrack
                </h3>
                <p className="text-[12.5px] text-[#A1A1AA] mt-1 leading-relaxed max-w-[270px]">
                  Add AmazeTrack to your mobile home screen for instant launch and full-screen GPS run tracking.
                </p>
              </div>

              {isInIframe ? (
                <div className="my-4 space-y-3 text-left bg-[#1C1C1E] border border-[#262626] p-4 rounded-xl relative z-10">
                  <p className="text-[12.5px] text-[#A1A1AA] leading-relaxed">
                    To install AmazeTrack on your home screen, open the app directly in your mobile browser (Chrome on Android or Safari on iPhone):
                  </p>
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center space-x-2 transition-all"
                  >
                    <ExternalLink size={14} strokeWidth={1.75} />
                    <span>Open in Mobile Browser</span>
                  </a>
                </div>
              ) : isIOS ? (
                <div className="my-4 text-left space-y-3 text-[12.5px] bg-[#1C1C1E] border border-[#262626] p-4 rounded-xl relative z-10">
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      1
                    </span>
                    <span className="leading-snug">
                      Tap the <strong className="text-white inline-flex items-center gap-1">Share <Share size={12} strokeWidth={1.75} className="text-white inline" /></strong> button in Safari&apos;s toolbar.
                    </span>
                  </div>
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      2
                    </span>
                    <span className="leading-snug">
                      Scroll down and tap <strong className="text-white inline-flex items-center gap-1">Add to Home Screen <PlusSquare size={12} strokeWidth={1.75} className="text-white inline" /></strong>.
                    </span>
                  </div>
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      3
                    </span>
                    <span className="leading-snug">
                      Tap <strong className="text-white">Add</strong> in the top-right corner to place <strong className="text-white">AmazeTrack</strong> on your home screen.
                    </span>
                  </div>
                </div>
              ) : isAndroid ? (
                <div className="my-4 text-left space-y-3 text-[12.5px] bg-[#1C1C1E] border border-[#262626] p-4 rounded-xl relative z-10">
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      1
                    </span>
                    <span className="leading-snug">
                      Tap the browser menu <strong className="text-white inline-flex items-center"><MoreVertical size={13} strokeWidth={1.75} className="text-white inline" /></strong> in the top-right corner of Chrome.
                    </span>
                  </div>
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      2
                    </span>
                    <span className="leading-snug">
                      Select <strong className="text-white">Add to Home screen</strong>, then choose <strong className="text-white">Install</strong> (or <strong className="text-white">Create shortcut</strong> if Android says &ldquo;App can&apos;t be installed&rdquo;).
                    </span>
                  </div>
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      3
                    </span>
                    <span className="leading-snug">
                      If an older AmazeTrack icon is already on your phone, remove it first before reinstalling.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="my-4 text-left space-y-3 text-[12.5px] bg-[#1C1C1E] border border-[#262626] p-4 rounded-xl relative z-10">
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      1
                    </span>
                    <span className="leading-snug">
                      Open <strong className="text-white">AmazeTrack</strong> on your phone in Chrome (Android) or Safari (iPhone).
                    </span>
                  </div>
                  <div className="flex items-start space-x-3 text-[#A1A1AA]">
                    <span className="w-5 h-5 rounded-full bg-white text-[#0A0A0A] font-dotted font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      2
                    </span>
                    <span className="leading-snug">
                      Use <strong className="text-white">Add to Home Screen</strong> (Safari) or <strong className="text-white">Install app</strong> (Chrome), or click the install icon in your desktop address bar.
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center space-x-2 relative z-10">
                {isInstallable && (
                  <button
                    type="button"
                    data-haptic="medium"
                    onClick={async () => {
                      const ok = await install();
                      if (ok) setShowGuideModal(false);
                    }}
                    className="flex-1 py-2.5 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] cursor-pointer active:scale-95 transition-all flex items-center justify-center space-x-1.5"
                  >
                    <Download size={14} strokeWidth={1.75} />
                    <span>Install Now</span>
                  </button>
                )}
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => setShowGuideModal(false)}
                  className={`${
                    isInstallable
                      ? 'px-4 py-2.5 bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white'
                      : 'w-full py-2.5 bg-white hover:bg-[#E4E4E7] text-[#0A0A0A]'
                  } rounded-full font-bold text-[13px] cursor-pointer active:scale-95 transition-all`}
                >
                  Got it
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === 'banner') {
    if (dismissedBanner) return modal;

    return (
      <>
        <div
          className={`bg-[#141414] border border-[#262626] rounded-2xl p-4 relative overflow-hidden ${className}`}
        >
          <div className="flex items-center justify-between gap-3 relative z-10">
            <div className="flex items-center space-x-3 min-w-0">
              <Run8AppIcon size={42} className="rounded-[14px] shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center space-x-1.5">
                  <h4 className="text-[13.5px] font-bold text-white tracking-tight truncate">
                    Install AmazeTrack
                  </h4>
                </div>
                <p className="text-[11.5px] text-[#A1A1AA] leading-snug mt-0.5 line-clamp-2">
                  Add to your mobile home screen for one-tap full-screen runs.
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-1.5 shrink-0">
              <button
                type="button"
                data-haptic="medium"
                onClick={handleInstallClick}
                disabled={installing}
                className="px-3.5 py-2 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[11.5px] font-bold active:scale-95 transition-all cursor-pointer flex items-center space-x-1.5"
              >
                <Download size={13} strokeWidth={1.75} />
                <span>{installing ? 'Installing...' : 'Install'}</span>
              </button>
              <button
                type="button"
                data-haptic="light"
                onClick={handleDismissBanner}
                aria-label="Dismiss install banner"
                className="w-8 h-8 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X size={13} strokeWidth={1.75} />
              </button>
            </div>
          </div>
        </div>
        {modal}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <>
        <button
          type="button"
          data-haptic="light"
          onClick={handleInstallClick}
          className={`w-full flex justify-between items-center px-5 py-3.5 border-b border-[#262626] cursor-pointer hover:bg-[#1C1C1E] active:opacity-75 transition-colors text-left ${className}`}
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <Smartphone size={17} strokeWidth={1.75} className="text-white shrink-0" />
            <div className="min-w-0">
              <span className="text-[14px] font-semibold text-white block truncate">
                Install App on Home Screen
              </span>
              <span className="text-[11px] text-[#A1A1AA] block truncate">
                {isInstallable
                  ? 'Tap for instant 1-click install'
                  : isIOS
                  ? 'Safari Add to Home Screen guide'
                  : 'Use AmazeTrack like a native mobile app'}
              </span>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0 ml-2">
            <span className="px-2.5 py-1 rounded-full bg-[#1C1C1E] border border-[#262626] text-white text-[10.5px] font-semibold">
              {isInstallable ? 'Install' : 'Add'}
            </span>
            <ChevronRight size={16} strokeWidth={1.75} className="text-[#71717A]" />
          </div>
        </button>
        {modal}
      </>
    );
  }

  if (variant === 'login') {
    return (
      <>
        <button
          type="button"
          data-haptic="light"
          onClick={handleInstallClick}
          disabled={installing}
          className={`mt-4 relative z-10 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white active:scale-95 text-[12.5px] font-semibold transition-all cursor-pointer ${className}`}
        >
          <Smartphone size={15} strokeWidth={1.75} className="text-white" />
          <span>
            {installing
              ? 'Installing AmazeTrack...'
              : isInstallable
              ? 'Install AmazeTrack on Home Screen'
              : 'Add AmazeTrack to Home Screen'}
          </span>
        </button>
        {modal}
      </>
    );
  }

  // Default: compact header button
  return (
    <>
      <button
        type="button"
        data-haptic="light"
        onClick={handleInstallClick}
        disabled={installing}
        title="Install AmazeTrack on Home Screen"
        aria-label="Install AmazeTrack on Home Screen"
        className={`h-9 px-3 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white active:scale-95 transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${className}`}
      >
        {installing ? (
          <Check size={14} strokeWidth={1.75} className="animate-pulse text-white" />
        ) : (
          <Download size={14} strokeWidth={1.75} />
        )}
        <span className="text-[11px] font-semibold tracking-tight hidden xs:inline sm:inline">
          Install
        </span>
      </button>
      {modal}
    </>
  );
};
