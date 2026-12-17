import { signOut } from 'firebase/auth';
import { auth } from '@/src/firebase/config';
import { clearActiveRunSession } from '@/src/utils/activeRunStorage';

/**
 * Completely logs out the current user or guest athlete,
 * clearing all authenticated session data and redirecting to /login.
 */
export async function logoutAthlete(): Promise<void> {
  const signingOutUid = auth.currentUser?.uid || null;
  const authKeys = [
    'rt_guest_mode',
    'rt_athlete_authenticated',
    'rt_user_email',
    'rt_user_display_name',
    'rt_user_photo_url',
    'rt_onboarding_completed',
    'rt_guest_profile',
    'rt_active_run',
    'rt_current_run_state',
    'rt_last_location',
  ];

  clearActiveRunSession(signingOutUid);
  if (signingOutUid) {
    try {
      localStorage.removeItem(`rt_last_location:${signingOutUid}`);
    } catch {
      // ignore
    }
  }

  authKeys.forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore
    }
  });

  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  // Best effort Firebase auth signout
  try {
    await signOut(auth);
  } catch (err) {
    console.warn('Firebase signout note:', err);
  }

  // Notify any in-memory app listeners
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('rt_auth_change'));
    window.location.replace('/login');
  }
}
