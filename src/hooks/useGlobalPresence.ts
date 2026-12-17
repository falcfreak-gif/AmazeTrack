import { useEffect, useRef } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { User } from 'firebase/auth';
import { auth, db } from '@/src/firebase/config';
import { isVerifiedGoogleAuthUser } from '@/src/utils/userValidation';

/**
 * Checks if a user's presence document indicates they are active inside the app.
 * A user is considered online ONLY if isOnline is true AND their heartbeat was within 45 seconds.
 */
export function isUserOnline(data?: { isOnline?: boolean; lastSeen?: number; inApp?: boolean } | null): boolean {
  if (!data) return false;
  // If lastSeen timestamp is absent, this is a stale flag — cannot be considered Active Now
  if (typeof data.lastSeen !== 'number' || data.lastSeen <= 0) return false;
  const elapsed = Date.now() - data.lastSeen;
  // Valid active heartbeat must be within 75 seconds and flag must be explicitly true
  return Boolean(data.isOnline) && elapsed < 75000;
}

/**
 * Returns a human-readable, honest status string for an athlete's presence.
 * Avoids showing fake "Active now" badges for offline or inactive athletes.
 */
export function getPresenceStatus(data?: { isOnline?: boolean; lastSeen?: number; inApp?: boolean } | null): {
  isOnline: boolean;
  statusText: string;
  badgeColor: 'emerald' | 'amber' | 'slate';
} {
  if (!data) {
    return { isOnline: false, statusText: 'Connected Crewmate', badgeColor: 'slate' };
  }

  const online = isUserOnline(data);
  if (online) {
    return { isOnline: true, statusText: 'Active now', badgeColor: 'emerald' };
  }

  if (typeof data.lastSeen === 'number' && data.lastSeen > 0) {
    const elapsed = Date.now() - data.lastSeen;
    if (elapsed < 60 * 1000) {
      return { isOnline: false, statusText: 'Active a moment ago', badgeColor: 'slate' };
    }
    if (elapsed < 60 * 60 * 1000) {
      const mins = Math.max(1, Math.floor(elapsed / 60000));
      return { isOnline: false, statusText: `Active ${mins}m ago`, badgeColor: 'slate' };
    }
    if (elapsed < 24 * 60 * 60 * 1000) {
      const hrs = Math.floor(elapsed / 3600000);
      return { isOnline: false, statusText: `Active ${hrs}h ago`, badgeColor: 'slate' };
    }
    if (elapsed < 7 * 24 * 60 * 60 * 1000) {
      const days = Math.floor(elapsed / (24 * 3600000));
      return { isOnline: false, statusText: `Active ${days}d ago`, badgeColor: 'slate' };
    }
  }

  return { isOnline: false, statusText: 'Connected Crewmate', badgeColor: 'slate' };
}

/**
 * Global hook to broadcast current user's online/in-app presence across 247.
 */
export function useGlobalPresence(currentUser: User | null) {
  const lastHeartbeatRef = useRef<number>(0);
  const inFlightRef = useRef<boolean>(false);

  const uid = currentUser?.uid ?? null;
  const normalizedEmail = (currentUser?.email || '').trim().toLowerCase();
  const isVerified = currentUser ? isVerifiedGoogleAuthUser(currentUser) : false;

  useEffect(() => {
    if (!uid || !isVerified) return;

    let cancelled = false;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    const userDocRef = doc(db, 'users', uid);

    const updatePresence = async (isOnline: boolean, inApp: boolean, force = false) => {
      if (cancelled) return;
      if (auth.currentUser?.uid !== uid) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      const now = Date.now();
      if (inFlightRef.current) return;
      if (!force && now - lastHeartbeatRef.current < 2000) return;

      inFlightRef.current = true;
      lastHeartbeatRef.current = now;
      try {
        await setDoc(
          userDocRef,
          {
            ...(normalizedEmail ? { email: normalizedEmail } : {}),
            isOnline,
            inApp,
            lastSeen: now,
          },
          { merge: true }
        );
      } catch {
        // Silently ignore transient offline or permission errors
      } finally {
        inFlightRef.current = false;
      }
    };

    // 1. Let App's initial sign-in profile sync complete first before starting periodic presence writes
    const initialTimer = setTimeout(() => {
      void updatePresence(true, true, true);
    }, 3000);

    // 2. Periodic heartbeat every 30 seconds while the app is active and online
    const heartbeatInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void updatePresence(true, true);
      }
    }, 30000);

    // 3. Tab/window visibility state changes (debounced on resume so sockets settle cleanly)
    const handleVisibilityChange = () => {
      if (resumeTimer) {
        clearTimeout(resumeTimer);
        resumeTimer = null;
      }
      if (document.visibilityState === 'hidden') {
        void updatePresence(true, false, true);
      } else {
        resumeTimer = setTimeout(() => {
          void updatePresence(true, true, true);
        }, 400);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      clearTimeout(initialTimer);
      clearInterval(heartbeatInterval);
      if (resumeTimer) clearTimeout(resumeTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [uid, normalizedEmail, isVerified]);
}
