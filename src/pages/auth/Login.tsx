import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { GoogleAuth } from '@codetrix-studio/capacitor-google-auth';
import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithCredential,
  signOut,
  browserPopupRedirectResolver,
} from 'firebase/auth';
import { auth, db } from '@/src/firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { detectUserCountry } from '@/src/utils/countryUtils';
import { getResolvedUserEmail, isVerifiedGoogleAuthUser } from '@/src/utils/userValidation';
import { Run8AppIcon } from '@/src/components/ui/Run8AppIcon';
import { PWAInstallButton } from '@/src/components/ui/PWAInstallButton';
import { ExternalLink, Loader2 } from 'lucide-react';

export function Login() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [errorDetails, setErrorDetails] = useState<string | null>(null);
  const [showOpenNewTabHint, setShowOpenNewTabHint] = useState(false);

  const finishAuthentication = async (
    uid: string,
    displayName?: string | null,
    photoURL?: string | null,
    userEmail?: string | null
  ) => {
    const cleanEmail = (userEmail || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      await signOut(auth).catch(() => {});
      throw new Error('A valid Google / Gmail account is required to sign in.');
    }

    try {
      localStorage.removeItem('rt_guest_mode');
      localStorage.removeItem('rt_guest_profile');
      localStorage.removeItem('rt_athlete_authenticated');
      localStorage.setItem('rt_user_email', cleanEmail);
    } catch {
      // ignore storage errors
    }

    const emailPrefix = cleanEmail.split('@')[0];
    const capitalizedPrefix = emailPrefix
      ? emailPrefix.charAt(0).toUpperCase() + emailPrefix.slice(1)
      : '';
    const resolvedName = (displayName || capitalizedPrefix || '').trim().slice(0, 100);
    if (resolvedName) {
      try {
        localStorage.setItem('rt_user_display_name', resolvedName);
      } catch {
        // ignore
      }
    }

    let destination = '/onboarding';
    try {
      const userDocRef = doc(db, 'users', uid);
      const snap = await getDoc(userDocRef);
      if (!snap.exists()) {
        await setDoc(userDocRef, {
          name: (resolvedName || capitalizedPrefix || 'Athlete').slice(0, 100),
          email: cleanEmail,
          authProvider: 'google.com',
          emailVerified: true,
          photoUrl: photoURL || '',
          country: detectUserCountry() || 'US',
          units: 'metric',
          isGuest: false,
          isAnonymous: false,
          isSample: false,
          onboardingCompleted: false,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        });
        try {
          localStorage.setItem('rt_onboarding_completed', 'false');
        } catch {
          // ignore
        }
        destination = '/onboarding';
      } else {
        const existingData = snap.data();
        const isOnboardingDone = existingData.onboardingCompleted === true;
        const updates: Record<string, any> = {
          email: cleanEmail,
          authProvider: 'google.com',
          emailVerified: true,
          photoUrl: photoURL || existingData.photoUrl || '',
          isGuest: false,
          isAnonymous: false,
          isSample: false,
          updatedAt: Date.now(),
        };
        const currentName = (existingData.name || '').trim().toLowerCase();
        if (
          resolvedName &&
          (!currentName ||
            currentName === 'runner' ||
            currentName === 'athlete' ||
            currentName.startsWith('guest'))
        ) {
          updates.name = resolvedName;
        }
        await setDoc(userDocRef, updates, { merge: true });
        try {
          localStorage.setItem('rt_onboarding_completed', isOnboardingDone ? 'true' : 'false');
        } catch {
          // ignore
        }
        destination = isOnboardingDone ? '/home' : '/onboarding';
      }
    } catch (profileErr) {
      console.warn('Notice setting up athlete profile doc:', profileErr);
    }

    navigate(destination, { replace: true });
  };

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      try {
        GoogleAuth.initialize({
          clientId: '908099824186-1bmt24ddhqe9g0cqj5240bgho8d3s8ou.apps.googleusercontent.com',
          scopes: ['profile', 'email'],
          grantOfflineAccess: true,
        });
      } catch (initErr) {
        console.warn('Native GoogleAuth init notice:', initErr);
      }
      return;
    }

    let active = true;
    let isEmbeddedFrame = false;
    try {
      isEmbeddedFrame = window.self !== window.top;
    } catch {
      isEmbeddedFrame = true;
    }

    if (!isEmbeddedFrame) {
      getRedirectResult(auth, browserPopupRedirectResolver)
        .then(async (res) => {
          if (!active || !res?.user) return;
          if (isVerifiedGoogleAuthUser(res.user)) {
            setLoading(true);
            await finishAuthentication(
              res.user.uid,
              res.user.displayName,
              res.user.photoURL,
              getResolvedUserEmail(res.user)
            );
          } else {
            await signOut(auth).catch(() => {});
          }
        })
        .catch((err) => {
          if (!active) return;
          console.warn('Redirect sign-in check notice:', err?.code || err?.message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, []);

  const handleAuthError = (e: any) => {
    const code = e?.code || '';
    const msg = e?.message || '';
    let isEmbeddedFrame = false;
    try {
      isEmbeddedFrame = window.self !== window.top;
    } catch {
      isEmbeddedFrame = true;
    }

    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      console.warn('Google Sign-In notice:', code);
    } else {
      console.warn('Firebase Auth notice:', code || msg);
    }

    if (code === 'auth/unauthorized-domain' || msg.includes('unauthorized domain')) {
      setShowOpenNewTabHint(isEmbeddedFrame);
      setError('Unauthorized Domain');
      setErrorDetails('This URL is not authorized for Google Sign-In. Try opening the app directly in a new tab.');
    } else if (code === 'auth/popup-blocked') {
      setShowOpenNewTabHint(true);
      setError('Popup Blocked by Browser');
      setErrorDetails('Allow popups for this site and tap Sign in with Google again, or open the app in a new tab below.');
    } else if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      msg.includes('cancelled') ||
      msg.includes('closed')
    ) {
      setShowOpenNewTabHint(isEmbeddedFrame);
      setError('Sign-In Cancelled');
      setErrorDetails(
        isEmbeddedFrame
          ? 'The Google sign-in window closed before completing. Tap Sign in again, or open in a new tab below.'
          : 'The Google account window was closed before completion. Tap below to try again.'
      );
    } else if (
      code === 'auth/internal-error' ||
      code === 'auth/web-storage-unsupported' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      setShowOpenNewTabHint(true);
      setError('Browser Blocked Embedded Sign-In');
      setErrorDetails(
        'Your browser restricted cookies or storage inside the preview frame. Open the app in a new tab below to sign in smoothly.'
      );
    } else if (code === 'auth/network-request-failed') {
      setShowOpenNewTabHint(false);
      setError('Network Error');
      setErrorDetails('Could not reach Google Sign-In servers. Check your internet connection or disable ad/tracker blockers and try again.');
    } else {
      setShowOpenNewTabHint(isEmbeddedFrame);
      setError('Sign-In Failed');
      setErrorDetails(code ? `${msg || 'Unable to sign in.'} (${code})` : msg || 'Failed to sign in with Google. Please try again.');
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setErrorDetails(null);
    setShowOpenNewTabHint(false);

    if (Capacitor.isNativePlatform()) {
      setLoading(true);
      try {
        const googleUser = await GoogleAuth.signIn();
        const idToken = googleUser?.authentication?.idToken;
        if (!idToken) {
          throw new Error('Google Sign-In was cancelled or failed to retrieve authentication token.');
        }
        const credential = GoogleAuthProvider.credential(idToken);
        const res = await signInWithCredential(auth, credential);
        if (res && res.user && isVerifiedGoogleAuthUser(res.user)) {
          await finishAuthentication(
            res.user.uid,
            res.user.displayName || googleUser.name,
            res.user.photoURL || googleUser.imageUrl,
            res.user.email || googleUser.email
          );
        } else {
          await signOut(auth).catch(() => {});
          throw new Error('Please sign in using a valid Google / Gmail account.');
        }
      } catch (e: any) {
        handleAuthError(e);
      } finally {
        setLoading(false);
      }
      return;
    }

    const provider = new GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');
    provider.setCustomParameters({ prompt: 'select_account' });

    const popupPromise = signInWithPopup(auth, provider, browserPopupRedirectResolver);
    setLoading(true);

    try {
      const res = await popupPromise;
      if (res && res.user && isVerifiedGoogleAuthUser(res.user)) {
        await finishAuthentication(
          res.user.uid,
          res.user.displayName,
          res.user.photoURL,
          getResolvedUserEmail(res.user)
        );
      } else {
        await signOut(auth).catch(() => {});
        throw new Error('Please sign in using a valid Google / Gmail account.');
      }
    } catch (e: any) {
      const isPopupBlocked = e?.code === 'auth/popup-blocked';
      let isTopLevelWindow = false;
      try {
        isTopLevelWindow = window.self === window.top;
      } catch {
        isTopLevelWindow = false;
      }

      if (isPopupBlocked && isTopLevelWindow) {
        try {
          await signInWithRedirect(auth, provider, browserPopupRedirectResolver);
          return;
        } catch (redirectErr: any) {
          handleAuthError(redirectErr);
        }
      } else {
        handleAuthError(e);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="flex flex-col items-center justify-center w-full min-h-app-viewport px-4 sm:px-6 pt-[max(1.5rem,var(--safe-top))] pb-[max(1.75rem,var(--safe-bottom))] bg-[#0A0A0A] text-white relative overflow-hidden"
    >
      <div className="w-full max-w-[380px] space-y-4">
        <div className="rounded-2xl bg-[#141414] border border-[#262626] p-6 sm:p-7 space-y-6">
          <div className="flex flex-col items-center text-center space-y-4">
            <Run8AppIcon
              size={60}
              className="rounded-2xl border border-[#262626]"
            />
            <div className="space-y-1.5">
              <h1 className="font-dotted font-extrabold text-[28px] tracking-[0.03em] text-white leading-none">
                AmazeTrack
              </h1>
              <p className="text-[13px] text-[#A1A1AA] leading-relaxed max-w-[280px] mx-auto">
                Sign in with Google to sync live GPS routes, solo &amp; duo runs, daily quests, and your crew.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {error && (
              <div className="bg-[#0A0A0A] border border-[#3F3F46] text-white text-[12px] text-center font-medium p-3.5 rounded-xl flex flex-col space-y-2">
                <span className="font-semibold text-white">{error}</span>
                {errorDetails && (
                  <span className="text-[11px] text-[#A1A1AA] leading-relaxed">
                    {errorDetails}
                  </span>
                )}
                {showOpenNewTabHint && typeof window !== 'undefined' && (
                  <a
                    href={window.location.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-haptic="light"
                    className="mt-1 inline-flex items-center justify-center space-x-1.5 py-2 px-4 rounded-xl bg-white hover:bg-zinc-200 text-[#0A0A0A] text-[12px] font-semibold transition-colors"
                  >
                    <ExternalLink size={13} strokeWidth={1.75} />
                    <span>Open in New Tab to Sign In</span>
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              data-haptic="medium"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full h-12 px-5 rounded-xl bg-white hover:bg-zinc-200 active:scale-[0.98] text-[#0A0A0A] font-semibold text-[14.5px] flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed transition-all"
            >
              {loading ? (
                <Loader2 size={18} className="animate-spin text-[#0A0A0A]" />
              ) : (
                <span className="w-5 h-5 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                </span>
              )}
              <span>{loading ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>

            <p className="text-[11px] text-center text-[#71717A] leading-relaxed pt-0.5">
              Verified Google sign-in keeps every athlete on AmazeTrack authentic.
            </p>
          </div>
        </div>
      </div>

      <div className="w-full flex justify-center mt-2">
        <PWAInstallButton variant="login" />
      </div>
    </motion.div>
  );
}
