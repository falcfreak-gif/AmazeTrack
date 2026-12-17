import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/src/firebase/config';
import { Play, Pause, ChevronRight, Users, User } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { 
  getActiveRunSession, 
  calculateRestoredDuration, 
  saveActiveRunSession,
  calculateHaversineDistanceKm,
  type ActiveRunSession 
} from '@/src/utils/activeRunStorage';
import { GpsKalmanFilter } from '@/src/utils/runTelemetry';
import { getMapActivityMeta, formatSpeedKmhFromPace } from '@/src/types/mapActivity';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';

export function ActiveRunMiniHUD() {
  const navigate = useNavigate();
  const location = useLocation();
  const [currentUid, setCurrentUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const currentUidRef = useRef<string | null>(currentUid);
  currentUidRef.current = currentUid;
  const [session, setSession] = useState<ActiveRunSession | null>(() =>
    getActiveRunSession(auth.currentUser?.uid || null)
  );
  const [displayDuration, setDisplayDuration] = useState<number>(0);
  const sessionRef = useRef<ActiveRunSession | null>(session);
  sessionRef.current = session;

  // If user is already on the dedicated /run screen, do not show the floating mini HUD
  const isRunScreen = /^\/run(\/|$)/.test(location.pathname);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      const uid = u?.uid || null;
      currentUidRef.current = uid;
      setCurrentUid(uid);
      const active = getActiveRunSession(uid);
      setSession(active);
      setDisplayDuration(active ? calculateRestoredDuration(active) : 0);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const updateFromStorage = () => {
      const active = getActiveRunSession(currentUidRef.current);
      setSession(active);
      if (active) {
        setDisplayDuration(calculateRestoredDuration(active));
      } else {
        setDisplayDuration(0);
      }
    };

    updateFromStorage();

    const handleUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<ActiveRunSession>;
      const uid = currentUidRef.current;
      if (customEvent.detail && uid && customEvent.detail.userId === uid) {
        setSession(customEvent.detail);
        setDisplayDuration(calculateRestoredDuration(customEvent.detail));
      } else {
        updateFromStorage();
      }
    };

    const handleCleared = () => {
      setSession(null);
      setDisplayDuration(0);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        updateFromStorage();
      }
    };

    window.addEventListener('tandemgo_run_updated', handleUpdated);
    window.addEventListener('tandemgo_run_cleared', handleCleared);
    window.addEventListener('storage', updateFromStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleVisibility);

    return () => {
      window.removeEventListener('tandemgo_run_updated', handleUpdated);
      window.removeEventListener('tandemgo_run_cleared', handleCleared);
      window.removeEventListener('storage', updateFromStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleVisibility);
    };
  }, [currentUid]);

  // Update timer every second if active and tracking
  useEffect(() => {
    if (!session || session.status !== 'tracking') return;

    const interval = setInterval(() => {
      setDisplayDuration(calculateRestoredDuration(session));
    }, 1000);

    return () => clearInterval(interval);
  }, [session]);

  const bgKalmanRef = useRef<GpsKalmanFilter>(new GpsKalmanFilter(2.4));

  const isTimerSession = session ? getMapActivityMeta(session.activityType).trackingMode === 'timer' : false;

  // Background GNSS Watcher: keeps recording accurate Kalman-filtered GPS points when user navigates outside /run
  useEffect(() => {
    if (isRunScreen || !session || session.status !== 'tracking' || isTimerSession || !currentUid) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    const currentSeed = getActiveRunSession(currentUid);
    const seedRoute = currentSeed?.route || [];
    if (seedRoute.length > 0) {
      const tail = seedRoute[seedRoute.length - 1];
      bgKalmanRef.current.reset(tail.lat, tail.lng, 10, tail.time || Date.now());
    } else {
      bgKalmanRef.current.reset();
    }

    const processPosition = (pos: GeolocationPosition) => {
      const rawLat = pos.coords.latitude;
      const rawLng = pos.coords.longitude;
      const acc = typeof pos.coords.accuracy === 'number' && !isNaN(pos.coords.accuracy) && pos.coords.accuracy > 0
        ? pos.coords.accuracy
        : 12;

      // Reject coarse / multipath fixes (> 25m accuracy) in background
      if (acc > 25) return;

      const wallNow = Date.now();
      const now =
        typeof pos.timestamp === 'number' && pos.timestamp > 0 && Math.abs(wallNow - pos.timestamp) < 60000
          ? pos.timestamp
          : wallNow;
      const currentActive = getActiveRunSession(currentUidRef.current);
      if (!currentActive || currentActive.status !== 'tracking') return;

      const route = currentActive.route || [];
      const lastPoint = route.length > 0 ? route[route.length - 1] : null;
      if (lastPoint && lastPoint.time && now <= lastPoint.time) return;

      const chipSpeed =
        typeof pos.coords.speed === 'number' && !isNaN(pos.coords.speed) && pos.coords.speed >= 0
          ? pos.coords.speed
          : null;
      const chipHeading =
        typeof pos.coords.heading === 'number' && !isNaN(pos.coords.heading) && pos.coords.heading >= 0
          ? pos.coords.heading
          : null;
      const filtered = bgKalmanRef.current.process(rawLat, rawLng, acc, now, chipSpeed, chipHeading);
      const lat = filtered.lat;
      const lng = filtered.lng;

      let addedKm = 0;
      if (lastPoint) {
        const dKm = calculateHaversineDistanceKm(lastPoint.lat, lastPoint.lng, lat, lng);
        const dMeters = dKm * 1000;
        const lastTime = (lastPoint.time && lastPoint.time > 0) ? lastPoint.time : (currentActive.lastActiveTimestamp || (now - 1000));
        const timeDiffSec = Math.max(0.25, (now - lastTime) / 1000);
        const speedKmh = dKm / (timeDiffSec / 3600);

        const activeMeta = getMapActivityMeta(currentActive.activityType);
        const glitchCeilingKmh = Math.max(42, activeMeta.maxSpeedKmh);
        const minMoveMeters = acc <= 8 ? 1.5 : acc <= 15 ? 2.4 : Math.max(3.2, acc * 0.25);
        const isStationary = (chipSpeed !== null && chipSpeed < 0.42) || (dMeters < minMoveMeters && (!chipSpeed || chipSpeed < 0.55));
        const isGlitch =
          (speedKmh > glitchCeilingKmh && dMeters > 35) ||
          (dMeters > Math.max(200, (glitchCeilingKmh / 3.6) * timeDiffSec * 1.5) && timeDiffSec < 4);

        if (!isStationary && !isGlitch && dMeters >= 1.2) {
          addedKm = dKm;
        }
      }

      const updatedDist = (currentActive.distance || 0) + addedKm;
      const updatedDuration = calculateRestoredDuration(currentActive);
      const newPoint = { lat, lng, time: now, speed: pos.coords.speed, altitude: pos.coords.altitude };
      const newRoute = addedKm > 0 ? [...route, newPoint] : (route.length === 0 ? [newPoint] : route);
      const newAvgPace = (updatedDist > 0.01 && updatedDuration > 0) ? (updatedDuration / 60) / updatedDist : currentActive.avgPace;

      const updatedSession: ActiveRunSession = {
        ...currentActive,
        distance: updatedDist,
        duration: updatedDuration,
        movingTime: updatedDuration,
        avgPace: newAvgPace,
        route: newRoute,
        lastActiveTimestamp: now
      };

      saveActiveRunSession(updatedSession);
      setSession(updatedSession);
      setDisplayDuration(updatedDuration);
    };

    // Immediate position fix on mount outside /run
    navigator.geolocation.getCurrentPosition(processPosition, () => {}, {
      enableHighAccuracy: true,
      timeout: 6000,
      maximumAge: 0
    });

    const watchId = navigator.geolocation.watchPosition(
      processPosition,
      (err) => console.warn('Background HUD geolocation watch warning:', err),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isRunScreen, session?.status, isTimerSession, currentUid]);

  if (isRunScreen || !session) return null;

  const formatTime = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
    }
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const formatPace = (paceMinKm: number) => {
    if (!paceMinKm || paceMinKm <= 0 || !isFinite(paceMinKm) || paceMinKm > 45) return "--'--\"";
    const totalSec = Math.round(paceMinKm * 60);
    if (totalSec <= 0) return "--'--\"";
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    return `${min}'${sec.toString().padStart(2, '0')}"`;
  };

  const togglePauseResume = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!session) return;
    
    if (session.status === 'tracking') {
      const now = Date.now();
      const currentSegment = session.activeSegmentStartTime || session.lastActiveTimestamp || now;
      const additionalSecs = (now - currentSegment) / 1000;
      const updated: ActiveRunSession = {
        ...session,
        status: 'paused',
        accumulatedSeconds: (session.accumulatedSeconds || 0) + additionalSecs,
        activeSegmentStartTime: null,
        duration: Math.round((session.accumulatedSeconds || 0) + additionalSecs),
        lastActiveTimestamp: now
      };
      saveActiveRunSession(updated);
      setSession(updated);
    } else {
      const now = Date.now();
      const updated: ActiveRunSession = {
        ...session,
        status: 'tracking',
        activeSegmentStartTime: now,
        lastActiveTimestamp: now
      };
      saveActiveRunSession(updated);
      setSession(updated);
    }
  };

  const openRun = () => {
    navigate('/run');
  };

  const isTracking = session.status === 'tracking';
  const sessionActivityMeta = getMapActivityMeta(session.activityType);

  return (
    <aside 
      aria-label="Active session in progress"
      onClick={openRun}
      className="fixed bottom-[calc(4.35rem+var(--safe-bottom))] inset-x-0 app-shell-width px-3 sm:px-3.5 select-none pointer-events-auto cursor-pointer animate-in fade-in slide-in-from-bottom-2 duration-300 z-40"
    >
      <div className="relative rounded-2xl p-3 bg-[#141414] border border-[#262626] transition-colors flex items-center justify-between overflow-hidden">
        {/* Left: Status indicator and Metrics */}
        <div className="flex items-center space-x-3 min-w-0 flex-1 mr-2">
          <div className="relative shrink-0">
            <div className="w-10 h-10 rounded-full bg-[#1C1C1E] border border-[#262626] text-white flex items-center justify-center">
              {renderMapActivityIcon(sessionActivityMeta.id, 18, cn(isTracking && "animate-pulse"))}
            </div>
            <span className={cn(
              "absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#141414]",
              isTracking ? "bg-white" : "bg-[#71717A]"
            )} />
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center space-x-1.5 text-[10px] font-bold uppercase tracking-wider">
              {session.mode === 'duo' ? (
                <span className="flex items-center space-x-1 text-white min-w-0">
                  <Users size={10} strokeWidth={1.75} className="shrink-0" />
                  <span className="truncate">Duo {sessionActivityMeta.shortLabel} • {session.selectedPartner?.name?.split(' ')[0] || 'Partner'}</span>
                </span>
              ) : (
                <span className="flex items-center space-x-1 text-[#A1A1AA] min-w-0">
                  <User size={10} strokeWidth={1.75} className="shrink-0" />
                  <span className="truncate">Solo {sessionActivityMeta.shortLabel}</span>
                </span>
              )}
              <span className="text-[#52525B]">•</span>
              <span className={cn(
                "font-bold shrink-0",
                isTracking ? "text-white" : "text-[#A1A1AA]"
              )}>
                {isTracking ? 'Active' : 'Paused'}
              </span>
            </div>

            <div className="flex items-baseline space-x-2 text-white mt-0.5">
              {isTimerSession ? (
                <>
                  <span className="font-dotted font-bold text-[17px] tracking-tight text-white tabular-nums">
                    {formatTime(displayDuration)}
                  </span>
                  <span className="text-[#52525B] font-bold">•</span>
                  <span className="text-[12px] text-[#A1A1AA] font-medium">Timer</span>
                </>
              ) : (
                <>
                  <span className="font-dotted font-bold text-[17px] tracking-tight text-white tabular-nums">
                    {(session.distance || 0).toFixed(2)} <span className="text-[11px] text-[#A1A1AA] font-sans font-semibold">km</span>
                  </span>
                  <span className="text-[#52525B] font-bold">•</span>
                  <span className="font-dotted font-bold text-[14px] text-white tabular-nums">
                    {formatTime(displayDuration)}
                  </span>
                  <span className="text-[#52525B] font-bold hidden sm:inline">•</span>
                  <span className="font-dotted text-[12px] text-[#A1A1AA] hidden sm:inline tabular-nums">
                    {sessionActivityMeta.metricMode === 'speed'
                      ? `${formatSpeedKmhFromPace(session.currentPace || session.avgPace)} km/h`
                      : `${formatPace(session.currentPace || session.avgPace)}/km`}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right: Quick Pause/Resume & Return Button */}
        <div className="flex items-center space-x-1.5 shrink-0">
          <button
            type="button"
            data-haptic="medium"
            aria-label={isTracking ? "Pause active session" : "Resume active session"}
            onClick={togglePauseResume}
            className="w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer active:scale-95 bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white"
            title={isTracking ? "Pause" : "Resume"}
          >
            {isTracking ? <Pause size={14} className="fill-current" /> : <Play size={14} className="fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            data-haptic="light"
            aria-label={isTimerSession ? "Return to activity timer" : "Return to full map tracking screen"}
            onClick={openRun}
            className="h-9 px-3.5 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] text-[12px] font-bold flex items-center space-x-1 active:scale-95 cursor-pointer transition-colors"
          >
            <span>{isTimerSession ? 'Timer' : 'Map'}</span>
            <ChevronRight size={14} strokeWidth={2.25} />
          </button>
        </div>
      </div>
    </aside>
  );
}
