import { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import { auth, db } from './firebase/config';
import { doc, getDoc, setDoc } from 'firebase/firestore';

import { AppLayout } from './components/layout/AppLayout';
import { Splash } from './pages/auth/Splash';
import { Login } from './pages/auth/Login';
import { Onboarding } from './pages/auth/Onboarding';
import { Home } from './pages/home/Home';
import { AllRuns } from './pages/runs/AllRuns';
import { RunTracking } from './pages/run/RunTracking';
import { CommunityList } from './pages/community/CommunityList';
import { CommunityDetail } from './pages/community/CommunityDetail';
import { Connections } from './pages/connections/Connections';
import { FoodScanner } from './pages/scanner/FoodScanner';
import { DailyTasks } from './pages/tasks/DailyTasks';
import { Profile } from './pages/profile/Profile';
import { FollowListPage } from './pages/profile/FollowListPage';
import { CrewChat } from './pages/chat/CrewChat';
import { TrainHub } from './pages/train/TrainHub';
import { TrainSession } from './pages/train/TrainSession';
import { HostEventPage } from './pages/community/HostEventPage';
import { OfflineIndicator } from './components/ui/OfflineIndicator';
import { useGlobalPresence } from './hooks/useGlobalPresence';
import { MotionConfig } from 'motion/react';
import { ThemeProvider } from './context/ThemeContext';
import { initGlobalHaptics } from './utils/haptics';
import { initDisplayPerformance } from './utils/displayPerformance';
import { detectUserCountry } from './utils/countryUtils';
import {
  getResolvedUserEmail,
  isVerifiedGoogleAuthUser,
  purgeNonRealUsersFromFirestore,
} from './utils/userValidation';

class AppErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  public state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AppErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-app-viewport w-full bg-[#0A0A0A] text-white flex flex-col items-center justify-center px-6 text-center space-y-4">
          <h1 className="font-dotted text-[24px] font-bold">AmazeTrack</h1>
          <p className="text-[13px] text-[#A1A1AA] max-w-[300px]">
            Something interrupted loading on this device. Tap below to reload cleanly.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 rounded-xl bg-white text-[#0A0A0A] font-semibold text-[13px] cursor-pointer active:scale-95 transition-transform"
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | null>(null);
  const [splashFinished, setSplashFinished] = useState(false);

  // Broadcast user online/app presence globally ONLY for verified Google users
  useGlobalPresence(user);

  useEffect(() => {
    const cleanupHaptics = initGlobalHaptics();
    const cleanupDisplay = initDisplayPerformance();
    const splashTimer = setTimeout(() => {
      setSplashFinished(true);
    }, 850);

    return () => {
      clearTimeout(splashTimer);
      cleanupHaptics();
      cleanupDisplay();
    };
  }, []);

  useEffect(() => {
    // Clear any legacy guest bypass flags from previous sessions
    try {
      localStorage.removeItem('rt_guest_mode');
      localStorage.removeItem('rt_guest_profile');
      localStorage.removeItem('rt_athlete_authenticated');
    } catch {
      // ignore storage restrictions
    }

    let cleanupTimer: ReturnType<typeof setTimeout> | null = null;
    // Safety fallback so mobile browsers with slow or restricted storage never stay stuck on Splash
    const authFallbackTimer = setTimeout(() => {
      setAuthReady(true);
    }, 3500);

    const unsub = onAuthStateChanged(auth, async (u) => {
      clearTimeout(authFallbackTimer);
      if (cleanupTimer) {
        clearTimeout(cleanupTimer);
        cleanupTimer = null;
      }

      if (u && isVerifiedGoogleAuthUser(u)) {
        setUser(u);

        const email = getResolvedUserEmail(u);
        const emailPrefix = email
          ? email.split('@')[0].charAt(0).toUpperCase() + email.split('@')[0].slice(1)
          : '';
        const realName = (u.displayName || emailPrefix || '').trim().slice(0, 100);

        try {
          if (realName) {
            localStorage.setItem('rt_user_display_name', realName);
          }
          if (email) {
            localStorage.setItem('rt_user_email', email);
          }
          if (u.photoURL) {
            localStorage.setItem('rt_user_photo_url', u.photoURL);
          }
        } catch {
          // ignore
        }

        try {
          const now = Date.now();
          const docRef = doc(db, 'users', u.uid);
          const docSnap = await getDoc(docRef);
          let isCompleted = false;

          if (docSnap.exists()) {
            const data = docSnap.data();
            isCompleted = data.onboardingCompleted === true;
            const updates: Record<string, any> = {
              email,
              authProvider: 'google.com',
              emailVerified: true,
              photoUrl: u.photoURL || data.photoUrl || '',
              isGuest: false,
              isAnonymous: false,
              isSample: false,
              isOnline: true,
              inApp: true,
              lastSeen: now,
              updatedAt: now,
            };
            const currentName = (data.name || '').trim().toLowerCase();
            if (
              realName &&
              (!currentName ||
                currentName === 'runner' ||
                currentName === 'athlete' ||
                currentName.startsWith('guest') ||
                currentName === 'user')
            ) {
              updates.name = realName;
            }
            await setDoc(docRef, updates, { merge: true }).catch(() => {});
          } else {
            const detectedCountry = detectUserCountry() || 'US';
            isCompleted = false;
            await setDoc(
              docRef,
              {
                name: (realName || emailPrefix || 'Athlete').slice(0, 100),
                email,
                authProvider: 'google.com',
                emailVerified: true,
                photoUrl: u.photoURL || '',
                country: detectedCountry,
                units: 'metric',
                isGuest: false,
                isAnonymous: false,
                isSample: false,
                isOnline: true,
                inApp: true,
                lastSeen: now,
                onboardingCompleted: false,
                createdAt: now,
                updatedAt: now,
              },
              { merge: true }
            ).catch(() => {});
          }

          setNeedsOnboarding(!isCompleted);
          try {
            localStorage.setItem('rt_onboarding_completed', isCompleted ? 'true' : 'false');
          } catch {
            // ignore
          }
          setAuthReady(true);

          // Clean up any lingering sample/guest docs after startup writes settle
          cleanupTimer = setTimeout(() => {
            void purgeNonRealUsersFromFirestore(u.uid);
          }, 2000);
        } catch (e) {
          console.warn('Notice verifying user profile state on startup:', e);
          try {
            setNeedsOnboarding(localStorage.getItem('rt_onboarding_completed') === 'false');
          } catch {
            setNeedsOnboarding(false);
          }
          setAuthReady(true);
        }
      } else {
        // Reject anonymous, guest, or non-Google sessions immediately
        if (u) {
          await signOut(auth).catch(() => {});
        }
        setUser(null);
        setNeedsOnboarding(null);
        setAuthReady(true);
      }
    });

    return () => {
      clearTimeout(authFallbackTimer);
      if (cleanupTimer) clearTimeout(cleanupTimer);
      unsub();
    };
  }, []);

  const isAuthenticated = Boolean(user && isVerifiedGoogleAuthUser(user));

  return (
    <AppErrorBoundary>
      <MotionConfig
        reducedMotion="user"
        transition={{ type: 'spring', stiffness: 520, damping: 38, mass: 0.85 }}
      >
        <ThemeProvider>
        {!splashFinished || !authReady ? (
          <Splash onFinish={() => setSplashFinished(true)} />
        ) : (
          <BrowserRouter>
            <OfflineIndicator />
            {!isAuthenticated ? (
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="*" element={<Navigate to="/login" replace />} />
              </Routes>
            ) : needsOnboarding === true ? (
              <Routes>
                <Route
                  path="/onboarding"
                  element={<Onboarding onComplete={() => setNeedsOnboarding(false)} />}
                />
                <Route path="*" element={<Navigate to="/onboarding" replace />} />
              </Routes>
            ) : (
              <Routes>
                <Route path="/login" element={<Navigate to="/home" replace />} />
                <Route
                  path="/onboarding"
                  element={<Onboarding onComplete={() => setNeedsOnboarding(false)} />}
                />
                <Route path="/train/session/:exerciseId" element={<TrainSession />} />
                <Route path="/events/host/distance" element={<HostEventPage forcedCategory="distance" />} />
                <Route path="/events/host/non-track" element={<HostEventPage forcedCategory="non_track" />} />
                <Route path="/events/host/sports" element={<HostEventPage forcedCategory="sports" />} />
                <Route path="/events/host/:category" element={<HostEventPage />} />
                <Route element={<AppLayout />}>
                  <Route path="/home" element={<Home />} />
                  <Route path="/runs" element={<AllRuns />} />
                  <Route path="/run" element={<RunTracking />} />
                  <Route path="/train" element={<TrainHub />} />
                  <Route path="/community" element={<CommunityList />} />
                  <Route path="/community/:id" element={<CommunityDetail />} />
                  <Route path="/connections" element={<Connections />} />
                  <Route path="/chat" element={<CrewChat />} />
                  <Route path="/tasks" element={<DailyTasks />} />
                  <Route path="/scanner" element={<FoodScanner />} />
                  <Route path="/photos" element={<Navigate to="/scanner" replace />} />
                  <Route path="/profile" element={<Profile />} />
                  <Route path="/profile/followers" element={<FollowListPage mode="followers" />} />
                  <Route path="/profile/following" element={<FollowListPage mode="following" />} />
                  <Route path="/" element={<Navigate to="/home" replace />} />
                  <Route path="*" element={<Navigate to="/home" replace />} />
                </Route>
              </Routes>
            )}
          </BrowserRouter>
        )}
        </ThemeProvider>
      </MotionConfig>
    </AppErrorBoundary>
  );
}
