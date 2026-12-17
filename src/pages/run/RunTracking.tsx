import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { auth, db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { 
  saveActiveRunSession, 
  getActiveRunSession, 
  clearActiveRunSession, 
  calculateRestoredDuration,
  type ActiveRunSession 
} from '@/src/utils/activeRunStorage';
import { isRealAuthenticatedUserDoc, SAMPLE_USER_IDS } from '@/src/utils/userValidation';
import { computeMutualFollowerIds } from '@/src/utils/followLogic';
import { syncAllJoinedClubChallengesForUser } from '@/src/services/clubChallengeService';
import { syncUserActivitiesAcrossJoinedClubs } from '@/src/services/clubActivityService';
import {
  ExtendedGpsKalmanFilter,
  RollingPaceEstimator,
  VehicleMovementDetector,
  calculateAccurateAveragePace,
  formatPaceSafe,
} from '@/src/utils/runTelemetry';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  EMPTY_GEOJSON_FC,
  MAP_THEMES,
  MAP_THEME_LIST,
  OSM_ATTRIBUTION,
  OSM_TILE_URLS,
  SATELLITE_ATTRIBUTION,
  SATELLITE_TILE_URLS,
  DARK_ATTRIBUTION,
  DARK_TILE_URLS,
  TERRAIN_ATTRIBUTION,
  TERRAIN_TILE_URLS,
  createMapThemeStyle,
  fitMapLibreToCoords,
  getSavedMapTheme,
  saveMapTheme,
  toGeoJsonLineFeatureCollection,
  type MapThemeId,
} from '@/src/utils/mapLibreOsm';
import { 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  updateDoc,
  onSnapshot,
  query,
  where,
  increment,
  serverTimestamp,
  runTransaction
} from 'firebase/firestore';
import { useTheme } from '@/src/context/ThemeContext';
import { RtPrimaryButton, RtOutlineButton, RtGhostButton } from '@/src/components/ui/Buttons';
import { RtAvatar } from '@/src/components/ui/CardsAndChips';
import { cn } from '@/src/lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import { RunStartAnimation } from '@/src/components/run/RunStartAnimation';
import { RunShareCardModal } from '@/src/components/run/RunShareCardModal';
import { DuoMapLayers } from '@/src/components/run/DuoMapLayers';
import {
  getCanonicalDuoSessionId,
  getSortedParticipants,
  getDuoParticipantColor,
  isValidCoordinate,
  validateAndFilterRoutePoint,
  shouldAcceptTelemetryUpdate,
  classifyPartnerConnection,
  formatLastUpdateAgo,
  buildIncrementalRouteChunks,
  mergeIncrementalRouteChunks,
  computeSynchronizedCountdown,
  DuoSessionLifecycleGuard,
  shouldAutoRecoverDuoSession,
  isStaleDuoSessionHeader,
  buildDuoLobbyConnectUpdate,
  resolveDuoStartTransaction,
  computeDuoMapBounds,
  resolvePartnerFocusTarget,
  toEpochMs,
  normalizeDuoSessionState,
  isActivityTimerOnly,
  DUO_CHUNK_SIZE,
  DUO_RECENT_TAIL_SIZE,
  type DuoRoutePoint,
  type DuoRouteChunk,
  type DuoParticipantTelemetry,
  type PartnerConnectionStatus,
} from '@/src/utils/duoSessionSync';
import {
  MapActivityLogoButton,
  MapActivitySearchModal,
  renderMapActivityIcon,
} from '@/src/components/run/MapActivityPicker';
import {
  getMapActivityMeta,
  isValidMapActivityId,
  formatSpeedKmhFromPace,
  formatSpeedKmhFromTotals,
  formatMapSessionTitle,
  type MapActivityId,
} from '@/src/types/mapActivity';
import { BuilderSymbolGlyph, BUILDER_COLORS } from '@/src/components/ui/BuilderSymbols';
import { triggerHaptic } from '@/src/utils/haptics';
import { 
  Activity, 
  Clock, 
  Flame, 
  Zap, 
  CheckCircle, 
  RotateCcw, 
  Users,
  Compass,
  Layers,
  X,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Award,
  Trophy,
  Play,
  Pause,
  Target,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  GripHorizontal,
  Bell,
  Radio,
  Check,
  MapPin,
  MapPinOff,
  AlertCircle,
  AlertTriangle,
  Bike,
  TrendingUp,
  UserX,
  Search,
  Crosshair,
  LocateFixed,
  Navigation2,
  RotateCw,
  WifiOff,
  Wifi,
  Footprints,
  Plus,
  Minus,
  Flag,
  Route,
  CornerUpRight,
  Share2,
  Timer,
  Satellite,
  Map as MapIcon,
  Moon,
  Mountain
} from 'lucide-react';
import {
  fetchShortestWalkingRoute,
  fetchAutoRunningLoop,
  searchNearbyPlaces,
  reverseGeocodePlaceName,
  haversineDistanceMeters,
  formatRouteDistance,
  formatEstimatedRunTime,
  smoothRouteCoordinates,
  computeRouteDirectionChevrons,
  sliceRemainingRoute,
  type PinnedDestination,
  type ShortestRouteResult,
  type NearbyPlaceResult,
} from '@/src/utils/routeRouting';
import { 
  checkRunningHumanLimits, 
  HumanLimitCheckResult, 
  getHumanMinimumPace 
} from '@/src/utils/paceLimits';
import { MapCompass, calculateBearing, getHeadingDetails } from '@/src/components/run/MapCompass';
import { 
  requestDeviceOrientationPermission, 
  extractCompassHeading, 
  getShortestAngleDelta,
  dampAngle,
  CompassHeadingFilter
} from '@/src/utils/orientationUtils';

/**
 * Biometric Steps Calculator for Running & Jogging
 * Normalizes human stride length based on pace:
 * Fast pace (<4:30 min/km) = longer stride (~0.85m), ~1,180 steps/km
 * Moderate running (4:30 - 6:00 min/km) = ~0.78m stride, ~1,280 steps/km
 * Easy jogging / walking (>6:00 min/km) = ~0.72m stride, ~1,380 steps/km
 */
export function calculateStepsFromDistance(distanceKm: number, paceMinPerKm: number = 6.0): number {
  if (!distanceKm || distanceKm <= 0) return 0;
  let stepsPerKm = 1320;
  if (paceMinPerKm > 0) {
    if (paceMinPerKm < 4.5) stepsPerKm = 1180;
    else if (paceMinPerKm < 5.5) stepsPerKm = 1250;
    else if (paceMinPerKm < 7.0) stepsPerKm = 1320;
    else stepsPerKm = 1400;
  }
  return Math.round(distanceKm * stepsPerKm);
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface DuoPartner {
  id: string;
  name: string;
  photoUrl: string;
  isGhost?: boolean;
  isOnline?: boolean;
  lastSeen?: number;
}

export type MapTileKey = MapThemeId;

export interface TileOption {
  name: string;
  badge: string;
  url: string;
  attribution: string;
  maxZoom: number;
  maxNativeZoom: number;
}

export const TILE_OPTIONS: Record<MapTileKey, TileOption> = {
  satellite: {
    name: MAP_THEMES.satellite.label,
    badge: 'SAT',
    url: SATELLITE_TILE_URLS[0],
    attribution: SATELLITE_ATTRIBUTION,
    maxZoom: 22,
    maxNativeZoom: MAP_THEMES.satellite.maxzoom,
  },
  osm: {
    name: MAP_THEMES.osm.label,
    badge: 'OSM',
    url: OSM_TILE_URLS[0],
    attribution: OSM_ATTRIBUTION,
    maxZoom: 22,
    maxNativeZoom: MAP_THEMES.osm.maxzoom,
  },
  dark: {
    name: MAP_THEMES.dark.label,
    badge: 'DARK',
    url: DARK_TILE_URLS[0],
    attribution: DARK_ATTRIBUTION,
    maxZoom: 22,
    maxNativeZoom: MAP_THEMES.dark.maxzoom,
  },
  terrain: {
    name: MAP_THEMES.terrain.label,
    badge: 'TOPO',
    url: TERRAIN_TILE_URLS[0],
    attribution: TERRAIN_ATTRIBUTION,
    maxZoom: 22,
    maxNativeZoom: MAP_THEMES.terrain.maxzoom,
  },
};

// Calculate distance between two coords in km (Haversine formula)
const getDistanceFromLatLonInKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

const PLANNED_ROUTE_SRC = 'rt-planned-route-src';
const PLANNED_ROUTE_LAYERS = [
  'rt-planned-route-casing',
  'rt-planned-route-glow',
  'rt-planned-route-core',
  'rt-planned-route-highlight',
] as const;

function createPlannedChevronElement(bearingDeg: number): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.dataset.worldBearing = String(bearingDeg);
  el.innerHTML = `
    <div class="rt-planned-chev-rot" style="width:20px;height:20px;display:flex;align-items:center;justify-content:center;pointer-events:none;transform:rotate(${bearingDeg}deg);will-change:transform;">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" style="filter:drop-shadow(0 0 5px rgba(176,38,255,0.95));overflow:visible;">
        <circle cx="10" cy="10" r="8.2" fill="rgba(18, 4, 36, 0.92)" stroke="#C44DFF" stroke-width="1.4" />
        <path d="M6.4 12.2L10 7.1L13.6 12.2" stroke="#F7EBFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
  `;
  return el;
}

function createDestinationPinElement(label: string, distBadge: string): HTMLDivElement {
  const safeLabel = label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; width: 148px; height: 68px; pointer-events: none; transform: translateY(-20px);">
      <div style="background: rgba(16,4,32,0.94); border: 1.5px solid rgba(176,38,255,0.88); color: #F7EBFF; font-size: 10px; font-weight: 800; padding: 3px 9px; border-radius: 9999px; max-width: 144px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; box-shadow: 0 0 14px rgba(176,38,255,0.5), 0 4px 12px rgba(0,0,0,0.7); margin-bottom: 4px; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;">
        <span style="color: #C44DFF;">●</span> ${safeLabel}${distBadge ? ` <span style="color: #D88BFF; margin-left: 3px;">${distBadge}</span>` : ''}
      </div>
      <div style="position: relative; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center;">
        <span style="position: absolute; width: 34px; height: 34px; border-radius: 9999px; background-color: rgba(176, 38, 255, 0.38); animation: ping 1.8s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>
        <span style="position: relative; width: 24px; height: 24px; border-radius: 9999px; background: linear-gradient(135deg, #E9B8FF 0%, #B026FF 55%, #6B00E6 100%); border: 2.5px solid #ffffff; box-shadow: 0 0 16px rgba(176,38,255,0.9); display: flex; align-items: center; justify-content: center; color: #FFFFFF; font-size: 11px; font-weight: 900;">
          ⚑
        </span>
      </div>
    </div>
  `;
  return el;
}

function MapLibrePlannedRouteLayer({
  map,
  isStyleReady,
  pinnedDestination,
  upcomingPoints,
  distBadge,
}: {
  map: maplibregl.Map | null;
  isStyleReady: boolean;
  pinnedDestination: PinnedDestination | null;
  upcomingPoints: LatLngPoint[];
  distBadge: string;
}) {
  const chevronMarkersRef = useRef<maplibregl.Marker[]>([]);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);

  useEffect(() => {
    if (!map || !isStyleReady) return;

    if (!map.getSource(PLANNED_ROUTE_SRC)) {
      map.addSource(PLANNED_ROUTE_SRC, { type: 'geojson', data: EMPTY_GEOJSON_FC });
    }
    const addLayer = (spec: maplibregl.LayerSpecification) => {
      if (!map.getLayer(spec.id)) map.addLayer(spec);
    };

    addLayer({
      id: 'rt-planned-route-casing',
      type: 'line',
      source: PLANNED_ROUTE_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#120424', 'line-width': 11, 'line-opacity': 0.88 },
    });
    addLayer({
      id: 'rt-planned-route-glow',
      type: 'line',
      source: PLANNED_ROUTE_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#8B1FFF', 'line-width': 9.5, 'line-opacity': 0.45 },
    });
    addLayer({
      id: 'rt-planned-route-core',
      type: 'line',
      source: PLANNED_ROUTE_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#B026FF', 'line-width': 5.5, 'line-opacity': 1 },
    });
    addLayer({
      id: 'rt-planned-route-highlight',
      type: 'line',
      source: PLANNED_ROUTE_SRC,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#F5E6FF',
        'line-width': 2.2,
        'line-opacity': 0.92,
        'line-dasharray': [2, 3],
      },
    });

    return () => {
      try {
        for (const id of PLANNED_ROUTE_LAYERS) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        if (map.getSource(PLANNED_ROUTE_SRC)) map.removeSource(PLANNED_ROUTE_SRC);
      } catch {}
    };
  }, [map, isStyleReady]);

  useEffect(() => {
    if (!map || !isStyleReady) return;
    const src = map.getSource(PLANNED_ROUTE_SRC) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        pinnedDestination && upcomingPoints.length >= 2
          ? toGeoJsonLineFeatureCollection(upcomingPoints)
          : { type: 'FeatureCollection', features: [] }
      );
    }
  }, [map, isStyleReady, pinnedDestination, upcomingPoints]);

  useEffect(() => {
    chevronMarkersRef.current.forEach((m) => m.remove());
    chevronMarkersRef.current = [];
    if (!map || !pinnedDestination || upcomingPoints.length < 2) return;

    const chevrons = computeRouteDirectionChevrons(upcomingPoints, 55, 28);
    const created: maplibregl.Marker[] = [];

    const updateChevronRotations = () => {
      const bearing = map.getBearing();
      for (const m of created) {
        const root = m.getElement();
        const worldB = Number(root.dataset.worldBearing || 0);
        const rotEl = root.querySelector('.rt-planned-chev-rot') as HTMLElement | null;
        if (rotEl) {
          rotEl.style.transform = `rotate(${worldB - bearing}deg)`;
        }
      }
    };

    for (const chev of chevrons) {
      const el = createPlannedChevronElement(chev.bearing);
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([chev.lng, chev.lat])
        .addTo(map);
      marker.getElement().style.zIndex = '12';
      created.push(marker);
    }
    chevronMarkersRef.current = created;
    updateChevronRotations();

    map.on('rotate', updateChevronRotations);
    return () => {
      map.off('rotate', updateChevronRotations);
      created.forEach((m) => m.remove());
      if (chevronMarkersRef.current === created) {
        chevronMarkersRef.current = [];
      }
    };
  }, [map, pinnedDestination, upcomingPoints]);

  useEffect(() => {
    destMarkerRef.current?.remove();
    destMarkerRef.current = null;
    if (!map || !pinnedDestination || pinnedDestination.isAutoLoop) return;

    const el = createDestinationPinElement(pinnedDestination.name || 'Pinned Destination', distBadge);
    const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([pinnedDestination.lng, pinnedDestination.lat])
      .addTo(map);
    marker.getElement().style.zIndex = '24';
    destMarkerRef.current = marker;

    return () => {
      marker.remove();
      if (destMarkerRef.current === marker) destMarkerRef.current = null;
    };
  }, [map, pinnedDestination?.lat, pinnedDestination?.lng, pinnedDestination?.name, pinnedDestination?.isAutoLoop, distBadge]);

  return null;
}

// Web Audio chime to notify user when partner clicks start
const playPartnerReadySound = () => {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Harmonic two-tone start prompt chime (C5 -> G5)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gainNode = ctx.createGain();

    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(523.25, now); // C5
    osc1.frequency.exponentialRampToValueAtTime(783.99, now + 0.18); // G5

    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(659.25, now); // E5
    osc2.frequency.exponentialRampToValueAtTime(1046.50, now + 0.18); // C6

    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.exponentialRampToValueAtTime(0.3, now + 0.05);
    gainNode.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc1.connect(gainNode);
    osc2.connect(gainNode);
    gainNode.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.6);
    osc2.stop(now + 0.6);

    // Trigger native/web haptic pulse for partner ready cue
    triggerHaptic('success');
  } catch (e) {
    console.debug('Partner ready sound error (ignored):', e);
  }
};

function formatPace(paceMinPerKm: number): string {
  return formatPaceSafe(paceMinPerKm, "'", `--'--"`);
}

function formatTime(s: number): string {
  const m = Math.floor(s / 60);
  const ss = Math.floor(s % 60);
  return `${m}:${ss.toString().padStart(2, '0')}`;
}

interface GPSPoint {
  lat: number;
  lng: number;
  time: number;
  speed: number | null;
}

export function RunTracking() {
  const navigate = useNavigate();
  const { effectiveTheme } = useTheme();
  const isDarkMode = effectiveTheme === 'dark';
  const [searchParams] = useSearchParams();
  const initialPartnerParam = searchParams.get('partnerId') || searchParams.get('partner') || '';
  const initialModeParam = searchParams.get('mode');
  const [mode, setMode] = useState<'solo' | 'duo'>(
    initialModeParam === 'solo' 
      ? 'solo' 
      : (initialModeParam === 'duo' || initialPartnerParam ? 'duo' : 'solo')
  );
  
  // Tracking status: 'ready' with prominent start button, 'countdown', 'tracking', 'paused', 'summary'
  const [status, setStatus] = useState<'ready' | 'countdown' | 'tracking' | 'paused' | 'summary'>('ready');
  const [countdown, setCountdown] = useState<number | null>(null);
  const [targetGoal, setTargetGoal] = useState<string>(searchParams.get('target') || '');
  const eventId = searchParams.get('eventId') || '';
  const eventTitle = searchParams.get('eventTitle') || '';

  // Map-based Activity Type (Running, Jogging, Cycling, Bike Riding, etc.)
  const initialActivityParam = searchParams.get('activity');
  const [activityType, setActivityType] = useState<MapActivityId>(() => {
    if (eventId) return 'running';
    if (isValidMapActivityId(initialActivityParam)) return initialActivityParam;
    return 'running';
  });
  const activityTypeRef = useRef<MapActivityId>(activityType);
  activityTypeRef.current = activityType;
  const selectedActivityMeta = useMemo(() => getMapActivityMeta(activityType), [activityType]);
  const isTimerOnlyActivity = isActivityTimerOnly(activityType);
  const isTimerOnlyActivityRef = useRef<boolean>(isTimerOnlyActivity);
  isTimerOnlyActivityRef.current = isTimerOnlyActivity;
  const [isActivityPickerOpen, setIsActivityPickerOpen] = useState(false);

  // Event 1-Attempt Eligibility Enforcement
  const [existingEventResult, setExistingEventResult] = useState<any | null>(null);
  const [showEventAlreadyFinishedModal, setShowEventAlreadyFinishedModal] = useState(false);

  useEffect(() => {
    if (eventId && activityType !== 'running') {
      setActivityType('running');
      activityTypeRef.current = 'running';
    }
  }, [eventId, activityType]);

  useEffect(() => {
    if (!eventId || !auth.currentUser) return;
    const checkEventResult = async () => {
      try {
        const snap = await getDoc(doc(db, 'events', eventId, 'results', auth.currentUser!.uid));
        if (snap.exists()) {
          const data = snap.data();
          setExistingEventResult(data);
          setShowEventAlreadyFinishedModal(true);
        }
      } catch (err) {
        console.error("Failed to check event result eligibility", err);
      }
    };
    checkEventResult();
  }, [eventId, auth.currentUser]);
  

  // Anti-Cheat: Physiological Human Limits Monitoring & Vehicle / Bike Warnings (Active ONLY for on-foot activities)
  const [humanLimitWarning, setHumanLimitWarning] = useState<HumanLimitCheckResult | null>(null);
  const [hasHumanLimitViolation, setHasHumanLimitViolation] = useState(false);
  const vehicleMovementEncounteredRef = useRef(false);

  const handleSelectActivityType = useCallback((nextActivity: MapActivityId) => {
    if (eventId) return;
    setActivityType(nextActivity);
    activityTypeRef.current = nextActivity;
    const nextMeta = getMapActivityMeta(nextActivity);
    if (nextMeta.trackingMode === 'timer') {
      setPinnedDestination(null);
      pinnedDestinationRef.current = null;
      setIsPinnedPopupVisible(false);
      setIsTapToPinDestinationActive(false);
      setDestinationRoute(null);
      setShowLocationRequiredModal(false);
      setGpsErrorMessage(null);
    }
    if (!nextMeta.detectVehicleMovement) {
      setHumanLimitWarning(null);
      setHasHumanLimitViolation(false);
      vehicleMovementEncounteredRef.current = false;
      vehicleDetectorRef.current.reset();
    }
  }, [eventId]);

  const [isMoving, setIsMoving] = useState(false);
  const isMovingRef = useRef(false);
  const updateIsMoving = useCallback((moving: boolean) => {
    isMovingRef.current = moving;
    setIsMoving(moving);
  }, []);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [smoothedAccuracy, setSmoothedAccuracy] = useState<number | null>(null);
  const smoothedAccuracyRef = useRef<number | null>(null);

  // Cached previous location scoped strictly to the signed-in user (never shared across accounts, skipped for timer-only activities)
  const initialCachedLocation = useMemo(() => {
    if (isActivityTimerOnly(activityType)) return null;
    const uid = auth.currentUser?.uid;
    if (!uid) return null;
    try {
      const saved = localStorage.getItem(`rt_last_location:${uid}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (isValidCoordinate(parsed?.lat, parsed?.lng)) {
          return { lat: parsed.lat, lng: parsed.lng };
        }
      }
    } catch {}
    return null;
  }, [activityType]);

  const [liveLocation, setLiveLocation] = useState<{ lat: number; lng: number } | null>(() => initialCachedLocation);
  const liveLocationRef = useRef<{ lat: number; lng: number } | null>(initialCachedLocation);
  const [heading, setHeading] = useState<number | null>(null);
  const headingRef = useRef<number | null>(null);
  headingRef.current = heading;

  // Native MapLibre GL JS device-orientation bearing refs & state
  const mapContainerElRef = useRef<HTMLDivElement | null>(null);
  const mapLibreRef = useRef<maplibregl.Map | null>(null);
  const [isMapStyleReady, setIsMapStyleReady] = useState<boolean>(false);
  const [mapTheme, setMapTheme] = useState<MapThemeId>(() => getSavedMapTheme(isDarkMode ? 'dark' : 'osm'));
  const mapThemeRef = useRef<MapThemeId>(mapTheme);
  mapThemeRef.current = mapTheme;
  const [isMapThemeMenuOpen, setIsMapThemeMenuOpen] = useState<boolean>(false);
  const targetMapRotationRef = useRef<number>(0);
  const currentMapRotationRef = useRef<number>(0);
  const isHeadingFollowActiveRef = useRef<boolean>(true);
  const [mapRotationToast, setMapRotationToast] = useState<{ message: string; type: 'active' | 'reset' } | null>(null);
  const lastDeviceOrientationTimeRef = useRef<number>(0);
  const compassFilterRef = useRef<CompassHeadingFilter>(new CompassHeadingFilter(0.6, 0.10, 0.45));

  // Collapsible Duo Separation Card state (defaults to minimized so map stays open across all phones)
  const [isDuoCardMinimized, setIsDuoCardMinimized] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('rt_duo_card_minimized');
      return saved !== null ? saved === 'true' : true;
    } catch {
      return true;
    }
  });

  // Real-time device orientation & magnetometer compass listener with 60-120fps direct map rotation (GPS activities only)
  useEffect(() => {
    if (isTimerOnlyActivity) return;
    let lastUiHeadingUpdateTime = 0;
    let hasAbsoluteListener = false;

    const processOrientation = (e: DeviceOrientationEvent) => {
      const detected = extractCompassHeading(e);
      if (detected === null || isNaN(detected)) return;

      lastDeviceOrientationTimeRef.current = performance.now();

      // Adaptive low-pass & deadband filtering to eliminate trembling while maintaining zero-latency turns
      const smoothed = compassFilterRef.current.update(detected);
      const rounded = Math.round(smoothed);

      headingRef.current = rounded;

      // Native MapLibre bearing points device heading straight UP
      if (isHeadingFollowActiveRef.current) {
        targetMapRotationRef.current = rounded;
      }

      // Throttle React state update for UI indicators (every 80ms)
      const now = performance.now();
      if (now - lastUiHeadingUpdateTime > 80) {
        lastUiHeadingUpdateTime = now;
        setHeading(rounded);
      }
    };

    const handleAbsoluteOrientation = (e: DeviceOrientationEvent) => {
      hasAbsoluteListener = true;
      processOrientation(e);
    };

    const handleStandardOrientation = (e: DeviceOrientationEvent) => {
      // On Android Chrome, if deviceorientationabsolute is already firing, skip relative deviceorientation
      if (hasAbsoluteListener && (e as any).webkitCompassHeading === undefined) {
        return;
      }
      processOrientation(e);
    };

    if ('ondeviceorientationabsolute' in window) {
      window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation as any, true);
    }
    window.addEventListener('deviceorientation', handleStandardOrientation, true);

    return () => {
      if ('ondeviceorientationabsolute' in window) {
        window.removeEventListener('deviceorientationabsolute', handleAbsoluteOrientation as any, true);
      }
      window.removeEventListener('deviceorientation', handleStandardOrientation, true);
    };
  }, [isTimerOnlyActivity]);
  const [gpsState, setGpsState] = useState<'acquiring' | 'locked' | 'denied' | 'unavailable' | 'timeout'>('acquiring');
  const [gpsErrorMessage, setGpsErrorMessage] = useState<string | null>(null);

  // Hardware raw GPS coordinates (Current location ALWAYS tracks genuine device GPS — never overwritten by pinning)
  const rawGpsCoordsRef = useRef<{ lat: number; lng: number } | null>(null);
  const [isCalibrationTipDismissed, setIsCalibrationTipDismissed] = useState<boolean>(false);

  // Clear any legacy calibration offset stored by older versions so current location always reflects true hardware GPS
  useEffect(() => {
    try {
      localStorage.removeItem('rt_calibration_offset');
    } catch {}
  }, []);

  // Location access enforcement state
  const [showLocationRequiredModal, setShowLocationRequiredModal] = useState(false);
  const [locationPermissionStatus, setLocationPermissionStatus] = useState<'prompt' | 'granted' | 'denied' | 'unknown'>(() => {
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('rt_location_enabled') === 'true') {
        return 'granted';
      }
    } catch {}
    return 'unknown';
  });

  // Core metrics derived automatically from geolocation
  const [isCardCollapsed, setIsCardCollapsed] = useState(false);

  useEffect(() => {
    if (mapLibreRef.current) {
      setTimeout(() => {
        mapLibreRef.current?.resize();
      }, 250);
    }
  }, [isCardCollapsed]);

  // Core metrics derived automatically from geolocation
  const [distance, setDistance] = useState(0); // in km
  const [currentPace, setCurrentPace] = useState<number>(0); // min/km
  const [avgPace, setAvgPace] = useState<number>(0); // min/km
  const [movingTime, setMovingTime] = useState(0); // in seconds
  const [route, setRoute] = useState<LatLngPoint[]>([]);

  // Real-time Steps and Cadence Calculator (Solo & Duo runs)
  const [stepCount, setStepCount] = useState<number>(0);
  const [cadence, setCadence] = useState<number>(0); // SPM (steps per minute)
  const [partnerStepCount, setPartnerStepCount] = useState<number>(0);
  const [partnerCadence, setPartnerCadence] = useState<number>(0);
  const stepCountRef = useRef<number>(0);
  stepCountRef.current = stepCount;
  const cadenceRef = useRef<number>(0);
  cadenceRef.current = cadence;
  const sensorStepsRef = useRef<number>(0);
  const lastStepTimestampRef = useRef<number>(0);
  const lastAccelMagnitudeRef = useRef<number>(9.8);

  // Interactive auto-center (MapLibre GL JS + OpenStreetMap)
  const [isAutoCenter, setIsAutoCenter] = useState(true);
  const isAutoCenterRef = useRef<boolean>(true);
  isAutoCenterRef.current = isAutoCenter;
  const runnerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const syncRunnerOverlayRef = useRef<((lng: number, lat: number) => void) | null>(null);
  const autoLoopBearingSeedRef = useRef<number>(30);

  // Automatically lock runner dead-center whenever a run starts or resumes so the map moves under them
  useEffect(() => {
    if (status === 'countdown' || status === 'tracking') {
      setIsAutoCenter(true);
    }
  }, [status]);

  // Location access verification: If location is already enabled (granted by browser, cached, or locked), do NOT ask "Enable GPS" again
  const isLocationDenied = !('geolocation' in navigator) || (gpsState === 'denied' && locationPermissionStatus !== 'granted') || locationPermissionStatus === 'denied';
  
  const isLocationAlreadyEnabled = !isLocationDenied && (
    locationPermissionStatus === 'granted' ||
    (typeof localStorage !== 'undefined' && localStorage.getItem('rt_location_enabled') === 'true') ||
    gpsState === 'locked' ||
    route.length > 0
  );

  const hasLocationAccess = isLocationAlreadyEnabled || (!isLocationDenied && gpsState !== 'denied');
  const hasLocationAccessRef = useRef(hasLocationAccess);
  hasLocationAccessRef.current = hasLocationAccess;
  const isLocationAlreadyEnabledRef = useRef(isLocationAlreadyEnabled);
  isLocationAlreadyEnabledRef.current = isLocationAlreadyEnabled;
  const isLocationDeniedRef = useRef(isLocationDenied);
  isLocationDeniedRef.current = isLocationDenied;

  // Setup options & Duo Partner state
  const [target] = useState(searchParams.get('target') || '');
  const initialPartnerId = initialPartnerParam;
  const [partnerId, setPartnerId] = useState(initialPartnerId);
  const [partners, setPartners] = useState<DuoPartner[]>([]);
  const [selectedPartner, setSelectedPartner] = useState<DuoPartner | null>(null);
  const [isPartnerPickerOpen, setIsPartnerPickerOpen] = useState(false);

  // Presence & Duo Request state
  const [partnerPresence, setPartnerPresence] = useState<Record<string, { isOnline: boolean; lastSeen: number }>>({});
  const [sentComeOnlineRequests, setSentComeOnlineRequests] = useState<Set<string>>(new Set());
  const [sentRunInvites, setSentRunInvites] = useState<Set<string>>(new Set());
  const [pickerFeedbackMsg, setPickerFeedbackMsg] = useState<string | null>(null);
  const [partnerUnavailableMsg, setPartnerUnavailableMsg] = useState<string | null>(null);
  const [, setPresenceRefreshTick] = useState<number>(0);

  // Location detection, reverse-geocoded place name, & OpenStreetMap Nominatim search + Shortest-Route Destination Pinning
  const [detectedLocationName, setDetectedLocationName] = useState<string>('');
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [locationSearchQuery, setLocationSearchQuery] = useState('');
  const [locationSearchResults, setLocationSearchResults] = useState<NearbyPlaceResult[]>([]);
  const [isSearchingOSM, setIsSearchingOSM] = useState(false);
  const [isTapToPinDestinationActive, setIsTapToPinDestinationActive] = useState(false);
  const [calibrationSuccessMessage, setCalibrationSuccessMessage] = useState<string | null>(null);

  // Shortest-route Pinned Destination state (Shared across Solo & Duo Run)
  const [pinnedDestination, setPinnedDestination] = useState<PinnedDestination | null>(null);
  const pinnedDestinationRef = useRef<PinnedDestination | null>(null);
  pinnedDestinationRef.current = pinnedDestination;
  const [isPinnedPopupVisible, setIsPinnedPopupVisible] = useState(false);
  const [destinationRoute, setDestinationRoute] = useState<ShortestRouteResult | null>(null);
  const [isRoutingDestination, setIsRoutingDestination] = useState(false);
  const [hasArrivedAtDestination, setHasArrivedAtDestination] = useState(false);
  const lastRoutedOriginRef = useRef<LatLngPoint | null>(null);
  const lastRoutedAtRef = useRef<number>(0);
  const lastSyncedPinTimestampRef = useRef<number>(0);
  const routeAbortRef = useRef<AbortController | null>(null);

  // Always default to Rotate Map with Phone / User Location ON so the user never has to press the arrow button
  const [isHeadingFollowActive, setIsHeadingFollowActive] = useState<boolean>(true);
  isHeadingFollowActiveRef.current = isHeadingFollowActive;

  // Toggle Strava-Style Real-time Map Rotation with Phone (MapLibre native bearing)
  const handleToggleHeadingFollow = useCallback(async (enable?: boolean) => {
    const next = enable !== undefined ? enable : !isHeadingFollowActiveRef.current;

    if (next) {
      await requestDeviceOrientationPermission();
      if (headingRef.current !== null) {
        compassFilterRef.current.reset(headingRef.current);
        targetMapRotationRef.current = headingRef.current;
      } else {
        compassFilterRef.current.reset();
      }
      setIsAutoCenter(true);
      setMapRotationToast({
        message: '🧭 Rotate with Phone ON • Turn phone to rotate map',
        type: 'active'
      });
    } else {
      targetMapRotationRef.current = 0;
      compassFilterRef.current.reset();
      setMapRotationToast({
        message: '🧭 North-Up Mode • Map locked to North',
        type: 'reset'
      });
    }
    setIsHeadingFollowActive(next);
    isHeadingFollowActiveRef.current = next;

    setTimeout(() => {
      if (mapLibreRef.current) {
        mapLibreRef.current.resize();
        const target = liveLocationRef.current || (route.length > 0 ? route[route.length - 1] : null);
        if (target) {
          mapLibreRef.current.jumpTo({ center: [target.lng, target.lat] });
        }
      }
    }, 80);
  }, [route]);

  const handleResetNorth = useCallback(() => {
    // Keep rotate mode active! Smoothly align with heading and re-center on runner location
    if (headingRef.current !== null) {
      compassFilterRef.current.reset(headingRef.current);
      targetMapRotationRef.current = headingRef.current;
    } else {
      compassFilterRef.current.reset();
      targetMapRotationRef.current = 0;
    }
    setIsAutoCenter(true);
    setMapRotationToast({
      message: '🧭 Re-centered & Aligned with Heading',
      type: 'active'
    });
    const target = liveLocationRef.current || (route.length > 0 ? route[route.length - 1] : null);
    if (mapLibreRef.current && target) {
      mapLibreRef.current.easeTo({ center: [target.lng, target.lat], duration: 350 });
    }
  }, [route]);

  // Direct Location Direction Calibration & Cardinal Direction Fetching (EKF-refined)
  const handleCalibrateLocationDirection = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setMapRotationToast({
        message: '⚠️ Geolocation is not supported by your browser',
        type: 'reset'
      });
      return;
    }

    setMapRotationToast({
      message: '🛰️ Acquiring EKF high-accuracy location & direction...',
      type: 'active'
    });

    try {
      await requestDeviceOrientationPermission();

      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0
        });
      });

      const { latitude: rawLat, longitude: rawLng, heading: gpsHeading, speed, accuracy: rawAcc } = pos.coords;
      const validAcc = typeof rawAcc === 'number' && !isNaN(rawAcc) && rawAcc > 0 ? rawAcc : 8;
      const validSpeed = typeof speed === 'number' && !isNaN(speed) && speed >= 0 ? speed : null;
      const validGpsHeading = typeof gpsHeading === 'number' && !isNaN(gpsHeading) && gpsHeading >= 0 ? gpsHeading : null;

      const filtered = gpsKalmanRef.current.process(
        rawLat,
        rawLng,
        validAcc,
        Date.now(),
        validSpeed,
        validGpsHeading
      );
      const latitude = filtered.lat;
      const longitude = filtered.lng;

      setLiveLocation({ lat: latitude, lng: longitude });
      liveLocationRef.current = { lat: latitude, lng: longitude };
      setAccuracy(validAcc);
      setSmoothedAccuracy(Math.round(filtered.estimatedAccuracyMeters));

      let determinedHeading: number | null = null;
      let sourceDescription = '';

      if (validGpsHeading !== null) {
        determinedHeading = Math.round(((validGpsHeading % 360) + 360) % 360);
        sourceDescription = 'GPS Course';
      } else if (filtered.headingDeg !== null) {
        determinedHeading = Math.round(filtered.headingDeg);
        sourceDescription = 'EKF Course';
      } else if (route.length > 1) {
        const lastPt = route[route.length - 1];
        const prevPt = route[route.length - 2];
        const dist = Math.hypot(lastPt.lat - prevPt.lat, lastPt.lng - prevPt.lng);
        if (dist > 0.00002) {
          determinedHeading = Math.round(calculateBearing(prevPt.lat, prevPt.lng, lastPt.lat, lastPt.lng));
          sourceDescription = 'GPS Trajectory';
        }
      }

      if (determinedHeading === null && headingRef.current !== null && headingRef.current !== 0) {
        determinedHeading = headingRef.current;
        sourceDescription = 'Sensor';
      } else if (determinedHeading === null) {
        determinedHeading = 0; // True North
        sourceDescription = 'Calibrated North (0°)';
      }

      setHeading(determinedHeading);
      headingRef.current = determinedHeading;
      compassFilterRef.current.reset(determinedHeading);

      if (isHeadingFollowActiveRef.current) {
        targetMapRotationRef.current = determinedHeading;
      }

      const details = getHeadingDetails(determinedHeading);

      setMapRotationToast({
        message: `📍 ${latitude.toFixed(5)}°, ${longitude.toFixed(5)}° (±${Math.round(filtered.estimatedAccuracyMeters)}m) • ${details.cardinalFull} (${determinedHeading}°) [${sourceDescription}]`,
        type: 'active'
      });

      if (mapLibreRef.current) {
        mapLibreRef.current.easeTo({ center: [longitude, latitude], duration: 400 });
      }
    } catch (err: any) {
      console.warn('Failed to fetch location for heading:', err);
      setMapRotationToast({
        message: '⚠️ Could not acquire GPS location. Check device location permissions.',
        type: 'reset'
      });
    }
  }, [route]);

  // Fast Cardinal & Angle Verification
  const handleManualHeadingSet = useCallback((manualDeg: number) => {
    const normalized = Math.round(((manualDeg % 360) + 360) % 360);
    setHeading(normalized);
    headingRef.current = normalized;
    compassFilterRef.current.reset(normalized);
    if (isHeadingFollowActiveRef.current) {
      targetMapRotationRef.current = normalized;
    }
    const details = getHeadingDetails(normalized);
    setMapRotationToast({
      message: `🧭 Heading verified: ${details.cardinalFull} (${normalized}°)`,
      type: 'active'
    });
  }, []);

  // Auto-dismiss map rotation toast
  useEffect(() => {
    if (!mapRotationToast) return;
    const t = setTimeout(() => setMapRotationToast(null), 3000);
    return () => clearTimeout(t);
  }, [mapRotationToast]);

  // Refs bridging live GPS & tap-to-pin handler into imperative MapLibre GL lifecycle
  const isTapToPinRef = useRef<boolean>(false);
  const onMapPinClickRef = useRef<((lat: number, lng: number) => void) | null>(null);
  const smoothGlidePosRef = useRef<LatLngPoint | null>(liveLocationRef.current);
  const hasCenteredMapOnceRef = useRef<boolean>(false);
  const isMapDraggingRef = useRef<boolean>(false);
  const isMapZoomingRef = useRef<boolean>(false);

  // Initialize MapLibre GL JS + OpenStreetMap instance for outdoor GPS sports
  useEffect(() => {
    if (isTimerOnlyActivity) {
      mapLibreRef.current?.remove();
      mapLibreRef.current = null;
      setIsMapStyleReady(false);
      return;
    }

    const containerEl = mapContainerElRef.current;
    if (!containerEl || mapLibreRef.current) return;

    const initPos =
      liveLocationRef.current ||
      (routeRef.current.length > 0 ? routeRef.current[routeRef.current.length - 1] : null) ||
      initialCachedLocation ||
      { lat: 13.0827, lng: 80.2707 };

    smoothGlidePosRef.current = initPos;
    hasCenteredMapOnceRef.current = Boolean(liveLocationRef.current || routeRef.current.length > 0);

    const map = new maplibregl.Map({
      container: containerEl,
      style: createMapThemeStyle(mapThemeRef.current),
      center: [initPos.lng, initPos.lat],
      zoom: 17,
      maxZoom: 22,
      attributionControl: { compact: true },
      pitchWithRotate: false,
      dragRotate: true,
      touchZoomRotate: true,
    });

    mapLibreRef.current = map;

    const handleLoad = () => {
      setIsMapStyleReady(true);
      map.resize();
    };
    const handleStyleLoad = () => {
      setIsMapStyleReady(true);
    };
    const handleDragStart = () => {
      isMapDraggingRef.current = true;
      setIsAutoCenter(false);
    };
    const handleDragEnd = () => {
      isMapDraggingRef.current = false;
    };
    const handleZoomStart = () => {
      isMapZoomingRef.current = true;
    };
    const handleZoomEnd = () => {
      isMapZoomingRef.current = false;
      if (isAutoCenterRef.current && smoothGlidePosRef.current) {
        map.jumpTo({ center: [smoothGlidePosRef.current.lng, smoothGlidePosRef.current.lat] });
      }
    };
    const handleClick = (e: maplibregl.MapMouseEvent) => {
      setIsMapThemeMenuOpen(false);
      if (isTapToPinRef.current && onMapPinClickRef.current) {
        onMapPinClickRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    };

    map.on('load', handleLoad);
    map.on('style.load', handleStyleLoad);
    map.on('dragstart', handleDragStart);
    map.on('dragend', handleDragEnd);
    map.on('zoomstart', handleZoomStart);
    map.on('zoomend', handleZoomEnd);
    map.on('click', handleClick);

    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => map.resize())
      : null;
    ro?.observe(containerEl);

    return () => {
      ro?.disconnect();
      map.off('load', handleLoad);
      map.off('style.load', handleStyleLoad);
      map.off('dragstart', handleDragStart);
      map.off('dragend', handleDragEnd);
      map.off('zoomstart', handleZoomStart);
      map.off('zoomend', handleZoomEnd);
      map.off('click', handleClick);
      map.remove();
      if (mapLibreRef.current === map) {
        mapLibreRef.current = null;
      }
      setIsMapStyleReady(false);
    };
  }, [isTimerOnlyActivity]);

  // Switch MapLibre base style live across Satellite, Street (OSM), Night Dark, and Terrain
  const prevMapThemeRef = useRef<MapThemeId>(mapTheme);
  useEffect(() => {
    if (prevMapThemeRef.current === mapTheme) return;
    prevMapThemeRef.current = mapTheme;
    const map = mapLibreRef.current;
    if (!map) return;
    setIsMapStyleReady(false);
    map.setStyle(createMapThemeStyle(mapTheme));
  }, [mapTheme]);

  const handleSelectMapTheme = useCallback((nextTheme: MapThemeId) => {
    setMapTheme(nextTheme);
    saveMapTheme(nextTheme);
    setIsMapThemeMenuOpen(false);
  }, []);

  // Snap map immediately on initial GPS lock or large coordinate jumps (> 250m)
  useEffect(() => {
    const target = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    const map = mapLibreRef.current;
    if (!target || !Number.isFinite(target.lat) || !Number.isFinite(target.lng)) return;

    if (!hasCenteredMapOnceRef.current) {
      hasCenteredMapOnceRef.current = true;
      smoothGlidePosRef.current = { lat: target.lat, lng: target.lng };
      if (map) {
        map.jumpTo({ center: [target.lng, target.lat], zoom: 17 });
      }
      return;
    }

    if (smoothGlidePosRef.current) {
      const jumpMeters =
        getDistanceFromLatLonInKm(
          smoothGlidePosRef.current.lat,
          smoothGlidePosRef.current.lng,
          target.lat,
          target.lng
        ) * 1000;
      if (jumpMeters > 250) {
        smoothGlidePosRef.current = { lat: target.lat, lng: target.lng };
        if (map && isAutoCenterRef.current) {
          map.jumpTo({ center: [target.lng, target.lat] });
        }
      }
    } else {
      smoothGlidePosRef.current = { lat: target.lat, lng: target.lng };
    }
  }, [liveLocation?.lat, liveLocation?.lng, route]);

  // Unified 60-120Hz frame loop: smooth runner glide, MapLibre camera lock, and critically damped bearing rotation
  useEffect(() => {
    if (isTimerOnlyActivity) return;
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const map = mapLibreRef.current;
      const target = liveLocationRef.current || (routeRef.current.length > 0 ? routeRef.current[routeRef.current.length - 1] : null);

      if (target && Number.isFinite(target.lat) && Number.isFinite(target.lng)) {
        const cur = smoothGlidePosRef.current || { lat: target.lat, lng: target.lng };
        const alpha = 1 - Math.exp(-10.5 * dt);
        const dLat = target.lat - cur.lat;
        const dLng = target.lng - cur.lng;
        const nextLat = Math.abs(dLat) < 1e-8 ? target.lat : cur.lat + dLat * alpha;
        const nextLng = Math.abs(dLng) < 1e-8 ? target.lng : cur.lng + dLng * alpha;

        smoothGlidePosRef.current = { lat: nextLat, lng: nextLng };

        if (runnerMarkerRef.current) {
          runnerMarkerRef.current.setLngLat([nextLng, nextLat]);
        }
        if (syncRunnerOverlayRef.current) {
          syncRunnerOverlayRef.current(nextLng, nextLat);
        }

        if (map && isAutoCenterRef.current && !isMapDraggingRef.current && !isMapZoomingRef.current) {
          const mapCenter = map.getCenter();
          if (Math.abs(mapCenter.lat - nextLat) > 5e-7 || Math.abs(mapCenter.lng - nextLng) > 5e-7) {
            map.setCenter([nextLng, nextLat]);
          }
        }
      }

      if (map && !isMapDraggingRef.current) {
        const followActive = isHeadingFollowActiveRef.current;
        const targetBearing = followActive ? targetMapRotationRef.current : 0;
        const currentBearing = currentMapRotationRef.current;
        const delta = getShortestAngleDelta(currentBearing, targetBearing);

        if (followActive && Math.abs(delta) > 0.05) {
          currentMapRotationRef.current = dampAngle(currentBearing, targetBearing, 12, dt);
          map.setBearing(currentMapRotationRef.current);
        } else if (!followActive && Math.abs(delta) > 0.05) {
          currentMapRotationRef.current = dampAngle(currentBearing, 0, 12, dt);
          map.setBearing(currentMapRotationRef.current);
        } else if (!followActive && currentBearing !== 0) {
          currentMapRotationRef.current = 0;
          map.setBearing(0);
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isTimerOnlyActivity]);

  // Request device orientation permission on mount & first user gesture (iOS Safari)
  useEffect(() => {
    requestDeviceOrientationPermission();

    const needsGesturePermission =
      typeof window !== 'undefined' &&
      typeof (window as any).DeviceOrientationEvent !== 'undefined' &&
      typeof (window as any).DeviceOrientationEvent.requestPermission === 'function';

    if (!needsGesturePermission) return;

    const unlockOrientationOnFirstGesture = () => {
      requestDeviceOrientationPermission().then((granted) => {
        if (granted && headingRef.current !== null && isHeadingFollowActiveRef.current) {
          targetMapRotationRef.current = headingRef.current;
        }
      });
    };

    window.addEventListener('pointerdown', unlockOrientationOnFirstGesture, { once: true, passive: true });
    window.addEventListener('touchstart', unlockOrientationOnFirstGesture, { once: true, passive: true });

    return () => {
      window.removeEventListener('pointerdown', unlockOrientationOnFirstGesture);
      window.removeEventListener('touchstart', unlockOrientationOnFirstGesture);
    };
  }, []);

  // Resize & re-center when toggling heading follow mode
  useEffect(() => {
    const map = mapLibreRef.current;
    if (!map) return;
    map.resize();
    const t1 = setTimeout(() => {
      map.resize();
      const currentLoc = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
      if (currentLoc) {
        map.easeTo({ center: [currentLoc.lng, currentLoc.lat], duration: 250 });
      }
    }, 100);
    return () => {
      clearTimeout(t1);
    };
  }, [isHeadingFollowActive]);

  // Reverse geocode lat/lng to readable location using OpenStreetMap Nominatim
  const reverseGeocode = useCallback(async (lat: number, lng: number) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`, {
        headers: { 'Accept': 'application/json' }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.address) {
        const addr = data.address;
        const place = addr.neighbourhood || addr.suburb || addr.road || addr.village || addr.town || addr.city_district || addr.city;
        const region = addr.city || addr.state || addr.country;
        const label = place && region && place !== region ? `${place}, ${region}` : (place || region || data.display_name?.split(',')[0]);
        if (label) {
          setDetectedLocationName(label);
        }
      }
    } catch {
      // Ignore reverse geocode network issues
    }
  }, []);

  // Search OpenStreetMap Nominatim biased near the runner's current location
  const handleSearchNominatim = async (query: string) => {
    if (!query.trim()) return;
    setIsSearchingOSM(true);
    try {
      const origin = liveLocationRef.current || (route.length > 0 ? route[route.length - 1] : null) || rawGpsCoordsRef.current;
      const results = await searchNearbyPlaces(query, origin);
      setLocationSearchResults(results);
    } catch (err) {
      console.warn('Nominatim search error:', err);
    } finally {
      setIsSearchingOSM(false);
    }
  };

  // Frame the runner's current location, full shortest direction line, and pinned destination on the map
  const fitPinnedDestinationRoute = useCallback(
    (origin: LatLngPoint | null, dest: PinnedDestination, routeCoords?: LatLngPoint[]) => {
      if (!mapLibreRef.current) return;
      const points: LatLngPoint[] = [{ lat: dest.lat, lng: dest.lng }];
      if (origin) points.push(origin);
      if (routeCoords && routeCoords.length > 0) {
        routeCoords.forEach((pt) => points.push({ lat: pt.lat, lng: pt.lng }));
      }
      fitMapLibreToCoords(mapLibreRef.current, points, {
        padding: { top: 150, bottom: 240, left: 48, right: 64 },
        maxZoom: 17,
      });
      setIsAutoCenter(false);
    },
    []
  );

  // Calculate shortest walking/running direction line from origin -> pinned destination
  const computeShortestRouteToPin = useCallback(
    async (
      origin: LatLngPoint | null,
      dest: PinnedDestination,
      options?: { fitMap?: boolean }
    ): Promise<ShortestRouteResult | null> => {
      if (!origin) {
        if (options?.fitMap) {
          fitPinnedDestinationRoute(null, dest);
        }
        return null;
      }

      if (routeAbortRef.current) {
        routeAbortRef.current.abort();
      }
      const controller = new AbortController();
      routeAbortRef.current = controller;

      setIsRoutingDestination(true);
      try {
        const result = await fetchShortestWalkingRoute(origin, dest, controller.signal);
        if (controller.signal.aborted) return null;
        setDestinationRoute(result);
        lastRoutedOriginRef.current = origin;
        lastRoutedAtRef.current = Date.now();
        if (options?.fitMap) {
          fitPinnedDestinationRoute(origin, dest, result.coordinates);
        }
        return result;
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('Shortest route calculation error:', err);
        }
        return null;
      } finally {
        if (!controller.signal.aborted) {
          setIsRoutingDestination(false);
        }
      }
    },
    [fitPinnedDestinationRoute]
  );

  // Fetch the runner's genuine live hardware GPS location (used as origin when pinning a destination)
  const fetchFreshCurrentGps = useCallback(async (): Promise<LatLngPoint | null> => {
    const now = Date.now();
    // If we have a recent hardware GPS fix from within the last 15 seconds, use it right away
    if (rawGpsCoordsRef.current && now - lastGpsFixTimestampRef.current < 15000) {
      const fresh = rawGpsCoordsRef.current;
      liveLocationRef.current = fresh;
      setLiveLocation(fresh);
      if (!isTrackingRef.current) {
        setRoute([fresh]);
      }
      return fresh;
    }

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const gpsPoint = await new Promise<LatLngPoint | null>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
            rawGpsCoordsRef.current = pt;
            lastGpsFixTimestampRef.current = pos.timestamp || Date.now();
            stationaryAnchorRef.current = pt;
            liveLocationRef.current = pt;
            setLiveLocation(pt);
            setGpsState('locked');
            setGpsErrorMessage(null);
            if (typeof pos.coords.accuracy === 'number' && !isNaN(pos.coords.accuracy)) {
              setAccuracy(pos.coords.accuracy);
              setSmoothedAccuracy(pos.coords.accuracy);
            }
            if (!isTrackingRef.current) {
              setRoute([pt]);
              lastPointRef.current = { lat: pt.lat, lng: pt.lng, time: Date.now(), speed: pos.coords.speed };
            }
            try {
              const uid = auth.currentUser?.uid;
              if (uid) localStorage.setItem(`rt_last_location:${uid}`, JSON.stringify(pt));
            } catch {}
            resolve(pt);
          },
          () => {
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 6000, maximumAge: 10000 }
        );
      });

      if (gpsPoint) return gpsPoint;
    }

    return (
      rawGpsCoordsRef.current ||
      liveLocationRef.current ||
      (route.length > 0 ? route[route.length - 1] : null)
    );
  }, [route]);

  // Pin a destination (Solo OR Duo) -> keeps current location on real GPS, calculates shortest direction line to pinned destination & syncs with Duo partner
  const pinDestinationLocation = useCallback(
    async (
      lat: number,
      lng: number,
      placeName: string,
      options?: { syncToDuo?: boolean; closeModal?: boolean }
    ) => {
      const shouldSyncDuo = options?.syncToDuo !== false;
      const shouldCloseModal = options?.closeModal !== false;
      const myUid = auth.currentUser?.uid || '';
      const myName = auth.currentUser?.displayName || 'Runner';
      const now = Date.now();

      const dest: PinnedDestination = {
        lat,
        lng,
        name: placeName.trim() || `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
        pinnedByUid: myUid || undefined,
        pinnedByName: myName,
        pinnedAt: now,
      };

      // Pause auto-centering on runner immediately so the map frames BOTH current GPS & pinned destination
      setIsAutoCenter(false);
      lastSyncedPinTimestampRef.current = now;
      setPinnedDestination(dest);
      pinnedDestinationRef.current = dest;
      setIsPinnedPopupVisible(true);
      setDestinationRoute(null);
      setHasArrivedAtDestination(false);
      setIsTapToPinDestinationActive(false);
      if (shouldCloseModal) {
        setIsSearchingLocation(false);
      }

      // Sync pinned destination immediately to Firestore in Duo mode so either runner's pin shows for BOTH runners
      if (shouldSyncDuo && mode === 'duo' && selectedPartner && auth.currentUser && !isTimerOnlyActivityRef.current) {
        const partnerUid = selectedPartner.id;
        const duoRunId = getCanonicalDuoSessionId(auth.currentUser.uid, partnerUid);
        const participants = getSortedParticipants(auth.currentUser.uid, partnerUid);
        const syncPayload = {
          participants,
          pinnedDestination: dest,
          pinnedClearedAt: null,
          lastUpdated: now,
          updatedAt: serverTimestamp(),
        };
        Promise.all([
          setDoc(doc(db, 'runs', duoRunId), syncPayload, { merge: true }).catch((err) => {
            console.warn('Duo run pin sync error:', err);
          }),
          setDoc(doc(db, 'duoSessions', duoRunId), syncPayload, { merge: true }).catch((err) => {
            console.warn('Duo session pin sync error:', err);
          }),
        ]);
      }

      // Fetch genuine current GPS location (NEVER overwrite current location with destination coordinates)
      const origin = await fetchFreshCurrentGps();

      // Immediately frame both current GPS and pinned destination while the road/footpath shortest route computes
      fitPinnedDestinationRoute(origin, dest);

      const calculated = await computeShortestRouteToPin(origin, dest, { fitMap: true });
      const distText = calculated
        ? formatRouteDistance(calculated.distanceMeters)
        : origin
        ? formatRouteDistance(haversineDistanceMeters(origin, dest))
        : '';

      const duoSuffix = mode === 'duo' && selectedPartner ? ` • Synced with ${selectedPartner.name.split(' ')[0]}` : '';
      setCalibrationSuccessMessage(
        distText
          ? `Destination: ${dest.name} • Shortest route ${distText}${duoSuffix}`
          : `Destination pinned: ${dest.name}${duoSuffix}`
      );
      setTimeout(() => setCalibrationSuccessMessage(null), 4000);
    },
    [mode, selectedPartner, fetchFreshCurrentGps, fitPinnedDestinationRoute, computeShortestRouteToPin]
  );

  // Clear active destination pin (syncs clearance in Duo mode)
  const clearPinnedDestination = useCallback(
    (syncToDuo = true) => {
      if (routeAbortRef.current) {
        routeAbortRef.current.abort();
      }
      const clearedAt = Date.now();
      lastSyncedPinTimestampRef.current = clearedAt;
      setPinnedDestination(null);
      pinnedDestinationRef.current = null;
      setIsPinnedPopupVisible(false);
      setDestinationRoute(null);
      setHasArrivedAtDestination(false);
      setIsRoutingDestination(false);
      lastRoutedOriginRef.current = null;

      if (syncToDuo && mode === 'duo' && selectedPartner && auth.currentUser) {
        const partnerUid = selectedPartner.id;
        const duoRunId = getCanonicalDuoSessionId(auth.currentUser.uid, partnerUid);
        const participants = getSortedParticipants(auth.currentUser.uid, partnerUid);
        const clearPayload = {
          participants,
          pinnedDestination: null,
          pinnedClearedAt: clearedAt,
          lastUpdated: clearedAt,
          updatedAt: serverTimestamp(),
        };
        Promise.all([
          setDoc(doc(db, 'runs', duoRunId), clearPayload, { merge: true }).catch(() => {}),
          setDoc(doc(db, 'duoSessions', duoRunId), clearPayload, { merge: true }).catch(() => {}),
        ]);
      }
    },
    [mode, selectedPartner]
  );

  // Strava-style 1-tap Auto-Mapped Running Loop around the runner's live GPS
  const handleGenerateAutoLoop = useCallback(
    async (targetKm: number) => {
      const origin = await fetchFreshCurrentGps();
      if (!origin) {
        setCalibrationSuccessMessage('Acquiring GPS fix — try again in a moment.');
        setTimeout(() => setCalibrationSuccessMessage(null), 3500);
        return;
      }

      if (routeAbortRef.current) {
        routeAbortRef.current.abort();
      }
      const controller = new AbortController();
      routeAbortRef.current = controller;

      const bearing = (autoLoopBearingSeedRef.current + 65) % 360;
      autoLoopBearingSeedRef.current = bearing;

      const now = Date.now();
      const loopDest: PinnedDestination = {
        lat: origin.lat,
        lng: origin.lng,
        name: `${targetKm} km Auto Loop`,
        pinnedByUid: auth.currentUser?.uid || undefined,
        pinnedByName: auth.currentUser?.displayName || 'Runner',
        pinnedAt: now,
        isAutoLoop: true,
        targetKm,
      };

      setIsSearchingLocation(false);
      setPinnedDestination(loopDest);
      pinnedDestinationRef.current = loopDest;
      setIsPinnedPopupVisible(true);
      setHasArrivedAtDestination(false);
      setIsRoutingDestination(true);

      try {
        const result = await fetchAutoRunningLoop(origin, targetKm, bearing, controller.signal);
        if (controller.signal.aborted) return;
        setDestinationRoute(result);
        lastRoutedOriginRef.current = origin;
        lastRoutedAtRef.current = Date.now();

        if (status === 'ready') {
          fitPinnedDestinationRoute(origin, loopDest, result.coordinates);
        } else {
          setIsAutoCenter(true);
        }

        setCalibrationSuccessMessage(
          `Auto-mapped ${formatRouteDistance(result.distanceMeters)} loop • Neon blue directions ready`
        );
        setTimeout(() => setCalibrationSuccessMessage(null), 4000);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          console.warn('Auto loop route error:', err);
        }
      } finally {
        if (routeAbortRef.current === controller) {
          setIsRoutingDestination(false);
        }
      }
    },
    [fetchFreshCurrentGps, fitPinnedDestinationRoute, status]
  );

  // Keep shortest direction line & remaining distance dynamically updated as the runner's live GPS moves
  useEffect(() => {
    const dest = pinnedDestination;
    const origin = rawGpsCoordsRef.current || liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    if (!dest || !origin) return;

    // Auto-mapped circular loops stay intact as the runner follows the loop
    if (dest.isAutoLoop) return;

    const directMeters = haversineDistanceMeters(origin, dest);

    // Arrival celebration during an active run when within 30m of pinned destination
    if (status === 'tracking' && directMeters <= 30 && !hasArrivedAtDestination) {
      setHasArrivedAtDestination(true);
      setCheerFeedback(`🎯 You reached ${dest.name}!`);
      setTimeout(() => setCheerFeedback(null), 5000);
      triggerHaptic('success');
    }

    // If route hasn't been calculated yet (e.g. GPS just locked after pinning), compute immediately
    if (!lastRoutedOriginRef.current) {
      computeShortestRouteToPin(origin, dest, { fitMap: status === 'ready' });
      return;
    }

    // During active movement, auto-reroute smoothly if runner moved or drifted off the neon path
    const movedFromLastRoute = haversineDistanceMeters(lastRoutedOriginRef.current, origin);
    const offRouteMeters =
      destinationRoute && destinationRoute.coordinates.length >= 2
        ? sliceRemainingRoute(destinationRoute.coordinates, origin).offRouteMeters
        : movedFromLastRoute;
    const elapsedSinceLastRoute = Date.now() - lastRoutedAtRef.current;
    const shouldReroute =
      (offRouteMeters >= 30 || movedFromLastRoute >= 45) && elapsedSinceLastRoute >= 8000;
    if (shouldReroute) {
      computeShortestRouteToPin(origin, dest, { fitMap: false });
    }
  }, [liveLocation, route, pinnedDestination, destinationRoute, status, hasArrivedAtDestination, computeShortestRouteToPin]);

  // Reset synced pin tracker when switching Duo partner so the new duo session's shared pin loads cleanly
  useEffect(() => {
    lastSyncedPinTimestampRef.current = 0;
  }, [selectedPartner?.id, mode]);

  // Runner, Start, Duo Partner, and Planned Route map layers are rendered via MapLibre WebGL components
  const plannedDestinationBadge = useMemo(() => {
    return destinationRoute
      ? formatRouteDistance(destinationRoute.distanceMeters)
      : pinnedDestination && liveLocation
      ? formatRouteDistance(haversineDistanceMeters(liveLocation, pinnedDestination))
      : '';
  }, [pinnedDestination?.lat, pinnedDestination?.lng, destinationRoute?.distanceMeters, liveLocation?.lat, liveLocation?.lng]);

  const upcomingPlannedPoints = useMemo(() => {
    if (!pinnedDestination) return [];
    const activeOrigin = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    const fullPoints =
      destinationRoute && destinationRoute.coordinates.length >= 2
        ? destinationRoute.coordinates
        : activeOrigin
        ? [activeOrigin, pinnedDestination]
        : [];
    if (fullPoints.length < 2) return [];
    const sliced =
      status === 'tracking' && activeOrigin && !pinnedDestination.isAutoLoop
        ? sliceRemainingRoute(fullPoints, activeOrigin)
        : null;
    return sliced && sliced.remaining.length >= 2 ? sliced.remaining : fullPoints;
  }, [pinnedDestination, destinationRoute, liveLocation, route, status]);

  // Duo live synchronisation, connection resilience & mutual handshake state
  const [userReadyToStart, setUserReadyToStart] = useState(false);
  const [partnerReadyToStart, setPartnerReadyToStart] = useState(false);
  const prevPartnerReadyToStartRef = useRef(false);
  const [partnerExactLocation, setPartnerExactLocation] = useState<LatLngPoint | null>(null);
  const [partnerHeading, setPartnerHeading] = useState<number | null>(null);
  const [partnerRoute, setPartnerRoute] = useState<LatLngPoint[]>([]);
  const [partnerBuzz, setPartnerBuzz] = useState<{ from: string; icon?: string; text: string; time: number } | null>(null);

  const [isPartnerLive, setIsPartnerLive] = useState(false);
  const [isPartnerAppOnline, setIsPartnerAppOnline] = useState(false);
  const [partnerConnectionStatus, setPartnerConnectionStatus] = useState<PartnerConnectionStatus>('offline');
  const [isPartnerLocationStale, setIsPartnerLocationStale] = useState(true);
  const [partnerLastLocationMs, setPartnerLastLocationMs] = useState<number | null>(null);
  const [partnerLastUpdateLabel, setPartnerLastUpdateLabel] = useState<string>('No location yet');
  const [partnerOfflineNotice, setPartnerOfflineNotice] = useState<string | null>(null);
  const lastDuoLobbyPingSentRef = useRef<number>(0);
  const partnerLastPingRef = useRef<number>(0);
  const partnerLastLocationMsRef = useRef<number | null>(null);
  const partnerIsAppOpenRef = useRef<boolean>(true);
  const wasPartnerOnlineRef = useRef<boolean | null>(null);

  const [partnerDistance, setPartnerDistance] = useState(0);
  const [partnerPace, setPartnerPace] = useState(0);
  const partnerDistanceRef = useRef(0);
  partnerDistanceRef.current = partnerDistance;
  const partnerPaceRef = useRef(0);
  partnerPaceRef.current = partnerPace;
  const partnerDataStepsRef = useRef<number | null>(null);
  const partnerDataCadenceRef = useRef<number | null>(null);
  const [incomingCheer, setIncomingCheer] = useState<{ from: string; icon: string; text: string } | null>(null);
  const [cheerFeedback, setCheerFeedback] = useState<string | null>(null);

  // Identity-stable colors assigned deterministically from sorted participant UIDs
  const duoParticipants = useMemo(() => {
    if (mode !== 'duo' || !selectedPartner || !auth.currentUser) return [];
    return getSortedParticipants(auth.currentUser.uid, selectedPartner.id);
  }, [mode, selectedPartner?.id, auth.currentUser?.uid]);

  const myParticipantColor = useMemo(
    () => getDuoParticipantColor(auth.currentUser?.uid || 'self', duoParticipants),
    [auth.currentUser?.uid, duoParticipants]
  );

  const partnerParticipantColor = useMemo(
    () => (selectedPartner ? getDuoParticipantColor(selectedPartner.id, duoParticipants) : null),
    [selectedPartner?.id, duoParticipants]
  );

  // Ordered per-participant Duo sync, chunking & idempotency guards
  const duoRunInstanceIdRef = useRef<string>('');
  const sharedCountdownStartAtRef = useRef<number | null>(null);
  const duoLifecycleGuardRef = useRef<DuoSessionLifecycleGuard>(new DuoSessionLifecycleGuard());
  const myDuoSeqRef = useRef<number>(0);
  const myDuoRoutePointsRef = useRef<DuoRoutePoint[]>([]);
  const myLastFlushedRouteCountRef = useRef<number>(0);
  const partnerTelemetryRef = useRef<DuoParticipantTelemetry | null>(null);
  const partnerRouteChunksRef = useRef<Map<number, DuoRouteChunk>>(new Map());

  // Fast Duo Real-Time Sync Transmit Ref
  const transmitBeaconRef = useRef<((isAppOpen?: boolean) => Promise<void>) | null>(null);
  const lastDuoBeaconTimeRef = useRef<number>(0);

  // Internal refs for precise calculation across GPS updates
  const lastPointRef = useRef<GPSPoint | null>(null);
  const movingTimeRef = useRef(0);
  const totalDistanceRef = useRef(0);
  const lastMovementTimeRef = useRef(Date.now());
  const isTrackingRef = useRef(false);
  const isPausedRef = useRef(false);

  // Precision Stationary Anchor & Anti-Jitter Filter:
  // Anchors GPS position when standing still to prevent phantom distance & wandering marker
  const stationaryAnchorRef = useRef<{ lat: number; lng: number } | null>(null);
  const anchorAccuracyRef = useRef<number>(999);
  const lastRouteBearingRef = useRef<number | null>(null);
  const consecutiveMovementFixesRef = useRef<number>(0);
  const lastGpsFixTimestampRef = useRef<number>(0);

  // Precision wall-clock timer synchronization refs (prevents mobile timer throttling & drift)
  const activeSegmentStartTimeRef = useRef<number | null>(null);
  const accumulatedSecondsRef = useRef<number>(0);
  const isAutoPausedRef = useRef<boolean>(false);

  // Precision 4-state Extended GPS Kalman filter (ENU position + velocity + nonlinear Doppler/course + ZUPT), pace estimator & vehicle detector
  const gpsKalmanRef = useRef<ExtendedGpsKalmanFilter>(new ExtendedGpsKalmanFilter(2.2));
  const paceEstimatorRef = useRef<RollingPaceEstimator>(new RollingPaceEstimator());
  const vehicleDetectorRef = useRef<VehicleMovementDetector>(new VehicleMovementDetector());
  const lastVehicleViolationRef = useRef<HumanLimitCheckResult | null>(null);

  // Live hardware accelerometer biomechanics refs (cadence & vertical impact energy for vehicle fusion)
  const recentStepTimestampsRef = useRef<number[]>([]);
  const motionImpactBufferRef = useRef<Array<{ t: number; mag: number }>>([]);
  const gravityBaselineRef = useRef<number>(9.81);

  // Auto-restore active running session ONLY for the currently signed-in user
  useEffect(() => {
    const currentUid = auth.currentUser?.uid;
    if (!currentUid) return;
    const active = getActiveRunSession(currentUid);
    if (active && (active.status === 'tracking' || active.status === 'paused')) {
      const restoredDuration = calculateRestoredDuration(active);
      setStatus(active.status);
      setMode(active.mode);
      if (!eventId && isValidMapActivityId(active.activityType)) {
        setActivityType(active.activityType);
        activityTypeRef.current = active.activityType;
      }
      if (active.targetGoal) setTargetGoal(active.targetGoal);
      setDistance(active.distance || 0);
      totalDistanceRef.current = active.distance || 0;
      setMovingTime(restoredDuration);
      movingTimeRef.current = restoredDuration;
      accumulatedSecondsRef.current = active.accumulatedSeconds || (active.status === 'paused' ? restoredDuration : 0);
      activeSegmentStartTimeRef.current = active.status === 'tracking' ? (active.activeSegmentStartTime || Date.now()) : null;
      sessionMountTimeRef.current = active.startedAt || Date.now();
      setCurrentPace(active.currentPace || 0);
      currentPaceRef.current = active.currentPace || 0;
      paceEstimatorRef.current.seedFromPace(active.currentPace || 0);
      setAvgPace(active.avgPace || 0);
      avgPaceRef.current = active.avgPace || 0;
      setStepCount(active.stepCount || 0);
      stepCountRef.current = active.stepCount || 0;
      setCadence(active.cadence || 0);
      cadenceRef.current = active.cadence || 0;

      if (active.duoRunInstanceId) {
        duoRunInstanceIdRef.current = active.duoRunInstanceId;
        duoLifecycleGuardRef.current.claimCountdown(active.duoRunInstanceId);
        duoLifecycleGuardRef.current.claimActiveStart(active.duoRunInstanceId);
      }
      if (typeof active.duoSeq === 'number' && active.duoSeq > 0) {
        myDuoSeqRef.current = active.duoSeq;
      }
      if (typeof active.lastFlushedRouteCount === 'number' && active.lastFlushedRouteCount > 0) {
        myLastFlushedRouteCountRef.current = active.lastFlushedRouteCount;
      }

      const restoredIsTimer = isActivityTimerOnly(active.activityType || activityTypeRef.current);
      if (!restoredIsTimer && active.route && active.route.length > 0) {
        setRoute(active.route);
        routeRef.current = active.route;
        myDuoRoutePointsRef.current = active.route.map((p, i) => ({
          lat: p.lat,
          lng: p.lng,
          t: p.time || Date.now(),
          seq: i + 1,
        }));
        const lastPt = active.route[active.route.length - 1];
        setLiveLocation({ lat: lastPt.lat, lng: lastPt.lng });
        liveLocationRef.current = { lat: lastPt.lat, lng: lastPt.lng };
        const restoredTime = (lastPt.time && lastPt.time > 0) ? lastPt.time : (active.lastActiveTimestamp || (Date.now() - 5000));
        lastPointRef.current = { lat: lastPt.lat, lng: lastPt.lng, time: restoredTime, speed: lastPt.speed || 0 };
      }

      if (active.selectedPartner) {
        setSelectedPartner(active.selectedPartner as any);
        setPartnerId(active.selectedPartner.id);
        if (active.partnerDistance !== undefined) {
          setPartnerDistance(active.partnerDistance);
          partnerDistanceRef.current = active.partnerDistance;
        }
        if (active.partnerPace !== undefined) {
          setPartnerPace(active.partnerPace);
          partnerPaceRef.current = active.partnerPace;
        }
        if (!restoredIsTimer && active.partnerRoute) {
          setPartnerRoute(active.partnerRoute);
        }
        if (!restoredIsTimer && active.partnerExactLocation) {
          setPartnerExactLocation(active.partnerExactLocation);
        }
      }
    }
  }, []);

  // Duo session lifecycle, synchronization & callback refs
  const sessionMountTimeRef = useRef<number>(Date.now());
  const statusRef = useRef(status);
  statusRef.current = status;
  const routeRef = useRef(route);
  routeRef.current = route;
  const currentPaceRef = useRef(currentPace);
  currentPaceRef.current = currentPace;
  const avgPaceRef = useRef(avgPace);
  avgPaceRef.current = avgPace;
  const accuracyRef = useRef(accuracy);
  accuracyRef.current = accuracy;
  const userReadyToStartRef = useRef(userReadyToStart);
  userReadyToStartRef.current = userReadyToStart;
  const partnerReadyToStartRef = useRef(partnerReadyToStart);
  partnerReadyToStartRef.current = partnerReadyToStart;
  const handleFinishRef = useRef<((shouldEmitShared?: boolean) => Promise<void>) | null>(null);
  const handleResetRef = useRef<(() => void) | null>(null);

  // Helper to persist active running session scoped strictly to the signed-in userId
  const persistActiveRun = useCallback((overrideStatus?: 'tracking' | 'paused') => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const curStatus = overrideStatus || (statusRef.current === 'tracking' || statusRef.current === 'paused' ? statusRef.current : null);
    if (!curStatus) return;

    const timerMode = isActivityTimerOnly(activityTypeRef.current);

    saveActiveRunSession({
      userId: uid,
      status: curStatus,
      mode,
      activityType: activityTypeRef.current,
      distance: timerMode ? 0 : totalDistanceRef.current,
      duration: movingTimeRef.current,
      movingTime: movingTimeRef.current,
      currentPace: timerMode ? 0 : currentPaceRef.current,
      avgPace: timerMode ? 0 : avgPaceRef.current,
      stepCount: stepCountRef.current,
      cadence: cadenceRef.current,
      elevationGain: 0,
      route: timerMode
        ? []
        : routeRef.current.map(p => ({
            lat: p.lat,
            lng: p.lng,
            time: (p as any).time || Date.now(),
            speed: (p as any).speed,
            altitude: (p as any).altitude
          })),
      splits: [],
      startedAt: sessionMountTimeRef.current || Date.now(),
      activeSegmentStartTime: activeSegmentStartTimeRef.current,
      accumulatedSeconds: accumulatedSecondsRef.current,
      lastActiveTimestamp: Date.now(),
      selectedPartner: selectedPartner ? {
        id: selectedPartner.id,
        name: selectedPartner.name,
        photoUrl: selectedPartner.photoUrl,
        isGhost: selectedPartner.isGhost
      } : null,
      partnerDistance: timerMode ? 0 : partnerDistanceRef.current,
      partnerPace: timerMode ? 0 : partnerPaceRef.current,
      partnerRoute: timerMode ? [] : partnerRoute,
      partnerExactLocation: timerMode ? null : partnerExactLocation,
      duoSessionId: mode === 'duo' && selectedPartner ? getCanonicalDuoSessionId(uid, selectedPartner.id) : null,
      duoRunInstanceId: duoRunInstanceIdRef.current || null,
      duoSeq: myDuoSeqRef.current,
      lastFlushedRouteCount: myLastFlushedRouteCountRef.current,
      targetGoal: targetGoal || undefined,
      eventId: eventId || undefined,
      eventTitle: eventTitle || undefined
    });
  }, [mode, activityType, selectedPartner, partnerRoute, partnerExactLocation, targetGoal, eventId, eventTitle]);

  useEffect(() => {
    isTrackingRef.current = (status === 'tracking');
    isPausedRef.current = (status !== 'tracking');

    if (status === 'tracking') {
      isAutoPausedRef.current = false;
      if (activeSegmentStartTimeRef.current === null) {
        activeSegmentStartTimeRef.current = Date.now();
      }
      persistActiveRun('tracking');
    } else if (status === 'paused') {
      updateIsMoving(false);
      isAutoPausedRef.current = false;
      consecutiveMovementFixesRef.current = 0;
      paceEstimatorRef.current.reset();
      if (liveLocationRef.current) {
        stationaryAnchorRef.current = { ...liveLocationRef.current };
        gpsKalmanRef.current.reset(liveLocationRef.current.lat, liveLocationRef.current.lng, accuracyRef.current || 10, Date.now());
      }
      if (activeSegmentStartTimeRef.current !== null) {
        accumulatedSecondsRef.current += (Date.now() - activeSegmentStartTimeRef.current) / 1000;
        activeSegmentStartTimeRef.current = null;
      }
      persistActiveRun('paused');
    } else if (status === 'ready' || status === 'summary') {
      updateIsMoving(false);
      isAutoPausedRef.current = false;
      consecutiveMovementFixesRef.current = 0;
      if (liveLocationRef.current) {
        stationaryAnchorRef.current = { ...liveLocationRef.current };
      }
      if (activeSegmentStartTimeRef.current !== null) {
        activeSegmentStartTimeRef.current = null;
      }
    }
  }, [status, persistActiveRun, updateIsMoving]);

  // Prevent accidental tab closure or background unloading during active run
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (status === 'tracking' || status === 'paused') {
        persistActiveRun();
        e.preventDefault();
        e.returnValue = 'Run in progress. AmazeTrack will continue tracking your workout in the background.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [status, persistActiveRun]);

  // Hardware Accelerometer Pedometer & Gait Energy Analyzer
  // Properly distinguishes linear acceleration (gravity removed) from gravity-included sensors
  useEffect(() => {
    if (status !== 'tracking') return;

    const handleMotion = (event: DeviceMotionEvent) => {
      const linAcc = event.acceleration;
      const gravAcc = event.accelerationIncludingGravity;
      const hasLinear =
        linAcc &&
        (typeof linAcc.x === 'number' || typeof linAcc.y === 'number' || typeof linAcc.z === 'number') &&
        ((linAcc.x ?? 0) !== 0 || (linAcc.y ?? 0) !== 0 || (linAcc.z ?? 0) !== 0);

      let dynamicMagnitude = 0;
      if (hasLinear && linAcc) {
        const lx = linAcc.x ?? 0;
        const ly = linAcc.y ?? 0;
        const lz = linAcc.z ?? 0;
        dynamicMagnitude = Math.sqrt(lx * lx + ly * ly + lz * lz);
      } else if (gravAcc) {
        const gx = gravAcc.x ?? 0;
        const gy = gravAcc.y ?? 0;
        const gz = gravAcc.z ?? 0;
        const rawMag = Math.sqrt(gx * gx + gy * gy + gz * gz);
        if (rawMag <= 0.1) return;
        // Slowly track baseline gravity (~9.81 m/s^2) and extract dynamic impulse above gravity
        gravityBaselineRef.current = gravityBaselineRef.current * 0.94 + rawMag * 0.06;
        dynamicMagnitude = Math.abs(rawMag - gravityBaselineRef.current);
      } else {
        return;
      }

      const now = Date.now();
      motionImpactBufferRef.current.push({ t: now, mag: dynamicMagnitude });
      if (motionImpactBufferRef.current.length > 180) {
        motionImpactBufferRef.current = motionImpactBufferRef.current.filter((s) => now - s.t <= 6000);
      }

      // Footstrike impulse threshold: linear >= 2.8 m/s^2 (or gravity-removed >= 2.5 m/s^2) with rising slope
      // 250ms refractory window caps cadence at a physically realistic human max (~240 SPM)
      const peakThreshold = hasLinear ? 2.8 : 2.5;
      const slopeThreshold = 1.4;
      if (dynamicMagnitude > peakThreshold && dynamicMagnitude - lastAccelMagnitudeRef.current > slopeThreshold) {
        if (now - lastStepTimestampRef.current > 250) {
          lastStepTimestampRef.current = now;
          sensorStepsRef.current += 1;
          recentStepTimestampsRef.current.push(now);
          recentStepTimestampsRef.current = recentStepTimestampsRef.current.filter((t) => now - t <= 8000);

          const currentTotal = sensorStepsRef.current;
          setStepCount((prev) => Math.max(prev, currentTotal));
          stepCountRef.current = Math.max(stepCountRef.current, currentTotal);
        }
      }
      lastAccelMagnitudeRef.current = dynamicMagnitude;
    };

    if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
      window.addEventListener('devicemotion', handleMotion);
    }

    return () => {
      if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
        window.removeEventListener('devicemotion', handleMotion);
      }
    };
  }, [status]);

  // Synchronized countdown timer (derives remaining seconds from shared countdownStartAt in Duo mode)
  useEffect(() => {
    if (status !== 'countdown') return;

    const completeCountdownAndStart = () => {
      const isCurrentTimer = isActivityTimerOnly(activityTypeRef.current);
      if (!isCurrentTimer && isLocationDeniedRef.current && !isLocationAlreadyEnabledRef.current) {
        setCountdown(null);
        setStatus('ready');
        setUserReadyToStart(false);
        userReadyToStartRef.current = false;
        setShowLocationRequiredModal(true);
        setCalibrationSuccessMessage('Cannot start run: Active location access is required.');
        setTimeout(() => setCalibrationSuccessMessage(null), 4000);
        return;
      }

      const instanceId = duoRunInstanceIdRef.current || `solo_${Date.now()}`;
      if (mode === 'duo' && !duoLifecycleGuardRef.current.claimActiveStart(instanceId)) {
        return;
      }

      setCountdown(null);
      setStatus('tracking');
      lastMovementTimeRef.current = Date.now();

      // Reset session metrics cleanly at exact start
      totalDistanceRef.current = 0;
      setDistance(0);
      accumulatedSecondsRef.current = 0;
      const sharedStartEpoch =
        mode === 'duo' && sharedCountdownStartAtRef.current
          ? sharedCountdownStartAtRef.current + 3000
          : Date.now();
      activeSegmentStartTimeRef.current = Math.min(Date.now(), sharedStartEpoch);
      movingTimeRef.current = 0;
      setMovingTime(0);
      setCurrentPace(0);
      setAvgPace(0);
      sensorStepsRef.current = 0;
      lastStepTimestampRef.current = 0;
      setStepCount(0);
      stepCountRef.current = 0;
      setCadence(0);
      cadenceRef.current = 0;
      setPartnerStepCount(0);
      setPartnerCadence(0);
      partnerDataStepsRef.current = null;
      partnerDataCadenceRef.current = null;
      paceEstimatorRef.current.reset();
      vehicleDetectorRef.current.reset();
      lastVehicleViolationRef.current = null;
      recentStepTimestampsRef.current = [];
      motionImpactBufferRef.current = [];
      isAutoPausedRef.current = false;
      setHumanLimitWarning(null);
      setHasHumanLimitViolation(false);
      vehicleMovementEncounteredRef.current = false;
      myLastFlushedRouteCountRef.current = 0;
      myDuoRoutePointsRef.current = [];

      if (!isCurrentTimer && routeRef.current.length > 0) {
        const startLoc = routeRef.current[routeRef.current.length - 1];
        const startNow = Date.now();
        setRoute([startLoc]);
        routeRef.current = [startLoc];
        if (isValidCoordinate(startLoc.lat, startLoc.lng)) {
          myDuoSeqRef.current += 1;
          myDuoRoutePointsRef.current = [
            {
              lat: startLoc.lat,
              lng: startLoc.lng,
              t: startNow,
              seq: myDuoSeqRef.current,
              heading: headingRef.current,
              accuracy: accuracyRef.current,
            },
          ];
        }
        lastPointRef.current = { lat: startLoc.lat, lng: startLoc.lng, time: startNow, speed: 0 };
        stationaryAnchorRef.current = { lat: startLoc.lat, lng: startLoc.lng };
        gpsKalmanRef.current.reset(startLoc.lat, startLoc.lng, accuracyRef.current || 10, startNow);
        consecutiveMovementFixesRef.current = 0;
        updateIsMoving(false);
      } else if (isCurrentTimer) {
        setRoute([]);
        routeRef.current = [];
      }

      if (mode === 'duo' && selectedPartner && auth.currentUser) {
        const myUid = auth.currentUser.uid;
        const partnerUid = selectedPartner.id;
        const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
        const participants = getSortedParticipants(myUid, partnerUid);
        const activeHeader = {
          id: duoRunId,
          type: 'duo',
          participants,
          state: 'active',
          status: 'tracking',
          runInstanceId: instanceId,
          updatedAt: serverTimestamp(),
          lastUpdated: Date.now(),
        };
        setDoc(doc(db, 'duoSessions', duoRunId), activeHeader, { merge: true }).catch(() => {});
        setDoc(doc(db, 'runs', duoRunId), activeHeader, { merge: true }).catch(() => {});
        transmitBeaconRef.current?.(document.visibilityState === 'visible').catch(() => {});
      }
    };

    // Duo mode: derive countdown continuously from the SAME shared countdownStartAt epoch on both devices
    if (mode === 'duo' && sharedCountdownStartAtRef.current) {
      const startAt = sharedCountdownStartAtRef.current;
      const tick = () => {
        const calc = computeSynchronizedCountdown({
          countdownStartAt: startAt,
          durationSec: 3,
          nowMs: Date.now(),
        });
        if (calc.isComplete) {
          completeCountdownAndStart();
          return true;
        }
        setCountdown((prev) => (prev !== calc.remainingSec ? calc.remainingSec : prev));
        return false;
      };

      if (tick()) return;
      const timer = setInterval(() => {
        if (tick()) clearInterval(timer);
      }, 100);
      return () => clearInterval(timer);
    }

    // Solo mode (or ghost pacer): local 3-2-1 countdown
    if (countdown === null) return;
    if (countdown > 0) {
      const timer = setTimeout(() => {
        setCountdown((prev) => (prev !== null ? prev - 1 : null));
      }, 850);
      return () => clearTimeout(timer);
    }

    const finishTimer = setTimeout(completeCountdownAndStart, 350);
    return () => clearTimeout(finishTimer);
  }, [status, countdown, mode, selectedPartner, updateIsMoving]);

  // Effective Partner GPS location on map (NEVER fabricates location for a real partner)
  const partnerPosition = useMemo(() => {
    if (mode !== 'duo' || !selectedPartner || isTimerOnlyActivity) return null;
    if (partnerExactLocation && isValidCoordinate(partnerExactLocation.lat, partnerExactLocation.lng)) {
      return partnerExactLocation;
    }
    if (selectedPartner.id === 'ghost_pacer') {
      if (route.length === 0) return null;
      const latest = route[route.length - 1];
      const deltaKm = partnerDistance - distance;
      return {
        lat: latest.lat + deltaKm * 0.002 + 0.00018,
        lng: latest.lng + deltaKm * 0.002 - 0.00015,
      };
    }
    if (partnerRoute.length > 0) {
      const tail = partnerRoute[partnerRoute.length - 1];
      if (isValidCoordinate(tail.lat, tail.lng)) return tail;
    }
    return null;
  }, [mode, selectedPartner, isTimerOnlyActivity, partnerExactLocation, partnerRoute, route, partnerDistance, distance]);

  // Separation distance between two runners in meters
  const separationDistanceMeters = useMemo(() => {
    if (mode !== 'duo' || !selectedPartner || isTimerOnlyActivity || !partnerPosition) return null;
    const userLoc = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    if (!userLoc) return null;
    const distKm = getDistanceFromLatLonInKm(userLoc.lat, userLoc.lng, partnerPosition.lat, partnerPosition.lng);
    return Math.round(distKm * 1000);
  }, [mode, selectedPartner, isTimerOnlyActivity, liveLocation, route, partnerPosition]);

  // Formatted separation label for HUD and legend
  const separationDistanceFormatted = useMemo(() => {
    if (mode !== 'duo' || !selectedPartner || isTimerOnlyActivity || !partnerPosition) return null;
    const userLoc = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    if (!userLoc) return null;
    const distKm = getDistanceFromLatLonInKm(userLoc.lat, userLoc.lng, partnerPosition.lat, partnerPosition.lng);
    if (distKm < 0.03) return 'Side-by-side';
    if (distKm < 1) return `${Math.round(distKm * 1000)}m`;
    if (distKm < 100) return `${distKm.toFixed(1)}km`;
    return `${Math.round(distKm)}km`;
  }, [mode, selectedPartner, isTimerOnlyActivity, liveLocation, route, partnerPosition]);

  // Compass bearing from user's current GPS position to partner's GPS position
  const bearingToPartner = useMemo(() => {
    if (mode !== 'duo' || !selectedPartner || isTimerOnlyActivity || !partnerPosition) return null;
    const userLoc = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    if (!userLoc) return null;
    return calculateBearing(userLoc.lat, userLoc.lng, partnerPosition.lat, partnerPosition.lng);
  }, [mode, selectedPartner, isTimerOnlyActivity, liveLocation, route, partnerPosition]);

  // Fit map view to encompass both runners and both routes with sensible maxZoom and padding
  const fitBothRunners = useCallback(() => {
    if (mode !== 'duo' || !selectedPartner || !mapLibreRef.current) return;
    const myLoc = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    const boundsPlan = computeDuoMapBounds({
      myLocation: myLoc,
      myRoute: route,
      partnerLocation: partnerPosition,
      partnerRoute,
    });
    if (!boundsPlan) {
      setCalibrationSuccessMessage('Waiting for runner locations to frame both routes.');
      setTimeout(() => setCalibrationSuccessMessage(null), 3000);
      return;
    }
    setIsAutoCenter(false);
    const sw: [number, number] = [boundsPlan.southWest[1], boundsPlan.southWest[0]];
    const ne: [number, number] = [boundsPlan.northEast[1], boundsPlan.northEast[0]];
    mapLibreRef.current.fitBounds([sw, ne], {
      padding: boundsPlan.padding?.[0] ?? 56,
      maxZoom: boundsPlan.maxZoom,
      duration: 500,
    });
    if (!partnerPosition && partnerRoute.length === 0) {
      setCalibrationSuccessMessage(`Showing your route • ${selectedPartner.name.split(' ')[0]}'s GPS location is not available yet`);
    } else if (myLoc && partnerPosition) {
      const distKm = getDistanceFromLatLonInKm(myLoc.lat, myLoc.lng, partnerPosition.lat, partnerPosition.lng);
      const distLabel = distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)}km`;
      const staleNote = isPartnerLocationStale && selectedPartner.id !== 'ghost_pacer' ? ' (partner location stale)' : '';
      setCalibrationSuccessMessage(`Viewing both runners • ${distLabel} apart${staleNote}`);
    } else {
      setCalibrationSuccessMessage('Fitted map to active routes');
    }
    setTimeout(() => setCalibrationSuccessMessage(null), 3500);
  }, [mode, selectedPartner, liveLocation, route, partnerPosition, partnerRoute, isPartnerLocationStale]);

  // Focus directly on Partner's latest location (clearly explains if stale or unavailable)
  const focusPartner = useCallback(() => {
    if (!mapLibreRef.current || !selectedPartner) return;
    const resolution = resolvePartnerFocusTarget({
      partnerName: selectedPartner.name,
      partnerLocation: partnerPosition,
      partnerRoute,
      connectionStatus: selectedPartner.id === 'ghost_pacer' ? 'connected' : partnerConnectionStatus,
      isLocationStale: selectedPartner.id === 'ghost_pacer' ? false : isPartnerLocationStale,
      lastLocationMs: partnerLastLocationMs,
    });
    if (resolution.target) {
      setIsAutoCenter(false);
      mapLibreRef.current.flyTo({
        center: [resolution.target.lng, resolution.target.lat],
        zoom: resolution.zoom,
        duration: 950,
      });
    }
    setCalibrationSuccessMessage(resolution.notice);
    setTimeout(() => setCalibrationSuccessMessage(null), 4000);
  }, [selectedPartner, partnerPosition, partnerRoute, partnerConnectionStatus, isPartnerLocationStale, partnerLastLocationMs]);

  // Focus back on Self and re-enable follow mode
  const focusMe = useCallback(() => {
    const userLoc = liveLocation || (route.length > 0 ? route[route.length - 1] : null) || rawGpsCoordsRef.current;
    if (!mapLibreRef.current || !userLoc) return;
    setIsAutoCenter(true);
    mapLibreRef.current.flyTo({ center: [userLoc.lng, userLoc.lat], zoom: 17, duration: 850 });
    setCalibrationSuccessMessage('Centered on your live location');
    setTimeout(() => setCalibrationSuccessMessage(null), 2500);
  }, [liveLocation, route]);

  // Solo or Mutual Duo Start Handshake
  const handleStartRun = async () => {
    const isTimerSport = getMapActivityMeta(activityTypeRef.current).trackingMode === 'timer';

    // 0. LOCATION ACCESS CHECK FOR GPS-TRACKED SPORTS ONLY (timer sports start without GPS):
    if (!isTimerSport) {
      if (isLocationDeniedRef.current && !isLocationAlreadyEnabledRef.current) {
        setShowLocationRequiredModal(true);
        setCalibrationSuccessMessage('Location access is not enabled. Please allow location permissions in browser settings to start.');
        setTimeout(() => setCalibrationSuccessMessage(null), 4500);
        return;
      }

      if (!isLocationAlreadyEnabledRef.current && !hasLocationAccessRef.current) {
        requestLocationFix();
        setShowLocationRequiredModal(true);
        setCalibrationSuccessMessage('Location access is required to start.');
        setTimeout(() => setCalibrationSuccessMessage(null), 4500);
        return;
      }

      // Refresh GPS location fix in background if still acquiring
      if (gpsState !== 'locked') {
        requestLocationFix();
      }
    }

    // 1. Duo mode without partner: prompt to choose partner
    if (mode === 'duo' && !selectedPartner) {
      setIsPartnerPickerOpen(true);
      setCalibrationSuccessMessage('Please choose an online crewmate to start Duo Run');
      setTimeout(() => setCalibrationSuccessMessage(null), 4000);
      return;
    }

    // 2. Solo mode: User starts directly
    if (mode === 'solo') {
      setStatus('countdown');
      setCountdown(3);
      return;
    }

    // 3. Duo mode with Ghost Pacer: instant simulated partner start
    if (selectedPartner?.id === 'ghost_pacer') {
      setUserReadyToStart(true);
      userReadyToStartRef.current = true;
      setPartnerReadyToStart(true);
      setStatus('countdown');
      setCountdown(3);
      return;
    }

    // 4. Duo mode with real partner:
    // Mark current runner as ready on this device
    setUserReadyToStart(true);
    userReadyToStartRef.current = true;

    if (auth.currentUser && selectedPartner) {
      const myUid = auth.currentUser.uid;
      const partnerUid = selectedPartner.id;
      const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
      const participants = getSortedParticipants(myUid, partnerUid);
      const runsDocRef = doc(db, 'runs', duoRunId);
      const sessionRef = doc(db, 'duoSessions', duoRunId);
      const myParticipantRef = doc(db, 'duoSessions', duoRunId, 'participants', myUid);
      const latestLoc = !isTimerOnlyActivityRef.current && routeRef.current.length > 0
        ? routeRef.current[routeRef.current.length - 1]
        : null;
      const validLoc = latestLoc && isValidCoordinate(latestLoc.lat, latestLoc.lng) ? latestLoc : null;
      const chosenMeta = getMapActivityMeta(activityTypeRef.current);

      try {
        // Atomic transaction on duoSessions/{duoRunId}:
        // Prevents race conditions when both participants tap Ready simultaneously, clears stale runs,
        // and uses canonical Firestore-approved statuses ('waiting_for_partner' | 'countdown').
        const txResult = await runTransaction(db, async (tx) => {
          const snap = await tx.get(sessionRef);
          const now = Date.now();
          const existing = snap.exists() ? (snap.data() as Record<string, any>) : null;
          const resolution = resolveDuoStartTransaction({
            myUid,
            partnerUid,
            duoRunId,
            myDisplayName: auth.currentUser?.displayName || 'Runner',
            existing,
            activityType: chosenMeta.id,
            activityLabel: chosenMeta.label,
            trackingMode: chosenMeta.trackingMode,
            partnerTelemetryReady: partnerTelemetryRef.current?.readyToStart === true,
            partnerTelemetryHeartbeatMs: partnerLastPingRef.current || null,
            nowMs: now,
          });

          if (resolution.action === 'start_countdown' || resolution.action === 'waiting') {
            tx.set(
              sessionRef,
              {
                ...resolution.headerPayload,
                updatedAt: serverTimestamp(),
              },
              { merge: true }
            );
          }

          return resolution;
        });

        const now = Date.now();
        myDuoSeqRef.current += 1;
        const isStartingFresh = txResult.action === 'waiting' || txResult.action === 'start_countdown';

        // Publish ONLY current user's isolated participant telemetry (never wipe recovered telemetry!)
        const participantPayload: Record<string, any> = {
          uid: myUid,
          name: auth.currentUser.displayName || 'Runner',
          photoUrl: auth.currentUser.photoURL || '',
          seq: myDuoSeqRef.current,
          status: txResult.action === 'waiting' ? 'waiting_for_partner' : txResult.action === 'recover_active' ? 'active' : 'countdown',
          isAppOpen: true,
          readyToStart: true,
          lat: validLoc ? validLoc.lat : null,
          lng: validLoc ? validLoc.lng : null,
          heading: isTimerOnlyActivityRef.current ? null : headingRef.current,
          accuracy: isTimerOnlyActivityRef.current ? null : accuracyRef.current,
          locationUpdatedAt: validLoc ? now : null,
          clientUpdatedAt: now,
          serverUpdatedAt: serverTimestamp(),
        };

        if (isStartingFresh) {
          participantPayload.distance = 0;
          participantPayload.pace = 0;
          participantPayload.speedKmh = 0;
          participantPayload.movingTime = 0;
          participantPayload.steps = 0;
          participantPayload.cadence = 0;
          participantPayload.routePointCount = 0;
          participantPayload.latestChunkIndex = -1;
          participantPayload.recentPoints = [];
        }

        const mirrorStatus =
          txResult.action === 'waiting'
            ? 'waiting_for_partner'
            : txResult.action === 'recover_active'
              ? 'active'
              : 'countdown';
        const mirrorState =
          txResult.action === 'waiting'
            ? 'waiting_for_partner'
            : txResult.action === 'recover_active'
              ? 'active'
              : 'countdown';

        await Promise.all([
          setDoc(myParticipantRef, participantPayload, { merge: true }),
          // Lightweight backward-compatible header mirror on runs/{duoRunId}
          setDoc(
            runsDocRef,
            txResult.action === 'start_countdown' || txResult.action === 'waiting'
              ? txResult.headerPayload
              : {
                  id: duoRunId,
                  type: 'duo',
                  participants,
                  activityType: chosenMeta.id,
                  state: mirrorState,
                  status: mirrorStatus,
                  bothConfirmed: true,
                  bothStarted: true,
                  runInstanceId: txResult.runInstanceId || null,
                  countdownStartAt: txResult.countdownStartAt || null,
                  sessionStartTime: txResult.countdownStartAt ? txResult.countdownStartAt + 3000 : null,
                  lastUpdated: now,
                },
            { merge: true }
          ).catch(() => {}),
        ]);

        if (txResult.action === 'start_countdown' || txResult.action === 'recover_countdown') {
          if (duoLifecycleGuardRef.current.claimCountdown(txResult.runInstanceId)) {
            duoRunInstanceIdRef.current = txResult.runInstanceId;
            sharedCountdownStartAtRef.current = txResult.countdownStartAt;
            const calc = computeSynchronizedCountdown({
              countdownStartAt: txResult.countdownStartAt,
              durationSec: 3,
              nowMs: Date.now(),
            });
            setStatus('countdown');
            setCountdown(calc.remainingSec);
          }
        } else if (txResult.action === 'recover_active') {
          if (duoLifecycleGuardRef.current.claimActiveStart(txResult.runInstanceId)) {
            duoRunInstanceIdRef.current = txResult.runInstanceId;
            sharedCountdownStartAtRef.current = txResult.countdownStartAt;
            const elapsedSec = Math.max(0, Math.floor((Date.now() - (txResult.countdownStartAt + 3000)) / 1000));
            accumulatedSecondsRef.current = elapsedSec;
            activeSegmentStartTimeRef.current = Date.now();
            movingTimeRef.current = elapsedSec;
            setMovingTime(elapsedSec);
            setStatus('tracking');
          }
        }
      } catch (err) {
        console.warn("Duo handshake start error:", err);
        // Revert optimistic ready state if Firestore write failed so UI never falsely claims "Awaiting partner"
        setUserReadyToStart(false);
        userReadyToStartRef.current = false;
        setPartnerUnavailableMsg('Could not sync Duo start right now. Please check connection and tap Start again.');
      }
    }
  };

  // Cancel readiness (updates ONLY current user's ready flag, preserves partner's ready flag if waiting)
  const handleCancelReady = async () => {
    setUserReadyToStart(false);
    userReadyToStartRef.current = false;
    if (auth.currentUser && selectedPartner) {
      const myUid = auth.currentUser.uid;
      const partnerUid = selectedPartner.id;
      const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
      const participants = getSortedParticipants(myUid, partnerUid);
      const runsDocRef = doc(db, 'runs', duoRunId);
      const sessionRef = doc(db, 'duoSessions', duoRunId);
      const myParticipantRef = doc(db, 'duoSessions', duoRunId, 'participants', myUid);
      const now = Date.now();
      myDuoSeqRef.current += 1;

      try {
        const nextHeader = await runTransaction(db, async (tx) => {
          const snap = await tx.get(sessionRef);
          const existing = snap.exists() ? (snap.data() as Record<string, any>) : {};
          const partnerStillReady = Boolean(
            !isStaleDuoSessionHeader(existing, now) &&
              (existing.readyMap?.[partnerUid] === true || existing.confirmations?.[partnerUid] === true)
          );
          const nextReadyMap = {
            [myUid]: false,
            [partnerUid]: partnerStillReady,
          };
          const payload = {
            id: duoRunId,
            type: 'duo',
            participants,
            state: partnerStillReady ? 'waiting_for_partner' : 'ready',
            status: partnerStillReady ? 'waiting_for_partner' : 'ready',
            bothConfirmed: false,
            bothStarted: false,
            runInstanceId: null,
            countdownStartAt: null,
            sessionStartTime: null,
            readyMap: nextReadyMap,
            confirmations: nextReadyMap,
            lastUpdated: now,
          };
          tx.set(sessionRef, { ...payload, updatedAt: serverTimestamp() }, { merge: true });
          return payload;
        });

        await Promise.all([
          setDoc(runsDocRef, nextHeader, { merge: true }).catch(console.warn),
          setDoc(
            myParticipantRef,
            {
              uid: myUid,
              seq: myDuoSeqRef.current,
              status: 'ready',
              readyToStart: false,
              clientUpdatedAt: now,
              serverUpdatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch(console.warn),
        ]);
      } catch (e) {
        console.warn("Cancel ready error:", e);
      }
    }
  };

  // Buzz partner to notify them to join Duo lobby and tap START (works across all app screens)
  const handleBuzzPartner = async () => {
    if (!auth.currentUser || !selectedPartner) return;
    const myUid = auth.currentUser.uid;
    const partnerUid = selectedPartner.id;
    const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
    const participants = getSortedParticipants(myUid, partnerUid);
    const runsDocRef = doc(db, 'runs', duoRunId);
    const sessionRef = doc(db, 'duoSessions', duoRunId);
    const myName = auth.currentUser.displayName || 'Your Partner';
    const myPhoto = auth.currentUser.photoURL || '';
    const now = Date.now();

    const buzzData = {
      from: myName,
      fromUid: myUid,
      text: "I'm ready at the starting line! Tap START to run together!",
      time: now,
    };

    try {
      const writes: Promise<unknown>[] = [
        setDoc(sessionRef, { id: duoRunId, type: 'duo', participants, readyPing: buzzData, updatedAt: serverTimestamp(), lastUpdated: now }, { merge: true }),
        setDoc(runsDocRef, { id: duoRunId, type: 'duo', participants, readyPing: buzzData, lastUpdated: now }, { merge: true }),
      ];

      // If partner isn't currently inside this Duo Run screen, also send a global app request banner (throttled every 15s)
      if (
        partnerConnectionStatus !== 'connected' &&
        selectedPartner.id !== 'ghost_pacer' &&
        now - lastDuoLobbyPingSentRef.current > 15_000
      ) {
        lastDuoLobbyPingSentRef.current = now;
        const reqId = `run_invite_${myUid}_${partnerUid}_${now}`;
        writes.push(
          setDoc(doc(db, 'requests', reqId), {
            id: reqId,
            requestId: reqId,
            type: isPartnerAppOnline ? 'duo_run_invite' : 'come_online_request',
            fromUserId: myUid,
            fromUserName: myName,
            fromUserPhotoUrl: myPhoto,
            toUserId: partnerUid,
            toUserName: selectedPartner.name,
            status: 'pending',
            message: `${myName} is at the Duo starting line waiting for you! Tap Accept & Run.`,
            createdAt: now,
          })
        );
      }

      await Promise.all(writes);
      if (partnerConnectionStatus !== 'connected' && selectedPartner.id !== 'ghost_pacer') {
        setCheerFeedback(`Invite sent to ${selectedPartner.name.split(' ')[0]}!`);
      } else {
        setCheerFeedback(`Buzzed ${selectedPartner.name.split(' ')[0]}!`);
      }
      setTimeout(() => setCheerFeedback(null), 3000);
    } catch (e) {
      console.warn("Buzz partner error:", e);
    }
  };

  // Only synthetic Ghost Pacer can auto-confirm; real partners MUST confirm on their own device.
  const handleSimulatePartnerStart = async () => {
    if (!selectedPartner) return;
    if (selectedPartner.id !== 'ghost_pacer') {
      setCheerFeedback(`Waiting for ${selectedPartner.name.split(' ')[0]} to tap Ready on their device.`);
      setTimeout(() => setCheerFeedback(null), 3500);
      return;
    }
    if (!isTimerOnlyActivityRef.current && isLocationDeniedRef.current && !isLocationAlreadyEnabledRef.current) {
      setShowLocationRequiredModal(true);
      setCalibrationSuccessMessage('Location access required before starting.');
      setTimeout(() => setCalibrationSuccessMessage(null), 3000);
      return;
    }
    setPartnerReadyToStart(true);
    if (userReadyToStart) {
      setStatus('countdown');
      setCountdown(3);
    }
  };

  // Load Duo partners & crewmates if in Duo mode
  useEffect(() => {
    if (mode !== 'duo') return;

    const fetchPartners = async () => {
      const uid = auth.currentUser?.uid;
      if (!uid) return;
      try {
        const [followersSnap, followingSnap] = await Promise.all([
          getDocs(collection(db, 'users', uid, 'followers')),
          getDocs(collection(db, 'users', uid, 'following')),
        ]);

        const followerIds = new Set<string>();
        followersSnap.forEach((d) => followerIds.add(d.data()?.userId || d.id));
        const followingIds = new Set<string>();
        followingSnap.forEach((d) => followingIds.add(d.data()?.userId || d.id));

        const mutualIds = computeMutualFollowerIds(followerIds, followingIds, uid);
        const map = new Map<string, DuoPartner>();

        await Promise.all(
          mutualIds.map(async (cid) => {
            if (SAMPLE_USER_IDS.has(cid)) return;
            try {
              const pDoc = await getDoc(doc(db, 'users', cid));
              if (!pDoc.exists()) return;
              const d = pDoc.data();
              if (!isRealAuthenticatedUserDoc(cid, d)) return;
              map.set(cid, {
                id: cid,
                name: d.name || 'Runner',
                photoUrl: d.photoUrl || '',
                isOnline: Boolean(d.isOnline),
                lastSeen: typeof d.lastSeen === 'number' ? d.lastSeen : 0,
              });
            } catch {
              // skip unreadable partner profile
            }
          })
        );

        const list: DuoPartner[] = Array.from(map.values()) as DuoPartner[];
        setPartners(list);

        // Select partner ONLY if explicitly specified in URL query and is a real user
        if (initialPartnerId && !SAMPLE_USER_IDS.has(initialPartnerId)) {
          const matched = list.find(p => p.id === initialPartnerId);
          if (matched) {
            setSelectedPartner(matched);
            setPartnerId(matched.id);
          } else {
            // Load direct profile for URL partner
            getDoc(doc(db, 'users', initialPartnerId)).then(pDoc => {
              if (pDoc.exists()) {
                const pd = pDoc.data();
                if (!isRealAuthenticatedUserDoc(initialPartnerId, pd)) return;
                const pObj: DuoPartner = { 
                  id: initialPartnerId, 
                  name: pd.name || 'Runner', 
                  photoUrl: pd.photoUrl || '',
                  isOnline: Boolean(pd.isOnline),
                  lastSeen: typeof pd.lastSeen === 'number' ? pd.lastSeen : 0
                };
                setSelectedPartner(pObj);
                setPartnerId(initialPartnerId);
                setPartners(prev => [pObj, ...prev.filter(x => x.id !== initialPartnerId)]);
              }
            });
          }
        }
        // NOTE: Never auto-select list[0]! Users select their partner deliberately.
      } catch (e) {
        console.error("Error loading duo partners:", e);
      }
    };

    fetchPartners();
  }, [mode, initialPartnerId]);

  // Dynamically sync mode and partner selection with URL search parameters
  useEffect(() => {
    const urlMode = searchParams.get('mode');
    const pParam = searchParams.get('partnerId') || searchParams.get('partner');

    if (urlMode === 'solo') {
      setMode('solo');
      setSelectedPartner(null);
      setPartnerId('');
      setPartnerRoute([]);
      setPartnerExactLocation(null);
      setPartnerDistance(0);
      setUserReadyToStart(false);
      setPartnerReadyToStart(false);
      setIsPartnerLive(false);
      setPartnerUnavailableMsg(null);
      return;
    }

    if (urlMode === 'duo' || pParam) {
      setMode('duo');
      if (pParam && pParam !== partnerId && !SAMPLE_USER_IDS.has(pParam)) {
        setPartnerId(pParam);
        getDoc(doc(db, 'users', pParam)).then(pDoc => {
          if (pDoc.exists()) {
            const pd = pDoc.data();
            if (!isRealAuthenticatedUserDoc(pParam, pd)) return;
            const pObj: DuoPartner = { 
              id: pParam, 
              name: pd.name || 'Runner', 
              photoUrl: pd.photoUrl || '',
              isOnline: Boolean(pd.isOnline),
              lastSeen: typeof pd.lastSeen === 'number' ? pd.lastSeen : 0
            };
            setSelectedPartner(pObj);
            setPartners(prev => [pObj, ...prev.filter(x => x.id !== pParam)]);
          }
        });
      }
    }
  }, [searchParams, partnerId]);

  // Real-time partner presence check
  const isUserCurrentlyOnline = useCallback((pId: string) => {
    if (pId === 'ghost_pacer') return true;
    const presence = partnerPresence[pId];
    if (!presence) return false;
    const elapsed = Date.now() - (presence.lastSeen || 0);
    return Boolean((presence.isOnline && elapsed < 45000) || elapsed < 30000);
  }, [partnerPresence]);

  // Direct, immediate app presence listener for the selected partner
  useEffect(() => {
    if (!selectedPartner || selectedPartner.isGhost || selectedPartner.id === 'ghost_pacer') {
      setIsPartnerAppOnline(true);
      setIsPartnerLive(true);
      return;
    }

    const unsub = onSnapshot(doc(db, 'users', selectedPartner.id), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const isOnline = Boolean(data.isOnline);
        const lastSeen = typeof data.lastSeen === 'number' ? data.lastSeen : 0;
        const elapsed = Date.now() - lastSeen;
        const currentlyOnline = (isOnline && elapsed < 45000) || elapsed < 30000;

        setPartnerPresence(prev => ({
          ...prev,
          [selectedPartner.id]: { isOnline, lastSeen }
        }));
        setIsPartnerAppOnline(currentlyOnline);
      }
    }, (err) => {
      console.warn("Presence snapshot error for selected partner:", err);
    });

    return () => unsub();
  }, [selectedPartner?.id]);

  // Periodic tick while partner picker is open to refresh elapsed times
  useEffect(() => {
    if (!isPartnerPickerOpen) return;
    const timer = setInterval(() => {
      setPresenceRefreshTick(Date.now());
    }, 2500);
    return () => clearInterval(timer);
  }, [isPartnerPickerOpen]);

  // Subscribe to real-time presence for every partner
  useEffect(() => {
    if (partners.length === 0) return;

    const unsubs = partners
      .filter(p => !p.isGhost)
      .map(p => {
        return onSnapshot(doc(db, 'users', p.id), (docSnap) => {
          if (docSnap.exists()) {
            const data = docSnap.data();
            setPartnerPresence(prev => ({
              ...prev,
              [p.id]: {
                isOnline: Boolean(data.isOnline),
                lastSeen: typeof data.lastSeen === 'number' ? data.lastSeen : 0
              }
            }));
          }
        }, (err) => {
          console.warn("Presence snapshot error for partner:", p.id, err);
        });
      });

    return () => {
      unsubs.forEach(u => u());
    };
  }, [partners]);

  const showPickerFeedback = (msg: string) => {
    setPickerFeedbackMsg(msg);
    setTimeout(() => setPickerFeedbackMsg(null), 4000);
  };

  const handleSendComeOnlineRequest = async (partner: DuoPartner) => {
    if (!auth.currentUser) return;
    try {
      const myUid = auth.currentUser.uid;
      const myName = auth.currentUser.displayName || 'Your Crewmate';
      const myPhoto = auth.currentUser.photoURL || '';
      const reqId = `online_${myUid}_${partner.id}_${Date.now()}`;
      const duoRunId = getCanonicalDuoSessionId(myUid, partner.id);
      const participants = getSortedParticipants(myUid, partner.id);
      const now = Date.now();
      const pingPayload = {
        id: duoRunId,
        type: 'duo',
        participants,
        readyPing: {
          from: myName,
          fromUid: myUid,
          text: `${myName} buzzed you to come online and start!`,
          time: now
        },
        lastUpdated: now,
        updatedAt: serverTimestamp(),
      };

      await Promise.all([
        setDoc(doc(db, 'requests', reqId), {
          id: reqId,
          requestId: reqId,
          type: 'come_online_request',
          fromUserId: myUid,
          fromUserName: myName,
          fromUserPhotoUrl: myPhoto,
          toUserId: partner.id,
          toUserName: partner.name,
          status: 'pending',
          message: `${myName} is waiting for you to Duo! Open AmazeTrack to start.`,
          createdAt: now
        }),
        // Also queue readyPing in duo sessions/runs for instant alert if app is backgrounded
        setDoc(doc(db, 'duoSessions', duoRunId), pingPayload, { merge: true }),
        setDoc(doc(db, 'runs', duoRunId), pingPayload, { merge: true })
      ]);

      setSentComeOnlineRequests(prev => new Set(prev).add(partner.id));
      showPickerFeedback(`Buzzed ${partner.name.split(' ')[0]} to open AmazeTrack and come online! 🔔`);
    } catch (e) {
      console.error("Error sending buzz request:", e);
      showPickerFeedback(`Could not send buzz: ${e instanceof Error ? e.message : 'Network error'}`);
    }
  };

  const handleSendRunInvite = async (partner: DuoPartner) => {
    if (!auth.currentUser) return;
    try {
      const myUid = auth.currentUser.uid;
      const myName = auth.currentUser.displayName || 'Your Crewmate';
      const myPhoto = auth.currentUser.photoURL || '';
      const reqId = `run_invite_${myUid}_${partner.id}_${Date.now()}`;

      await setDoc(doc(db, 'requests', reqId), {
        id: reqId,
        requestId: reqId,
        type: 'duo_run_invite',
        fromUserId: myUid,
        fromUserName: myName,
        fromUserPhotoUrl: myPhoto,
        toUserId: partner.id,
        toUserName: partner.name,
        status: 'pending',
        message: `${myName} is online and inviting you to a live Duo Run!`,
        createdAt: Date.now()
      });

      setSentRunInvites(prev => new Set(prev).add(partner.id));
      showPickerFeedback(`Live Duo Run invite sent to ${partner.name.split(' ')[0]}!`);
    } catch (e) {
      console.error("Error sending run invite:", e);
      showPickerFeedback(`Could not send invite: ${e instanceof Error ? e.message : 'Network error'}`);
    }
  };

  const handleSelectOnlinePartner = async (partner: DuoPartner) => {
    setSelectedPartner(partner);
    setPartnerId(partner.id);
    setIsPartnerPickerOpen(false);
    setUserReadyToStart(false);
    userReadyToStartRef.current = false;
    setPartnerReadyToStart(false);
    prevPartnerReadyToStartRef.current = false;
    setPartnerUnavailableMsg(null);
    duoRunInstanceIdRef.current = '';
    sharedCountdownStartAtRef.current = null;

    if (partner.isGhost || partner.id === 'ghost_pacer') return;
    if (!auth.currentUser) return;

    try {
      const myUid = auth.currentUser.uid;
      const myName = auth.currentUser.displayName || 'Your Crewmate';
      const myPhoto = auth.currentUser.photoURL || '';
      const duoRunId = getCanonicalDuoSessionId(myUid, partner.id);
      const sessionRef = doc(db, 'duoSessions', duoRunId);
      const now = Date.now();
      const chosenMeta = getMapActivityMeta(activityTypeRef.current);

      const headerPayload = await runTransaction(db, async (tx) => {
        const snap = await tx.get(sessionRef);
        const nextPayload = buildDuoLobbyConnectUpdate({
          myUid,
          partnerUid: partner.id,
          duoRunId,
          existing: snap.exists() ? (snap.data() as Record<string, any>) : null,
          activityType: chosenMeta.id,
          trackingMode: chosenMeta.trackingMode,
          hostUserId: myUid,
          preserveFreshPartnerReady: true,
          nowMs: now,
        });
        tx.set(sessionRef, { ...nextPayload, updatedAt: serverTimestamp() }, { merge: true });
        return nextPayload;
      });

      const reqId = `run_invite_${myUid}_${partner.id}_${now}`;

      await Promise.all([
        setDoc(doc(db, 'runs', duoRunId), headerPayload, { merge: true }).catch(() => {}),
        setDoc(
          doc(db, 'duoSessions', duoRunId, 'participants', myUid),
          {
            uid: myUid,
            name: myName,
            photoUrl: myPhoto,
            status: 'ready',
            isAppOpen: true,
            readyToStart: false,
            clientUpdatedAt: now,
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        ),

        // Send real-time request doc so partner receives banner notification across any page in the app
        setDoc(doc(db, 'requests', reqId), {
          id: reqId,
          requestId: reqId,
          type: 'duo_run_invite',
          fromUserId: myUid,
          fromUserName: myName,
          fromUserPhotoUrl: myPhoto,
          toUserId: partner.id,
          toUserName: partner.name,
          status: 'pending',
          message: `${myName} selected you for a live Duo session!`,
          createdAt: now
        })
      ]);

      setSentRunInvites(prev => new Set(prev).add(partner.id));
      showPickerFeedback(`Connected with ${partner.name.split(' ')[0]}! Duo invite sent.`);
    } catch (e) {
      console.warn("Could not send duo run invite on selection:", e);
    }
  };

  const switchToSoloMode = () => {
    setMode('solo');
    setSelectedPartner(null);
    setPartnerId('');
    setPartnerRoute([]);
    setPartnerExactLocation(null);
    setPartnerDistance(0);
    setUserReadyToStart(false);
    userReadyToStartRef.current = false;
    setPartnerReadyToStart(false);
    prevPartnerReadyToStartRef.current = false;
    setIsPartnerLive(false);
    setIsPartnerAppOnline(false);
    setPartnerConnectionStatus('offline');
    setPartnerUnavailableMsg(null);
    const params = new URLSearchParams(searchParams);
    params.set('mode', 'solo');
    params.delete('partnerId');
    params.delete('partner');
    navigate(`/run?${params.toString()}`, { replace: true });
  };

  const switchToDuoMode = () => {
    setMode('duo');
    const params = new URLSearchParams(searchParams);
    params.set('mode', 'duo');
    navigate(`/run?${params.toString()}`, { replace: true });
    if (!selectedPartner) {
      setIsPartnerPickerOpen(true);
    }
  };

  // DUO REAL-TIME SYNC: Isolated per-participant telemetry + incremental route chunks + ordered state
  useEffect(() => {
    if (mode !== 'duo' || !selectedPartner || !auth.currentUser) return;
    if (selectedPartner.id === 'ghost_pacer') {
      setIsPartnerLive(true);
      setIsPartnerAppOnline(true);
      setPartnerConnectionStatus('connected');
      setIsPartnerLocationStale(false);
      setPartnerLastUpdateLabel('Live Pacer');
      return;
    }

    const myUid = auth.currentUser.uid;
    const partnerUid = selectedPartner.id;
    const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
    const participants = getSortedParticipants(myUid, partnerUid);
    const sessionRef = doc(db, 'duoSessions', duoRunId);
    const myParticipantRef = doc(db, 'duoSessions', duoRunId, 'participants', myUid);
    const partnerParticipantRef = doc(db, 'duoSessions', duoRunId, 'participants', partnerUid);
    const myChunksCol = collection(db, 'duoSessions', duoRunId, 'participants', myUid, 'routeChunks');
    const partnerChunksCol = collection(db, 'duoSessions', duoRunId, 'participants', partnerUid, 'routeChunks');

    // Reset partner telemetry caches & stale pre-run handshake flags when switching partners in ready state
    partnerTelemetryRef.current = null;
    partnerRouteChunksRef.current = new Map();
    partnerLastPingRef.current = 0;
    partnerLastLocationMsRef.current = null;
    wasPartnerOnlineRef.current = null;
    setPartnerConnectionStatus('offline');
    setIsPartnerLive(false);
    setPartnerLastUpdateLabel('Waiting to join');
    if (statusRef.current === 'ready') {
      setUserReadyToStart(false);
      userReadyToStartRef.current = false;
      setPartnerReadyToStart(false);
      prevPartnerReadyToStartRef.current = false;
      sharedCountdownStartAtRef.current = null;
      duoRunInstanceIdRef.current = '';
      setPartnerUnavailableMsg(null);
    }

    // Ensure shared session header exists with canonical sorted participants (never overwrites partner telemetry)
    setDoc(
      sessionRef,
      {
        id: duoRunId,
        type: 'duo',
        participants,
        updatedAt: serverTimestamp(),
        lastUpdated: Date.now(),
      },
      { merge: true }
    ).catch(() => {});

    // Isolated per-participant telemetry & incremental route chunk broadcaster
    const transmitBeacon = async (isAppOpen: boolean = true) => {
      if (!auth.currentUser) return;
      const curStatus = statusRef.current as string;
      if (curStatus === 'finished' || curStatus === 'summary' || curStatus === 'cancelled') return;

      const now = Date.now();
      const timerMode = isTimerOnlyActivityRef.current;
      const rawLatest = !timerMode
        ? liveLocationRef.current || (routeRef.current.length > 0 ? routeRef.current[routeRef.current.length - 1] : null)
        : null;
      const validLoc = rawLatest && isValidCoordinate(rawLatest.lat, rawLatest.lng) ? rawLatest : null;

      myDuoSeqRef.current += 1;
      const nextSeq = myDuoSeqRef.current;

      // Append validated, deduplicated point to incremental Duo route buffer when actively tracking GPS
      if (!timerMode && validLoc && curStatus === 'tracking') {
        const lastAccepted =
          myDuoRoutePointsRef.current.length > 0
            ? myDuoRoutePointsRef.current[myDuoRoutePointsRef.current.length - 1]
            : null;
        const accepted = validateAndFilterRoutePoint(
          {
            lat: validLoc.lat,
            lng: validLoc.lng,
            t: now,
            seq: nextSeq,
            heading: headingRef.current,
            accuracy: accuracyRef.current,
          },
          lastAccepted,
          0.8
        );
        if (accepted) {
          myDuoRoutePointsRef.current.push(accepted);
        }
      }

      // Flush ONLY newly appended/dirty route chunks instead of rewriting full route history
      const { chunksToWrite, nextFlushedCount } = !timerMode
        ? buildIncrementalRouteChunks(myDuoRoutePointsRef.current, myLastFlushedRouteCountRef.current)
        : { chunksToWrite: [], nextFlushedCount: myLastFlushedRouteCountRef.current };

      const recentPoints = !timerMode
        ? myDuoRoutePointsRef.current.slice(-DUO_RECENT_TAIL_SIZE)
        : [];
      const latestChunkIndex =
        !timerMode && myDuoRoutePointsRef.current.length > 0
          ? Math.floor((myDuoRoutePointsRef.current.length - 1) / 40)
          : -1;

      const normalizedStatus =
        curStatus === 'tracking'
          ? 'active'
          : curStatus === 'paused'
            ? 'paused'
            : curStatus === 'countdown'
              ? 'countdown'
              : userReadyToStartRef.current
                ? 'waiting_for_partner'
                : 'ready';
      const paceVal = timerMode ? 0 : currentPaceRef.current || avgPaceRef.current || 0;
      const speedKmh = !timerMode && paceVal > 0 && Number.isFinite(paceVal) ? Math.round((60 / paceVal) * 10) / 10 : 0;

      try {
        const writes: Promise<unknown>[] = [
          setDoc(
            myParticipantRef,
            {
              uid: myUid,
              name: auth.currentUser.displayName || 'Runner',
              photoUrl: auth.currentUser.photoURL || '',
              seq: nextSeq,
              status: normalizedStatus,
              isAppOpen,
              readyToStart: userReadyToStartRef.current || curStatus === 'countdown' || curStatus === 'tracking',
              lat: validLoc ? validLoc.lat : null,
              lng: validLoc ? validLoc.lng : null,
              heading: !timerMode && typeof headingRef.current === 'number' && Number.isFinite(headingRef.current) ? Math.round(headingRef.current) : null,
              accuracy: !timerMode && typeof accuracyRef.current === 'number' && Number.isFinite(accuracyRef.current) ? Math.round(accuracyRef.current * 10) / 10 : null,
              locationUpdatedAt: validLoc ? now : null,
              clientUpdatedAt: now,
              serverUpdatedAt: serverTimestamp(),
              distance: timerMode ? 0 : totalDistanceRef.current,
              pace: paceVal,
              speedKmh,
              movingTime: movingTimeRef.current,
              steps: stepCountRef.current,
              cadence: cadenceRef.current,
              routePointCount: myDuoRoutePointsRef.current.length,
              latestChunkIndex,
              recentPoints,
            },
            { merge: true }
          ),
        ];

        for (const chunk of chunksToWrite) {
          writes.push(
            setDoc(
              doc(myChunksCol, `chunk_${chunk.chunkIndex}`),
              {
                chunkIndex: chunk.chunkIndex,
                startPointIndex: chunk.startPointIndex,
                startSeq: chunk.startSeq,
                endSeq: chunk.endSeq,
                seq: chunk.endSeq,
                points: chunk.points,
                updatedAt: serverTimestamp(),
                clientUpdatedAt: now,
              },
              { merge: true }
            )
          );
        }

        await Promise.all(writes);
        myLastFlushedRouteCountRef.current = nextFlushedCount;
      } catch (e) {
        console.warn("Duo isolated telemetry beacon error:", e);
      }
    };

    transmitBeaconRef.current = transmitBeacon;
    transmitBeacon(true);

    // Periodic heartbeat every 2.0s (avoids false offline while keeping Firestore writes bounded)
    const interval = setInterval(() => {
      transmitBeacon(document.visibilityState === 'visible');
    }, 2000);

    const handleVisibilityChange = () => {
      transmitBeacon(document.visibilityState === 'visible');
    };
    const handleOnlineReconnect = () => {
      transmitBeacon(document.visibilityState === 'visible');
    };
    const handleBeforeUnload = () => {
      transmitBeacon(false);
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnlineReconnect);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);

    // Helper to rebuild partner's ordered route from incremental chunks + live recent tail
    const refreshMergedPartnerRoute = (recentPts?: DuoRoutePoint[]) => {
      const merged = mergeIncrementalRouteChunks(
        partnerRouteChunksRef.current,
        recentPts ?? partnerTelemetryRef.current?.recentPoints ?? []
      );
      if (merged.length > 0) {
        setPartnerRoute(merged.map((p) => ({ lat: p.lat, lng: p.lng })));
      }
    };

    // 1. SHARED SESSION HEADER LISTENER (duoSessions/{duoRunId})
    const unsubSession = onSnapshot(
      sessionRef,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as any;
        const now = Date.now();
        const remoteState = normalizeDuoSessionState(data.state || data.status);
        const runInstanceId = typeof data.runInstanceId === 'string' ? data.runInstanceId : '';

        // Synchronized idempotent CANCEL
        if (
          remoteState === 'cancelled' &&
          (data.cancelledAt || 0) >= sessionMountTimeRef.current - 5000
        ) {
          const cancelKey = runInstanceId || `cancel_${data.cancelledAt || 0}`;
          const curStatus = statusRef.current;
          if (
            (curStatus === 'tracking' || curStatus === 'paused' || curStatus === 'countdown') &&
            duoLifecycleGuardRef.current.claimCancel(cancelKey)
          ) {
            if (data.cancelledBy && data.cancelledBy !== myUid) {
              setPartnerOfflineNotice(
                `${data.cancelledByName || selectedPartner.name || 'Your partner'} cancelled the Duo session.`
              );
              setTimeout(() => setPartnerOfflineNotice(null), 6000);
            }
            handleResetRef.current?.();
            return;
          }
        }

        // Synchronized idempotent FINISH
        if (
          remoteState === 'finished' &&
          (data.finishedAt || 0) >= sessionMountTimeRef.current - 5000
        ) {
          const finishKey = runInstanceId || `finish_${data.finishedAt || 0}`;
          const curStatus = statusRef.current;
          if (
            (curStatus === 'tracking' || curStatus === 'paused') &&
            duoLifecycleGuardRef.current.claimFinish(finishKey)
          ) {
            if (data.finishedBy && data.finishedBy !== myUid) {
              setCheerFeedback(
                `${data.finishedByName || selectedPartner.name || 'Your partner'} finished the Duo session! Saving your record.`
              );
              setTimeout(() => setCheerFeedback(null), 5000);
              handleFinishRef.current?.(false);
            }
            return;
          }
        }

        // Partner unavailable notice
        if (
          data.unavailableNotice &&
          data.unavailableNotice.toUserId === myUid &&
          (data.unavailableNotice.time || 0) > sessionMountTimeRef.current - 10000
        ) {
          setPartnerUnavailableMsg(
            data.unavailableNotice.message || `${selectedPartner.name} is not available right now`
          );
          setUserReadyToStart(false);
          userReadyToStartRef.current = false;
          setPartnerReadyToStart(false);
        }

        // Mutual ready flags (only treat partner's ready bit as active when header isn't stale/terminal)
        const isHeaderStale = isStaleDuoSessionHeader(data, now);
        const isTerminalHeader = remoteState === 'finished' || remoteState === 'cancelled';
        const partnerConfirmed = Boolean(
          !isTerminalHeader &&
            (!isHeaderStale || remoteState === 'ready') &&
            (data.readyMap?.[partnerUid] === true || data.confirmations?.[partnerUid] === true) &&
            (remoteState === 'waiting_for_partner' || remoteState === 'countdown' || remoteState === 'active')
        );
        setPartnerReadyToStart(partnerConfirmed);

        const myReadyInHeader = Boolean(
          !isTerminalHeader &&
            !isHeaderStale &&
            (data.readyMap?.[myUid] === true || data.confirmations?.[myUid] === true)
        );

        // Sync shared Duo activity selection before start
        if (
          !eventId &&
          statusRef.current === 'ready' &&
          partnerConfirmed &&
          !userReadyToStartRef.current &&
          isValidMapActivityId(data.activityType) &&
          data.activityType !== activityTypeRef.current
        ) {
          setActivityType(data.activityType);
          activityTypeRef.current = data.activityType;
        }

        // Prompt chime when partner becomes ready first
        if (
          partnerConfirmed &&
          !prevPartnerReadyToStartRef.current &&
          !userReadyToStartRef.current &&
          statusRef.current === 'ready'
        ) {
          playPartnerReadySound();
        }
        prevPartnerReadyToStartRef.current = partnerConfirmed;

        // Deterministic tie-breaker: if both ready bits became true simultaneously in waiting_for_partner,
        // the lexicographically smaller UID atomically promotes the session to countdown so neither device stalls.
        if (
          myReadyInHeader &&
          partnerConfirmed &&
          remoteState === 'waiting_for_partner' &&
          statusRef.current === 'ready' &&
          myUid < partnerUid
        ) {
          const chosenMeta = getMapActivityMeta(activityTypeRef.current);
          runTransaction(db, async (tx) => {
            const freshSnap = await tx.get(sessionRef);
            const freshData = freshSnap.exists() ? (freshSnap.data() as Record<string, any>) : null;
            const resolution = resolveDuoStartTransaction({
              myUid,
              partnerUid,
              duoRunId,
              myDisplayName: auth.currentUser?.displayName || 'Runner',
              existing: freshData,
              activityType: chosenMeta.id,
              activityLabel: chosenMeta.label,
              trackingMode: chosenMeta.trackingMode,
              partnerTelemetryReady: true,
              partnerTelemetryHeartbeatMs: partnerLastPingRef.current || Date.now(),
              nowMs: Date.now(),
            });
            if (resolution.action === 'start_countdown') {
              tx.set(sessionRef, { ...resolution.headerPayload, updatedAt: serverTimestamp() }, { merge: true });
            }
          }).catch(() => {});
        }

        // Shared synchronized countdown & reconnect recovery (no duplicate starts, never hijacks into stale sessions)
        const countdownStartAt = typeof data.countdownStartAt === 'number' ? data.countdownStartAt : null;
        const savedLocalRun = getActiveRunSession(myUid);
        const recoveryAction = shouldAutoRecoverDuoSession({
          header: data,
          myUid,
          userReadyToStart: userReadyToStartRef.current,
          localStatus: statusRef.current,
          sessionMountTimeMs: sessionMountTimeRef.current,
          localActiveRunInstanceId: savedLocalRun?.duoRunInstanceId || null,
          partnerTelemetryHeartbeatMs: partnerLastPingRef.current || null,
          partnerTelemetryStatus: partnerTelemetryRef.current?.status || null,
          guard: duoLifecycleGuardRef.current,
          nowMs: now,
        });

        if (recoveryAction === 'recover_countdown' && countdownStartAt) {
          if (!isTimerOnlyActivityRef.current && isLocationDeniedRef.current && !isLocationAlreadyEnabledRef.current) {
            setShowLocationRequiredModal(true);
            return;
          }
          if (duoLifecycleGuardRef.current.claimCountdown(runInstanceId)) {
            duoRunInstanceIdRef.current = runInstanceId;
            sharedCountdownStartAtRef.current = countdownStartAt;
            const calc = computeSynchronizedCountdown({ countdownStartAt, durationSec: 3, nowMs: now });
            setStatus('countdown');
            setCountdown(calc.remainingSec);
          }
        } else if (recoveryAction === 'recover_active' && countdownStartAt) {
          // Reconnecting participant recovers live active session cleanly without sending a duplicate ready/start
          if (duoLifecycleGuardRef.current.claimActiveStart(runInstanceId)) {
            duoRunInstanceIdRef.current = runInstanceId;
            sharedCountdownStartAtRef.current = countdownStartAt;
            const elapsedSec = Math.max(0, Math.floor((now - (countdownStartAt + 3000)) / 1000));
            accumulatedSecondsRef.current = elapsedSec;
            activeSegmentStartTimeRef.current = now;
            movingTimeRef.current = elapsedSec;
            setMovingTime(elapsedSec);
            setStatus('tracking');
          }
        }

        // Incoming ready buzz
        if (
          data.readyPing &&
          data.readyPing.fromUid &&
          data.readyPing.fromUid !== myUid &&
          now - (data.readyPing.time || 0) < 12000
        ) {
          setPartnerBuzz(data.readyPing);
          setTimeout(() => setPartnerBuzz(null), 6000);
        }

        // Incoming cheer
        if (
          data.lastCheer &&
          data.lastCheer.from !== (auth.currentUser?.displayName || 'Runner') &&
          now - (data.lastCheer.time || 0) < 8000
        ) {
          setIncomingCheer(data.lastCheer);
          setTimeout(() => setIncomingCheer(null), 5000);
        }

        // Shared Duo destination pin sync (GPS activities only)
        if (!isTimerOnlyActivityRef.current) {
          const remotePin = data.pinnedDestination;
          if (remotePin && isValidCoordinate(remotePin.lat, remotePin.lng)) {
            const pinTime = typeof remotePin.pinnedAt === 'number' ? remotePin.pinnedAt : 0;
            const isFreshPin = pinTime === 0 || now - pinTime < 2 * 60 * 60 * 1000 || statusRef.current === 'tracking';
            if (isFreshPin && pinTime > lastSyncedPinTimestampRef.current) {
              lastSyncedPinTimestampRef.current = pinTime;
              const syncedDest: PinnedDestination = {
                lat: remotePin.lat,
                lng: remotePin.lng,
                name: typeof remotePin.name === 'string' && remotePin.name.trim() ? remotePin.name : 'Duo Destination',
                pinnedByUid: remotePin.pinnedByUid,
                pinnedByName: remotePin.pinnedByName || selectedPartner.name,
                pinnedAt: pinTime || now,
              };
              setPinnedDestination(syncedDest);
              pinnedDestinationRef.current = syncedDest;
              setIsPinnedPopupVisible(true);
              setHasArrivedAtDestination(false);
              const myOrigin = liveLocationRef.current || rawGpsCoordsRef.current;
              computeShortestRouteToPin(myOrigin, syncedDest, { fitMap: true });

              if (remotePin.pinnedByUid && remotePin.pinnedByUid !== myUid) {
                setCheerFeedback(
                  `${syncedDest.pinnedByName || selectedPartner.name} pinned ${syncedDest.name} as your Duo route!`
                );
                setTimeout(() => setCheerFeedback(null), 5000);
              }
            }
          } else if (
            remotePin === null &&
            typeof data.pinnedClearedAt === 'number' &&
            data.pinnedClearedAt > lastSyncedPinTimestampRef.current
          ) {
            lastSyncedPinTimestampRef.current = data.pinnedClearedAt;
            if (pinnedDestinationRef.current) {
              setPinnedDestination(null);
              pinnedDestinationRef.current = null;
              setIsPinnedPopupVisible(false);
              setDestinationRoute(null);
              setHasArrivedAtDestination(false);
            }
          }
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `duoSessions/${duoRunId}`);
      }
    );

    // 2. PARTNER'S ISOLATED TELEMETRY LISTENER (duoSessions/{duoRunId}/participants/{partnerUid})
    const unsubPartnerTelemetry = onSnapshot(
      partnerParticipantRef,
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data() as any;
        const serverMs = toEpochMs(d.serverUpdatedAt);
        const clientMs = typeof d.clientUpdatedAt === 'number' ? d.clientUpdatedAt : Date.now();
        const locMs = typeof d.locationUpdatedAt === 'number' ? d.locationUpdatedAt : serverMs || null;

        const incoming: DuoParticipantTelemetry = {
          uid: partnerUid,
          name: typeof d.name === 'string' ? d.name : selectedPartner.name,
          photoUrl: typeof d.photoUrl === 'string' ? d.photoUrl : selectedPartner.photoUrl,
          seq: typeof d.seq === 'number' ? d.seq : 0,
          status: normalizeDuoSessionState(d.status),
          isAppOpen: d.isAppOpen !== false,
          readyToStart: typeof d.readyToStart === 'boolean' ? d.readyToStart : undefined,
          lat: isValidCoordinate(d.lat, d.lng) ? d.lat : null,
          lng: isValidCoordinate(d.lat, d.lng) ? d.lng : null,
          heading: typeof d.heading === 'number' && Number.isFinite(d.heading) ? d.heading : null,
          accuracy: typeof d.accuracy === 'number' && Number.isFinite(d.accuracy) ? d.accuracy : null,
          locationUpdatedAt: locMs,
          clientUpdatedAt: clientMs,
          serverUpdatedAtMs: serverMs,
          distance: typeof d.distance === 'number' && Number.isFinite(d.distance) ? d.distance : 0,
          pace: typeof d.pace === 'number' && Number.isFinite(d.pace) ? d.pace : 0,
          speedKmh: typeof d.speedKmh === 'number' && Number.isFinite(d.speedKmh) ? d.speedKmh : 0,
          movingTime: typeof d.movingTime === 'number' && Number.isFinite(d.movingTime) ? d.movingTime : 0,
          steps: typeof d.steps === 'number' && Number.isFinite(d.steps) ? d.steps : 0,
          cadence: typeof d.cadence === 'number' && Number.isFinite(d.cadence) ? d.cadence : 0,
          routePointCount: typeof d.routePointCount === 'number' ? d.routePointCount : 0,
          latestChunkIndex: typeof d.latestChunkIndex === 'number' ? d.latestChunkIndex : -1,
          recentPoints: Array.isArray(d.recentPoints) ? d.recentPoints : [],
        };

        // Strict monotonic seq / timestamp check prevents delayed updates from moving partner backward
        if (!shouldAcceptTelemetryUpdate(partnerTelemetryRef.current, incoming)) {
          return;
        }
        partnerTelemetryRef.current = incoming;

        const effectiveHeartbeatMs = serverMs || clientMs;
        partnerLastPingRef.current = effectiveHeartbeatMs;
        partnerIsAppOpenRef.current = incoming.isAppOpen;

        if (incoming.lat !== null && incoming.lng !== null) {
          setPartnerExactLocation({ lat: incoming.lat, lng: incoming.lng });
          const effectiveLocMs = incoming.locationUpdatedAt || effectiveHeartbeatMs;
          partnerLastLocationMsRef.current = effectiveLocMs;
          setPartnerLastLocationMs(effectiveLocMs);
        }
        if (incoming.heading !== null) {
          setPartnerHeading(incoming.heading);
        }

        setPartnerDistance(incoming.distance);
        partnerDistanceRef.current = incoming.distance;
        setPartnerPace(incoming.pace);
        partnerPaceRef.current = incoming.pace;
        partnerDataStepsRef.current = incoming.steps;
        setPartnerStepCount(incoming.steps);
        partnerDataCadenceRef.current = incoming.cadence;
        setPartnerCadence(incoming.cadence);

        if (!isTimerOnlyActivityRef.current) {
          refreshMergedPartnerRoute(incoming.recentPoints);
        }

        // Update connectivity immediately on fresh telemetry
        const assessment = classifyPartnerConnection({
          lastHeartbeatMs: effectiveHeartbeatMs,
          lastLocationMs: partnerLastLocationMsRef.current,
          isAppOpen: incoming.isAppOpen,
          nowMs: Date.now(),
        });
        setPartnerConnectionStatus(assessment.status);
        setIsPartnerLive(assessment.status === 'connected');
        setIsPartnerLocationStale(assessment.isLocationStale);
        setPartnerLastUpdateLabel(assessment.lastUpdateAgoLabel);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `duoSessions/${duoRunId}/participants/${partnerUid}`);
      }
    );

    // 3. PARTNER'S INCREMENTAL ROUTE CHUNKS LISTENER (recovers complete partner route on reconnect)
    const unsubPartnerChunks = onSnapshot(
      partnerChunksCol,
      (snap) => {
        if (isTimerOnlyActivityRef.current) return;
        let changed = false;
        snap.forEach((docSnap) => {
          const data = docSnap.data() as any;
          if (typeof data.chunkIndex === 'number' && Array.isArray(data.points)) {
            partnerRouteChunksRef.current.set(data.chunkIndex, {
              chunkIndex: data.chunkIndex,
              startPointIndex:
                typeof data.startPointIndex === 'number'
                  ? data.startPointIndex
                  : data.chunkIndex * DUO_CHUNK_SIZE,
              startSeq: typeof data.startSeq === 'number' ? data.startSeq : 0,
              endSeq: typeof data.endSeq === 'number' ? data.endSeq : 0,
              points: data.points,
              updatedAtMs: toEpochMs(data.updatedAt) ?? data.clientUpdatedAt,
            });
            changed = true;
          }
        });
        if (changed) {
          refreshMergedPartnerRoute();
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `duoSessions/${duoRunId}/participants/${partnerUid}/routeChunks`);
      }
    );

    // 4. LISTEN FOR IGNORED / DECLINED INVITE REQUESTS
    const qPartnerReq = query(
      collection(db, 'requests'),
      where('fromUserId', '==', myUid),
      where('toUserId', '==', partnerUid)
    );
    const unsubPartnerReq = onSnapshot(
      qPartnerReq,
      (snap) => {
        snap.forEach((d) => {
          const rdata = d.data();
          const isUnavailable = rdata.status === 'ignored' || rdata.status === 'declined' || Boolean(rdata.unavailable);
          const eventTime = rdata.ignoredAt || rdata.declinedAt || 0;
          if (isUnavailable && eventTime > sessionMountTimeRef.current - 10000) {
            setPartnerUnavailableMsg(rdata.unavailableMessage || `${selectedPartner.name} is not available right now`);
            setUserReadyToStart(false);
            userReadyToStartRef.current = false;
            setPartnerReadyToStart(false);
          }
        });
      },
      (err) => {
        console.warn('Partner request listener notice:', err);
      }
    );

    // 5. CONNECTION & STALENESS WATCHDOG (hysteresis prevents false offline; NEVER fabricates fake partner stats/route!)
    const watchdogInterval = setInterval(() => {
      const now = Date.now();
      const assessment = classifyPartnerConnection({
        lastHeartbeatMs: partnerLastPingRef.current || null,
        lastLocationMs: partnerLastLocationMsRef.current,
        isAppOpen: partnerIsAppOpenRef.current,
        nowMs: now,
      });

      setPartnerConnectionStatus(assessment.status);
      setIsPartnerLive(assessment.status === 'connected');
      setIsPartnerLocationStale(assessment.isLocationStale);
      setPartnerLastUpdateLabel(assessment.lastUpdateAgoLabel);

      const firstName = selectedPartner.name.split(' ')[0];
      if (wasPartnerOnlineRef.current === true && assessment.status === 'offline') {
        setPartnerOfflineNotice(`${firstName} appears offline (last update ${assessment.lastUpdateAgoLabel}). Last known position marked stale.`);
      } else if (wasPartnerOnlineRef.current === false && assessment.status === 'connected') {
        setPartnerOfflineNotice(`${firstName} reconnected!`);
        setTimeout(() => setPartnerOfflineNotice(null), 3500);
      }
      wasPartnerOnlineRef.current = assessment.status === 'connected';
    }, 1500);

    return () => {
      transmitBeaconRef.current = null;
      clearInterval(interval);
      clearInterval(watchdogInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnlineReconnect);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
      if ((statusRef.current as string) !== 'finished' && statusRef.current !== 'summary') {
        transmitBeacon(false);
      }
      unsubSession();
      unsubPartnerTelemetry();
      unsubPartnerChunks();
      unsubPartnerReq();
    };
  }, [mode, selectedPartner?.id]);

  // Handle sending an interactive cheer to duo partner
  const handleSendCheer = async (icon: string, text: string) => {
    if (!auth.currentUser || !selectedPartner) return;
    const myUid = auth.currentUser.uid;
    const partnerUid = selectedPartner.id;
    const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
    const participants = getSortedParticipants(myUid, partnerUid);
    const runsDocRef = doc(db, 'runs', duoRunId);
    const sessionRef = doc(db, 'duoSessions', duoRunId);
    const cheerPayload = {
      participants,
      lastCheer: {
        from: auth.currentUser.displayName || 'Your Partner',
        icon,
        text,
        time: Date.now()
      },
      updatedAt: serverTimestamp(),
    };
    try {
      await Promise.all([
        setDoc(runsDocRef, cheerPayload, { merge: true }),
        setDoc(sessionRef, cheerPayload, { merge: true })
      ]);
      setCheerFeedback(`Sent ${icon} cheer!`);
      setTimeout(() => setCheerFeedback(null), 2500);
    } catch (e) {
      console.error("Failed to send cheer:", e);
    }
  };

  // 1. HARDWARE-ACCURATE GPS GEOLOCATION, KALMAN SMOOTHING, VELOCITY-SPACE PACE & SENSOR-FUSED VEHICLE ENGINE
  const handlePositionUpdate = useCallback((pos: GeolocationPosition) => {
    const rawLat = pos.coords.latitude;
    const rawLng = pos.coords.longitude;
    const { speed, accuracy: acc, heading: rawHeading } = pos.coords;
    const wallNow = Date.now();
    // Use GNSS hardware timestamp when sane (eliminates JS callback scheduling jitter from dt)
    const now =
      typeof pos.timestamp === 'number' &&
      pos.timestamp > 0 &&
      Math.abs(wallNow - pos.timestamp) < 60000
        ? pos.timestamp
        : wallNow;
    const currentAcc = (typeof acc === 'number' && !isNaN(acc) && acc > 0) ? acc : 8;

    // Cache raw hardware GPS — current runner location ALWAYS uses genuine device GPS
    rawGpsCoordsRef.current = { lat: rawLat, lng: rawLng };
    lastGpsFixTimestampRef.current = wallNow;

    const latitude = rawLat;
    const longitude = rawLng;
    
    const validChipSpeed = typeof speed === 'number' && !isNaN(speed) && speed >= 0 ? speed : null;
    const validChipHeading = typeof rawHeading === 'number' && !isNaN(rawHeading) && rawHeading >= 0 ? rawHeading : null;

    // Direct hardware accuracy (also refined by EKF posterior uncertainty)
    setAccuracy(currentAcc);

    // When moving (> 0.8 m/s), GPS satellite heading / trajectory course is the gold standard.
    // When stationary, deviceorientation magnetometer compass keeps the heading orientation.
    const isRunnerMoving = (validChipSpeed !== null && validChipSpeed >= 0.8) || isMovingRef.current;
    const hasFreshDeviceOrientation = (performance.now() - lastDeviceOrientationTimeRef.current) < 2500;

    if (validChipHeading !== null) {
      if (isRunnerMoving || !hasFreshDeviceOrientation) {
        const rounded = Math.round(((validChipHeading % 360) + 360) % 360);
        setHeading(rounded);
        headingRef.current = rounded;
        compassFilterRef.current.reset(rounded);
        if (isHeadingFollowActiveRef.current) {
          targetMapRotationRef.current = rounded;
        }
      }
    } else if ((isRunnerMoving || !hasFreshDeviceOrientation) && liveLocationRef.current) {
      const dLat = latitude - liveLocationRef.current.lat;
      const dLng = longitude - liveLocationRef.current.lng;
      if (Math.hypot(dLat, dLng) > 0.00003) {
        const kinematicHeading = Math.round(calculateBearing(liveLocationRef.current.lat, liveLocationRef.current.lng, latitude, longitude));
        setHeading(kinematicHeading);
        headingRef.current = kinematicHeading;
        compassFilterRef.current.reset(kinematicHeading);
        if (isHeadingFollowActiveRef.current) {
          targetMapRotationRef.current = kinematicHeading;
        }
      }
    }

    setGpsState('locked');
    setGpsErrorMessage(null);
    setLocationPermissionStatus('granted');
    try {
      localStorage.setItem('rt_location_enabled', 'true');
      const uid = auth.currentUser?.uid;
      if (uid) localStorage.setItem(`rt_last_location:${uid}`, JSON.stringify({ lat: latitude, lng: longitude }));
    } catch {}
    setShowLocationRequiredModal(false);

    // Pre-start / Ready state: continuously fuse incoming fixes with 4-state Extended Kalman Filter (ZUPT + covariance convergence)
    if (!isTrackingRef.current) {
      if (!gpsKalmanRef.current.isInitialized() || !stationaryAnchorRef.current) {
        gpsKalmanRef.current.reset(latitude, longitude, currentAcc, now, validChipSpeed ?? 0, validChipHeading);
        stationaryAnchorRef.current = { lat: latitude, lng: longitude };
        anchorAccuracyRef.current = currentAcc;
        liveLocationRef.current = { lat: latitude, lng: longitude };
        setLiveLocation({ lat: latitude, lng: longitude });
        setRoute([{ lat: latitude, lng: longitude }]);
        lastPointRef.current = { lat: latitude, lng: longitude, time: now, speed };
        setSmoothedAccuracy(Math.round(currentAcc));
      } else {
        const filtered = gpsKalmanRef.current.process(
          latitude,
          longitude,
          currentAcc,
          now,
          validChipSpeed,
          validChipHeading
        );
        setSmoothedAccuracy(Math.round(filtered.estimatedAccuracyMeters));

        if (filtered.mahalanobisSq <= 9.21 || currentAcc <= 14) {
          stationaryAnchorRef.current = { lat: filtered.lat, lng: filtered.lng };
          anchorAccuracyRef.current = Math.min(anchorAccuracyRef.current, currentAcc);
          liveLocationRef.current = { lat: filtered.lat, lng: filtered.lng };
          setLiveLocation({ lat: filtered.lat, lng: filtered.lng });
          setRoute([{ lat: filtered.lat, lng: filtered.lng }]);
          lastPointRef.current = { lat: filtered.lat, lng: filtered.lng, time: now, speed };
        }
      }
      if (!detectedLocationName) {
        reverseGeocode(latitude, longitude);
      }
      return;
    }

    // Timer-only sports do not record GPS distance, routes, or vehicle speed alerts
    if (getMapActivityMeta(activityTypeRef.current).trackingMode === 'timer') {
      return;
    }

    if (isPausedRef.current) {
      if (liveLocationRef.current) {
        stationaryAnchorRef.current = { ...liveLocationRef.current };
      }
      consecutiveMovementFixesRef.current = 0;
      lastRouteBearingRef.current = null;
      updateIsMoving(false);
      return;
    }

    // Discard truly unusable coarse fixes (> 42m) while letting EKF covariance-weight moderate ones
    if (currentAcc > 42) {
      return;
    }

    if (!lastPointRef.current || !stationaryAnchorRef.current) {
      lastPointRef.current = { lat: latitude, lng: longitude, time: now, speed };
      stationaryAnchorRef.current = { lat: latitude, lng: longitude };
      gpsKalmanRef.current.reset(latitude, longitude, currentAcc, now);
      liveLocationRef.current = { lat: latitude, lng: longitude };
      setLiveLocation({ lat: latitude, lng: longitude });
      setRoute([{ lat: latitude, lng: longitude }]);
      setSmoothedAccuracy(Math.round(currentAcc));
      return;
    }

    const prev = lastPointRef.current;
    // Ignore stale/duplicate cached GNSS timestamps re-emitted by mobile OS
    if (now <= prev.time) {
      return;
    }

    const anchor = stationaryAnchorRef.current;
    const rawDeltaKm = getDistanceFromLatLonInKm(prev.lat, prev.lng, latitude, longitude);
    const rawDeltaMeters = rawDeltaKm * 1000;
    const distFromAnchorMeters = getDistanceFromLatLonInKm(anchor.lat, anchor.lng, latitude, longitude) * 1000;
    const timeDiffSec = Math.max(0.25, (now - prev.time) / 1000);

    // Raw kinematic speed in km/h from consecutive GPS coordinates
    const deltaSpeedKmh = rawDeltaKm / (timeDiffSec / 3600);
    // Hardware Geolocation API Doppler speed (m/s) if provided by device GNSS chip
    const hasValidChipNumber = typeof speed === 'number' && !isNaN(speed) && speed >= 0;
    const hasActiveChipSpeed = hasValidChipNumber && speed >= 0.55;
    const isExplicitlyStationaryChip = hasValidChipNumber && speed < 0.42;
    const gpsChipSpeedKmh = hasValidChipNumber ? speed * 3.6 : null;

    // Gather live hardware accelerometer telemetry (last 6s) for multi-signal vehicle fusion
    const recentMotionSamples = motionImpactBufferRef.current.filter((s) => wallNow - s.t <= 6000);
    const hasActiveMotionSensor = recentMotionSamples.length >= 20;
    let motionImpactStdDev = 0;
    if (hasActiveMotionSensor) {
      const mean = recentMotionSamples.reduce((accSum, s) => accSum + s.mag, 0) / recentMotionSamples.length;
      const variance =
        recentMotionSamples.reduce((accSum, s) => accSum + (s.mag - mean) * (s.mag - mean), 0) /
        recentMotionSamples.length;
      motionImpactStdDev = Math.sqrt(variance);
    }
    const recentSteps = recentStepTimestampsRef.current.filter((t) => wallNow - t <= 8000);
    const recentCadenceSpm = recentSteps.length > 0 ? (recentSteps.length / 8) * 60 : 0;

    const activeActivityMeta = getMapActivityMeta(activityTypeRef.current);

    // 1. MULTI-SIGNAL VEHICLE MOVEMENT & TELEPORT GLITCH EVALUATION
    // Vehicle detection runs ONLY for on-foot activities (Running, Jogging, Walking, Trail Run, Hiking).
    // For cycling, bike riding, MTB, e-bike, skating, and road drive, vehicle detection is disabled.
    if (activeActivityMeta.detectVehicleMovement) {
      const vehicleEval = vehicleDetectorRef.current.evaluate({
        lat: latitude,
        lng: longitude,
        timestampMs: now,
        deltaMeters: rawDeltaMeters,
        dtSec: timeDiffSec,
        deltaSpeedKmh,
        chipSpeedKmh: gpsChipSpeedKmh,
        accuracyMeters: currentAcc,
        recentCadenceSpm,
        hasActiveMotionSensor,
        motionImpactStdDev,
      });

      if (vehicleEval.isGlitchTeleport) {
        // Single-point impossible GPS teleport warp: discard without polluting distance or pace
        lastPointRef.current = { lat: latitude, lng: longitude, time: now, speed };
        gpsKalmanRef.current.reset(latitude, longitude, currentAcc, now);
        return;
      }

      if (vehicleEval.isVehicleConfirmed) {
        // Freeze moving-time accumulation so vehicle travel NEVER corrupts Average Pace
        if (!isAutoPausedRef.current && activeSegmentStartTimeRef.current !== null) {
          accumulatedSecondsRef.current += (wallNow - activeSegmentStartTimeRef.current) / 1000;
          activeSegmentStartTimeRef.current = null;
          isAutoPausedRef.current = true;
        }

        const exactMovingSecs = accumulatedSecondsRef.current;
        const currentAvgPace = calculateAccurateAveragePace(totalDistanceRef.current, exactMovingSecs);
        const instantVehiclePace = vehicleEval.verifiedSpeedKmh > 0 ? 60 / vehicleEval.verifiedSpeedKmh : 0;

        if (vehicleEval.detectionTier !== 'none') {
          const limitViolation = checkRunningHumanLimits({
            distanceKm: totalDistanceRef.current,
            instantSpeedKmh: vehicleEval.verifiedSpeedKmh,
            windowAvgSpeedKmh: vehicleEval.windowAvgSpeedKmh,
            avgPaceMinPerKm: currentAvgPace,
            instantPaceMinPerKm: instantVehiclePace,
            sustainedCount: vehicleEval.sustainedCount,
            sustainedDistanceMeters: vehicleEval.sustainedDistanceMeters,
            sustainedDurationSec: vehicleEval.sustainedDurationSec,
            straightnessRatio: vehicleEval.straightnessRatio,
            detectionTier: vehicleEval.detectionTier,
            gpsAccuracy: currentAcc,
          });

          if (limitViolation && limitViolation.isViolation) {
            lastVehicleViolationRef.current = limitViolation;
            vehicleMovementEncounteredRef.current = true;
            setHumanLimitWarning(limitViolation);
            setHasHumanLimitViolation(true);
          }
        }

        // Keep map cursor updated smoothly, but DO NOT add vehicle distance or vehicle pace
        liveLocationRef.current = { lat: latitude, lng: longitude };
        setLiveLocation({ lat: latitude, lng: longitude });
        lastPointRef.current = { lat: latitude, lng: longitude, time: now, speed };
        stationaryAnchorRef.current = { lat: latitude, lng: longitude };
        gpsKalmanRef.current.reset(latitude, longitude, currentAcc, now);
        paceEstimatorRef.current.reset();
        setCurrentPace(0);
        return;
      }

      if (vehicleEval.shouldAutoClearWarning) {
        setHumanLimitWarning(prevWarn => (prevWarn?.type === 'bike_vehicle_speed' ? null : prevWarn));
      }
    } else {
      // Vehicle / wheeled ride activity: only discard impossible GPS teleport warps
      const impossibleTeleportSpeedKmh = Math.max(220, activeActivityMeta.maxSpeedKmh * 1.4);
      if (deltaSpeedKmh > impossibleTeleportSpeedKmh && rawDeltaMeters > 120 && timeDiffSec < 4) {
        lastPointRef.current = { lat: latitude, lng: longitude, time: now, speed };
        gpsKalmanRef.current.reset(latitude, longitude, currentAcc, now);
        return;
      }
    }

    // 2. HARDWARE CHIP EXPLICIT STATIONARY OVERRIDE
    // If hardware GNSS Doppler chip explicitly indicates stationary (< 0.42 m/s, i.e. < 1.5 km/h):
    if (isExplicitlyStationaryChip) {
      consecutiveMovementFixesRef.current = 0;
      if (wallNow - lastMovementTimeRef.current > 3000) {
        updateIsMoving(false);
        setCurrentPace(0);
        paceEstimatorRef.current.reset();
      }
      // Stationary: lock position & distance completely
      return;
    }

    // 3. ACCURACY-ADAPTIVE GEOMETRIC DEAD-BAND FILTER (using live isMovingRef, never stale state)
    let isRealMovement = false;
    const maxAllowedSpeedKmh = activeActivityMeta.maxSpeedKmh;

    if (isMovingRef.current) {
      // Currently actively moving: accuracy-adaptive displacement threshold prevents low-grade GPS zig-zag
      const minActiveMeters =
        currentAcc <= 8 ? 1.4 : currentAcc <= 15 ? 2.2 : Math.max(3.2, currentAcc * 0.24);
      if (hasActiveChipSpeed && rawDeltaMeters >= minActiveMeters) {
        isRealMovement = true;
      } else if (rawDeltaMeters >= Math.max(2.0, minActiveMeters) && deltaSpeedKmh >= 1.8 && deltaSpeedKmh <= maxAllowedSpeedKmh) {
        isRealMovement = true;
      } else if (wallNow - lastMovementTimeRef.current > 3500) {
        // Came to a stop (e.g. traffic light)
        updateIsMoving(false);
        stationaryAnchorRef.current = { lat: liveLocationRef.current?.lat || latitude, lng: liveLocationRef.current?.lng || longitude };
        setCurrentPace(0);
        paceEstimatorRef.current.reset();
        consecutiveMovementFixesRef.current = 0;
        lastRouteBearingRef.current = null;
      }
    } else {
      // Currently stationary: require breaking out of the GPS noise bubble
      const breakoutRadiusMeters = Math.max(5.5, Math.min(15.0, currentAcc * 0.68));

      const isPotentialMovement =
        (hasActiveChipSpeed && distFromAnchorMeters >= 2.8) ||
        (distFromAnchorMeters >= breakoutRadiusMeters && deltaSpeedKmh >= 2.2 && deltaSpeedKmh <= maxAllowedSpeedKmh);

      if (isPotentialMovement) {
        consecutiveMovementFixesRef.current += 1;
        // Require 2 consecutive confirming fixes unless hardware Doppler confirms strong forward motion (>= 0.85 m/s)
        if ((hasActiveChipSpeed && (speed as number) >= 0.85) || consecutiveMovementFixesRef.current >= 2) {
          isRealMovement = true;
          consecutiveMovementFixesRef.current = 0;
          stationaryAnchorRef.current = { lat: latitude, lng: longitude };
        }
      } else {
        consecutiveMovementFixesRef.current = 0;
      }
    }

    if (isRealMovement) {
      // Resume moving-time clock immediately if previously auto-paused at a stop or vehicle block
      if (isAutoPausedRef.current || activeSegmentStartTimeRef.current === null) {
        activeSegmentStartTimeRef.current = wallNow;
        isAutoPausedRef.current = false;
      }

      // Compute forward kinematic bearing from GPS coordinates (fallback if device orientation unavailable)
      if (prev && rawDeltaMeters >= 1.5 && !hasFreshDeviceOrientation) {
        const trajectoryBearing = calculateBearing(prev.lat, prev.lng, latitude, longitude);
        if (!isNaN(trajectoryBearing)) {
          if (typeof rawHeading === 'number' && !isNaN(rawHeading) && rawHeading >= 0) {
            const rounded = Math.round(((rawHeading % 360) + 360) % 360);
            setHeading(rounded);
            headingRef.current = rounded;
            if (isHeadingFollowActiveRef.current) {
              targetMapRotationRef.current = rounded;
            }
          } else {
            const rounded = Math.round(((trajectoryBearing % 360) + 360) % 360);
            setHeading(rounded);
            headingRef.current = rounded;
            if (isHeadingFollowActiveRef.current) {
              targetMapRotationRef.current = rounded;
            }
          }
        }
      }

      // 4. 4-STATE EXTENDED KALMAN FILTER (ENU position + velocity + nonlinear Doppler speed & course Jacobians)
      const prevFiltered = liveLocationRef.current || { lat: prev.lat, lng: prev.lng };
      const filtered = gpsKalmanRef.current.process(
        latitude,
        longitude,
        currentAcc,
        now,
        hasActiveChipSpeed ? (speed as number) : validChipSpeed,
        validChipHeading
      );
      setSmoothedAccuracy(Math.round(filtered.estimatedAccuracyMeters));
      if (filtered.mahalanobisSq > 9.21 && currentAcc > 18) {
        return;
      }
      const filteredDeltaKm = getDistanceFromLatLonInKm(
        prevFiltered.lat,
        prevFiltered.lng,
        filtered.lat,
        filtered.lng
      );
      const filteredDeltaMeters = filteredDeltaKm * 1000;

      // Suppress acute GPS multipath reversal spikes (< 9m sharp >145° snapback without strong Doppler confirmation)
      const segBearing =
        filteredDeltaMeters >= 1.2
          ? calculateBearing(prevFiltered.lat, prevFiltered.lng, filtered.lat, filtered.lng)
          : null;
      let isMultipathSnapback = false;
      if (
        segBearing !== null &&
        lastRouteBearingRef.current !== null &&
        filteredDeltaMeters < 9.0 &&
        (!hasActiveChipSpeed || (speed as number) < 1.6)
      ) {
        const rawAngleDiff = Math.abs(segBearing - lastRouteBearingRef.current) % 360;
        const turnAngle = rawAngleDiff > 180 ? 360 - rawAngleDiff : rawAngleDiff;
        if (turnAngle > 145) {
          isMultipathSnapback = true;
        }
      }

      if (isMultipathSnapback) {
        return;
      }

      // Update live location and anchor using Kalman-smoothed coordinate
      stationaryAnchorRef.current = { lat: filtered.lat, lng: filtered.lng };
      anchorAccuracyRef.current = currentAcc;
      liveLocationRef.current = { lat: filtered.lat, lng: filtered.lng };
      setLiveLocation({ lat: filtered.lat, lng: filtered.lng });

      // ACCUMULATE FILTERED REAL ON-FOOT DISTANCE & ROUTE VERTEX (1:1 synchronized, no micro-knots)
      if (filteredDeltaMeters >= 1.2) {
        totalDistanceRef.current += filteredDeltaKm;
        setDistance(totalDistanceRef.current);
        setRoute(prevRoute => [...prevRoute, { lat: filtered.lat, lng: filtered.lng }]);
        if (segBearing !== null) {
          lastRouteBearingRef.current = segBearing;
        }
      }

      updateIsMoving(true);
      lastMovementTimeRef.current = wallNow;

      // 5. VELOCITY-SPACE ROLLING PACE ENGINE (Doppler + trimmed geometric fusion, adaptive EMA in m/s)
      const computedPace = paceEstimatorRef.current.addSegment(
        {
          meters: filteredDeltaMeters >= 1.2 ? filteredDeltaMeters : rawDeltaMeters,
          dtSec: timeDiffSec,
          timestampMs: now,
          chipSpeedMps: hasActiveChipSpeed ? (speed as number) : null,
          accuracyMeters: currentAcc,
        },
        activeActivityMeta.maxSpeedKmh / 3.6
      );

      if (computedPace > 0) {
        setCurrentPace(computedPace);
      }

      // 6. EXACT FLOATING-POINT AVERAGE PACE SYNCHRONIZATION
      const currentSegmentSecs =
        activeSegmentStartTimeRef.current !== null
          ? (wallNow - activeSegmentStartTimeRef.current) / 1000
          : 0;
      const exactMovingSecs = accumulatedSecondsRef.current + currentSegmentSecs;
      const minPaceForActivity = activeActivityMeta.isVehicleActivity ? 0.25 : 1.1;
      const accurateAvgPace = calculateAccurateAveragePace(
        totalDistanceRef.current,
        exactMovingSecs,
        0.025,
        5,
        minPaceForActivity
      );
      if (accurateAvgPace > 0) {
        setAvgPace(accurateAvgPace);
      }

      lastPointRef.current = { lat: filtered.lat, lng: filtered.lng, time: now, speed };

      // Fast Duo Real-Time Sync: broadcast coordinate updates to partner immediately
      if (mode === 'duo' && transmitBeaconRef.current) {
        const nowMs = Date.now();
        if (nowMs - lastDuoBeaconTimeRef.current > 750) {
          lastDuoBeaconTimeRef.current = nowMs;
          transmitBeaconRef.current(document.visibilityState === 'visible').catch(() => {});
        }
      }
    } else {
      // STATIONARY / IDLE: Lock position & distance completely (prevents jitter & phantom movement)
      if (wallNow - lastMovementTimeRef.current > 3200) {
        updateIsMoving(false);
        setCurrentPace(0);
        paceEstimatorRef.current.reset();
      }
    }
  }, [detectedLocationName, reverseGeocode, mode, updateIsMoving]);

  // Request high-precision location fix immediately with graceful accuracy fallback (GPS activities ONLY)
  const requestLocationFix = useCallback(() => {
    if (isTimerOnlyActivityRef.current) return;
    if (!('geolocation' in navigator)) {
      setGpsState('unavailable');
      setGpsErrorMessage("Geolocation is not supported by this browser.");
      return;
    }

    setGpsState('acquiring');
    setGpsErrorMessage(null);

    // Immediate high-accuracy GPS fix attempt
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isTimerOnlyActivityRef.current) handlePositionUpdate(pos);
      },
      (err) => {
        console.warn("Primary high-accuracy fix warning:", err.message);
        if (isTimerOnlyActivityRef.current) return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            if (!isTimerOnlyActivityRef.current) handlePositionUpdate(pos);
          },
          (err2) => {
            console.warn("Fallback geolocation fix warning:", err2.message);
            if (err2.code === 1) {
              setGpsState('denied');
              setGpsErrorMessage('Location permission denied. Please allow location access in your browser.');
            } else if (err2.code === 2) {
              setGpsState('unavailable');
              setGpsErrorMessage('GPS position currently unavailable.');
            } else {
              setGpsState('timeout');
              setGpsErrorMessage('GPS signal acquisition timed out. Tap to retry.');
            }
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 5000 }
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }, [handlePositionUpdate]);

  useEffect(() => {
    // Timer-only activities (e.g. Boxing, Weightlifting) NEVER request location permission or start GPS watchers
    if (isTimerOnlyActivity) return;

    requestLocationFix();

    if (!('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!isTimerOnlyActivityRef.current) handlePositionUpdate(pos);
      },
      (err) => {
        console.warn(`Geolocation watch warning (${err.code}): ${err.message}`);
        if (err.code === 1) {
          setGpsState('denied');
          setGpsErrorMessage('Location permission denied. Please allow location access in your browser.');
        } else if (err.code === 2) {
          setGpsState('unavailable');
          setGpsErrorMessage('GPS position unavailable.');
        } else if (err.code === 3) {
          setGpsState('timeout');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0
      }
    );

    const keepaliveInterval = setInterval(() => {
      if (isTimerOnlyActivityRef.current) return;
      const now = Date.now();
      if (now - lastGpsFixTimestampRef.current > 4500) {
        if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              if (!isTimerOnlyActivityRef.current) handlePositionUpdate(pos);
            },
            () => {},
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
          );
        }
      }
    }, 3000);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(keepaliveInterval);
    };
  }, [isTimerOnlyActivity, requestLocationFix, handlePositionUpdate]);

  // Reactive Permission API Listener (GPS activities ONLY)
  useEffect(() => {
    if (isTimerOnlyActivity) return;
    if (typeof navigator !== 'undefined' && 'permissions' in navigator && navigator.permissions?.query) {
      navigator.permissions.query({ name: 'geolocation' as PermissionName })
        .then((permission) => {
          const st = permission.state as 'prompt' | 'granted' | 'denied';
          setLocationPermissionStatus(st);
          if (st === 'granted') {
            try { localStorage.setItem('rt_location_enabled', 'true'); } catch {}
          } else if (st === 'denied') {
            try { localStorage.removeItem('rt_location_enabled'); } catch {}
          }
          permission.onchange = () => {
            if (isTimerOnlyActivityRef.current) return;
            const newState = permission.state as 'prompt' | 'granted' | 'denied';
            setLocationPermissionStatus(newState);
            if (newState === 'granted') {
              try { localStorage.setItem('rt_location_enabled', 'true'); } catch {}
              setGpsState(prev => prev === 'denied' ? 'acquiring' : prev);
              requestLocationFix();
              setShowLocationRequiredModal(false);
            } else if (newState === 'denied') {
              try { localStorage.removeItem('rt_location_enabled'); } catch {}
              setGpsState('denied');
              setGpsErrorMessage('Location permission denied. Please allow location access in your browser.');
            }
          };
        })
        .catch(() => {});
    }
  }, [isTimerOnlyActivity, requestLocationFix]);

  // Safe resume handler enforcing active location access
  const handleResumeRun = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (getMapActivityMeta(activityTypeRef.current).trackingMode !== 'timer' && isLocationDeniedRef.current && !isLocationAlreadyEnabledRef.current) {
      setShowLocationRequiredModal(true);
      setCalibrationSuccessMessage('Location access is not enabled. Please re-enable location to resume your run.');
      setTimeout(() => setCalibrationSuccessMessage(null), 4000);
      return;
    }
    setStatus('tracking');
  };

  // 2. HARDWARE-ACCURATE WALL-CLOCK MOVING TIMER & AUTO-STOP PACE DECAY
  useEffect(() => {
    let timer: NodeJS.Timeout | null = null;
    if (status === 'tracking') {
      const syncExactTimer = () => {
        const now = Date.now();
        const idleSinceLastMoveMs = now - lastMovementTimeRef.current;

        // Clear stale live pace smoothly when runner stops moving (> 4.0s) even if GPS callbacks pause
        if (idleSinceLastMoveMs > 4000 && currentPaceRef.current > 0) {
          updateIsMoving(false);
          setCurrentPace(0);
          paceEstimatorRef.current.reset();
        }

        const activeMeta = getMapActivityMeta(activityTypeRef.current);
        const isTimerMode = activeMeta.trackingMode === 'timer';

        // Once genuine outdoor movement (>= 30m) starts, auto-pause Moving Time during
        // extended stops (> 6.0s) or (for on-foot activities only) confirmed vehicle segments.
        // Timer-only sports never auto-pause from GPS.
        const shouldAutoPauseClock =
          !isTimerMode &&
          ((activeMeta.detectVehicleMovement && vehicleDetectorRef.current.isVehicleActive()) ||
            (totalDistanceRef.current >= 0.03 && !isMovingRef.current && idleSinceLastMoveMs > 6000));

        if (shouldAutoPauseClock && !isAutoPausedRef.current && activeSegmentStartTimeRef.current !== null) {
          accumulatedSecondsRef.current += (now - activeSegmentStartTimeRef.current) / 1000;
          activeSegmentStartTimeRef.current = null;
          isAutoPausedRef.current = true;
        }

        const currentSegmentSecs =
          activeSegmentStartTimeRef.current !== null
            ? (now - activeSegmentStartTimeRef.current) / 1000
            : 0;
        const exactTotalSecsFloat = accumulatedSecondsRef.current + currentSegmentSecs;
        const exactTotalSecs = Math.floor(exactTotalSecsFloat);
        movingTimeRef.current = exactTotalSecs;
        setMovingTime(exactTotalSecs);

        if (!isTimerMode) {
          const minPaceForActivity = activeMeta.isVehicleActivity ? 0.25 : 1.1;
          const accurateAvgPace = calculateAccurateAveragePace(
            totalDistanceRef.current,
            exactTotalSecsFloat,
            0.025,
            5,
            minPaceForActivity
          );
          if (accurateAvgPace > 0) {
            setAvgPace(accurateAvgPace);

            // Verification of sustained average pace against human limits ONLY for on-foot activities after >= 800m
            if (activeMeta.detectVehicleMovement && totalDistanceRef.current >= 0.8) {
              const sustainedCheck = checkRunningHumanLimits({
                distanceKm: totalDistanceRef.current,
                instantSpeedKmh: 0,
                avgPaceMinPerKm: accurateAvgPace,
                instantPaceMinPerKm: 0,
                gpsAccuracy: accuracyRef.current
              });
              if (sustainedCheck && sustainedCheck.isViolation) {
                vehicleMovementEncounteredRef.current = true;
                setHumanLimitWarning(sustainedCheck);
                setHasHumanLimitViolation(true);
              }
            }
          }

          // Continuous Steps & Cadence calculation (ONLY for on-foot activities)
          if (activeMeta.tracksSteps) {
            const paceForStride = accurateAvgPace > 0 ? accurateAvgPace : (currentPaceRef.current > 0 ? currentPaceRef.current : 5.5);
            const gpsCalculatedSteps = calculateStepsFromDistance(totalDistanceRef.current, paceForStride);
            const effectiveSteps = Math.max(sensorStepsRef.current, gpsCalculatedSteps);
            setStepCount(effectiveSteps);
            stepCountRef.current = effectiveSteps;

            if (exactTotalSecs > 3 && effectiveSteps > 0) {
              const liveCadence = Math.round((effectiveSteps / exactTotalSecs) * 60);
              setCadence(liveCadence);
              cadenceRef.current = liveCadence;
            }

            if (mode === 'duo') {
              const pDist = partnerDistanceRef.current;
              const pPace = partnerPaceRef.current;
              const pSteps = partnerDataStepsRef.current ?? calculateStepsFromDistance(pDist, pPace);
              setPartnerStepCount(pSteps);
              if (exactTotalSecs > 3 && pSteps > 0) {
                const pCadence = partnerDataCadenceRef.current ?? Math.round((pSteps / exactTotalSecs) * 60);
                setPartnerCadence(pCadence);
              }
            }
          } else {
            if (stepCountRef.current !== 0) {
              setStepCount(0);
              stepCountRef.current = 0;
            }
            if (cadenceRef.current !== 0) {
              setCadence(0);
              cadenceRef.current = 0;
            }
            if (mode === 'duo') {
              setPartnerStepCount(0);
              setPartnerCadence(0);
            }
          }
        } else {
          if (stepCountRef.current !== 0) {
            setStepCount(0);
            stepCountRef.current = 0;
          }
          if (cadenceRef.current !== 0) {
            setCadence(0);
            cadenceRef.current = 0;
          }
        }

        // Persist current snapshot to storage
        persistActiveRun('tracking');
      };

      syncExactTimer();
      timer = setInterval(syncExactTimer, 1000);

      // Web Worker based unthrottled background ticker (immune to background tab throttling)
      let worker: Worker | null = null;
      try {
        const workerBlob = new Blob([
          `setInterval(() => { postMessage('tick'); }, 1000);`
        ], { type: 'application/javascript' });
        worker = new Worker(URL.createObjectURL(workerBlob));
        worker.onmessage = () => {
          syncExactTimer();
        };
      } catch (e) {
        console.warn("Web worker background ticker not available:", e);
      }

      // Screen WakeLock API to keep device awake while actively tracking
      let wakeLockSentinel: any = null;
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        try {
          (navigator as any).wakeLock.request('screen').then((sentinel: any) => {
            wakeLockSentinel = sentinel;
          }).catch(() => {});
        } catch (_) {}
      }

      // Background audio keepalive to signal active workout session to mobile OS
      let audioCtx: any = null;
      let osc: any = null;
      let gain: any = null;
      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          audioCtx = new AudioContextClass();
          osc = audioCtx.createOscillator();
          gain = audioCtx.createGain();
          gain.gain.value = 0.00001; // inaudible heartbeat
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start();
        }
      } catch (_) {}

      // Listen for window/screen visibility to immediately recover from mobile sleep/backgrounding
      const handleVisibilityChange = () => {
        syncExactTimer();
        if (document.visibilityState === 'visible' && 'geolocation' in navigator) {
          navigator.geolocation.getCurrentPosition(
            (pos) => handlePositionUpdate(pos),
            () => {},
            { enableHighAccuracy: true, timeout: 5000, maximumAge: 0 }
          );
        }
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      window.addEventListener('focus', handleVisibilityChange);
      window.addEventListener('pageshow', handleVisibilityChange);
      window.addEventListener('online', handleVisibilityChange);

      return () => {
        if (timer) clearInterval(timer);
        if (worker) {
          try { worker.terminate(); } catch (_) {}
        }
        if (wakeLockSentinel) {
          try { wakeLockSentinel.release(); } catch (_) {}
        }
        if (osc) {
          try { osc.stop(); } catch (_) {}
        }
        if (audioCtx) {
          try { audioCtx.close(); } catch (_) {}
        }
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        window.removeEventListener('focus', handleVisibilityChange);
        window.removeEventListener('pageshow', handleVisibilityChange);
        window.removeEventListener('online', handleVisibilityChange);
      };
    }
  }, [status, handlePositionUpdate]);

  const handleFinish = async (shouldEmitShared: boolean = true) => {
    const saveInstanceKey = duoRunInstanceIdRef.current || `session_${sessionMountTimeRef.current}`;
    // Idempotency guard: ensures each athlete saves their own activity record at most ONCE per session
    if (!duoLifecycleGuardRef.current.claimRunSave(saveInstanceKey)) {
      clearActiveRunSession(auth.currentUser?.uid);
      setStatus('summary');
      return;
    }

    if (auth.currentUser) {
      try {
        const myUid = auth.currentUser.uid;
        const runRef = doc(collection(db, 'users', myUid, 'runs'));
        const finishActivityMeta = getMapActivityMeta(activityTypeRef.current);
        const isTimerFinish = finishActivityMeta.trackingMode === 'timer';
        const formattedRoute = isTimerFinish ? [] : route.map(p => ({ lat: p.lat, lng: p.lng }));

        // NEVER fabricate a synthetic route for a real partner; only synthetic ghost_pacer gets a twin trail
        let formattedPartnerRoute = isTimerFinish ? [] : partnerRoute.map(p => ({ lat: p.lat, lng: p.lng }));
        if (
          !isTimerFinish &&
          mode === 'duo' &&
          selectedPartner?.id === 'ghost_pacer' &&
          formattedPartnerRoute.length === 0 &&
          formattedRoute.length > 0
        ) {
          formattedPartnerRoute = formattedRoute.map(pt => ({
            lat: pt.lat + 0.00018,
            lng: pt.lng - 0.00015
          }));
        }

        const finalSegmentSecs =
          activeSegmentStartTimeRef.current !== null && statusRef.current === 'tracking'
            ? (Date.now() - activeSegmentStartTimeRef.current) / 1000
            : 0;
        const exactFinalDurationSec = Math.max(
          movingTime,
          accumulatedSecondsRef.current + finalSegmentSecs
        );
        const finalDistanceKm = Math.max(distance, totalDistanceRef.current);
        const finalMovingSecondsInt = Math.round(exactFinalDurationSec);
        const savedDistanceKm = isTimerFinish ? 0 : finalDistanceKm;
        const finalAvgPace = isTimerFinish
          ? 0
          : calculateAccurateAveragePace(
              finalDistanceKm,
              exactFinalDurationSec,
              0.01,
              2,
              finishActivityMeta.isVehicleActivity ? 0.25 : 1.1
            );

        const encounteredVehicle =
          !isTimerFinish &&
          finishActivityMeta.detectVehicleMovement &&
          (vehicleMovementEncounteredRef.current || hasHumanLimitViolation);

        const savedCalories = isTimerFinish
          ? Math.round((finalMovingSecondsInt / 60) * finishActivityMeta.kcalPerMin)
          : Math.round(savedDistanceKm * finishActivityMeta.kcalPerKm);

        await setDoc(runRef, {
          userId: myUid,
          type: mode,
          mode: mode,
          activityType: finishActivityMeta.id,
          activityLabel: finishActivityMeta.label,
          trackingMode: finishActivityMeta.trackingMode,
          isVehicleActivity: finishActivityMeta.isVehicleActivity,
          distance: savedDistanceKm,
          duration: finalMovingSecondsInt,
          pace: finalAvgPace,
          targetPace: null,
          targetDistance: isTimerFinish ? null : (targetGoal ? parseFloat(targetGoal) : null),
          hasHumanLimitViolation: encounteredVehicle,
          vehicleMovementDetected: encounteredVehicle,
          calories: savedCalories,
          caloriesIsEstimate: isTimerFinish,
          steps: !isTimerFinish && finishActivityMeta.tracksSteps ? stepCount : 0,
          cadence: !isTimerFinish && finishActivityMeta.tracksSteps ? cadence : 0,
          date: Date.now(),
          isLive: false,
          visibility: 'public',
          route: formattedRoute,
          partnerRoute: isTimerFinish ? null : (mode === 'duo' && formattedPartnerRoute.length > 0 ? formattedPartnerRoute : null),
          duoSessionId: mode === 'duo' && selectedPartner ? getCanonicalDuoSessionId(myUid, selectedPartner.id) : null,
          duoRunInstanceId: mode === 'duo' ? (duoRunInstanceIdRef.current || null) : null,
          duoPartnerId: mode === 'duo' ? (selectedPartner?.id || null) : null,
          duoPartnerName: mode === 'duo' ? (selectedPartner?.name || null) : null,
          duoPartnerPhotoUrl: mode === 'duo' ? (selectedPartner?.photoUrl || null) : null,
          partnerDistance: isTimerFinish ? null : (mode === 'duo' ? partnerDistance : null),
          partnerPace: isTimerFinish ? null : (mode === 'duo' ? partnerPace : null),
          partnerDuration: mode === 'duo' ? finalMovingSecondsInt : null,
          partnerSteps: !isTimerFinish && mode === 'duo' ? (finishActivityMeta.tracksSteps ? partnerStepCount : 0) : null,
          partnerCadence: !isTimerFinish && mode === 'duo' ? (finishActivityMeta.tracksSteps ? partnerCadence : 0) : null
        });

        // Reconcile joined Club Challenge scores and sanitized Club Activity feeds
        syncAllJoinedClubChallengesForUser(auth.currentUser).catch(() => {});
        syncUserActivitiesAcrossJoinedClubs(auth.currentUser).catch(() => {});

        // Notify shared Duo session that THIS participant finished (never overwrites partner's telemetry)
        if (mode === 'duo' && selectedPartner && selectedPartner.id !== 'ghost_pacer') {
          const partnerUid = selectedPartner.id;
          const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
          const participants = getSortedParticipants(myUid, partnerUid);
          const runsDocRef = doc(db, 'runs', duoRunId);
          const sessionRef = doc(db, 'duoSessions', duoRunId);
          const myParticipantRef = doc(db, 'duoSessions', duoRunId, 'participants', myUid);
          const now = Date.now();
          myDuoSeqRef.current += 1;

          const finishWrites: Promise<unknown>[] = [
            setDoc(
              myParticipantRef,
              {
                uid: myUid,
                seq: myDuoSeqRef.current,
                status: 'finished',
                distance: savedDistanceKm,
                pace: finalAvgPace,
                movingTime: finalMovingSecondsInt,
                steps: !isTimerFinish && finishActivityMeta.tracksSteps ? stepCount : 0,
                cadence: !isTimerFinish && finishActivityMeta.tracksSteps ? cadence : 0,
                clientUpdatedAt: now,
                serverUpdatedAt: serverTimestamp(),
              },
              { merge: true }
            ).catch(() => {}),
          ];

          if (shouldEmitShared) {
            const finishHeader = {
              id: duoRunId,
              type: 'duo',
              participants,
              state: 'finished',
              status: 'finished',
              runInstanceId: duoRunInstanceIdRef.current || saveInstanceKey,
              finishedAt: now,
              finishedBy: myUid,
              finishedByName: auth.currentUser.displayName || 'Runner',
              updatedAt: serverTimestamp(),
              lastUpdated: now,
            };
            finishWrites.push(
              setDoc(sessionRef, finishHeader, { merge: true }).catch(() => {}),
              setDoc(runsDocRef, finishHeader, { merge: true }).catch(() => {})
            );
          }
          await Promise.all(finishWrites);
        }

        // Update overall athlete stats
        const roundedDist = isTimerFinish ? 0 : Math.round(finalDistanceKm * 100) / 100;
        const isDuoMode = mode === 'duo';
        await setDoc(doc(db, 'users', myUid), {
          totalDistance: increment(roundedDist),
          runsCount: increment(1),
          totalSteps: increment(!isTimerFinish && finishActivityMeta.tracksSteps ? stepCount : 0),
          totalDuration: increment(finalMovingSecondsInt),
          ...(isDuoMode
            ? {
                duoRunsCount: increment(1),
                duoDistance: increment(roundedDist),
              }
            : {
                soloRunsCount: increment(1),
                soloDistance: increment(roundedDist),
              }),
        }, { merge: true }).catch(() => {});

        // Save official Event result ONLY for the signed-in athlete (never write another athlete's event doc)
        if (eventId && !isTimerFinish) {
          const validDistance = !isNaN(finalDistanceKm) && isFinite(finalDistanceKm) ? Math.max(0, finalDistanceKm) : 0;
          const validDuration = !isNaN(exactFinalDurationSec) && isFinite(exactFinalDurationSec) ? Math.max(0, exactFinalDurationSec) : 0;
          const calcSpeed = validDuration > 0 && validDistance > 0 ? (validDistance / (validDuration / 3600)) : 0;
          const calcPace = calculateAccurateAveragePace(validDistance, validDuration, 0.01, 2);
          const calcScore = validDistance > 0 ? Math.max(1, Math.round((validDistance * 100) + (calcSpeed * 20))) : 0;

          const resultRef = doc(db, 'events', eventId, 'results', myUid);
          const existingResultSnap = await getDoc(resultRef).catch(() => null);

          if (!existingResultSnap || !existingResultSnap.exists()) {
            await setDoc(resultRef, {
              userId: myUid,
              userName: auth.currentUser.displayName || 'Athlete',
              userPhotoUrl: auth.currentUser.photoURL || '',
              distance: validDistance,
              duration: Math.round(validDuration),
              pace: calcPace,
              speed: Math.round(calcSpeed * 10) / 10,
              score: calcScore,
              activityMode: mode === 'duo' ? 'duo' : 'solo',
              partnerName: mode === 'duo' && selectedPartner ? selectedPartner.name : null,
              partnerUserId: mode === 'duo' && selectedPartner ? selectedPartner.id : null,
              completedAt: Date.now(),
              hasCompletedTarget: targetGoal ? validDistance >= (parseFloat(targetGoal) * 0.95) : true,
            }, { merge: true }).catch((e) => console.error("Error saving event race result", e));

            await setDoc(doc(db, 'users', myUid), {
              eventFinishesCount: increment(1),
            }, { merge: true }).catch(() => {});

            await updateDoc(doc(db, 'events', eventId), {
              finisherCount: increment(1)
            }).catch(() => {});
          }
        }
      } catch (err) {
        console.error("Failed to save run", err);
      }
    }
    clearActiveRunSession(auth.currentUser?.uid);
    setStatus('summary');
  };
  handleFinishRef.current = handleFinish;

  const handleCancelDuoRun = async () => {
    const cancelKey = duoRunInstanceIdRef.current || `cancel_${Date.now()}`;
    duoLifecycleGuardRef.current.claimCancel(cancelKey);

    if (auth.currentUser && mode === 'duo' && selectedPartner && selectedPartner.id !== 'ghost_pacer') {
      const myUid = auth.currentUser.uid;
      const partnerUid = selectedPartner.id;
      const duoRunId = getCanonicalDuoSessionId(myUid, partnerUid);
      const participants = getSortedParticipants(myUid, partnerUid);
      const runsDocRef = doc(db, 'runs', duoRunId);
      const sessionRef = doc(db, 'duoSessions', duoRunId);
      const myParticipantRef = doc(db, 'duoSessions', duoRunId, 'participants', myUid);
      const now = Date.now();
      myDuoSeqRef.current += 1;

      const cancelHeader = {
        id: duoRunId,
        type: 'duo',
        participants,
        state: 'cancelled',
        status: 'cancelled',
        runInstanceId: duoRunInstanceIdRef.current || cancelKey,
        cancelledAt: now,
        cancelledBy: myUid,
        cancelledByName: auth.currentUser.displayName || 'Runner',
        bothConfirmed: false,
        bothStarted: false,
        readyMap: { [myUid]: false },
        confirmations: { [myUid]: false },
        updatedAt: serverTimestamp(),
        lastUpdated: now,
      };

      await Promise.all([
        setDoc(sessionRef, cancelHeader, { merge: true }).catch(console.warn),
        setDoc(runsDocRef, cancelHeader, { merge: true }).catch(console.warn),
        setDoc(
          myParticipantRef,
          {
            uid: myUid,
            seq: myDuoSeqRef.current,
            status: 'cancelled',
            clientUpdatedAt: now,
            serverUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch(console.warn),
      ]);
    }
    clearActiveRunSession(auth.currentUser?.uid);
    handleReset();
  };

  const handleReset = () => {
    clearActiveRunSession(auth.currentUser?.uid);
    setDistance(0);
    setMovingTime(0);
    setCurrentPace(0);
    setAvgPace(0);
    updateIsMoving(false);
    setUserReadyToStart(false);
    userReadyToStartRef.current = false;
    setPartnerReadyToStart(false);
    totalDistanceRef.current = 0;
    movingTimeRef.current = 0;
    accumulatedSecondsRef.current = 0;
    activeSegmentStartTimeRef.current = null;
    isAutoPausedRef.current = false;
    paceEstimatorRef.current.reset();
    vehicleDetectorRef.current.reset();
    gpsKalmanRef.current.reset();
    lastVehicleViolationRef.current = null;
    recentStepTimestampsRef.current = [];
    motionImpactBufferRef.current = [];
    setHumanLimitWarning(null);
    setHasHumanLimitViolation(false);
    vehicleMovementEncounteredRef.current = false;
    setStepCount(0);
    stepCountRef.current = 0;
    setCadence(0);
    cadenceRef.current = 0;
    setPartnerStepCount(0);
    setPartnerCadence(0);
    partnerDataStepsRef.current = null;
    partnerDataCadenceRef.current = null;
    sensorStepsRef.current = 0;
    lastStepTimestampRef.current = 0;
    duoRunInstanceIdRef.current = '';
    sharedCountdownStartAtRef.current = null;
    myDuoRoutePointsRef.current = [];
    myLastFlushedRouteCountRef.current = 0;
    if (!isTimerOnlyActivityRef.current && route.length > 0) {
      const resetLoc = route[route.length - 1];
      setRoute([resetLoc]);
      setLiveLocation(resetLoc);
      liveLocationRef.current = resetLoc;
      stationaryAnchorRef.current = { ...resetLoc };
      consecutiveMovementFixesRef.current = 0;
    } else if (isTimerOnlyActivityRef.current) {
      setRoute([]);
    }
    setStatus('ready');
  };
  handleResetRef.current = handleReset;

  return (
    <div className="flex flex-col h-full w-full bg-[var(--color-rt-background)] relative overflow-hidden">
      {/* Incoming Cheer Toast Notification */}
      {incomingCheer && (
        <div className="absolute top-[calc(3.25rem+var(--safe-top))] left-2.5 right-2.5 z-40 rt-liquid-glass text-[var(--color-rt-primary-text)] px-3 py-2 rounded-[18px] flex items-center justify-between overflow-hidden animate-bounce">
          <div className="flex items-center space-x-2 min-w-0">
            <span className="text-lg shrink-0">{incomingCheer.icon}</span>
            <div className="min-w-0">
              <span className="text-[9.5px] uppercase font-bold text-[#F25C3B] dark:text-[#FF886B] tracking-wider block truncate">{incomingCheer.from} cheered you on!</span>
              <p className="text-[12px] font-black text-[var(--color-rt-primary-text)] truncate">{incomingCheer.text}</p>
            </div>
          </div>
          <button data-haptic="light" onClick={() => setIncomingCheer(null)} className="w-7 h-7 rounded-full rt-silver-orb flex items-center justify-center transition-colors cursor-pointer shrink-0 ml-1">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Incoming Duo Buzz Ping */}
      {partnerBuzz && (
        <div className="absolute top-[calc(3.25rem+var(--safe-top))] left-2.5 right-2.5 z-50 rt-liquid-glass text-[var(--color-rt-primary-text)] px-3 py-2 rounded-[18px] flex items-center justify-between overflow-hidden animate-bounce">
          <div className="flex items-center space-x-2 min-w-0">
            <div className="w-7 h-7 rounded-full rt-coral-glow-btn text-[#0A0A0A] flex items-center justify-center shrink-0">
              <Bell size={14} className="text-[#0A0A0A] animate-pulse" />
            </div>
            <div className="min-w-0">
              <span className="text-[9.5px] uppercase font-black text-[#F25C3B] dark:text-[#FF886B] tracking-wider block truncate">
                {partnerBuzz.from} is ready at starting line!
              </span>
              <p className="text-[11.5px] font-black text-[var(--color-rt-primary-text)] truncate">{partnerBuzz.text}</p>
            </div>
          </div>
          <button data-haptic="light" onClick={() => setPartnerBuzz(null)} className="w-7 h-7 rounded-full rt-silver-orb flex items-center justify-center cursor-pointer shrink-0 ml-1">
            <X size={13} />
          </button>
        </div>
      )}

      {/* Cheer Sent Feedback */}
      {cheerFeedback && (
        <div className="absolute top-[calc(3.25rem+var(--safe-top))] left-1/2 -translate-x-1/2 z-40 rt-liquid-glass text-[var(--color-rt-primary-text)] text-[11px] font-bold px-3.5 py-1.5 rounded-full shadow-lg max-w-[calc(100%-1.5rem)] truncate flex items-center space-x-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
          <span className="truncate">{cheerFeedback}</span>
        </div>
      )}

      {/* Location Calibrated Feedback */}
      {calibrationSuccessMessage && (
        <div className="absolute top-[calc(3.25rem+var(--safe-top))] left-1/2 -translate-x-1/2 z-50 rt-liquid-glass text-[var(--color-rt-primary-text)] text-[11px] font-bold px-3.5 py-1.5 rounded-full shadow-2xl flex items-center space-x-1.5 max-w-[calc(100%-1.5rem)]">
          <Check size={12} className="text-emerald-400 shrink-0" />
          <span className="truncate">{calibrationSuccessMessage}</span>
        </div>
      )}

      {/* Tap-to-Pin Destination Active Instruction Banner (GPS sports only) */}
      {!isTimerOnlyActivity && isTapToPinDestinationActive && (
        <div className="absolute top-[calc(3.15rem+var(--safe-top))] left-2.5 right-2.5 z-40 rt-coral-glow-btn text-[#0A0A0A] text-[11px] font-bold px-3 py-1.5 rounded-[16px] flex items-center justify-between pointer-events-auto gap-2">
          <div className="flex items-center space-x-1.5 min-w-0">
            <MapPin size={13} className="animate-bounce text-[#0A0A0A] shrink-0" />
            <span className="truncate text-[#0A0A0A]">Tap map to pin destination & shortest route</span>
          </div>
          <button
            data-haptic="light"
            onClick={() => setIsTapToPinDestinationActive(false)}
            className="bg-[#0A0A0A] hover:bg-[#1C1C1E] text-white text-[10px] px-2.5 py-0.5 rounded-full active:scale-95 cursor-pointer font-bold shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Strava-Style Live Map Rotation Floating Pill Notification (GPS sports only) */}
      <AnimatePresence>
        {!isTimerOnlyActivity && mapRotationToast && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={cn(
              "absolute top-[calc(0.5rem+var(--safe-top))] left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-full rt-liquid-glass text-[10px] font-black flex items-center space-x-1.5 select-none pointer-events-none tracking-wide max-w-[calc(100%-2rem)] truncate",
              mapRotationToast.type === 'active'
                ? "text-[#F25C3B] dark:text-[#FF886B] border-[#F25C3B]/45"
                : "text-[var(--color-rt-primary-text)]"
            )}
          >
            <span className="truncate">{mapRotationToast.message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DEDICATED TIMER-ONLY SESSION VIEW (Indoor / Non-GPS activities — never mounts MapContainer or requests GPS) */}
      {isTimerOnlyActivity && status !== 'summary' && (
        <div
          data-testid="timer-only-session-view"
          className="relative z-10 flex-1 flex flex-col justify-between px-4 sm:px-6 pt-[calc(0.75rem+var(--safe-top))] pb-[calc(1.25rem+var(--safe-bottom))] bg-[var(--color-rt-background)] text-[var(--color-rt-primary-text)] overflow-y-auto"
        >
          {/* Top Navigation Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="h-9 pl-1 pr-3 rounded-full rt-liquid-glass inline-flex items-center space-x-2 min-w-0 select-none">
              <button
                type="button"
                onClick={() => navigate(-1)}
                data-haptic="selection"
                className="w-7 h-7 rounded-full rt-silver-orb flex items-center justify-center active:scale-90 transition-all cursor-pointer shrink-0"
                title="Back"
                aria-label="Go back"
              >
                <ChevronLeft size={15} strokeWidth={2.4} />
              </button>
              <span className="text-[12px] font-semibold tracking-tight text-[var(--color-rt-primary-text)] truncate inline-flex items-center gap-1.5">
                <span>{mode === 'duo' ? 'Duo' : 'Solo'}</span>
                <span aria-hidden="true" className="text-[var(--color-rt-muted-text)]">·</span>
                <span className="inline-flex items-center gap-1 truncate">
                  {renderMapActivityIcon(selectedActivityMeta.id, 12, 'shrink-0')}
                  <span className="truncate">{selectedActivityMeta.label}</span>
                </span>
              </span>
            </div>

            <span className="px-2.5 py-1 rounded-full rt-glass-card text-[10px] font-bold uppercase tracking-wider text-[var(--color-rt-secondary-text)] inline-flex items-center gap-1.5 shrink-0">
              <Timer size={11} className="text-[#F25C3B]" />
              <span>Timer Only</span>
            </span>
          </div>

          {/* Center Stopwatch & Activity Card */}
          <div className="flex-1 flex flex-col items-center justify-center py-6 max-w-md w-full mx-auto space-y-5">
            {/* Mode Switcher & Partner Picker (Ready state only) */}
            {status === 'ready' && !eventId && (
              <div className="w-full flex items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] shrink-0">
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={switchToSoloMode}
                    className={cn(
                      "px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer",
                      mode === 'solo'
                        ? "bg-white text-[#0A0A0A]"
                        : "text-[var(--color-rt-secondary-text)] hover:text-white"
                    )}
                  >
                    Solo
                  </button>
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={switchToDuoMode}
                    className={cn(
                      "px-3 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer",
                      mode === 'duo'
                        ? "bg-white text-[#0A0A0A]"
                        : "text-[var(--color-rt-secondary-text)] hover:text-white"
                    )}
                  >
                    Duo
                  </button>
                </div>

                {mode === 'duo' ? (
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setIsPartnerPickerOpen(true)}
                    className="flex items-center space-x-2 min-w-0 px-3 py-1.5 rounded-full rt-glass-card transition-colors cursor-pointer"
                  >
                    {selectedPartner ? (
                      <>
                        <RtAvatar src={selectedPartner.photoUrl} size={18} />
                        <span className="text-[11.5px] font-semibold truncate max-w-[120px]">
                          {selectedPartner.name.split(' ')[0]}
                        </span>
                      </>
                    ) : (
                      <>
                        <Users size={13} className="text-[var(--color-rt-secondary-text)]" />
                        <span className="text-[11.5px] font-semibold text-[var(--color-rt-secondary-text)]">
                          Pick Partner
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--color-rt-secondary-text)] font-medium">
                    Indoor · No GPS required
                  </span>
                )}
              </div>
            )}

            {/* Duo Synced Timer Status & Two-Way Readiness Card (when Duo timer-only) */}
            {mode === 'duo' && selectedPartner && (
              <div className="w-full rt-glass-card rounded-[20px] px-3.5 py-2.5 flex flex-col gap-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <div className="relative shrink-0">
                      <RtAvatar src={selectedPartner.photoUrl} size={24} />
                      <span
                        className={cn(
                          "absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-[#0A0A0A]",
                          selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                            ? "bg-emerald-400"
                            : partnerConnectionStatus === 'reconnecting' || isPartnerAppOnline
                            ? "bg-amber-400"
                            : "bg-neutral-500"
                        )}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-[var(--color-rt-primary-text)] truncate">
                        {selectedPartner.name}
                      </div>
                      <div className="text-[10px] text-[var(--color-rt-secondary-text)] truncate">
                        {selectedPartner.id === 'ghost_pacer'
                          ? 'Synced Pacer Timer · No GPS'
                          : partnerConnectionStatus === 'connected'
                          ? 'In Duo Lobby · Synced Timer'
                          : isPartnerAppOnline
                          ? 'Online in App · Invite to Duo Lobby'
                          : 'Not in Duo Lobby yet'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider shrink-0",
                      selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                        ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                        : partnerConnectionStatus === 'reconnecting'
                        ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        : isPartnerAppOnline
                        ? "bg-sky-500/15 text-sky-300 border border-sky-500/30"
                        : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                    )}
                  >
                    {selectedPartner.id === 'ghost_pacer'
                      ? 'Pacer'
                      : partnerConnectionStatus === 'connected'
                      ? 'In Lobby'
                      : partnerConnectionStatus === 'reconnecting'
                      ? 'Reconnecting'
                      : isPartnerAppOnline
                      ? 'In App'
                      : 'Offline'}
                  </span>
                </div>

                {status === 'ready' && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/[0.08] text-[10px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border",
                          userReadyToStart
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            : "bg-white/[0.05] text-[var(--color-rt-secondary-text)] border-white/[0.08]"
                        )}
                      >
                        <span className={cn("w-1.5 h-1.5 rounded-full", userReadyToStart ? "bg-emerald-400" : "bg-neutral-400")} />
                        <span>{userReadyToStart ? 'You: Ready' : 'You: Tap Start'}</span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border truncate",
                          partnerReadyToStart
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            : "bg-white/[0.05] text-[var(--color-rt-secondary-text)] border-white/[0.08]"
                        )}
                      >
                        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", partnerReadyToStart ? "bg-emerald-400 animate-pulse" : "bg-neutral-400")} />
                        <span className="truncate">
                          {selectedPartner.name.split(' ')[0]}: {partnerReadyToStart ? 'Ready' : 'Waiting'}
                        </span>
                      </span>
                    </div>

                    {selectedPartner.id !== 'ghost_pacer' && partnerConnectionStatus !== 'connected' && !partnerReadyToStart && (
                      <button
                        type="button"
                        onClick={handleBuzzPartner}
                        data-haptic="selection"
                        className="px-2 py-0.5 rounded-full bg-[#F25C3B]/20 hover:bg-[#F25C3B]/30 border border-[#F25C3B]/40 text-[#FF886B] font-bold uppercase tracking-wider shrink-0 cursor-pointer active:scale-95 transition-transform"
                      >
                        Invite
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Partner Ready / Unavailable Alerts in Duo Timer Mode */}
            {mode === 'duo' && partnerUnavailableMsg && (
              <div className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200">
                <span className="truncate">{partnerUnavailableMsg}</span>
                <button
                  type="button"
                  onClick={() => setPartnerUnavailableMsg(null)}
                  className="p-0.5 text-rose-300 hover:text-white cursor-pointer shrink-0"
                  aria-label="Dismiss alert"
                >
                  <X size={12} />
                </button>
              </div>
            )}

            {mode === 'duo' && selectedPartner && partnerReadyToStart && !userReadyToStart && status === 'ready' && (
              <div className="w-full flex items-center space-x-2 px-3.5 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-[11.5px] text-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <span className="font-semibold truncate">
                  {selectedPartner.name.split(' ')[0]} is ready — tap Start Timer to sync countdown!
                </span>
              </div>
            )}

            {/* Activity Badge + Primary Stopwatch Display */}
            <div className="w-full rt-liquid-glass rounded-[32px] px-6 py-8 flex flex-col items-center text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl rt-glass-card flex items-center justify-center text-[#F25C3B]">
                {renderMapActivityIcon(selectedActivityMeta.id, 28)}
              </div>

              <div>
                <h1 className="text-[18px] font-bold tracking-tight text-[var(--color-rt-primary-text)]">
                  {selectedActivityMeta.label}
                </h1>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--color-rt-muted-text)] mt-1">
                  {status === 'tracking'
                    ? 'Timer Running'
                    : status === 'paused'
                    ? 'Timer Paused'
                    : mode === 'duo' && userReadyToStart && !partnerReadyToStart
                    ? `Waiting for ${selectedPartner?.name.split(' ')[0] || 'partner'}`
                    : 'Ready to Start'}
                </p>
              </div>

              <div className="text-[54px] sm:text-[64px] font-dotted font-bold tracking-tight leading-none text-[var(--color-rt-primary-text)] tabular-nums py-2">
                {formatTime(movingTime)}
              </div>

              {/* Explicitly labeled Estimated Calories (no distance, pace, or GPS) */}
              <div className="w-full grid grid-cols-2 gap-2.5 pt-2">
                <div className="rounded-[20px] rt-glass-card px-3 py-3 flex flex-col items-center">
                  <span className="text-[20px] font-dotted font-bold text-[var(--color-rt-primary-text)] tabular-nums">
                    {Math.round((movingTime / 60) * selectedActivityMeta.kcalPerMin)}
                  </span>
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--color-rt-muted-text)] mt-0.5 flex items-center gap-1">
                    <Flame size={10} className="text-[#F25C3B]" />
                    <span>Est. Calories</span>
                  </span>
                </div>

                <div className="rounded-[20px] rt-glass-card px-3 py-3 flex flex-col items-center">
                  <span className="text-[20px] font-dotted font-bold text-[var(--color-rt-primary-text)] tabular-nums">
                    {selectedActivityMeta.kcalPerMin}
                  </span>
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-[var(--color-rt-muted-text)] mt-0.5">
                    Est. kcal/min
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Timer Action Controls */}
          <div className="max-w-md w-full mx-auto pt-2">
            {status === 'ready' ? (
              <div className="flex items-center justify-between gap-4 rt-liquid-glass rounded-[28px] px-5 py-4">
                <MapActivityLogoButton
                  value={activityType}
                  onClick={() => setIsActivityPickerOpen(true)}
                  lockedForEvent={Boolean(eventId)}
                  disabled={mode === 'duo' && userReadyToStart && !partnerReadyToStart}
                />

                <div className="flex-1 flex items-center justify-center gap-2">
                  {mode === 'duo' && selectedPartner && userReadyToStart && !partnerReadyToStart ? (
                    <>
                      <div className="px-3 py-2.5 rounded-full rt-glass-card text-[11px] font-bold flex items-center space-x-1.5 min-w-0">
                        <span className={cn(
                          "w-2 h-2 rounded-full animate-pulse shrink-0",
                          partnerConnectionStatus === 'connected' ? "bg-emerald-400" : "bg-amber-400"
                        )} />
                        <span className="truncate">Awaiting {selectedPartner.name.split(' ')[0]}</span>
                      </div>
                      {selectedPartner.id !== 'ghost_pacer' ? (
                        <button
                          type="button"
                          onClick={handleBuzzPartner}
                          data-haptic="medium"
                          className="px-3.5 py-2.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[11px] uppercase tracking-wider flex items-center space-x-1 active:scale-95 cursor-pointer shrink-0"
                          title={partnerConnectionStatus === 'connected' ? "Nudge crewmate to tap Start" : "Send Duo lobby invite"}
                        >
                          <Bell size={13} />
                          <span>{partnerConnectionStatus === 'connected' ? 'Buzz' : 'Invite'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSimulatePartnerStart}
                          data-haptic="selection"
                          className="px-3 py-2.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[11px] font-bold text-[var(--color-rt-primary-text)] active:scale-95 transition-all cursor-pointer shrink-0"
                        >
                          Go
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCancelReady}
                        data-haptic="selection"
                        className="w-9 h-9 rounded-full rt-silver-orb flex items-center justify-center active:scale-95 cursor-pointer shrink-0"
                        title="Cancel ready state"
                        aria-label="Cancel ready state"
                      >
                        <X size={15} />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartRun}
                      data-haptic="medium"
                      className="px-7 py-3.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[14px] flex items-center space-x-2 active:scale-95 transition-transform cursor-pointer"
                    >
                      <Play size={18} className="fill-current" />
                      <span>Start Timer</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2.5 rt-liquid-glass rounded-[28px] p-3">
                {status === 'tracking' ? (
                  <button
                    type="button"
                    data-haptic="medium"
                    onClick={() => setStatus('paused')}
                    className="py-3 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-bold text-[12.5px] flex items-center justify-center space-x-1.5 active:scale-95 cursor-pointer"
                  >
                    <Pause size={14} />
                    <span>Pause</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-haptic="medium"
                    onClick={handleResumeRun}
                    className="py-3 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[12.5px] flex items-center justify-center space-x-1.5 active:scale-95 cursor-pointer"
                  >
                    <Play size={14} className="fill-current" />
                    <span>Resume</span>
                  </button>
                )}

                <button
                  type="button"
                  data-haptic="warning"
                  onClick={() => {
                    if (mode === 'duo' && selectedPartner) {
                      if (window.confirm(`Cancel Duo ${selectedActivityMeta.shortLabel}? This will stop the timer for both participants.`)) {
                        handleCancelDuoRun();
                      }
                    } else if (movingTime > 10) {
                      if (window.confirm('Are you sure you want to reset this timer session?')) {
                        handleReset();
                      }
                    } else {
                      handleReset();
                    }
                  }}
                  className="py-3 rounded-full rt-glass-card text-[var(--color-rt-secondary-text)] hover:text-[var(--color-rt-primary-text)] font-bold text-[12.5px] flex items-center justify-center space-x-1.5 active:scale-95 cursor-pointer"
                >
                  <X size={14} />
                  <span>{mode === 'duo' ? 'Cancel' : 'Reset'}</span>
                </button>

                <button
                  type="button"
                  data-haptic="heavy"
                  onClick={() => handleFinish(true)}
                  className="py-3 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[12.5px] flex items-center justify-center space-x-1.5 active:scale-95 cursor-pointer"
                >
                  <span>Finish</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Map Layer with Live MapLibre GL JS + OpenStreetMap Geolocation Trail (GPS outdoor sports ONLY) */}
      {!isTimerOnlyActivity && (
      <div className="absolute inset-0 z-0 bg-[var(--color-rt-background)] overflow-hidden">
        {(() => {
          isTapToPinRef.current = isTapToPinDestinationActive;
          onMapPinClickRef.current = async (lat: number, lng: number) => {
            if (!isTapToPinDestinationActive) return;
            setIsTapToPinDestinationActive(false);
            const resolvedName = await reverseGeocodePlaceName({ lat, lng });
            await pinDestinationLocation(lat, lng, resolvedName, { syncToDuo: true, closeModal: true });
          };
          return null;
        })()}
        <div
          ref={mapContainerElRef}
          data-map-bearing={currentMapRotationRef.current.toFixed(1)}
          className="w-full h-full"
          style={{ width: '100%', height: '100%', background: MAP_THEMES[mapTheme].backgroundColor }}
        />

        <MapLibrePlannedRouteLayer
          map={mapLibreRef.current}
          isStyleReady={isMapStyleReady}
          pinnedDestination={pinnedDestination}
          upcomingPoints={upcomingPlannedPoints}
          distBadge={plannedDestinationBadge}
        />

        <DuoMapLayers
          map={mapLibreRef.current}
          isStyleReady={isMapStyleReady}
          mode={mode}
          route={route}
          liveLocation={liveLocation}
          myHeading={heading}
          myColor={myParticipantColor}
          accuracy={smoothedAccuracy ?? accuracy}
          isAutoCenter={isAutoCenter}
          runnerMarkerRef={runnerMarkerRef}
          syncRunnerOverlayRef={syncRunnerOverlayRef}
          partnerName={selectedPartner?.name}
          partnerPhotoUrl={selectedPartner?.photoUrl}
          partnerColor={partnerParticipantColor}
          partnerPosition={partnerPosition}
          partnerHeading={partnerHeading}
          partnerRoute={partnerRoute}
          partnerConnectionStatus={partnerConnectionStatus}
          isPartnerLocationStale={isPartnerLocationStale}
          partnerLastUpdateLabel={partnerLastUpdateLabel}
          isPartnerGhost={selectedPartner?.id === 'ghost_pacer'}
        />

        {!hasLocationAccess && !liveLocation && route.length === 0 && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[var(--color-rt-background)]/85 backdrop-blur-md text-[var(--color-rt-primary-text)] px-6 text-center">
            {gpsState === 'denied' ? (
              <div className="flex flex-col items-center max-w-xs space-y-3 pointer-events-auto rt-glass-modal rounded-[28px] p-6 text-[var(--color-rt-primary-text)] relative overflow-hidden">
                <div className="w-12 h-12 rounded-full rt-silver-orb flex items-center justify-center text-[#F25C3B]">
                  <AlertCircle size={22} />
                </div>
                <h3 className="text-base font-bold text-[var(--color-rt-primary-text)]">Location Access Needed</h3>
                <p className="text-[13px] text-[var(--color-rt-secondary-text)] leading-relaxed">
                  AmazeTrack requires location access to map your route and calculate accurate distance and pace.
                </p>
                <button
                  onClick={() => {
                    requestLocationFix();
                    setShowLocationRequiredModal(true);
                  }}
                  data-haptic="medium"
                  className="mt-2 px-5 py-2.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[13px] active:scale-95 transition-all cursor-pointer flex items-center space-x-2"
                >
                  <LocateFixed size={15} className="text-[#0A0A0A]" />
                  <span className="text-[#0A0A0A]">Enable Location Access</span>
                </button>
              </div>
            ) : gpsState === 'timeout' ? (
              <div className="flex flex-col items-center max-w-xs space-y-3 pointer-events-auto rt-glass-modal rounded-[28px] p-6 text-[var(--color-rt-primary-text)] relative overflow-hidden">
                <div className="w-12 h-12 rounded-full rt-silver-orb flex items-center justify-center text-[#F25C3B]">
                  <Radio size={22} className="animate-pulse" />
                </div>
                <h3 className="text-base font-bold text-[var(--color-rt-primary-text)]">Acquiring GPS Signal</h3>
                <p className="text-[13px] text-[var(--color-rt-secondary-text)] leading-relaxed">
                  Acquiring coordinate lock. Open source map tiles will center on your location as soon as GPS responds.
                </p>
                <button
                  onClick={requestLocationFix}
                  data-haptic="selection"
                  className="px-4 py-2 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-semibold text-[12px] active:scale-95 transition-all cursor-pointer"
                >
                  Refresh GPS Signal
                </button>
              </div>
            ) : (
              <div className="flex flex-col items-center pointer-events-none rt-glass-modal px-6 py-4 rounded-[24px]">
                <div className="w-8 h-8 border-[3px] border-[#F25C3B] border-t-transparent rounded-full animate-spin mb-3" />
                <span className="text-[15px] font-semibold text-[var(--color-rt-primary-text)]">Acquiring GPS Signal...</span>
                <span className="text-[12px] text-[var(--color-rt-secondary-text)] mt-1">
                  OpenStreetMap route polyline tracks live on location fix
                </span>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Warning alert if GPS drops or is denied while route exists */}
      {!isTimerOnlyActivity && gpsErrorMessage && route.length > 0 && (
        <div className="absolute top-[calc(3.25rem+var(--safe-top))] left-2.5 right-2.5 z-40 rt-glass-modal text-[var(--color-rt-primary-text)] px-3 py-1.5 rounded-full flex items-center justify-between pointer-events-auto text-[11px] font-medium overflow-hidden gap-2">
          <div className="flex items-center space-x-1.5 min-w-0">
            <AlertCircle size={13} className="shrink-0 text-[#F25C3B]" />
            <span className="truncate">{gpsErrorMessage}</span>
          </div>
          <button
            onClick={requestLocationFix}
            data-haptic="selection"
            className="shrink-0 rt-coral-glow-btn text-[#0A0A0A] text-[10px] font-bold px-2.5 py-0.5 rounded-full active:scale-95 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* FLOATING TOP BAR, COMPACT POP-UP BARS & FLOW-ANCHORED LEFT HUD (GPS outdoor sports ONLY) */}
      {!isTimerOnlyActivity && (
      <div className="relative z-10 flex flex-col px-2.5 sm:px-3 pt-[calc(0.5rem+var(--safe-top))] pb-1 space-y-1.5 pointer-events-none">
        <div className="flex items-center justify-between gap-1.5">
          {/* Compact Top-Left Smoked Liquid-Glass Run Tracking Bar */}
          <div className="pointer-events-auto h-9 pl-1 pr-3 rounded-full rt-liquid-glass inline-flex items-center space-x-2 min-w-0 select-none">
            <button
              type="button"
              onClick={() => navigate(-1)}
              data-haptic="selection"
              className="w-7 h-7 rounded-full rt-silver-orb flex items-center justify-center active:scale-90 transition-all cursor-pointer shrink-0"
              title="Back"
              aria-label="Go back"
            >
              <ChevronLeft size={15} strokeWidth={2.4} />
            </button>
            <span className="text-[12px] font-semibold tracking-tight text-[var(--color-rt-primary-text)] truncate inline-flex items-center gap-1.5">
              <span>{mode === 'duo' ? 'Duo' : 'Solo'}</span>
              <span aria-hidden="true" className="text-[var(--color-rt-muted-text)]">·</span>
              <span className="inline-flex items-center gap-1 truncate">
                {renderMapActivityIcon(selectedActivityMeta.id, 12, 'shrink-0')}
                <span className="truncate">{selectedActivityMeta.label}</span>
              </span>
            </span>
          </div>
        </div>

        {/* Official Event Participation Badge */}
        {eventId && (
          <div className="pointer-events-auto flex items-center justify-between rt-liquid-glass px-3 py-1.5 rounded-full w-full max-w-[calc(100%-3.25rem)] sm:max-w-[300px] text-[var(--color-rt-primary-text)] animate-in fade-in gap-1.5">
            <div className="flex items-center space-x-1.5 min-w-0">
              <Trophy size={12} className="text-[#F25C3B] shrink-0" />
              <span className="text-[10.5px] font-semibold text-[var(--color-rt-primary-text)] truncate">
                {decodeURIComponent(eventTitle) || 'Live Race Challenge'}
              </span>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-[#F25C3B]/18 border border-[#F25C3B]/35 text-[#F25C3B] font-dotted text-[9px] font-bold uppercase shrink-0">
              Chip
            </span>
          </div>
        )}

        {/* Compact Pinned Destination & Neon-Blue Auto-Route Pop-up Bar */}
        {pinnedDestination && isPinnedPopupVisible && (
          <div className="pointer-events-auto w-full max-w-[calc(100%-3.25rem)] sm:max-w-[310px] rt-glass-modal rounded-[20px] px-3 py-2 text-[var(--color-rt-primary-text)] relative overflow-hidden animate-in fade-in border border-[#00D4FF]/35">
            <div className="pointer-events-none absolute top-0 inset-x-4 h-[1.5px] bg-gradient-to-r from-transparent via-[#00E0FF]/90 to-transparent" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0 flex-1">
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#00E5FF] to-[#0077FF] text-[#021226] shadow-[0_0_12px_rgba(0,212,255,0.65)] flex items-center justify-center shrink-0">
                  {isRoutingDestination ? (
                    <RotateCw size={12} className="animate-spin text-[#021226]" />
                  ) : (
                    <Route size={12} strokeWidth={2.5} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center space-x-1.5">
                    <span className="text-[11.5px] font-bold text-[var(--color-rt-primary-text)] truncate">
                      {pinnedDestination.name}
                    </span>
                    {mode === 'duo' && pinnedDestination.pinnedByName && (
                      <span className="px-1.5 py-0 rounded-full bg-[#00D4FF]/16 border border-[#00D4FF]/40 text-[#00D4FF] text-[8.5px] font-bold shrink-0">
                        {pinnedDestination.pinnedByUid === auth.currentUser?.uid
                          ? 'You'
                          : pinnedDestination.pinnedByName.split(' ')[0]}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center space-x-1.5 text-[10px] text-[var(--color-rt-secondary-text)] leading-tight mt-0.5">
                    <span className="font-dotted tabular-nums font-bold text-[#00D4FF]">
                      {isRoutingDestination
                        ? 'Auto-mapping...'
                        : destinationRoute
                        ? formatRouteDistance(destinationRoute.distanceMeters)
                        : liveLocation
                        ? formatRouteDistance(haversineDistanceMeters(liveLocation, pinnedDestination))
                        : 'GPS...'}
                    </span>
                    {destinationRoute && !isRoutingDestination && (
                      <>
                        <span className="opacity-40">•</span>
                        <span className="font-semibold text-[var(--color-rt-primary-text)]">
                          {formatEstimatedRunTime(destinationRoute.distanceMeters, avgPace > 0 ? avgPace : 6.0)}
                        </span>
                        <span className="opacity-40 hidden sm:inline">•</span>
                        <span className="text-[#00E0FF] font-semibold truncate hidden sm:inline">
                          {destinationRoute.isLoop
                            ? 'Auto Loop'
                            : destinationRoute.isFallbackDirect
                            ? 'Direct'
                            : 'Auto Route'}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-1 shrink-0">
                <button
                  type="button"
                  onClick={() => clearPinnedDestination(true)}
                  data-haptic="selection"
                  title="Clear route"
                  className="px-2 py-1 rounded-full bg-[#00D4FF]/14 hover:bg-[#00D4FF]/24 border border-[#00D4FF]/40 text-[9.5px] font-bold text-[#00D4FF] inline-flex items-center space-x-1 cursor-pointer active:scale-95 transition-all"
                >
                  <MapPinOff size={10} />
                  <span>Clear</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPinnedPopupVisible(false)}
                  data-haptic="selection"
                  title="Close popup"
                  aria-label="Close popup"
                  className="w-6 h-6 rounded-full rt-silver-orb flex items-center justify-center cursor-pointer active:scale-95 transition-all"
                >
                  <X size={11} />
                </button>
              </div>
            </div>

            {destinationRoute && !destinationRoute.isFallbackDirect && destinationRoute.steps.length > 0 && (
              <div className="mt-1.5 pt-1.5 border-t border-[var(--color-rt-border-subtle)] flex items-center space-x-1 text-[9.5px] text-[var(--color-rt-secondary-text)]">
                <CornerUpRight size={10} className="text-[#00E0FF] shrink-0" />
                <span className="truncate">
                  {destinationRoute.steps[0].instruction}
                  {destinationRoute.steps[0].distanceMeters > 10
                    ? ` (${formatRouteDistance(destinationRoute.steps[0].distanceMeters)})`
                    : ''}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Slim Ready State Helper Tip */}
        {status === 'ready' && !isTapToPinDestinationActive && !pinnedDestination && !calibrationSuccessMessage && !isCalibrationTipDismissed && (
          <div className="pointer-events-auto self-start max-w-[calc(100%-3.25rem)] inline-flex items-center space-x-1.5 rt-liquid-glass px-3 py-1 rounded-full text-[10px] text-[var(--color-rt-primary-text)] animate-in fade-in select-none">
            <MapPin size={10} className="shrink-0 text-[#F25C3B]" />
            <span className="font-medium truncate">
              {mode === 'duo'
                ? 'Tap map to pin shared route'
                : 'Tap map to pin shortest route'}
            </span>
            <button
              type="button"
              onClick={() => setIsSearchingLocation(true)}
              data-haptic="selection"
              className="text-[9.5px] font-bold text-[#F25C3B] hover:text-[#FF886B] underline cursor-pointer shrink-0"
            >
              Pin
            </button>
            <button
              type="button"
              onClick={() => setIsCalibrationTipDismissed(true)}
              data-haptic="selection"
              className="pl-1 border-l border-[var(--color-rt-border)] text-[var(--color-rt-muted-text)] hover:text-[var(--color-rt-primary-text)] transition-colors cursor-pointer shrink-0"
              title="Dismiss tip"
              aria-label="Dismiss tip"
            >
              <X size={10} />
            </button>
          </div>
        )}

        {/* LEFT-SIDE FLOATING HUD */}
        <div className="pt-0.5 flex flex-col items-start space-y-1.5 pointer-events-none select-none">
          {/* Compact Live Duo Telemetry Pill/Card (Active Tracking/Paused Only) */}
          {mode === 'duo' && selectedPartner && status !== 'ready' && (
            <div className="pointer-events-auto">
              {isDuoCardMinimized ? (
                <motion.button
                  layout
                  initial={{ scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  type="button"
                  data-haptic="selection"
                  onClick={() => {
                    setIsDuoCardMinimized(false);
                    try { localStorage.setItem('rt_duo_card_minimized', 'false'); } catch {}
                  }}
                  className="h-8 px-2.5 rounded-full rt-liquid-glass text-[var(--color-rt-primary-text)] flex items-center space-x-1.5 transition-all active:scale-95 cursor-pointer group"
                  title={`Partner: ${selectedPartner.name.split(' ')[0]} (${partnerConnectionStatus}) • Tap to expand`}
                >
                  <div className="relative flex items-center justify-center shrink-0">
                    <Users size={13} style={{ color: partnerParticipantColor.primary }} />
                    <span className={cn(
                      "absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full",
                      selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                        ? "bg-emerald-400 shadow-[0_0_5px_#34D399]"
                        : partnerConnectionStatus === 'reconnecting'
                        ? "bg-amber-400 animate-pulse"
                        : "bg-rose-500"
                    )} />
                  </div>
                  <div className="flex items-center space-x-1.5 text-left">
                    <span className="text-[10px] font-bold text-[var(--color-rt-primary-text)] leading-none truncate max-w-[68px]">
                      {selectedPartner.name.split(' ')[0]}
                    </span>
                    <span className="text-[9.5px] font-dotted text-[var(--color-rt-secondary-text)] leading-none">
                      {isPartnerLocationStale && selectedPartner.id !== 'ghost_pacer'
                        ? 'Stale'
                        : separationDistanceFormatted || 'Sync'}
                    </span>
                  </div>
                  <Maximize2 size={10} className="text-[var(--color-rt-silver)] shrink-0" />
                </motion.button>
              ) : (
                <motion.div 
                  layout
                  initial={{ scale: 0.95, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="rt-liquid-glass px-3 py-2.5 rounded-[20px] text-[var(--color-rt-primary-text)] text-[10px] space-y-1.5 max-w-[222px]"
                >
                  <div className="flex items-center justify-between pb-1 border-b border-[var(--color-rt-border-subtle)] text-[9.5px] gap-2">
                    <div className="flex items-center space-x-1.5 font-bold text-[var(--color-rt-primary-text)] min-w-0">
                      <span
                        className={cn(
                          "w-2 h-2 rounded-full shrink-0",
                          selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                            ? "bg-emerald-400 shadow-[0_0_6px_#34D399]"
                            : partnerConnectionStatus === 'reconnecting'
                            ? "bg-amber-400 animate-pulse"
                            : "bg-rose-500"
                        )}
                      />
                      <span className="truncate">
                        {selectedPartner.id === 'ghost_pacer'
                          ? 'Duo Pacer'
                          : partnerConnectionStatus === 'connected'
                          ? 'Connected'
                          : partnerConnectionStatus === 'reconnecting'
                          ? 'Reconnecting'
                          : 'Offline'}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => {
                        setIsDuoCardMinimized(true);
                        try { localStorage.setItem('rt_duo_card_minimized', 'true'); } catch {}
                      }}
                      className="w-5 h-5 rounded-full rt-silver-orb flex items-center justify-center transition-colors cursor-pointer shrink-0"
                      title="Minimize to compact pill"
                    >
                      <Minimize2 size={10} />
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between space-x-2">
                      <div className="flex items-center space-x-1.5">
                        <span
                          className="w-2.5 h-1.5 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: myParticipantColor.primary }}
                        />
                        <span className="font-bold text-[var(--color-rt-primary-text)]">You</span>
                      </div>
                      <span className="font-dotted text-[10.5px] text-[var(--color-rt-primary-text)] font-bold">{distance.toFixed(2)} km</span>
                    </div>
                    <div className="flex items-center justify-between space-x-2">
                      <div className="flex items-center space-x-1.5 min-w-0">
                        <span
                          className="w-2.5 h-1.5 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: partnerParticipantColor.primary }}
                        />
                        <span className="font-bold text-[var(--color-rt-secondary-text)] truncate">{selectedPartner.name.split(' ')[0]}</span>
                      </div>
                      <span className="font-dotted text-[10.5px] text-[var(--color-rt-primary-text)] font-bold shrink-0">{(partnerDistance || 0).toFixed(2)} km</span>
                    </div>
                  </div>

                  {/* Last partner update & stale indicator */}
                  {selectedPartner.id !== 'ghost_pacer' && (
                    <div className="flex items-center justify-between text-[9px] text-[var(--color-rt-secondary-text)] gap-1.5">
                      <span className="truncate">
                        {partnerLastUpdateLabel ? `Updated ${partnerLastUpdateLabel}` : 'Awaiting GPS'}
                      </span>
                      {isPartnerLocationStale && partnerPosition && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/45 text-amber-300 font-bold uppercase text-[8px] shrink-0">
                          Stale
                        </span>
                      )}
                    </div>
                  )}

                  <div className="pt-1 border-t border-[var(--color-rt-border-subtle)] flex items-center justify-between text-[9.5px]">
                    <div className="flex items-center space-x-1 text-[var(--color-rt-secondary-text)]">
                      {bearingToPartner !== null ? (
                        <div 
                          className="w-3 h-3 flex items-center justify-center shrink-0 transition-transform duration-300"
                          style={{ transform: `rotate(${bearingToPartner}deg)`, color: partnerParticipantColor.primary }}
                        >
                          <Navigation2 size={10} className="fill-current" />
                        </div>
                      ) : (
                        <MapPin size={10} style={{ color: partnerParticipantColor.primary }} className="shrink-0" />
                      )}
                      <span>Apart:</span>
                    </div>
                    <span className={cn(
                      "font-bold font-dotted",
                      selectedPartner.id !== 'ghost_pacer' && partnerConnectionStatus === 'offline'
                        ? "text-rose-500 dark:text-rose-400"
                        : selectedPartner.id !== 'ghost_pacer' && partnerConnectionStatus === 'reconnecting'
                        ? "text-amber-400"
                        : "text-[#F25C3B]"
                    )}>
                      {selectedPartner.id !== 'ghost_pacer' && !partnerPosition
                        ? 'No fix yet'
                        : separationDistanceFormatted
                        ? isPartnerLocationStale && selectedPartner.id !== 'ghost_pacer'
                          ? `${separationDistanceFormatted} (stale)`
                          : separationDistanceFormatted
                        : 'Syncing'}
                    </span>
                  </div>

                  {/* Always-accessible Duo map focus controls */}
                  <div className="pt-1 border-t border-[var(--color-rt-border-subtle)] grid grid-cols-3 gap-1">
                    <button
                      type="button"
                      onClick={fitBothRunners}
                      data-haptic="selection"
                      className="px-1 py-1 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] text-[8.5px] font-bold flex items-center justify-center space-x-0.5 cursor-pointer active:scale-95"
                      title="Fit both runners and routes on map"
                    >
                      <Users size={9} className="text-[var(--color-rt-silver)]" />
                      <span>Both</span>
                    </button>
                    <button
                      type="button"
                      onClick={focusPartner}
                      data-haptic="selection"
                      className="px-1 py-1 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] text-[8.5px] font-bold flex items-center justify-center space-x-0.5 cursor-pointer active:scale-95"
                      title="Center map on partner"
                    >
                      <MapPin size={9} style={{ color: partnerParticipantColor.primary }} />
                      <span>Partner</span>
                    </button>
                    <button
                      type="button"
                      onClick={focusMe}
                      data-haptic="selection"
                      className="px-1 py-1 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] text-[8.5px] font-bold flex items-center justify-center space-x-0.5 cursor-pointer active:scale-95"
                      title="Center map on your location"
                    >
                      <LocateFixed size={9} style={{ color: myParticipantColor.primary }} />
                      <span>Me</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </div>
          )}

          {/* Dynamic Accurate Compass Floating HUD Widget inside Map */}
          <div className="pointer-events-auto">
            <MapCompass 
              heading={heading} 
              isMoving={isMoving}
              isHeadingFollowActive={isHeadingFollowActive}
              onToggleHeadingFollow={handleToggleHeadingFollow}
              onResetNorth={handleResetNorth}
              telemetry={{
                lat: liveLocation?.lat,
                lng: liveLocation?.lng,
                accuracy: accuracy ?? smoothedAccuracy,
                targetBearing: mode === 'duo' && selectedPartner ? bearingToPartner : null,
                targetLabel: selectedPartner ? selectedPartner.name.split(' ')[0] : undefined
              }}
              onCalibrateLocationDirection={handleCalibrateLocationDirection}
              onManualHeadingSet={handleManualHeadingSet}
            />
          </div>
        </div>
      </div>
      )}

      {/* FLOATING MAP CONTROLS DOCK (GPS outdoor sports ONLY) */}
      {!isTimerOnlyActivity && (
      <div
        className="absolute right-2.5 sm:right-3 top-[calc(3.4rem+var(--safe-top))] z-20 flex flex-col items-center space-y-2 select-none transition-opacity duration-200 opacity-100 pointer-events-auto"
      >
        {/* 1. Rotate Map with Phone Toggle Button */}
        <div className="relative">
          <button
            type="button"
            data-haptic="selection"
            onClick={() => handleToggleHeadingFollow()}
            className={cn(
              "w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer relative",
              isHeadingFollowActive ? "rt-coral-glow-btn text-[#0A0A0A]" : "rt-silver-orb"
            )}
            title={
              isHeadingFollowActive
                ? "Rotate Map with Phone: ACTIVE (Map turns as you rotate your phone • Tap to lock North)"
                : "Rotate Map with Phone: OFF (North-Up • Tap to turn map with phone)"
            }
          >
            <div 
              className="flex items-center justify-center transition-transform"
              style={{
                transform: isHeadingFollowActive && heading !== null ? `rotate(${heading}deg)` : 'rotate(0deg)',
                transition: 'transform 0.12s linear'
              }}
            >
              <Navigation2 
                size={16} 
                className={cn(
                  isHeadingFollowActive 
                    ? "text-[#0A0A0A] fill-[#0A0A0A]" 
                    : "text-[#F25C3B] fill-[#F25C3B]/80"
                )} 
              />
            </div>

            {isHeadingFollowActive && (
              <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#F25C3B] opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#F25C3B] border border-white" />
              </span>
            )}
          </button>
        </div>

        {/* 2. Map Theme Switcher (Satellite, Street OSM, Night Dark, Terrain) */}
        <div className="relative">
          <button
            type="button"
            data-haptic="selection"
            onClick={() => setIsMapThemeMenuOpen((prev) => !prev)}
            aria-label={`Map theme: ${MAP_THEMES[mapTheme].label}`}
            aria-expanded={isMapThemeMenuOpen}
            className={cn(
              "w-11 h-11 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer relative",
              isMapThemeMenuOpen || mapTheme === 'satellite'
                ? "rt-coral-glow-btn text-[#0A0A0A]"
                : "rt-silver-orb"
            )}
            title={`Map theme: ${MAP_THEMES[mapTheme].label}`}
          >
            <Layers size={17} className={isMapThemeMenuOpen || mapTheme === 'satellite' ? "text-[#0A0A0A]" : "text-current"} />
          </button>

          {isMapThemeMenuOpen && (
            <>
              <button
                type="button"
                aria-label="Close map themes"
                onClick={() => setIsMapThemeMenuOpen(false)}
                className="fixed inset-0 z-20 cursor-default bg-transparent"
              />
              <div
                role="menu"
                aria-label="Choose map theme"
                className="absolute right-13 top-0 z-30 w-56 rounded-2xl rt-glass-modal p-2 shadow-2xl border border-white/15"
              >
                <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--color-rt-secondary-text)]">
                  Map Theme
                </p>
                <div className="flex flex-col gap-1">
                  {MAP_THEME_LIST.map((themeItem) => {
                    const isSelected = mapTheme === themeItem.id;
                    const ThemeIcon =
                      themeItem.id === 'satellite'
                        ? Satellite
                        : themeItem.id === 'dark'
                          ? Moon
                          : themeItem.id === 'terrain'
                            ? Mountain
                            : MapIcon;
                    return (
                      <button
                        key={themeItem.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelected}
                        data-haptic="selection"
                        onClick={() => handleSelectMapTheme(themeItem.id)}
                        className={cn(
                          "min-h-[48px] w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer active:scale-[0.98]",
                          isSelected
                            ? "bg-white/15 ring-1 ring-white/35 text-[var(--color-rt-primary-text)]"
                            : "hover:bg-white/10 text-[var(--color-rt-primary-text)]"
                        )}
                      >
                        <span
                          className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center border border-white/25 shadow-inner"
                          style={{ background: themeItem.swatchStyle }}
                        >
                          <ThemeIcon
                            size={14}
                            className={themeItem.isDarkBase ? "text-white" : "text-[#0A0A0A]"}
                          />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-semibold leading-tight truncate">
                            {themeItem.label}
                          </span>
                          <span className="block text-[10.5px] text-[var(--color-rt-secondary-text)] leading-tight truncate mt-0.5">
                            {themeItem.subtitle}
                          </span>
                        </span>
                        {isSelected && (
                          <Check size={15} className="text-[#00E5FF] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        {/* 3. Pin Destination & Shortest Route */}
        <button
          onClick={() => {
            setIsMapThemeMenuOpen(false);
            setIsSearchingLocation(true);
          }}
          data-haptic="selection"
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer relative",
            pinnedDestination ? "rt-coral-glow-btn text-[#0A0A0A]" : "rt-silver-orb"
          )}
          title={
            pinnedDestination
              ? `Destination: ${pinnedDestination.name} (Tap to change)`
              : "Pin Destination & Shortest Route"
          }
        >
          <MapPin size={16} className={pinnedDestination ? "text-[#0A0A0A]" : "text-current"} />
          {pinnedDestination && (
            <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-[#F25C3B] border border-white" />
          )}
        </button>

        {/* 4. Lock Runner Dead-Center & Street-Level HD Zoom */}
        <button
          type="button"
          data-haptic="selection"
          onClick={() => {
            setIsAutoCenter(true);
            requestLocationFix();
            const target = liveLocation || (route.length > 0 ? route[route.length - 1] : null) || rawGpsCoordsRef.current;
            if (mapLibreRef.current && target) {
              mapLibreRef.current.easeTo({ center: [target.lng, target.lat], zoom: 18, duration: 400 });
            }
          }}
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer relative",
            isAutoCenter
              ? "rt-silver-orb ring-1 ring-[#00D4FF]/65 shadow-[0_0_12px_rgba(0,212,255,0.45)]"
              : "rt-silver-orb"
          )}
          title={isAutoCenter ? "Camera locked on runner (map glides under you)" : "Lock camera on your location"}
        >
          <LocateFixed size={16} className="text-[#00D4FF]" />
          {isAutoCenter && (
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#00E5FF] shadow-[0_0_6px_#00E5FF]" />
          )}
        </button>

        {/* 5. Recenter / Lock Camera Back On Runner */}
        {!isAutoCenter && (
          <button
            type="button"
            data-haptic="selection"
            onClick={() => {
              setIsAutoCenter(true);
              const target = liveLocation || (route.length > 0 ? route[route.length - 1] : null) || rawGpsCoordsRef.current;
              if (mapLibreRef.current && target) {
                mapLibreRef.current.easeTo({ center: [target.lng, target.lat], duration: 350 });
              }
            }}
            className="w-10 h-10 rounded-full bg-gradient-to-br from-[#00E5FF] to-[#0077FF] text-[#021226] shadow-[0_0_18px_rgba(0,212,255,0.75)] flex items-center justify-center animate-in fade-in transition-all active:scale-90 cursor-pointer relative"
            title="Lock map back to your fixed location"
          >
            <Navigation2 size={16} className="text-[#021226] fill-[#021226]" />
            <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00E5FF] opacity-85" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
            </span>
          </button>
        )}

        {/* 6. Zoom In & Out (Liquid Glass Vertical Capsule) */}
        <div className="flex flex-col rounded-full rt-liquid-glass overflow-hidden divide-y divide-[var(--color-rt-border-subtle)]">
          <button
            type="button"
            data-haptic="selection"
            onClick={() => {
              if (mapLibreRef.current) {
                mapLibreRef.current.zoomIn();
              }
            }}
            className="w-10 h-8 flex items-center justify-center text-[var(--color-rt-silver)] hover:text-[var(--color-rt-primary-text)] hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
            title="Zoom In (+)"
          >
            <Plus size={15} />
          </button>
          <button
            type="button"
            data-haptic="selection"
            onClick={() => {
              if (mapLibreRef.current) {
                mapLibreRef.current.zoomOut();
              }
            }}
            className="w-10 h-8 flex items-center justify-center text-[var(--color-rt-silver)] hover:text-[var(--color-rt-primary-text)] hover:bg-white/10 active:scale-90 transition-all cursor-pointer"
            title="Zoom Out (-)"
          >
            <Minus size={15} />
          </button>
        </div>

        {/* 7. Full Map / Dashboard Toggle (Active / Paused Run HUD Only) */}
        {status !== 'ready' && (
          <button
            type="button"
            data-haptic="selection"
            onClick={() => setIsCardCollapsed(!isCardCollapsed)}
            className={cn(
              "w-10 h-10 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer",
              isCardCollapsed ? "rt-coral-glow-btn text-[#0A0A0A]" : "rt-silver-orb"
            )}
            title={isCardCollapsed ? "Expand Run Dashboard" : "Full Screen Map View"}
          >
            {isCardCollapsed ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        )}

        {/* 8. Fit Both Runners & Focus Partner (Duo Mode — always reachable) */}
        {mode === 'duo' && selectedPartner && (
          <>
            <button
              type="button"
              data-haptic="selection"
              onClick={fitBothRunners}
              className="w-10 h-10 rounded-full rt-silver-orb flex items-center justify-center transition-all active:scale-90 cursor-pointer"
              title="Fit both runners and routes on map"
              aria-label="Fit both runners"
            >
              <Users size={16} className="text-[#F25C3B]" />
            </button>
            <button
              type="button"
              data-haptic="selection"
              onClick={focusPartner}
              className="w-10 h-10 rounded-full rt-silver-orb flex items-center justify-center transition-all active:scale-90 cursor-pointer relative"
              title={`Center map on ${selectedPartner.name.split(' ')[0]}`}
              aria-label="Focus partner"
            >
              <MapPin size={16} style={{ color: partnerParticipantColor.primary }} />
              {selectedPartner.id !== 'ghost_pacer' && isPartnerLocationStale && partnerPosition && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-400 border border-[#0A0A0A]" />
              )}
            </button>
          </>
        )}
      </div>
      )}

      {/* COMPACT MAP DOCK (READY) & ACTIVE RUN TRACKING HUD (GPS outdoor sports ONLY) */}
      {!isTimerOnlyActivity && status !== 'summary' && (
        <motion.div
          layout
          initial={{ y: 200 }}
          animate={{ y: 0 }}
          transition={{ type: 'spring', damping: 26, stiffness: 280 }}
          className={cn(
            "relative z-20 text-[var(--color-rt-primary-text)] rounded-t-[28px] px-4 sm:px-5 flex flex-col mt-auto pointer-events-auto transition-all duration-300 select-none overflow-y-auto max-h-[60dvh] sm:max-h-[64dvh] no-scrollbar rt-liquid-glass",
            status === 'ready'
              ? "pt-3 pb-[calc(0.85rem+var(--safe-bottom))]"
              : isCardCollapsed
                ? "pt-1.5 pb-2.5"
                : "pt-1.5 pb-safe"
          )}
        >
          {status === 'ready' ? (
            <div className="relative z-10 flex flex-col gap-2">
              {/* Compact Event Already Completed Banner */}
              {eventId && existingEventResult && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-white/[0.04] border border-white/[0.08] text-[11px]">
                  <div className="flex items-center space-x-2 min-w-0">
                    <Trophy size={13} className="shrink-0 text-white" />
                    <span className="truncate font-semibold text-[var(--color-rt-primary-text)]">
                      Completed ({existingEventResult.distanceKm.toFixed(2)} km • {formatTime(existingEventResult.durationSeconds)})
                    </span>
                  </div>
                  <div className="flex items-center space-x-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate('/community')}
                      data-haptic="selection"
                      className="px-2.5 py-1 rounded-full bg-white text-[#0A0A0A] font-bold text-[10px] cursor-pointer active:scale-95 transition-transform"
                    >
                      Standings
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigate(`/run?mode=${mode}`, { replace: true });
                        setExistingEventResult(null);
                        setShowEventAlreadyFinishedModal(false);
                      }}
                      data-haptic="selection"
                      className="px-2.5 py-1 rounded-full border border-white/15 text-[var(--color-rt-secondary-text)] hover:text-white font-semibold text-[10px] cursor-pointer active:scale-95 transition-colors"
                    >
                      Run Free
                    </button>
                  </div>
                </div>
              )}

              {/* Compact Partner Unavailable Alert */}
              {mode === 'duo' && partnerUnavailableMsg && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <AlertCircle size={12} className="shrink-0 text-rose-400" />
                    <span className="truncate">{partnerUnavailableMsg}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPartnerUnavailableMsg(null)}
                    className="p-0.5 text-rose-300 hover:text-white cursor-pointer shrink-0"
                    aria-label="Dismiss alert"
                  >
                    <X size={12} />
                  </button>
                </div>
              )}

              {/* Compact Partner Ready Prompt */}
              {mode === 'duo' && selectedPartner && partnerReadyToStart && !userReadyToStart && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-[11px] text-emerald-100">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                    <span className="truncate font-semibold">
                      {selectedPartner.name.split(' ')[0]} is ready — tap Start to begin 3-2-1 countdown!
                    </span>
                  </div>
                </div>
              )}

              {/* Compact Mode & Partner / GPS Meta Row */}
              <div className="flex items-center justify-between gap-2 pb-1">
                {!eventId ? (
                  <div className="inline-flex items-center p-0.5 rounded-full bg-white/[0.06] border border-white/[0.1] shrink-0">
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={switchToSoloMode}
                      className={cn(
                        "px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer",
                        mode === 'solo'
                          ? "bg-white text-[#0A0A0A]"
                          : "text-[var(--color-rt-secondary-text)] hover:text-white"
                      )}
                    >
                      Solo
                    </button>
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={switchToDuoMode}
                      className={cn(
                        "px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer",
                        mode === 'duo'
                          ? "bg-white text-[#0A0A0A]"
                          : "text-[var(--color-rt-secondary-text)] hover:text-white"
                      )}
                    >
                      Duo
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-400">
                    Official Race · Running
                  </span>
                )}

                {mode === 'duo' ? (
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setIsPartnerPickerOpen(true)}
                    className="flex items-center space-x-2 min-w-0 px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] transition-colors cursor-pointer"
                    title="Choose or switch Duo crewmate"
                  >
                    {selectedPartner ? (
                      <>
                        <div className="relative shrink-0">
                          <RtAvatar src={selectedPartner.photoUrl} size={20} className="ring-1 ring-white/20" />
                          <span
                            className={cn(
                              "absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-1 ring-[#0A0A0A]",
                              selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                                ? "bg-emerald-400"
                                : partnerConnectionStatus === 'reconnecting' || isPartnerAppOnline
                                ? "bg-amber-400"
                                : "bg-neutral-500"
                            )}
                          />
                        </div>
                        <span className="text-[11.5px] font-semibold text-[var(--color-rt-primary-text)] truncate max-w-[120px]">
                          {selectedPartner.name.split(' ')[0]}
                        </span>
                      </>
                    ) : (
                      <>
                        <Users size={13} className="text-[var(--color-rt-secondary-text)] shrink-0" />
                        <span className="text-[11.5px] font-semibold text-[var(--color-rt-secondary-text)] truncate">
                          Pick Mate
                        </span>
                      </>
                    )}
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--color-rt-secondary-text)] font-medium truncate">
                    {selectedActivityMeta.trackingMode === 'timer'
                      ? 'Timer Mode · No GPS needed'
                      : isLocationDenied && !isLocationAlreadyEnabled
                        ? 'Enable GPS location'
                        : targetGoal
                          ? `Target ${targetGoal} km`
                          : smoothedAccuracy
                            ? `GPS ±${Math.round(smoothedAccuracy)}m`
                            : 'GPS Ready'}
                  </span>
                )}
              </div>

              {/* Compact Two-Sided Duo Sync Readiness Strip */}
              {mode === 'duo' && selectedPartner && (
                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-2xl rt-glass-card text-[10px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border shrink-0",
                        userReadyToStart
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : "bg-white/[0.05] text-[var(--color-rt-secondary-text)] border-white/[0.08]"
                      )}
                    >
                      <span className={cn("w-1.5 h-1.5 rounded-full", userReadyToStart ? "bg-emerald-400" : "bg-neutral-400")} />
                      <span>{userReadyToStart ? 'You: Ready' : 'You: Tap Start'}</span>
                    </span>

                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border truncate",
                        partnerReadyToStart
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          : selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                          ? "bg-white/[0.05] text-[var(--color-rt-primary-text)] border-white/[0.1]"
                          : isPartnerAppOnline
                          ? "bg-sky-500/10 text-sky-300 border-sky-500/25"
                          : "bg-white/[0.04] text-[var(--color-rt-muted-text)] border-white/[0.06]"
                      )}
                    >
                      <span
                        className={cn(
                          "w-1.5 h-1.5 rounded-full shrink-0",
                          partnerReadyToStart
                            ? "bg-emerald-400 animate-pulse"
                            : selectedPartner.id === 'ghost_pacer' || partnerConnectionStatus === 'connected'
                            ? "bg-emerald-400"
                            : partnerConnectionStatus === 'reconnecting' || isPartnerAppOnline
                            ? "bg-amber-400"
                            : "bg-neutral-500"
                        )}
                      />
                      <span className="truncate">
                        {selectedPartner.name.split(' ')[0]}:{' '}
                        {partnerReadyToStart
                          ? 'Ready'
                          : selectedPartner.id === 'ghost_pacer'
                          ? 'Pacer Ready'
                          : partnerConnectionStatus === 'connected'
                          ? 'In Lobby'
                          : partnerConnectionStatus === 'reconnecting'
                          ? 'Reconnecting'
                          : isPartnerAppOnline
                          ? 'Online in App'
                          : 'Offline'}
                      </span>
                    </span>
                  </div>

                  {selectedPartner.id !== 'ghost_pacer' && !partnerReadyToStart && !userReadyToStart && partnerConnectionStatus !== 'connected' && (
                    <button
                      type="button"
                      onClick={handleBuzzPartner}
                      data-haptic="selection"
                      className="px-2 py-0.5 rounded-full bg-[#F25C3B]/20 hover:bg-[#F25C3B]/30 border border-[#F25C3B]/40 text-[#FF886B] font-bold uppercase tracking-wider shrink-0 cursor-pointer active:scale-95 transition-transform"
                      title="Invite crewmate into this Duo Lobby"
                    >
                      Invite
                    </button>
                  )}
                </div>
              )}

              {/* Iconic 3-Slot Launch Row: Sport Logo (Left) · Start Button (Center) · Add Route / Timer (Right) */}
              <div className="flex items-center justify-between gap-3 pt-1">
                {/* Left: Circular Sport Logo Button (opens full-screen searchable Choose Activity page) */}
                <MapActivityLogoButton
                  value={activityType}
                  onClick={() => setIsActivityPickerOpen(true)}
                  lockedForEvent={Boolean(eventId)}
                  disabled={mode === 'duo' && userReadyToStart && !partnerReadyToStart}
                />

                {/* Center: Primary Start Button OR Duo Handshake Controls */}
                <div className="flex items-center justify-center gap-1.5 flex-1 min-w-0">
                  {mode === 'duo' && selectedPartner && userReadyToStart && !partnerReadyToStart ? (
                    <>
                      <div className="px-3 py-2 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-bold text-[10px] flex items-center space-x-1.5 min-w-0">
                        <span
                          className={cn(
                            "w-1.5 h-1.5 rounded-full animate-pulse shrink-0",
                            partnerConnectionStatus === 'connected' ? "bg-emerald-400" : "bg-amber-400"
                          )}
                        />
                        <span className="truncate">Awaiting {selectedPartner.name.split(' ')[0]}</span>
                      </div>
                      {selectedPartner.id !== 'ghost_pacer' && (
                        <button
                          type="button"
                          onClick={handleBuzzPartner}
                          data-haptic="medium"
                          className="px-3 py-2 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[10.5px] tracking-wider uppercase flex items-center space-x-1 active:scale-95 transition-transform cursor-pointer shrink-0"
                          title={partnerConnectionStatus === 'connected' ? "Buzz partner to tap Start" : "Send Duo lobby invite notification"}
                        >
                          <Bell size={11.5} />
                          <span>{partnerConnectionStatus === 'connected' ? 'Buzz' : 'Invite'}</span>
                        </button>
                      )}
                      {selectedPartner.id === 'ghost_pacer' && (
                        <button
                          type="button"
                          onClick={handleSimulatePartnerStart}
                          data-haptic="selection"
                          className="px-2.5 py-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[10.5px] font-bold text-[var(--color-rt-primary-text)] active:scale-95 transition-all cursor-pointer shrink-0"
                          title="Launch ghost pacer session now"
                        >
                          Go
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCancelReady}
                        data-haptic="selection"
                        className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0"
                        title="Cancel ready state"
                        aria-label="Cancel ready state"
                      >
                        <X size={14} />
                      </button>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedActivityMeta.trackingMode !== 'timer' && isLocationDenied && !isLocationAlreadyEnabled) {
                            requestLocationFix();
                            setShowLocationRequiredModal(true);
                          } else {
                            handleStartRun();
                          }
                        }}
                        data-haptic="medium"
                        aria-label={
                          selectedActivityMeta.trackingMode === 'timer'
                            ? `Start ${selectedActivityMeta.label} Timer`
                            : isLocationDenied && !isLocationAlreadyEnabled
                              ? 'Enable GPS location'
                              : `Start ${selectedActivityMeta.label}`
                        }
                        title={
                          selectedActivityMeta.trackingMode === 'timer'
                            ? `Start ${selectedActivityMeta.label} Timer`
                            : isLocationDenied && !isLocationAlreadyEnabled
                              ? 'Location access required to start'
                              : `Start ${selectedActivityMeta.label}`
                        }
                        className={cn(
                          "w-[64px] h-[64px] rounded-full flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0",
                          selectedActivityMeta.trackingMode !== 'timer' && isLocationDenied && !isLocationAlreadyEnabled
                            ? "bg-rose-600 hover:bg-rose-500 text-white shadow-[0_6px_20px_rgba(225,29,72,0.45)]"
                            : "rt-coral-glow-btn text-[#0A0A0A]"
                        )}
                      >
                        {selectedActivityMeta.trackingMode !== 'timer' && isLocationDenied && !isLocationAlreadyEnabled ? (
                          <MapPinOff size={24} className="text-white" />
                        ) : (
                          <Play size={26} className="fill-current ml-1" />
                        )}
                      </button>
                      {selectedActivityMeta.trackingMode === 'timer' && (
                        <span className="text-[11px] font-semibold text-white leading-tight whitespace-nowrap">
                          Start Timer
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Right: Add Route (for GPS sports) OR Quick Timer Badge (for non-map sports) */}
                {selectedActivityMeta.trackingMode === 'timer' ? (
                  <button
                    type="button"
                    data-haptic="medium"
                    onClick={handleStartRun}
                    aria-label={`Start ${selectedActivityMeta.label} Timer`}
                    title="Start activity timer"
                    className="flex flex-col items-center gap-1 group cursor-pointer active:scale-95 transition-transform shrink-0 min-w-[60px]"
                  >
                    <div className="w-[50px] h-[50px] rounded-full flex items-center justify-center transition-colors border bg-white/[0.08] border-white/[0.10] text-white group-hover:bg-white/[0.14]">
                      <Timer size={21} strokeWidth={1.9} />
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--color-rt-secondary-text)] leading-tight whitespace-nowrap">
                      Timer
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setIsTapToPinDestinationActive((prev) => !prev)}
                    aria-label="Pin a route destination on the map"
                    title="Tap map to pin a route destination"
                    className="flex flex-col items-center gap-1 group cursor-pointer active:scale-95 transition-transform shrink-0 min-w-[60px]"
                  >
                    <div
                      className={cn(
                        "w-[50px] h-[50px] rounded-full flex items-center justify-center transition-colors border",
                        isTapToPinDestinationActive || pinnedDestination
                          ? "bg-[#00D4FF]/18 border-[#00D4FF]/50 text-[#00E5FF]"
                          : "bg-white/[0.08] border-white/[0.10] text-white group-hover:bg-white/[0.14]"
                      )}
                    >
                      <Route size={21} strokeWidth={1.9} />
                    </div>
                    <span className="text-[11px] font-semibold text-[var(--color-rt-secondary-text)] leading-tight whitespace-nowrap">
                      {pinnedDestination ? 'Route Set' : isTapToPinDestinationActive ? 'Tap Map' : 'Add Route'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* DRAGGABLE HANDLEBAR (ACTIVE / PAUSED RUN ONLY) */}
              <motion.div
                drag="y"
                dragConstraints={{ top: 0, bottom: 0 }}
                dragElastic={0.4}
                onDragEnd={(_e, info) => {
                  if (info.offset.y > 30 || info.velocity.y > 150) {
                    setIsCardCollapsed(true);
                  } else if (info.offset.y < -30 || info.velocity.y < -150) {
                    setIsCardCollapsed(false);
                  }
                }}
                onClick={() => setIsCardCollapsed(prev => !prev)}
                data-haptic="selection"
                className="relative z-10 w-full flex flex-col items-center justify-center pt-1 pb-1.5 cursor-grab active:cursor-grabbing select-none group touch-none"
                title={isCardCollapsed ? "Tap or drag up to expand HUD" : "Tap or drag down to see full screen map"}
              >
                <div className="w-11 h-1 rounded-full bg-black/20 dark:bg-white/32 group-hover:bg-white/60 transition-all mb-1" />
                <div className="flex items-center space-x-1 text-[9.5px] font-bold uppercase tracking-[0.14em] text-[var(--color-rt-muted-text)] group-hover:text-[var(--color-rt-primary-text)] transition-colors">
                  {isCardCollapsed ? (
                    <>
                      <ChevronUp size={12} className="animate-bounce text-[var(--color-rt-primary-text)]" />
                      <span>FULL MAP • DRAG UP</span>
                    </>
                  ) : (
                    <>
                      <ChevronDown size={12} className="text-[var(--color-rt-silver)]" />
                      <span>DRAG DOWN FOR FULL MAP</span>
                    </>
                  )}
                </div>
              </motion.div>

              {/* WHEN COLLAPSED DURING ACTIVE RUN: SLEEK COMPACT LIVE STRIP */}
              {isCardCollapsed ? (
                <div className="relative z-10 flex items-center justify-between py-1.5 pb-1 animate-in fade-in duration-200 gap-2">
                  <div
                    onClick={() => setIsCardCollapsed(false)}
                    className="flex items-center space-x-2.5 cursor-pointer hover:opacity-90 min-w-0 flex-1"
                  >
                    {selectedActivityMeta.trackingMode === 'timer' ? (
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
                          <span className="text-[12px] font-bold tracking-tight text-[var(--color-rt-primary-text)] truncate">
                            {mode === 'duo' && selectedPartner ? `Duo ${selectedActivityMeta.shortLabel}` : selectedActivityMeta.label} • <span className="font-dotted">{formatTime(movingTime)}</span>
                          </span>
                        </div>
                        <span className="text-[10px] text-[var(--color-rt-secondary-text)] block mt-0.5 truncate">
                          {status === 'tracking' ? 'Timer Running' : 'Timer Paused'}
                        </span>
                      </div>
                    ) : mode === 'duo' && selectedPartner ? (
                      <div className="flex items-center space-x-2 min-w-0">
                        <RtAvatar src={selectedPartner.photoUrl} size={30} className="ring-1 ring-[var(--color-rt-border)] shrink-0" />
                        <div className="min-w-0">
                          <span className="text-[12px] font-bold tracking-tight text-[var(--color-rt-primary-text)] truncate block leading-tight">
                            Duo {selectedActivityMeta.shortLabel} • {selectedPartner.name}
                          </span>
                          <span className="text-[10px] text-[var(--color-rt-secondary-text)] font-dotted truncate block">
                            {selectedActivityMeta.metricMode === 'speed'
                              ? `${distance.toFixed(2)} km • ${formatSpeedKmhFromPace(currentPace || avgPace)} km/h`
                              : `${distance.toFixed(2)} km • ${formatPace(currentPace || avgPace)}/km`}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="min-w-0">
                        <div className="flex items-center space-x-1.5">
                          <span className="w-2 h-2 rounded-full bg-white animate-pulse shrink-0" />
                          <span className="text-[12px] font-bold tracking-tight text-[var(--color-rt-primary-text)] truncate">
                            Solo {selectedActivityMeta.shortLabel} • <span className="font-dotted">{distance.toFixed(2)} km</span>
                          </span>
                        </div>
                        <span className="text-[10px] text-[var(--color-rt-secondary-text)] font-dotted block mt-0.5 truncate">
                          {selectedActivityMeta.metricMode === 'speed'
                            ? `${formatSpeedKmhFromPace(currentPace || avgPace)} km/h • ${formatTime(movingTime)}`
                            : `${formatPace(currentPace || avgPace)}/km • ${formatTime(movingTime)}`}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Quick Actions on the Collapsed Live Bar */}
                  <div className="flex items-center space-x-1.5 shrink-0">
                    {status === 'tracking' ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setStatus('paused');
                        }}
                        data-haptic="medium"
                        className="px-3.5 py-1.5 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-bold text-[11px] flex items-center space-x-1 active:scale-95 cursor-pointer"
                      >
                        <Pause size={12} />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        onClick={handleResumeRun}
                        data-haptic="medium"
                        className="px-3.5 py-1.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[11px] flex items-center space-x-1 active:scale-95 cursor-pointer"
                      >
                        <Play size={12} className="fill-current" />
                        <span>Resume</span>
                      </button>
                    )}

                    <button
                      onClick={() => setIsCardCollapsed(false)}
                      data-haptic="selection"
                      className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center transition-colors cursor-pointer"
                      title="Expand Run HUD"
                    >
                      <ChevronUp size={15} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative z-10">
          {/* HEAD-TO-HEAD DUO COMPARISON HUD (Active/Paused GPS Sports Only) */}
          {mode === 'duo' && selectedPartner && selectedActivityMeta.trackingMode !== 'timer' && (
            <div className="rt-glass-card rounded-[24px] p-3 mb-2.5">
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--color-rt-border-subtle)] text-[10px] font-bold gap-2">
                <div className="flex items-center space-x-1.5 text-[var(--color-rt-primary-text)] min-w-0">
                  <Users size={12} style={{ color: partnerParticipantColor.primary }} className="shrink-0" />
                  <span className="truncate">Head-to-Head Duo</span>
                </div>
                <div className="flex items-center space-x-1.5 shrink-0">
                  <span className={cn(
                    "w-1.5 h-1.5 rounded-full",
                    selectedPartner.id === 'ghost_pacer'
                      ? "bg-[#DDE1E8]"
                      : partnerConnectionStatus === 'connected'
                        ? "bg-emerald-500 animate-pulse"
                        : partnerConnectionStatus === 'reconnecting'
                        ? "bg-amber-400 animate-pulse"
                        : "bg-rose-500"
                  )} />
                  <span className={cn(
                    "text-[9.5px] uppercase font-bold tracking-wider",
                    selectedPartner.id !== 'ghost_pacer' && partnerConnectionStatus === 'offline'
                      ? "text-rose-500 dark:text-rose-400"
                      : selectedPartner.id !== 'ghost_pacer' && partnerConnectionStatus === 'reconnecting'
                      ? "text-amber-400"
                      : "text-[var(--color-rt-secondary-text)]"
                  )}>
                    {selectedPartner.id === 'ghost_pacer'
                      ? "Ghost Pacer"
                      : partnerConnectionStatus === 'connected'
                        ? isPartnerLocationStale ? "Stale GPS" : "Connected"
                        : partnerConnectionStatus === 'reconnecting'
                        ? "Reconnecting"
                        : "Offline"}
                  </span>
                  {selectedPartner.id !== 'ghost_pacer' && partnerLastUpdateLabel && (
                    <span className="text-[9px] font-medium text-[var(--color-rt-muted-text)] normal-case">
                      · {partnerLastUpdateLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 items-center text-center gap-1">
                {/* YOU */}
                <div className="flex flex-col items-center">
                  <span className="inline-flex items-center space-x-1 text-[9px] font-bold text-[var(--color-rt-muted-text)] uppercase tracking-wider">
                    <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: myParticipantColor.primary }} />
                    <span>YOU</span>
                  </span>
                  <span className="text-[17px] sm:text-[19px] font-bold text-[var(--color-rt-primary-text)] font-dotted">{distance.toFixed(2)} km</span>
                  <span className="text-[10px] font-dotted font-bold" style={{ color: myParticipantColor.primary }}>
                    {selectedActivityMeta.metricMode === 'speed'
                      ? `${formatSpeedKmhFromPace(currentPace || avgPace)} km/h`
                      : `${formatPace(currentPace || avgPace)}/km`}
                  </span>
                </div>

                {/* DELTA BADGE */}
                <div className="flex flex-col items-center px-0.5">
                  {(() => {
                    const deltaMeters = Math.round((distance - partnerDistance) * 1000);
                    if (Math.abs(deltaMeters) < 20) {
                      return (
                        <span className="px-2 py-0.5 rounded-full rt-glass-card text-emerald-600 dark:text-emerald-300 text-[9px] font-bold tracking-wider">
                          MATCHED
                        </span>
                      );
                    } else if (deltaMeters > 0) {
                      return (
                        <span className="px-2 py-0.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-dotted text-[9.5px] font-bold">
                          +{deltaMeters}m
                        </span>
                      );
                    } else {
                      return (
                        <span className="px-2 py-0.5 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-dotted text-[9.5px] font-bold">
                          -{Math.abs(deltaMeters)}m
                        </span>
                      );
                    }
                  })()}
                  <span className="text-[8.5px] text-[var(--color-rt-muted-text)] mt-1 uppercase font-semibold tracking-wider">Delta</span>
                </div>

                {/* PARTNER */}
                <div className="flex flex-col items-center min-w-0">
                  <div className="flex items-center space-x-1 max-w-full">
                    <span className="w-2 h-2 rounded-full inline-block shrink-0" style={{ backgroundColor: partnerParticipantColor.primary }} />
                    <span className="text-[9px] font-bold text-[var(--color-rt-secondary-text)] truncate uppercase tracking-wider">
                      {selectedPartner.name.split(' ')[0]}
                    </span>
                  </div>
                  <span className="text-[17px] sm:text-[19px] font-bold text-[var(--color-rt-primary-text)] font-dotted">
                    {partnerDistance.toFixed(2)} km
                  </span>
                  <span className="text-[10px] font-dotted font-bold" style={{ color: partnerParticipantColor.primary }}>
                    {selectedActivityMeta.metricMode === 'speed'
                      ? `${formatSpeedKmhFromPace(partnerPace)} km/h`
                      : `${formatPace(partnerPace)}/km`}
                  </span>
                </div>
              </div>

              {/* INTERACTIVE CHEERS BAR */}
              <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-[var(--color-rt-border-subtle)]">
                <span className="text-[9.5px] text-[var(--color-rt-muted-text)] font-semibold uppercase tracking-wider">Cheer</span>
                <div className="flex items-center space-x-1.5">
                  {[
                    { icon: '🔥', label: 'Push!' },
                    { icon: '⚡', label: 'Power!' },
                    { icon: '👏', label: 'Strong!' },
                    { icon: '💪', label: 'Go!' }
                  ].map((c) => (
                    <button
                      key={c.icon}
                      data-haptic="light"
                      onClick={() => handleSendCheer(c.icon, c.label)}
                      className="px-2.5 py-1 rt-glass-card hover:border-[#F25C3B]/45 active:scale-90 rounded-full text-[11px] font-semibold flex items-center space-x-1 transition-all text-[var(--color-rt-primary-text)] cursor-pointer"
                    >
                      <span>{c.icon}</span>
                      <span className="text-[9.5px] hidden sm:inline">{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ACTIVE RUNNING OR PAUSED HUD METRICS */}
          <>
            {selectedActivityMeta.trackingMode === 'timer' ? (
              <div className="py-2">
                <div className="flex items-center justify-center gap-2 text-[11.5px] font-semibold text-[var(--color-rt-secondary-text)] mb-1">
                  <span className="inline-flex items-center justify-center text-[#F25C3B]">
                    {renderMapActivityIcon(selectedActivityMeta.id, 15)}
                  </span>
                  <span>
                    {mode === 'duo' && selectedPartner
                      ? `Duo ${selectedActivityMeta.label} · ${selectedPartner.name.split(' ')[0]}`
                      : selectedActivityMeta.label}
                  </span>
                </div>

                <div className="flex flex-col items-center justify-center py-2">
                  <span className="text-[48px] sm:text-[54px] font-bold tracking-tight leading-none text-[var(--color-rt-primary-text)] font-dotted tabular-nums">
                    {formatTime(movingTime)}
                  </span>
                  <span className="text-[9.5px] font-bold tracking-[0.18em] uppercase text-[var(--color-rt-muted-text)] mt-2">
                    {status === 'tracking' ? 'Timer Running' : 'Timer Paused'}
                  </span>
                </div>

                <div className="flex items-center justify-between px-3.5 py-2 rounded-[18px] rt-glass-card my-2 text-[11.5px]">
                  <span className="flex items-center text-[var(--color-rt-primary-text)] font-medium">
                    <Flame size={14} className="text-[#F25C3B] mr-1.5" />
                    <span className="font-dotted font-bold mr-1">
                      {Math.round((movingTime / 60) * selectedActivityMeta.kcalPerMin)}
                    </span>{' '}
                    kcal est.
                  </span>
                  <span className="text-[10.5px] font-medium text-[var(--color-rt-secondary-text)] inline-flex items-center gap-1">
                    <Timer size={12} />
                    <span>Stopwatch</span>
                  </span>
                </div>
              </div>
            ) : (
              <>
              {/* Compact Anti-Cheat Vehicle Notice in HUD (ONLY for on-foot activities when top alert card is dismissed) */}
              {selectedActivityMeta.detectVehicleMovement && hasHumanLimitViolation && !humanLimitWarning && (
                <div className="w-full bg-[#1C0B10]/90 border border-rose-500/50 rounded-xl px-2.5 py-1.5 mb-2 flex items-center justify-between gap-2 text-rose-200 text-[10.5px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AlertTriangle size={11} className="text-rose-400 shrink-0" />
                    <span className="font-semibold truncate">Vehicle Movement</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setHumanLimitWarning(
                          lastVehicleViolationRef.current || {
                            isViolation: true,
                            type: 'bike_vehicle_speed',
                            currentSpeedKmh: 0,
                            currentPaceMinPerKm: 0,
                            limitPaceMinPerKm: 2.28,
                            limitSpeedKmh: 26.3,
                            title: 'Vehicle Movement Detected',
                            message: 'Sustained speed or smooth non-running motion exceeded natural human running thresholds.',
                            recommendation: 'This run will be tagged with Vehicle Movement in Recent Runs.'
                          }
                        );
                      }}
                      className="text-[10.5px] font-semibold text-rose-300 hover:text-white underline shrink-0 cursor-pointer"
                    >
                      Details
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setHumanLimitWarning(null);
                        vehicleDetectorRef.current.reset();
                        isAutoPausedRef.current = false;
                        if (statusRef.current === 'tracking' && activeSegmentStartTimeRef.current === null) {
                          activeSegmentStartTimeRef.current = Date.now();
                        }
                      }}
                      className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white shrink-0 cursor-pointer"
                    >
                      On Foot
                    </button>
                  </div>
                </div>
              )}

              {/* Main Dotted Matrix GPS Distance Display */}
              <div className="flex flex-col items-center justify-center pt-0.5 pb-2.5">
                <div className="flex items-baseline space-x-2">
                  <span className="text-[38px] sm:text-[44px] font-bold tracking-tight leading-none text-[var(--color-rt-primary-text)] font-dotted tabular-nums">
                    {distance.toFixed(2)}
                  </span>
                  <span className="text-[15px] sm:text-[16px] font-semibold text-[var(--color-rt-secondary-text)]">km</span>
                </div>
                <span className="text-[9.5px] font-bold tracking-[0.18em] uppercase text-[var(--color-rt-muted-text)] mt-1">
                  {selectedActivityMeta.label} · GPS Distance
                </span>
              </div>

              {/* Automatic Geolocation Metrics Grid */}
              <div className="grid grid-cols-3 gap-2 my-1 text-center">
                {/* Real-time Instant Pace or Speed from GPS */}
                <div className="rt-glass-card rounded-[20px] py-2.5 px-2 flex flex-col items-center">
                  <div className="flex items-center space-x-1 text-[9.5px] font-bold text-[var(--color-rt-muted-text)] uppercase tracking-wider mb-1">
                    <Activity size={11} className="text-[#F25C3B]" />
                    <span>{selectedActivityMeta.metricMode === 'speed' ? 'Speed' : 'Pace'}</span>
                  </div>
                  <span className="text-[17px] sm:text-[19px] font-bold font-dotted tracking-tight text-[var(--color-rt-primary-text)] tabular-nums">
                    {selectedActivityMeta.metricMode === 'speed'
                      ? formatSpeedKmhFromPace(currentPace)
                      : formatPace(currentPace)}
                  </span>
                  <span className="text-[9px] text-[var(--color-rt-muted-text)]">
                    {selectedActivityMeta.metricMode === 'speed' ? 'km/h' : '/km'}
                  </span>
                </div>

                {/* Average Pace or Avg Speed from GPS Sequence */}
                <div className="rt-glass-card rounded-[20px] py-2.5 px-2 flex flex-col items-center">
                  <div className="flex items-center space-x-1 text-[9.5px] font-bold text-[var(--color-rt-muted-text)] uppercase tracking-wider mb-1">
                    <Compass size={11} className="text-[var(--color-rt-silver)]" />
                    <span>{selectedActivityMeta.metricMode === 'speed' ? 'Avg Speed' : 'Avg Pace'}</span>
                  </div>
                  <span className="text-[17px] sm:text-[19px] font-bold font-dotted tracking-tight text-[var(--color-rt-primary-text)] tabular-nums">
                    {selectedActivityMeta.metricMode === 'speed'
                      ? formatSpeedKmhFromTotals(distance, movingTime)
                      : formatPace(avgPace)}
                  </span>
                  <span className="text-[9px] text-[var(--color-rt-muted-text)]">
                    {selectedActivityMeta.metricMode === 'speed' ? 'km/h' : '/km'}
                  </span>
                </div>

                {/* Elapsed Moving Time from GPS */}
                <div className="rt-glass-card rounded-[20px] py-2.5 px-2 flex flex-col items-center">
                  <div className="flex items-center space-x-1 text-[9.5px] font-bold text-[var(--color-rt-muted-text)] uppercase tracking-wider mb-1">
                    <Clock size={11} className="text-[var(--color-rt-silver)]" />
                    <span>Moving</span>
                  </div>
                  <span className="text-[17px] sm:text-[19px] font-bold font-dotted tracking-tight text-[var(--color-rt-primary-text)] tabular-nums">
                    {formatTime(movingTime)}
                  </span>
                  <span className="text-[9px] text-[var(--color-rt-muted-text)]">mm:ss</span>
                </div>
              </div>

              {/* Live Steps & Cadence for On-Foot Activities OR Ride Mode Strip for Vehicle Activities */}
              {selectedActivityMeta.tracksSteps ? (
                mode === 'duo' && selectedPartner ? (
                  <div className="rt-glass-card rounded-[22px] p-2.5 my-2 text-left">
                    <div className="flex items-center justify-between mb-1.5 px-0.5">
                      <div className="flex items-center space-x-1.5">
                        <Footprints size={12} className="text-[#F25C3B]" />
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-rt-primary-text)]">
                          Duo Steps
                        </span>
                      </div>
                      <span className="text-[10px] font-dotted font-bold text-[var(--color-rt-secondary-text)]">
                        Combined: {(stepCount + partnerStepCount).toLocaleString()}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-center divide-x divide-[var(--color-rt-border-subtle)] pt-1.5 border-t border-[var(--color-rt-border-subtle)]">
                      <div className="px-1">
                        <div className="flex items-center justify-between text-[9px] font-bold text-[var(--color-rt-muted-text)] mb-0.5">
                          <span className="text-[#F25C3B] uppercase">YOU</span>
                          <span className="font-dotted text-[var(--color-rt-secondary-text)]">{cadence} spm</span>
                        </div>
                        <div className="text-[17px] sm:text-[19px] font-dotted font-bold text-[var(--color-rt-primary-text)] leading-tight">
                          {stepCount.toLocaleString()}
                        </div>
                        <span className="text-[8.5px] text-[var(--color-rt-muted-text)] block">steps</span>
                      </div>

                      <div className="pl-2 pr-1">
                        <div className="flex items-center justify-between text-[9px] font-bold text-[var(--color-rt-muted-text)] mb-0.5">
                          <span className="text-[var(--color-rt-secondary-text)] uppercase truncate max-w-[72px]">{selectedPartner.name.split(' ')[0]}</span>
                          <span className="font-dotted text-[var(--color-rt-secondary-text)]">{partnerCadence} spm</span>
                        </div>
                        <div className="text-[17px] sm:text-[19px] font-dotted font-bold text-[var(--color-rt-primary-text)] leading-tight">
                          {partnerStepCount.toLocaleString()}
                        </div>
                        <span className="text-[8.5px] text-[var(--color-rt-muted-text)] block">steps</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2 my-2">
                    <div className="flex items-center justify-between px-3 py-2.5 rounded-[22px] rt-glass-card">
                      <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center shrink-0">
                          <Footprints size={14} className="text-[#F25C3B]" />
                        </div>
                        <div className="text-left">
                          <span className="text-[9.5px] uppercase font-bold tracking-wider text-[var(--color-rt-muted-text)] block leading-tight">Steps</span>
                          <span className="text-[18px] font-dotted font-bold text-[var(--color-rt-primary-text)] leading-tight">
                            {stepCount.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between px-3 py-2.5 rounded-[22px] rt-glass-card">
                      <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center shrink-0">
                          <Zap size={14} className="text-[var(--color-rt-silver)]" />
                        </div>
                        <div className="text-left">
                          <span className="text-[9.5px] uppercase font-bold tracking-wider text-[var(--color-rt-muted-text)] block leading-tight">Cadence</span>
                          <span className="text-[18px] font-dotted font-bold text-[var(--color-rt-primary-text)] leading-tight">
                            {cadence} <span className="text-[10px] font-sans font-semibold text-[var(--color-rt-muted-text)]">spm</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )
              ) : (
                <div className="flex items-center justify-between px-3.5 py-2 rounded-[18px] rt-glass-card my-2 text-[11px]">
                  <span className="inline-flex items-center gap-2 font-semibold text-[var(--color-rt-primary-text)]">
                    {renderMapActivityIcon(selectedActivityMeta.id, 14, 'text-[#F25C3B]')}
                    <span>{selectedActivityMeta.label} Mode</span>
                  </span>
                  <span className="text-[10px] font-medium text-[var(--color-rt-secondary-text)]">
                    Vehicle ride · High-speed GPS
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-[11.5px] text-[var(--color-rt-secondary-text)] py-1.5 px-1">
                {selectedActivityMeta.kcalPerKm > 0 ? (
                  <span className="flex items-center text-[var(--color-rt-primary-text)] font-medium">
                    <Flame size={14} className="text-[#F25C3B] mr-1.5" />
                    <span className="font-dotted font-bold mr-1">
                      {(distance * selectedActivityMeta.kcalPerKm).toFixed(0)}
                    </span> kcal burned
                  </span>
                ) : (
                  <span className="flex items-center text-[var(--color-rt-secondary-text)] font-medium">
                    GPS Route Recording
                  </span>
                )}
                {targetGoal && (
                  <span className="text-[11px] text-[var(--color-rt-secondary-text)]">
                    Target: <span className="font-dotted font-bold text-[var(--color-rt-primary-text)]">{targetGoal} km</span> ({Math.min(100, Math.round((distance / parseFloat(targetGoal)) * 100))}%)
                  </span>
                )}
              </div>
              </>
            )}

              {/* Controls: Pause/Resume, Reset/Cancel, Finish & Save */}
              <div className="grid grid-cols-3 gap-2 mt-1.5 pt-1.5">
                {status === 'tracking' ? (
                  <button 
                    data-haptic="medium"
                    onClick={() => setStatus('paused')}
                    className="text-[12px] py-2.5 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-bold flex items-center justify-center space-x-1.5 transition-all active:scale-95 cursor-pointer"
                  >
                    <Pause size={13} className="text-[var(--color-rt-silver)]" />
                    <span>Pause</span>
                  </button>
                ) : (
                  <button 
                    data-haptic="medium"
                    onClick={handleResumeRun}
                    className="text-[12px] py-2.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold flex items-center justify-center space-x-1.5 transition-all active:scale-95 cursor-pointer"
                  >
                    <Play size={13} className="fill-current" />
                    <span>Resume</span>
                  </button>
                )}

                <button 
                  data-haptic="warning"
                  onClick={() => {
                    if (mode === 'duo' && selectedPartner) {
                      if (window.confirm(`Cancel Duo ${selectedActivityMeta.shortLabel}? This will stop and cancel the session for both you and ${selectedPartner.name.split(' ')[0]}.`)) {
                        handleCancelDuoRun();
                      }
                    } else {
                      if (selectedActivityMeta.trackingMode === 'timer' ? movingTime > 10 : distance > 0.05) {
                        if (window.confirm("Are you sure you want to reset this session?")) {
                          handleReset();
                        }
                      } else {
                        handleReset();
                      }
                    }
                  }} 
                  className="text-[12px] py-2.5 rounded-full rt-glass-card text-[var(--color-rt-secondary-text)] hover:text-[var(--color-rt-primary-text)] font-bold flex items-center justify-center space-x-1.5 transition-all active:scale-95 cursor-pointer"
                  title={mode === 'duo' ? "Cancel Duo Run for both runners" : "Reset Run"}
                >
                  <X size={13} className="text-[var(--color-rt-silver)]" />
                  <span>{mode === 'duo' ? "Cancel" : "Reset"}</span>
                </button>

                <button 
                  data-haptic="heavy"
                  onClick={() => handleFinish(true)} 
                  className="text-[12px] py-2.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold flex items-center justify-center space-x-1.5 transition-all active:scale-95 cursor-pointer"
                  title={mode === 'duo' ? "Finish run & sync completion with your partner" : "Finish and save run"}
                >
                  <span>Finish</span>
                </button>
              </div>
          </>
            </div>
          )}
            </>
          )}
        </motion.div>
      )}

      {/* Full-Screen Searchable Activity Selector Page (opened from the bottom-card sport logo) */}
      <MapActivitySearchModal
        isOpen={isActivityPickerOpen && !eventId}
        value={activityType}
        onSelect={handleSelectActivityType}
        onClose={() => setIsActivityPickerOpen(false)}
      />

      {/* Animated Launch Overlay (Solo & Duo) */}
      <AnimatePresence>
        {status === 'countdown' && (
          <RunStartAnimation
            mode={mode}
            countdown={countdown}
            partnerName={selectedPartner?.name}
            activityLabel={selectedActivityMeta.label}
            onSkip={() => {
              if (getMapActivityMeta(activityTypeRef.current).trackingMode !== 'timer' && isLocationDeniedRef.current && !isLocationAlreadyEnabledRef.current) {
                setCountdown(null);
                setStatus('ready');
                setShowLocationRequiredModal(true);
                return;
              }
              setCountdown(null);
              setStatus('tracking');
              lastMovementTimeRef.current = Date.now();
            }}
          />
        )}
      </AnimatePresence>

      {/* Summary modal when session finishes */}
      {status === 'summary' && (
        <RunSummary 
          distance={distance} 
          time={movingTime} 
          avgPace={avgPace} 
          mode={mode} 
          activityType={activityType}
          partner={mode === 'duo' ? selectedPartner : null}
          partnerDistance={mode === 'duo' ? partnerDistance : null}
          partnerPace={mode === 'duo' ? partnerPace : null}
          steps={selectedActivityMeta.tracksSteps ? stepCount : 0}
          cadence={selectedActivityMeta.tracksSteps ? cadence : 0}
          partnerSteps={mode === 'duo' && selectedActivityMeta.tracksSteps ? partnerStepCount : null}
          partnerCadence={mode === 'duo' && selectedActivityMeta.tracksSteps ? partnerCadence : null}
          hasHumanLimitViolation={
            selectedActivityMeta.detectVehicleMovement &&
            (hasHumanLimitViolation || vehicleMovementEncounteredRef.current)
          }
          route={route}
          partnerRoute={mode === 'duo' ? partnerRoute : null}
          startTime={Date.now() - movingTime * 1000}
        />
      )}

      {/* UNIFIED VEHICLE MOVEMENT WARNING CARD (ONLY for on-foot activities) */}
      <AnimatePresence>
        {selectedActivityMeta.detectVehicleMovement && humanLimitWarning && (
          <motion.div
            initial={{ opacity: 0, y: -18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -14, scale: 0.96 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className="fixed top-[calc(4.5rem+var(--safe-top))] left-3 right-3 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-md z-[60] bg-[#140A0D]/95 border border-rose-500/75 rounded-[22px] overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.78),0_0_24px_rgba(244,63,94,0.22)] backdrop-blur-xl text-white pointer-events-auto select-none"
          >
            {/* Top Crimson Accent Strip */}
            <div className="h-[3px] w-full bg-gradient-to-r from-rose-500 via-red-400 to-amber-400" />

            <div className="p-3.5">
              <div className="flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-400 shrink-0 mt-0.5">
                  <AlertTriangle size={13} strokeWidth={2} />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-[13px] font-bold text-white tracking-tight leading-snug">
                          {humanLimitWarning.title || 'Vehicle Movement Detected'}
                        </h4>
                        {humanLimitWarning.currentSpeedKmh > 0 && (
                          <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 font-dotted text-[11px] font-bold text-rose-300 tabular-nums">
                            {humanLimitWarning.currentSpeedKmh.toFixed(1)} km/h
                          </span>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-haptic="light"
                      onClick={() => setHumanLimitWarning(null)}
                      className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                      aria-label="Close warning"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <p className="text-[12px] text-zinc-300 leading-relaxed mt-1.5">
                    {humanLimitWarning.message}
                  </p>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-rose-300/90">
                  <ShieldCheck size={11} className="text-rose-400 shrink-0" />
                  <span>Distance paused · Tagged</span>
                </span>

                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => {
                    setHumanLimitWarning(null);
                    vehicleDetectorRef.current.reset();
                    isAutoPausedRef.current = false;
                    if (statusRef.current === 'tracking' && activeSegmentStartTimeRef.current === null) {
                      activeSegmentStartTimeRef.current = Date.now();
                    }
                  }}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-[11.5px] transition-all active:scale-95 cursor-pointer whitespace-nowrap"
                >
                  Continue On Foot
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LOCATION ACCESS REQUIRED MODAL */}
      {showLocationRequiredModal && (
        <div 
          id="location-permission-modal"
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 dark:bg-black/80 backdrop-blur-md animate-in fade-in"
          onClick={() => setShowLocationRequiredModal(false)}
        >
          <div 
            className="w-full max-w-sm rounded-[28px] rt-glass-modal p-6 text-[var(--color-rt-primary-text)] space-y-4 transition-colors relative overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div className="w-12 h-12 rounded-full rt-silver-orb flex items-center justify-center text-[#F25C3B]">
                <MapPinOff size={22} />
              </div>
              <button
                onClick={() => setShowLocationRequiredModal(false)}
                data-haptic="selection"
                className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center transition-colors cursor-pointer"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <h3 className="text-[18px] font-bold tracking-tight text-[var(--color-rt-primary-text)] mb-1.5">
                Location Access Required
              </h3>
              <p className="text-[13px] text-[var(--color-rt-secondary-text)] leading-relaxed">
                {mode === 'duo' 
                  ? 'Duo Run requires active location access to calculate synchronized pacing, live GPS routes, and separation distance between runners.'
                  : 'Solo Run requires active location access to trace your route on OpenStreetMap, track real-time distance, and calculate exact pace.'}
              </p>
            </div>

            <div className="p-3.5 rounded-[20px] rt-glass-card space-y-2 text-[12px] text-[var(--color-rt-secondary-text)]">
              <div className="font-bold text-[var(--color-rt-primary-text)] flex items-center space-x-1.5">
                <ShieldCheck size={14} className="text-[#F25C3B] shrink-0" />
                <span>How to enable location in browser:</span>
              </div>
              <ol className="list-decimal list-inside space-y-1 pl-1 leading-relaxed">
                <li>Look for the lock/settings icon in the browser address bar.</li>
                <li>Find <span className="text-[var(--color-rt-primary-text)] font-semibold">Location</span> and toggle permission to <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Allow</span>.</li>
                <li>Tap <span className="text-[var(--color-rt-primary-text)] font-semibold">Enable Location Access</span> below to lock GPS.</li>
              </ol>
            </div>

            {gpsErrorMessage && (
              <div className="p-2.5 rounded-[16px] bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-[11px] flex items-center space-x-2">
                <AlertCircle size={14} className="shrink-0 text-rose-500 dark:text-rose-400" />
                <span className="truncate">{gpsErrorMessage}</span>
              </div>
            )}

            <div className="flex flex-col space-y-2 pt-1">
              <button
                id="btn-modal-enable-location"
                data-haptic="medium"
                onClick={() => {
                  requestLocationFix();
                }}
                className="w-full py-3 rounded-full rt-coral-glow-btn active:scale-95 text-[#0A0A0A] font-bold text-[13px] flex items-center justify-center space-x-2 transition-all cursor-pointer"
              >
                <LocateFixed size={16} className="text-[#0A0A0A]" />
                <span className="text-[#0A0A0A]">Enable Location Access</span>
              </button>
              <button
                onClick={() => setShowLocationRequiredModal(false)}
                data-haptic="selection"
                className="w-full py-2.5 rounded-full rt-glass-card text-[var(--color-rt-secondary-text)] hover:text-[var(--color-rt-primary-text)] font-semibold text-[12px] transition-colors cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DUO RUNNING PARTNER PICKER MODAL */}
      {isPartnerPickerOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 dark:bg-black/82 backdrop-blur-md p-3 sm:p-4 animate-in fade-in">
          <div className="rt-glass-modal rounded-[30px] p-4 sm:p-6 pb-[max(1.25rem,var(--safe-bottom))] max-w-md w-full text-[var(--color-rt-primary-text)] max-h-[85dvh] flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-rt-border-subtle)]">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center">
                  <Users size={15} className="text-[#F25C3B]" />
                </div>
                <h3 className="text-[17px] font-bold text-[var(--color-rt-primary-text)]">Select Duo Partner</h3>
              </div>
              <button 
                onClick={() => setIsPartnerPickerOpen(false)}
                data-haptic="selection"
                className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-[12px] text-[var(--color-rt-secondary-text)] mt-2.5 mb-3">
              Select a live online runner to synchronize pacing and cheer reactions, or invite offline users to come online.
            </p>

            {/* Online / Offline Rules Guidance */}
            <div className="rt-glass-card rounded-[20px] p-3 mb-3 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center text-emerald-600 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse mr-1.5" />
                  Online: Select & Run
                </span>
                <span className="flex items-center text-rose-600 dark:text-rose-300">
                  <span className="w-2 h-2 rounded-full bg-rose-500 mr-1.5" />
                  Offline: Buzz Only
                </span>
              </div>
              <p className="text-[var(--color-rt-muted-text)] text-[10.5px] leading-relaxed">
                Only athletes actively inside AmazeTrack can be selected to run. If an athlete is offline, you can buzz them to come online.
              </p>
            </div>

            {/* Interactive Feedback Message */}
            {pickerFeedbackMsg && (
              <div className="rt-glass-card border-[#F25C3B]/45 text-[var(--color-rt-primary-text)] text-[12px] px-3.5 py-2.5 rounded-[18px] flex items-center space-x-2 animate-in fade-in duration-200 mb-3">
                <Bell size={14} className="text-[#F25C3B] shrink-0" />
                <span className="font-semibold">{pickerFeedbackMsg}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-2.5 py-1 no-scrollbar">
              {partners.length === 0 ? (
                <div className="text-center py-8 px-4 rt-glass-card rounded-[24px]">
                  <div className="w-12 h-12 rounded-full rt-silver-orb flex items-center justify-center mx-auto mb-2.5">
                    <Users size={22} className="text-[#F25C3B]" />
                  </div>
                  <p className="text-[15px] font-bold text-[var(--color-rt-primary-text)]">No mutual followers yet</p>
                  <p className="text-[12px] text-[var(--color-rt-secondary-text)] mt-1 mb-4 max-w-xs mx-auto">
                    Follow each other with a runner in Connections to unlock live synchronized Duo Runs and Buzz alerts!
                  </p>
                  <RtPrimaryButton 
                    onClick={() => navigate('/connections')}
                    className="text-[12px] py-2 px-4 mx-auto"
                  >
                    Find Runners in Connections
                  </RtPrimaryButton>
                </div>
              ) : (
                partners.map(p => {
                  const isOnline = isUserCurrentlyOnline(p.id);
                  const isSelected = selectedPartner?.id === p.id;
                  const hasSentComeOnline = sentComeOnlineRequests.has(p.id);

                  return (
                    <div
                      key={p.id}
                      onClick={() => {
                        if (isOnline) {
                          handleSelectOnlinePartner(p);
                        } else {
                          showPickerFeedback(`${p.name} is currently offline (out of the app). Select button is disabled. Tap "Buzz" to send a request.`);
                        }
                      }}
                      className={cn(
                        "flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-[22px] transition-all gap-3",
                        isOnline 
                          ? isSelected
                            ? "rt-glass-card border-[#F25C3B]/70 shadow-[0_8px_24px_-6px_rgba(242,92,59,0.28)] cursor-pointer"
                            : "rt-glass-card hover:border-[#F25C3B]/40 cursor-pointer"
                          : "rt-glass-card opacity-65 cursor-default"
                      )}
                    >
                      {/* Athlete Identity & Presence Badge */}
                      <div className="flex items-center space-x-3 min-w-0">
                        <div className="relative shrink-0">
                          <RtAvatar src={p.photoUrl} size={44} className="ring-1 ring-[var(--color-rt-border)]" />
                          <span className={cn(
                            "absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-[#141211]",
                            isOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
                          )} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center space-x-2">
                            <span className="text-[14px] font-bold truncate block text-[var(--color-rt-primary-text)]">{p.name}</span>
                            {isOnline ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/35 shrink-0">
                                Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-rose-500/12 text-rose-600 dark:text-rose-300 border border-rose-500/30 shrink-0">
                                Offline
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--color-rt-secondary-text)] flex items-center mt-0.5">
                            {isOnline ? (
                              <span className="text-emerald-600 dark:text-emerald-400 flex items-center">
                                <Zap size={11} className="mr-1 fill-current" /> Inside app & ready
                              </span>
                            ) : (
                              <span className="text-[var(--color-rt-muted-text)] flex items-center">
                                Out of app
                              </span>
                            )}
                          </span>
                        </div>
                      </div>

                      {/* Action Controls */}
                      <div className="flex items-center space-x-2 shrink-0 self-end sm:self-auto">
                        {isOnline ? (
                          isSelected ? (
                            <span className="px-3.5 py-1.5 rounded-full text-[11px] font-bold rt-coral-glow-btn text-[#0A0A0A]">
                              Selected
                            </span>
                          ) : (
                            <button
                              data-haptic="medium"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectOnlinePartner(p);
                              }}
                              className="px-4 py-2 rounded-full text-[12px] font-bold rt-coral-glow-btn text-[#0A0A0A] transition-all active:scale-95 flex items-center space-x-1.5 cursor-pointer"
                              title="Select this online partner for Duo Run"
                            >
                              <Play size={12} className="fill-current" />
                              <span>Select</span>
                            </button>
                          )
                        ) : (
                          <button
                            data-haptic="medium"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSendComeOnlineRequest(p);
                            }}
                            className={cn(
                              "px-4 py-2 rounded-full text-[12px] font-bold flex items-center space-x-1.5 transition-all active:scale-95 cursor-pointer",
                              hasSentComeOnline
                                ? "rt-glass-card border-[#F25C3B]/50 text-[#F25C3B]"
                                : "rt-glass-card hover:border-[#F25C3B]/45 text-[var(--color-rt-primary-text)]"
                            )}
                            title="Buzz this offline runner to open AmazeTrack and come online"
                          >
                            <Bell size={13} className="text-[#F25C3B] fill-[#F25C3B]" />
                            <span>{hasSentComeOnline ? "Buzzed ✓" : "Buzz"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-4 border-t border-[var(--color-rt-border-subtle)] mt-3 flex justify-end">
              <button 
                type="button"
                data-haptic="selection"
                onClick={() => setIsPartnerPickerOpen(false)}
                className="text-[12px] font-bold py-2 px-5 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PIN DESTINATION & SHORTEST ROUTE MODAL */}
      {isSearchingLocation && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 dark:bg-black/82 backdrop-blur-md p-3 sm:p-4 animate-in fade-in">
          <div className="rt-glass-modal rounded-[30px] p-4 sm:p-6 pb-[max(1.25rem,var(--safe-bottom))] max-w-md w-full text-[var(--color-rt-primary-text)] max-h-[88dvh] flex flex-col relative overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-rt-border-subtle)]">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center">
                  <Route size={15} className="text-[#F25C3B]" />
                </div>
                <h3 className="text-[16px] font-bold text-[var(--color-rt-primary-text)]">
                  Pin Destination & Route
                </h3>
              </div>
              <button 
                onClick={() => setIsSearchingLocation(false)}
                data-haptic="selection"
                className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Live Origin Indicator */}
            <div className="mt-3 px-3.5 py-2.5 rounded-[18px] rt-glass-card flex items-center justify-between gap-2 text-[11.5px]">
              <div className="flex items-center space-x-2 min-w-0">
                <LocateFixed size={14} className="text-[#F25C3B] shrink-0" />
                <span className="text-[var(--color-rt-muted-text)] shrink-0">From:</span>
                <span className="font-semibold text-[var(--color-rt-primary-text)] truncate">
                  {detectedLocationName
                    ? `Current GPS (${detectedLocationName})`
                    : liveLocation
                    ? `Current GPS (${liveLocation.lat.toFixed(4)}, ${liveLocation.lng.toFixed(4)})`
                    : 'Acquiring current GPS...'}
                </span>
              </div>
              <button
                type="button"
                data-haptic="selection"
                onClick={() => {
                  requestLocationFix();
                }}
                className="text-[10.5px] font-bold text-[#F25C3B] hover:text-[#FF886B] shrink-0 cursor-pointer"
                title="Refresh your live GPS position"
              >
                Refresh
              </button>
            </div>

            <p className="text-[12px] text-[var(--color-rt-secondary-text)] mt-2.5 mb-3 leading-relaxed">
              {mode === 'duo'
                ? 'Search a nearby place or tap the map to pin your destination. Your current GPS stays locked as the start point, and both runners see the shortest direction line.'
                : 'Search a nearby place or tap the map to pin your destination. Your live GPS position stays as the start point and the map draws the shortest running route.'}
            </p>

            {/* Search Input Box */}
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                handleSearchNominatim(locationSearchQuery);
              }}
              className="flex items-center space-x-2 mb-3"
            >
              <div className="relative flex-1">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-rt-muted-text)]" />
                <input
                  type="text"
                  value={locationSearchQuery}
                  onChange={(e) => setLocationSearchQuery(e.target.value)}
                  placeholder="Search park, street, landmark..."
                  className="w-full rounded-full border border-[var(--color-rt-border)] pl-9 pr-3.5 py-2.5 text-[13px] focus:outline-none focus:border-[#F25C3B] transition-colors"
                />
              </div>
              <button
                type="submit"
                data-haptic="selection"
                disabled={isSearchingOSM || !locationSearchQuery.trim()}
                className="px-4 py-2.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] text-[12px] font-bold disabled:opacity-50 active:scale-95 transition-all cursor-pointer shrink-0 flex items-center space-x-1"
              >
                {isSearchingOSM ? <RotateCw size={13} className="animate-spin" /> : <span>Search</span>}
              </button>
            </form>

            {/* Strava-Style 1-Tap Auto-Map Running Loops (Neon Blue Guided Loops) */}
            <div className="mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#00D4FF] flex items-center gap-1">
                  <Route size={11} />
                  <span>Auto-Map Runner Loop</span>
                </span>
                <span className="text-[9.5px] text-[var(--color-rt-muted-text)]">Neon blue directions</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[2, 3, 5, 10].map((km) => (
                  <button
                    key={km}
                    type="button"
                    data-haptic="selection"
                    disabled={isRoutingDestination}
                    onClick={() => handleGenerateAutoLoop(km)}
                    className="py-2 px-2 rounded-[16px] rt-glass-card border-[#00D4FF]/35 hover:border-[#00E5FF] text-center transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <div className="font-dotted text-[13px] font-extrabold text-[#00E0FF] leading-none">
                      {km} km
                    </div>
                    <div className="text-[9px] text-[var(--color-rt-muted-text)] mt-0.5">Loop</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Quick Destination Actions */}
            <div className={cn("grid gap-2 mb-3", pinnedDestination ? "grid-cols-2" : "grid-cols-1")}>
              <button
                type="button"
                data-haptic="selection"
                onClick={() => {
                  setIsSearchingLocation(false);
                  setIsTapToPinDestinationActive(true);
                }}
                className="p-3 rounded-[20px] rt-glass-card hover:border-[#00D4FF]/55 flex items-center space-x-2.5 text-left transition-all active:scale-95 cursor-pointer"
              >
                <div className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center shrink-0">
                  <MapPin size={15} className="text-[#00D4FF]" />
                </div>
                <div>
                  <div className="text-[12px] font-bold text-[var(--color-rt-primary-text)] leading-tight">Tap Map to Pin</div>
                  <div className="text-[10px] text-[var(--color-rt-secondary-text)]">Auto-maps shortest path</div>
                </div>
              </button>

              {pinnedDestination && (
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => {
                    clearPinnedDestination(true);
                    setIsSearchingLocation(false);
                  }}
                  className="p-3 rounded-[20px] rt-glass-card border-rose-500/35 hover:border-rose-500/60 flex items-center space-x-2.5 text-left transition-all active:scale-95 cursor-pointer"
                >
                  <div className="w-8 h-8 rounded-full rt-silver-orb flex items-center justify-center shrink-0 text-rose-500 dark:text-rose-400">
                    <MapPinOff size={15} />
                  </div>
                  <div>
                    <div className="text-[12px] font-bold text-rose-600 dark:text-rose-300 leading-tight">Clear Route</div>
                    <div className="text-[10px] text-[var(--color-rt-muted-text)]">Remove destination</div>
                  </div>
                </button>
              )}
            </div>

            {/* Currently Active Destination Summary */}
            {pinnedDestination && (
              <div className="mb-3 p-3.5 rounded-[20px] rt-glass-card border-[#F25C3B]/45 text-[11px] text-[var(--color-rt-secondary-text)] space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 min-w-0">
                    <Flag size={12} className="text-[#F25C3B] shrink-0" />
                    <span className="text-[12px] font-bold text-[var(--color-rt-primary-text)] truncate">
                      {pinnedDestination.name}
                    </span>
                  </div>
                  <span className="font-dotted tabular-nums text-[12px] text-[#F25C3B] font-bold shrink-0 ml-2">
                    {destinationRoute
                      ? formatRouteDistance(destinationRoute.distanceMeters)
                      : liveLocation
                      ? formatRouteDistance(haversineDistanceMeters(liveLocation, pinnedDestination))
                      : '--'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] text-[var(--color-rt-muted-text)] pt-1.5 border-t border-[var(--color-rt-border-subtle)]">
                  <span>
                    {mode === 'duo'
                      ? `Synced with ${selectedPartner?.name || 'Duo Partner'}`
                      : 'Shortest running path active on map'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSearchingLocation(false)}
                    className="text-[11px] font-bold text-[#F25C3B] hover:underline cursor-pointer"
                  >
                    View Map
                  </button>
                </div>
              </div>
            )}

            {/* Search Results List */}
            <div className="flex-1 overflow-y-auto space-y-2 max-h-[34dvh] pr-1 no-scrollbar">
              {locationSearchResults.length > 0 && (
                <div className="text-[10.5px] font-bold text-[var(--color-rt-muted-text)] uppercase tracking-wider mb-1">
                  Nearby Destinations
                </div>
              )}
              {locationSearchResults.map((place) => {
                return (
                  <div
                    key={place.place_id}
                    onClick={() => {
                      pinDestinationLocation(place.lat, place.lng, place.title, {
                        syncToDuo: true,
                        closeModal: true,
                      });
                    }}
                    className="p-3 rounded-[20px] rt-glass-card hover:border-[#F25C3B]/55 transition-all cursor-pointer flex items-center justify-between gap-2 group"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-bold text-[var(--color-rt-primary-text)] group-hover:text-[#F25C3B] truncate transition-colors">
                        {place.title}
                      </div>
                      <div className="flex items-center space-x-2 mt-0.5">
                        {place.distanceMeters !== null && (
                          <span className="text-[10.5px] font-dotted tabular-nums font-bold text-[#F25C3B] shrink-0">
                            {formatRouteDistance(place.distanceMeters)} away
                          </span>
                        )}
                        {place.subtitle && (
                          <span className="text-[11px] text-[var(--color-rt-muted-text)] truncate">
                            {place.subtitle}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold text-[#0A0A0A] rt-coral-glow-btn px-3 py-1.5 rounded-full shrink-0 transition-transform group-hover:scale-105">
                      Pin Route
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[var(--color-rt-border-subtle)] mt-3 flex justify-end">
              <button 
                type="button"
                data-haptic="selection"
                onClick={() => setIsSearchingLocation(false)}
                className="text-[12px] font-bold py-2 px-5 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: OFFICIAL EVENT ATTEMPT ALREADY COMPLETED */}
      {showEventAlreadyFinishedModal && existingEventResult && (
        <div className="fixed inset-0 z-50 bg-black/55 dark:bg-black/82 backdrop-blur-md flex items-center justify-center p-4">
          <div className="rt-glass-modal rounded-[30px] p-6 max-w-sm w-full text-center text-[var(--color-rt-primary-text)] animate-in zoom-in-95 duration-200 relative overflow-hidden">
            <div className="w-16 h-16 rounded-full rt-silver-orb text-[#F25C3B] flex items-center justify-center mx-auto mb-4">
              <Trophy size={30} className="text-[#F25C3B]" />
            </div>

            <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full rt-glass-card text-[#F25C3B] text-[10.5px] font-bold uppercase tracking-wider mb-2">
              <CheckCircle size={12} className="text-emerald-500" />
              <span>1/1 Official Finish Recorded</span>
            </div>

            <h3 className="text-[20px] font-bold tracking-tight text-[var(--color-rt-primary-text)] mb-1.5">
              Official Attempt Complete
            </h3>

            <p className="text-[13px] text-[var(--color-rt-secondary-text)] leading-relaxed mb-4">
              You have already finished your official run for <span className="text-[var(--color-rt-primary-text)] font-bold">{eventTitle || 'this event'}</span>. Under race rules, each athlete is eligible for 1 official attempt (Solo or Duo).
            </p>

            {/* Existing Result Card */}
            <div className="rt-glass-card rounded-[22px] p-3.5 mb-5 grid grid-cols-3 gap-2 text-center">
              <div>
                <span className="text-[9.5px] text-[var(--color-rt-muted-text)] uppercase font-bold block">Distance</span>
                <span className="text-[16px] font-dotted font-bold text-[var(--color-rt-primary-text)]">{existingEventResult.distance?.toFixed(2)} km</span>
              </div>
              <div>
                <span className="text-[9.5px] text-[var(--color-rt-muted-text)] uppercase font-bold block">Duration</span>
                <span className="text-[16px] font-dotted font-bold text-[var(--color-rt-primary-text)]">{formatTime(existingEventResult.duration || 0)}</span>
              </div>
              <div>
                <span className="text-[9.5px] text-[var(--color-rt-muted-text)] uppercase font-bold block">Pace</span>
                <span className="text-[16px] font-dotted font-bold text-[var(--color-rt-primary-text)]">{formatPace(existingEventResult.pace || 0)}</span>
              </div>
            </div>

            <p className="text-[11px] text-[var(--color-rt-muted-text)] mb-5 leading-tight">
              You can run unlimited Solo and Duo runs freely outside event competitions!
            </p>

            <div className="space-y-2.5">
              <button
                type="button"
                data-haptic="medium"
                onClick={() => navigate('/community')}
                className="w-full py-3.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] font-bold text-[13.5px] active:scale-[0.98] transition-all cursor-pointer"
              >
                View Event Standings
              </button>
              <button
                type="button"
                data-haptic="selection"
                onClick={() => {
                  navigate(`/run?mode=${mode}`, { replace: true });
                  setExistingEventResult(null);
                  setShowEventAlreadyFinishedModal(false);
                }}
                className="w-full py-3 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] font-bold text-[13px] active:scale-[0.98] transition-all cursor-pointer"
              >
                Continue Free {mode === 'duo' ? 'Duo' : 'Solo'} Run
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RunSummary({ 
  distance, 
  time, 
  avgPace, 
  mode, 
  activityType = 'running',
  partner, 
  partnerDistance, 
  partnerPace,
  steps = 0,
  cadence = 0,
  partnerSteps = 0,
  partnerCadence = 0,
  hasHumanLimitViolation,
  route = [],
  partnerRoute = null,
  startTime
}: any) {
  const navigate = useNavigate();
  const [showShareComposer, setShowShareComposer] = useState(false);
  const isDuo = mode === 'duo' && partner;
  const activityMeta = getMapActivityMeta(activityType);
  const isTimerSession = activityMeta.trackingMode === 'timer';
  const showVehicleNotice = Boolean(!isTimerSession && activityMeta.detectVehicleMovement && hasHumanLimitViolation);
  const totalCombinedDistance = (distance + (partnerDistance || 0)).toFixed(2);
  const estimatedCalories = isTimerSession
    ? Math.round(((time || 0) / 60) * activityMeta.kcalPerMin)
    : Math.round((distance || 0) * activityMeta.kcalPerKm);

  return (
    <motion.div 
      initial={{ y: 300 }}
      animate={{ y: 0 }}
      className="relative z-20 rt-liquid-glass text-[var(--color-rt-primary-text)] rounded-t-[32px] p-5 sm:p-6 pb-safe flex flex-col mt-auto pointer-events-auto max-w-lg w-full mx-auto max-h-[88dvh] overflow-y-auto no-scrollbar"
    >
      <div className="w-12 h-1 bg-black/20 dark:bg-white/30 rounded-full mx-auto mb-4" />

      {/* Anti-Cheat Human Limit Notice (On-foot activities only) */}
      {showVehicleNotice && (
        <div className="rt-glass-card border-rose-500/55 rounded-[22px] p-3.5 mb-4 text-left">
          <div className="flex items-start space-x-2.5">
            <AlertTriangle size={18} className="text-rose-500 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <span className="text-[12px] font-bold text-rose-600 dark:text-rose-300 block uppercase tracking-wide">
                Speed & Pace Notice: Limit Exceeded
              </span>
              <p className="text-[11px] text-[var(--color-rt-secondary-text)] leading-relaxed mt-0.5">
                Speeds or average pace exceeding natural human running capabilities were recorded during this session. Choose Cycling or Bike Riding next time for wheeled rides.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Duo Celebratory Badge */}
      {isDuo && (
        <div className="rt-glass-card rounded-[24px] p-3.5 mb-4 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-full rt-silver-orb flex items-center justify-center text-[#F25C3B]">
              <Award size={20} />
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-[var(--color-rt-muted-text)] tracking-wider">
                Duo {activityMeta.label} Complete
              </span>
              <div className="text-[14px] font-bold text-[var(--color-rt-primary-text)]">
                With {partner.name}
              </div>
            </div>
          </div>
          <div className="text-right">
            <span className="text-[9.5px] text-[var(--color-rt-muted-text)] uppercase font-semibold block">
              {isTimerSession ? 'Session Time' : 'Team Total'}
            </span>
            <span className="text-[16px] font-bold text-[var(--color-rt-primary-text)] font-dotted">
              {isTimerSession ? formatTime(time) : `${totalCombinedDistance} km`}
            </span>
            {!isTimerSession && activityMeta.tracksSteps && (
              <span className="text-[10.5px] font-bold text-[#F25C3B] block font-dotted">
                {(steps + (partnerSteps || Math.round((partnerDistance || 0) * 1320))).toLocaleString()} steps
              </span>
            )}
          </div>
        </div>
      )}

      <h2 className="text-[18px] font-bold mb-3 text-center tracking-tight text-[var(--color-rt-primary-text)]">
        {activityMeta.label} Complete
      </h2>
      
      <div className="flex flex-col items-center justify-center mb-5">
        {isTimerSession ? (
          <>
            <div className="text-[44px] sm:text-[50px] font-dotted font-bold tracking-tight mb-1 text-[var(--color-rt-primary-text)] leading-none tabular-nums">
              {formatTime(time)}
            </div>
            <span className="text-[10px] text-[var(--color-rt-muted-text)] font-bold uppercase tracking-[0.16em]">
              Total Time Tracked
            </span>
          </>
        ) : (
          <>
            <div className="text-[40px] sm:text-[46px] font-dotted font-bold tracking-tight mb-1 text-[var(--color-rt-primary-text)] leading-none tabular-nums">
              {distance.toFixed(2)} <span className="text-[16px] font-sans font-semibold text-[var(--color-rt-secondary-text)]">km</span>
            </div>
            <span className="text-[10px] text-[var(--color-rt-muted-text)] font-bold uppercase tracking-[0.16em]">
              Total Distance Tracked
            </span>
          </>
        )}
      </div>

      {/* Comparative Stats Grid */}
      {isTimerSession ? (
        <div className="grid grid-cols-2 gap-2.5 mb-5 text-center">
          <div className="flex flex-col items-center p-3 rounded-[20px] rt-glass-card">
            <span className="text-[18px] font-bold font-dotted text-[var(--color-rt-primary-text)]">{formatTime(time)}</span>
            <span className="text-[9px] text-[var(--color-rt-muted-text)] uppercase font-bold tracking-wider mt-0.5">Duration</span>
          </div>
          <div className="flex flex-col items-center p-3 rounded-[20px] rt-glass-card">
            <span className="text-[18px] font-bold font-dotted text-[var(--color-rt-primary-text)]">{estimatedCalories}</span>
            <span className="text-[9px] text-[var(--color-rt-muted-text)] uppercase font-bold tracking-wider mt-0.5">Est. Calories</span>
          </div>
        </div>
      ) : isDuo ? (
        <div className="rt-glass-card rounded-[24px] p-4 mb-5">
          <div className="grid grid-cols-2 gap-3 text-center divide-x divide-[var(--color-rt-border-subtle)]">
            <div>
              <span className="text-[10px] text-[#F25C3B] uppercase font-bold tracking-wider block mb-1">YOU</span>
              <div className="text-[18px] font-dotted font-bold text-[var(--color-rt-primary-text)] tabular-nums">{distance.toFixed(2)} km</div>
              <div className="text-[12px] font-dotted text-[var(--color-rt-secondary-text)] font-bold">
                {activityMeta.metricMode === 'speed'
                  ? `${formatSpeedKmhFromTotals(distance, time)} km/h`
                  : `${formatPace(avgPace)}/km`}
              </div>
              {activityMeta.tracksSteps && (
                <>
                  <div className="text-[12px] font-dotted text-[#F25C3B] font-bold mt-1 flex items-center justify-center">
                    <Footprints size={12} className="mr-1" />
                    {steps.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[var(--color-rt-muted-text)] font-dotted font-semibold">{cadence} spm</div>
                </>
              )}
            </div>
            <div>
              <span className="text-[10px] text-[var(--color-rt-secondary-text)] uppercase font-bold tracking-wider block mb-1 truncate">{partner.name}</span>
              <div className="text-[18px] font-dotted font-bold text-[var(--color-rt-primary-text)] tabular-nums">{(partnerDistance || 0).toFixed(2)} km</div>
              <div className="text-[12px] font-dotted text-[var(--color-rt-secondary-text)] font-bold">
                {activityMeta.metricMode === 'speed'
                  ? `${formatSpeedKmhFromPace(partnerPace)} km/h`
                  : `${formatPace(partnerPace)}/km`}
              </div>
              {activityMeta.tracksSteps && (
                <>
                  <div className="text-[12px] font-dotted text-[var(--color-rt-secondary-text)] font-bold mt-1 flex items-center justify-center">
                    <Footprints size={12} className="mr-1" />
                    {(partnerSteps || Math.round((partnerDistance || 0) * 1320)).toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[var(--color-rt-muted-text)] font-dotted font-semibold">{partnerCadence || (time > 0 ? Math.round(((partnerSteps || (partnerDistance * 1320)) / (time / 60))) : 0)} spm</div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className={cn("grid gap-2 mb-5 text-center", activityMeta.tracksSteps ? "grid-cols-2 min-[380px]:grid-cols-4" : "grid-cols-3")}>
          <div className="flex flex-col items-center p-2.5 rounded-[20px] rt-glass-card">
            <span className="text-[17px] font-bold font-dotted text-[var(--color-rt-primary-text)]">{formatTime(time)}</span>
            <span className="text-[9px] text-[var(--color-rt-muted-text)] uppercase font-bold tracking-wider mt-0.5">Duration</span>
          </div>
          <div className="flex flex-col items-center p-2.5 rounded-[20px] rt-glass-card">
            <span className="text-[17px] font-bold font-dotted text-[var(--color-rt-primary-text)]">
              {activityMeta.metricMode === 'speed'
                ? `${formatSpeedKmhFromTotals(distance, time)}`
                : formatPace(avgPace)}
            </span>
            <span className="text-[9px] text-[var(--color-rt-muted-text)] uppercase font-bold tracking-wider mt-0.5">
              {activityMeta.metricMode === 'speed' ? 'Avg km/h' : 'Avg Pace'}
            </span>
          </div>
          {activityMeta.tracksSteps && (
            <div className="flex flex-col items-center p-2.5 rounded-[20px] rt-glass-card">
              <span className="text-[17px] font-bold font-dotted text-[#F25C3B]">{steps.toLocaleString()}</span>
              <span className="text-[9px] text-[var(--color-rt-muted-text)] uppercase font-bold tracking-wider mt-0.5 flex items-center">
                <Footprints size={10} className="mr-0.5" /> Steps
              </span>
            </div>
          )}
          <div className="flex flex-col items-center p-2.5 rounded-[20px] rt-glass-card">
            <span className="text-[17px] font-bold font-dotted text-[var(--color-rt-primary-text)]">{estimatedCalories}</span>
            <span className="text-[9px] text-[var(--color-rt-muted-text)] uppercase font-bold tracking-wider mt-0.5">Calories</span>
          </div>
        </div>
      )}

      {!isTimerSession && !isDuo && activityMeta.tracksSteps && cadence > 0 && (
        <div className="flex items-center justify-center text-[11px] text-[var(--color-rt-secondary-text)] px-1 mb-4 font-semibold">
          <span>Average Cadence: <strong className="text-[var(--color-rt-primary-text)] font-dotted">{cadence}</strong> steps per minute</span>
        </div>
      )}

      <div className="space-y-2.5">
        {!isTimerSession && (
          <button
            type="button"
            data-haptic="medium"
            onClick={() => setShowShareComposer(true)}
            className="w-full py-3.5 rounded-full rt-coral-glow-btn text-[#0A0A0A] text-[14.5px] font-bold active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2"
          >
            <Share2 size={16} />
            <span>Post Activity Map</span>
          </button>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button 
            data-haptic="selection"
            onClick={() => navigate('/home')} 
            className="w-full py-3 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] text-[13px] font-bold transition-colors cursor-pointer"
          >
            Back to Home
          </button>
          <button 
            data-haptic="selection"
            onClick={() => navigate('/runs')} 
            className="w-full py-3 rounded-full rt-glass-card text-[var(--color-rt-primary-text)] text-[13px] font-bold transition-colors cursor-pointer"
          >
            Activity History
          </button>
        </div>
      </div>

      <RunShareCardModal
        isOpen={showShareComposer}
        onClose={() => setShowShareComposer(false)}
        run={{
          title: formatMapSessionTitle(isDuo ? 'duo' : 'solo', activityType, isDuo ? (partner?.name || 'Partner') : null),
          distance: typeof distance === 'number' ? distance : 0,
          duration: typeof time === 'number' ? time : 0,
          pace: typeof avgPace === 'number' && avgPace > 0 ? avgPace : undefined,
          steps: activityMeta.tracksSteps ? steps : 0,
          calories: estimatedCalories,
          mode: isDuo ? 'duo' : 'solo',
          partnerName: isDuo ? partner?.name || 'Partner' : null,
          partnerDistance: isDuo && typeof partnerDistance === 'number' ? partnerDistance : null,
          date: startTime || Date.now(),
          route: Array.isArray(route) ? route : [],
          partnerRoute: isDuo && Array.isArray(partnerRoute) ? partnerRoute : null,
        }}
      />
    </motion.div>
  );
}
