import React, { useRef, useEffect } from 'react';
import { useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { Home, Users, CheckSquare, ScanLine, User } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { DuoRequestNotifier } from '@/src/components/ui/DuoRequestNotifier';
import { EventLiveNotifier } from '@/src/components/ui/EventLiveNotifier';
import { MobileNotificationPrompt } from '@/src/components/ui/MobileNotificationPrompt';
import { ActiveRunMiniHUD } from '@/src/components/run/ActiveRunMiniHUD';
import { motion, AnimatePresence } from 'motion/react';

export function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const outlet = useOutlet();
  const mainRef = useRef<HTMLElement>(null);

  const isRunRoute = /^\/run(\/|$)/.test(location.pathname);

  const isViewportLockedRoute =
    isRunRoute ||
    /^\/chat(\/|$)/.test(location.pathname) ||
    /^\/community\/[^/]+/.test(location.pathname);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (document.documentElement) {
      document.documentElement.scrollTop = 0;
    }
    if (document.body) {
      document.body.scrollTop = 0;
    }
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
  }, [location.pathname]);

  const navItems = [
    { id: 'home', path: '/home', icon: Home, label: 'Home' },
    { id: 'community', path: '/community', icon: Users, label: 'Clubs' },
    { id: 'tasks', path: '/tasks', icon: CheckSquare, label: 'Tasks' },
    { id: 'scanner', path: '/scanner', icon: ScanLine, label: 'Scanner' },
    { id: 'profile', path: '/profile', icon: User, label: 'Profile' },
  ];

  return (
    <div
      className={cn(
        'flex flex-col w-full bg-[#0A0A0A] text-white',
        isViewportLockedRoute
          ? 'fixed inset-0 overflow-hidden overscroll-none'
          : 'min-h-app-viewport'
      )}
    >
      <DuoRequestNotifier />
      <EventLiveNotifier />
      <MobileNotificationPrompt />

      <main
        ref={mainRef}
        className={cn(
          'flex-1 w-full relative z-10',
          isViewportLockedRoute
            ? 'min-h-0 flex flex-col overflow-hidden no-scrollbar'
            : ''
        )}
      >
        <div
          className={cn(
            'app-shell-width',
            isViewportLockedRoute
              ? 'flex-1 min-h-0 h-full flex flex-col overflow-hidden'
              : 'block'
          )}
        >
          {isViewportLockedRoute ? (
            <AnimatePresence mode="wait" initial={false}>
              {outlet && (
                <motion.div
                  key={location.pathname}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  className="flex-1 min-h-0 h-full flex flex-col overflow-hidden w-full"
                >
                  {React.cloneElement(outlet, { key: location.pathname })}
                </motion.div>
              )}
            </AnimatePresence>
          ) : (
            <div className="w-full block">
              {outlet ? React.cloneElement(outlet, { key: location.pathname }) : null}
              <div
                aria-hidden="true"
                className="w-full h-24 pointer-events-none select-none"
              />
            </div>
          )}
        </div>
      </main>

      {/* Active Run Mini HUD */}
      <ActiveRunMiniHUD />

      {/* Flat Professional Minimalist Monochrome Bottom Navigation */}
      <div
        className={cn(
          'z-30 w-full bg-[#0A0A0A] border-t border-[#1F1F1F] pb-[var(--safe-bottom)] select-none',
          isViewportLockedRoute ? 'shrink-0 relative' : 'fixed bottom-0 inset-x-0'
        )}
      >
        <nav
          aria-label="Primary Navigation"
          className="mx-auto max-w-[540px] h-[58px] px-2 grid grid-cols-5 items-center"
        >
          {navItems.map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                type="button"
                data-haptic="selection"
                onClick={() => navigate(item.path)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={item.label}
                title={item.label}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-1 h-[48px] w-full cursor-pointer transition-colors active:opacity-75 select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white rounded-lg',
                  isActive ? 'text-white' : 'text-[#71717A] hover:text-[#D4D4D8]'
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-[2px] rounded-full bg-white"
                  />
                )}
                <Icon size={19} strokeWidth={isActive ? 2 : 1.5} />
                <span className={cn('text-[10px] leading-none tracking-tight', isActive ? 'font-semibold text-white' : 'font-medium')}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
