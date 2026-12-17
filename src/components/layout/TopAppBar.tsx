import React, { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { auth, db } from '@/src/firebase/config';
import { doc, getDoc } from 'firebase/firestore';

export function TopAppBar({
  title = '',
  showBack = false,
  leftElement,
  rightElement,
  seamless = false,
}: {
  title?: string;
  showBack?: boolean;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  showUserName?: boolean;
  showThemeToggle?: boolean;
  seamless?: boolean;
}) {
  const navigate = useNavigate();
  const [, setUserName] = useState<string>(() => {
    return localStorage.getItem('rt_user_display_name') || auth.currentUser?.displayName || '';
  });

  useEffect(() => {
    if (!auth.currentUser) return;
    const fetchName = async () => {
      try {
        const userDoc = await getDoc(doc(db, 'users', auth.currentUser!.uid));
        if (userDoc.exists() && userDoc.data().name) {
          const name = userDoc.data().name;
          setUserName(name);
          localStorage.setItem('rt_user_display_name', name);
        } else if (auth.currentUser?.displayName) {
          setUserName(auth.currentUser.displayName);
        }
      } catch {
        if (auth.currentUser?.displayName) {
          setUserName(auth.currentUser.displayName);
        }
      }
    };
    fetchName();

    const handleProfileSync = (e: Event) => {
      const custom = e as CustomEvent<{ name?: string }>;
      if (custom.detail?.name) {
        setUserName(custom.detail.name);
      }
    };
    window.addEventListener('run8_profile_updated', handleProfileSync);

    return () => {
      window.removeEventListener('run8_profile_updated', handleProfileSync);
    };
  }, []);

  return (
    <header
      className={
        seamless
          ? 'flex items-center justify-between min-h-[var(--app-topbar-h)] pt-[var(--safe-top)] px-4 sm:px-6 bg-[#0A0A0A] border-0 shadow-none relative z-30 shrink-0'
          : 'flex items-center justify-between min-h-[var(--app-topbar-h)] pt-[var(--safe-top)] px-4 sm:px-6 bg-[#0A0A0A] border-b border-[#1F1F1F] sticky top-0 z-30 shrink-0'
      }
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1 mr-3 h-[56px]">
        {showBack && (
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-lg bg-[#141414] border border-[#262626] hover:bg-[#1E1E1E] hover:border-[#3F3F46] flex items-center justify-center active:scale-95 cursor-pointer -ml-1 shrink-0 transition-colors"
            title="Back"
            aria-label="Go back"
          >
            <ChevronLeft size={18} strokeWidth={1.75} className="text-white" />
          </button>
        )}

        {leftElement ? (
          leftElement
        ) : title ? (
          <h1 className="text-[17px] sm:text-[18px] font-semibold text-white tracking-tight truncate font-display">
            {title}
          </h1>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2 shrink-0 h-[56px]">
        {rightElement || null}
      </div>
    </header>
  );
}
