import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { X, Calendar, Clock, Flame, Zap, Trash2, Footprints, Share2, AlertTriangle, EyeOff, Eye, Shield, Timer, Layers, Check, Satellite, Map as MapIcon, Moon, Mountain } from 'lucide-react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { RunShareCardModal } from './RunShareCardModal';
import { renderMapActivityIcon } from '@/src/components/run/MapActivityPicker';
import { computeRouteDirectionChevrons, smoothRouteCoordinates } from '@/src/utils/routeRouting';
import {
  MAP_THEMES,
  MAP_THEME_LIST,
  createMapThemeStyle,
  fitMapLibreToCoords,
  getSavedMapTheme,
  saveMapTheme,
  toGeoJsonLineFeatureCollection,
  type MapThemeId,
} from '@/src/utils/mapLibreOsm';
import {
  removeUserActivityFromJoinedClubs,
  syncUserActivitiesAcrossJoinedClubs,
} from '@/src/services/clubActivityService';
import {
  formatMapSessionTitle,
  formatSpeedKmhFromTotals,
  getMapActivityMeta,
} from '@/src/types/mapActivity';

function createDetailChevronEl(bearingDeg: number): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.dataset.worldBearing = String(bearingDeg);
  el.innerHTML = `
    <div class="rt-detail-chev-rot" style="width:18px;height:18px;display:flex;align-items:center;justify-content:center;pointer-events:none;transform:rotate(${bearingDeg}deg);">
      <svg width="18" height="18" viewBox="0 0 20 20" fill="none" style="filter:drop-shadow(0 0 4px rgba(176,38,255,0.95));">
        <circle cx="10" cy="10" r="8" fill="rgba(18,4,36,0.9)" stroke="#C44DFF" stroke-width="1.3" />
        <path d="M6.5 12.2L10 7.2L13.5 12.2" stroke="#F7EBFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </div>
  `;
  return el;
}

function createEndpointDotEl(fillColor: string, size: number, borderWidth: number): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.innerHTML = `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fillColor};border:${borderWidth}px solid #ffffff;box-shadow:0 2px 8px rgba(0,0,0,0.65);"></div>`;
  return el;
}

function RunDetailMapLibreView({
  routeCoords,
  partnerCoords,
}: {
  routeCoords: [number, number][];
  partnerCoords: [number, number][];
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const [mapTheme, setMapTheme] = useState<MapThemeId>(() => getSavedMapTheme('dark'));
  const mapThemeRef = useRef<MapThemeId>(mapTheme);
  mapThemeRef.current = mapTheme;
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);

  const startPt = routeCoords[0];
  const endPt = routeCoords[routeCoords.length - 1];
  const partnerStartPt = partnerCoords.length > 0 ? partnerCoords[0] : null;
  const partnerEndPt = partnerCoords.length > 0 ? partnerCoords[partnerCoords.length - 1] : null;

  const smoothedPoints = useMemo(() => {
    const asPts = routeCoords.map(([lat, lng]) => ({ lat, lng }));
    return asPts.length >= 3 ? smoothRouteCoordinates(asPts, 1) : asPts;
  }, [routeCoords]);

  const partnerPoints = useMemo(
    () => partnerCoords.map(([lat, lng]) => ({ lat, lng })),
    [partnerCoords]
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const initialCenter: [number, number] = startPt
      ? [startPt[1], startPt[0]]
      : [80.2707, 13.0827];

    const map = new maplibregl.Map({
      container,
      style: createMapThemeStyle(mapThemeRef.current),
      center: initialCenter,
      zoom: 15,
      maxZoom: 22,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    const markers: maplibregl.Marker[] = [];

    const updateChevrons = () => {
      const bearing = map.getBearing();
      for (const m of markers) {
        const root = m.getElement();
        if (root.dataset.worldBearing !== undefined) {
          const rotEl = root.querySelector('.rt-detail-chev-rot') as HTMLElement | null;
          if (rotEl) {
            rotEl.style.transform = `rotate(${Number(root.dataset.worldBearing) - bearing}deg)`;
          }
        }
      }
    };

    const attachRouteLayers = () => {
      if (partnerPoints.length > 1) {
        if (!map.getSource('detail-partner-route')) {
          map.addSource('detail-partner-route', {
            type: 'geojson',
            data: toGeoJsonLineFeatureCollection(partnerPoints),
          });
        }
        if (!map.getLayer('detail-partner-casing')) {
          map.addLayer({
            id: 'detail-partner-casing',
            type: 'line',
            source: 'detail-partner-route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#021226', 'line-width': 7, 'line-opacity': 0.7 },
          });
        }
        if (!map.getLayer('detail-partner-core')) {
          map.addLayer({
            id: 'detail-partner-core',
            type: 'line',
            source: 'detail-partner-route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
              'line-color': '#00E5FF',
              'line-width': 4.5,
              'line-opacity': 0.95,
              'line-dasharray': [2, 1.5],
            },
          });
        }
      }

      if (smoothedPoints.length > 1) {
        if (!map.getSource('detail-my-route')) {
          map.addSource('detail-my-route', {
            type: 'geojson',
            data: toGeoJsonLineFeatureCollection(smoothedPoints),
          });
        }
        if (!map.getLayer('detail-my-casing')) {
          map.addLayer({
            id: 'detail-my-casing',
            type: 'line',
            source: 'detail-my-route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#120424', 'line-width': 10, 'line-opacity': 0.86 },
          });
        }
        if (!map.getLayer('detail-my-glow')) {
          map.addLayer({
            id: 'detail-my-glow',
            type: 'line',
            source: 'detail-my-route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#8B1FFF', 'line-width': 9, 'line-opacity': 0.5 },
          });
        }
        if (!map.getLayer('detail-my-core')) {
          map.addLayer({
            id: 'detail-my-core',
            type: 'line',
            source: 'detail-my-route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#B026FF', 'line-width': 5.2, 'line-opacity': 1 },
          });
        }
        if (!map.getLayer('detail-my-highlight')) {
          map.addLayer({
            id: 'detail-my-highlight',
            type: 'line',
            source: 'detail-my-route',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#F3E0FF', 'line-width': 1.8, 'line-opacity': 0.92 },
          });
        }
      }
    };

    map.on('style.load', attachRouteLayers);

    map.on('load', () => {
      map.resize();
      attachRouteLayers();

      const chevrons = computeRouteDirectionChevrons(smoothedPoints, 65, 18);
      for (const chev of chevrons) {
        const m = new maplibregl.Marker({ element: createDetailChevronEl(chev.bearing), anchor: 'center' })
          .setLngLat([chev.lng, chev.lat])
          .addTo(map);
        markers.push(m);
      }

      if (partnerStartPt) {
        markers.push(
          new maplibregl.Marker({ element: createEndpointDotEl('#00D4FF', 12, 2), anchor: 'center' })
            .setLngLat([partnerStartPt[1], partnerStartPt[0]])
            .addTo(map)
        );
      }
      if (partnerEndPt) {
        markers.push(
          new maplibregl.Marker({ element: createEndpointDotEl('#00E5FF', 14, 2.5), anchor: 'center' })
            .setLngLat([partnerEndPt[1], partnerEndPt[0]])
            .addTo(map)
        );
      }
      if (startPt) {
        markers.push(
          new maplibregl.Marker({ element: createEndpointDotEl('#22c55e', 14, 2.5), anchor: 'center' })
            .setLngLat([startPt[1], startPt[0]])
            .addTo(map)
        );
      }
      if (endPt) {
        markers.push(
          new maplibregl.Marker({ element: createEndpointDotEl('#B026FF', 16, 2.5), anchor: 'center' })
            .setLngLat([endPt[1], endPt[0]])
            .addTo(map)
        );
      }

      const allFit = [...smoothedPoints, ...partnerPoints];
      if (allFit.length > 0) {
        fitMapLibreToCoords(map, allFit, { padding: 52, maxZoom: 17, animate: false });
      }
    });

    map.on('rotate', updateChevrons);

    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => map.resize())
      : null;
    ro?.observe(container);

    return () => {
      ro?.disconnect();
      map.off('style.load', attachRouteLayers);
      map.off('rotate', updateChevrons);
      markers.forEach((m) => m.remove());
      map.remove();
      if (mapRef.current === map) mapRef.current = null;
    };
  }, [routeCoords, partnerCoords]);

  const prevThemeRef = useRef<MapThemeId>(mapTheme);
  useEffect(() => {
    if (prevThemeRef.current === mapTheme) return;
    prevThemeRef.current = mapTheme;
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(createMapThemeStyle(mapTheme));
  }, [mapTheme]);

  return (
    <div className="relative w-full h-full">
      <div
        ref={containerRef}
        className="w-full h-full"
        style={{ background: MAP_THEMES[mapTheme].backgroundColor }}
      />
      <div className="absolute top-[calc(4.1rem+var(--safe-top))] right-3 z-20">
        <button
          type="button"
          onClick={() => setIsThemeMenuOpen((prev) => !prev)}
          aria-label={`Map theme: ${MAP_THEMES[mapTheme].label}`}
          title={`Map theme: ${MAP_THEMES[mapTheme].label}`}
          className="w-11 h-11 rounded-full bg-[#141414]/92 border border-[#3F3F46] hover:border-white/60 text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors"
        >
          <Layers size={16} strokeWidth={1.9} />
        </button>

        {isThemeMenuOpen && (
          <>
            <button
              type="button"
              aria-label="Close map theme menu"
              onClick={() => setIsThemeMenuOpen(false)}
              className="fixed inset-0 z-10 cursor-default bg-transparent"
            />
            <div className="absolute right-0 top-13 z-20 w-52 rounded-2xl bg-[#141414]/95 backdrop-blur-md border border-[#2E2E32] p-1.5 shadow-2xl">
              <p className="px-2.5 pt-1 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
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
                      onClick={() => {
                        setMapTheme(themeItem.id);
                        saveMapTheme(themeItem.id);
                        setIsThemeMenuOpen(false);
                      }}
                      className={`min-h-[44px] w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-white/15 text-white' : 'hover:bg-white/10 text-[#E4E4E7]'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-lg shrink-0 flex items-center justify-center border border-white/25"
                        style={{ background: themeItem.swatchStyle }}
                      >
                        <ThemeIcon
                          size={13}
                          className={themeItem.isDarkBase ? 'text-white' : 'text-[#0A0A0A]'}
                        />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[12.5px] font-semibold leading-tight truncate">
                          {themeItem.label}
                        </span>
                        <span className="block text-[10px] text-[#A1A1AA] leading-tight truncate">
                          {themeItem.subtitle}
                        </span>
                      </span>
                      {isSelected && <Check size={14} className="text-[#00E5FF] shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface RunDetailModalProps {
  run: any | null;
  onClose: () => void;
  onDelete?: (runId: string, dist: number, dur: number) => void;
  hidePreciseRoute?: boolean;
  athleteName?: string;
}

// Helper to normalize route from either [{lat, lng}] or [[lat, lng]]
export function normalizeRoute(rawRoute: any, defaultSeed = 0): [number, number][] {
  if (Array.isArray(rawRoute) && rawRoute.length > 0) {
    return rawRoute.map((pt: any) => {
      if (Array.isArray(pt)) return [pt[0], pt[1]] as [number, number];
      if (pt && typeof pt.lat === 'number' && typeof pt.lng === 'number') {
        return [pt.lat, pt.lng] as [number, number];
      }
      return [0, 0] as [number, number];
    }).filter(pt => pt[0] !== 0 || pt[1] !== 0);
  }

  // Fallback sample loop if route was not recorded in older runs
  const baseLat = 13.0827 + (defaultSeed % 5) * 0.01;
  const baseLng = 80.2707 + (defaultSeed % 5) * 0.01;
  return [
    [baseLat, baseLng],
    [baseLat + 0.003, baseLng + 0.002],
    [baseLat + 0.005, baseLng + 0.006],
    [baseLat + 0.003, baseLng + 0.009],
    [baseLat - 0.001, baseLng + 0.008],
    [baseLat - 0.002, baseLng + 0.004],
    [baseLat, baseLng],
  ];
}

export function RunDetailModal({
  run,
  onClose,
  onDelete,
  hidePreciseRoute = false,
  athleteName,
}: RunDetailModalProps) {
  const [showShareComposer, setShowShareComposer] = useState(false);
  const [visibility, setVisibility] = useState<'public' | 'private'>(
    run?.visibility === 'private' ? 'private' : 'public'
  );
  const [savingVisibility, setSavingVisibility] = useState(false);

  useEffect(() => {
    setVisibility(run?.visibility === 'private' ? 'private' : 'public');
  }, [run?.id, run?.visibility]);

  if (!run) return null;

  const isOwnerRun = Boolean(
    !hidePreciseRoute &&
    auth.currentUser?.uid &&
    (!run.userId || run.userId === auth.currentUser.uid) &&
    run.id
  );

  const handleToggleClubVisibility = async () => {
    if (!auth.currentUser || !run?.id || savingVisibility) return;
    const next: 'public' | 'private' = visibility === 'private' ? 'public' : 'private';
    setSavingVisibility(true);
    try {
      await setDoc(
        doc(db, 'users', auth.currentUser.uid, 'runs', run.id),
        { visibility: next },
        { merge: true }
      );
      setVisibility(next);
      if (next === 'private') {
        await removeUserActivityFromJoinedClubs(auth.currentUser.uid, 'run', run.id);
      } else {
        syncUserActivitiesAcrossJoinedClubs(auth.currentUser).catch(() => {});
      }
    } catch (err) {
      console.error('Failed to update run visibility:', err);
    } finally {
      setSavingVisibility(false);
    }
  };

  const isDuo = (run.type === 'duo' || run.mode === 'duo' || run.isDuo === true) && (
    Boolean(run.duoPartnerName || run.partnerName || run.isDuo) ||
    (Array.isArray(run.partnerRoute) && run.partnerRoute.length > 0)
  );
  const activityMeta = getMapActivityMeta(run.activityType);
  const isTimerSession = run.trackingMode === 'timer' || activityMeta.trackingMode === 'timer';
  const isVehicleRide = Boolean(run.isVehicleActivity) || activityMeta.isVehicleActivity;
  const showVehicleFlag =
    !isTimerSession && !isVehicleRide && Boolean(run.vehicleMovementDetected || run.hasHumanLimitViolation);
  const routeCoords = hidePreciseRoute || isTimerSession ? [] : normalizeRoute(run.route, run.date || 1);
  const partnerCoords = isDuo && run.partnerRoute && run.partnerRoute.length > 0 
    ? normalizeRoute(run.partnerRoute, (run.date || 1) + 7) 
    : isDuo && routeCoords.length > 0
      // Fallback synthetic parallel offset if partnerRoute was not saved in historical test
      ? routeCoords.map(([lat, lng]) => [lat + 0.00025, lng - 0.00020] as [number, number])
      : [];

  const allCoords = [...routeCoords, ...partnerCoords];
  const startPt = routeCoords[0];
  const endPt = routeCoords[routeCoords.length - 1];

  const partnerStartPt = partnerCoords.length > 0 ? partnerCoords[0] : null;
  const partnerEndPt = partnerCoords.length > 0 ? partnerCoords[partnerCoords.length - 1] : null;

  const partnerName = run.duoPartnerName || run.partnerName || 'Partner';
  const partnerDist = typeof run.partnerDistance === 'number' ? run.partnerDistance : run.distance;
  const partnerDur = typeof run.partnerDuration === 'number' ? run.partnerDuration : run.duration;

  const formatPace = (distance: number, duration: number) => {
    if (!distance || distance <= 0.005 || !duration || duration <= 0) return "--:--";
    const totalPaceSeconds = Math.round(duration / distance);
    if (!isFinite(totalPaceSeconds) || totalPaceSeconds <= 0 || totalPaceSeconds > 2700) return "--:--";
    const paceMin = Math.floor(totalPaceSeconds / 60);
    const paceSec = totalPaceSeconds % 60;
    return `${paceMin}:${paceSec.toString().padStart(2, '0')}`;
  };

  const formatTime = (s: number) => {
    if (!s) return '0:00';
    const m = Math.floor(s / 60);
    const ss = s % 60;
    return `${m}:${ss.toString().padStart(2, '0')}`;
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <div className="fixed inset-0 z-[80] h-[100dvh] flex items-center justify-center p-0 sm:p-4 bg-black/80">
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          className="relative w-full h-full sm:h-[92dvh] sm:max-w-lg bg-[#141414] border-0 sm:border sm:border-[#262626] text-white flex flex-col overflow-hidden sm:rounded-2xl"
        >
          {/* Header Bar */}
          <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-3.5 sm:px-4 pt-[calc(0.875rem+var(--safe-top))] pb-3 gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent text-white">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className={`px-3 py-1 rounded-full text-[11px] font-bold tracking-wider uppercase border ${isDuo ? 'bg-white text-[#0A0A0A] border-white' : 'bg-[#141414] text-white border-[#3F3F46]'}`}>
                {isDuo ? `Duo ${activityMeta.label}` : `Solo ${activityMeta.label}`}
              </span>
              {showVehicleFlag && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1C0B10]/95 border border-rose-500/55 text-rose-300 text-[9.5px] font-semibold whitespace-nowrap leading-tight">
                  <AlertTriangle size={9} strokeWidth={2} className="text-rose-400 shrink-0" />
                  <span>Vehicle Movement</span>
                </span>
              )}
              <span className="text-[13px] font-medium flex items-center text-white whitespace-nowrap">
                <Calendar size={13} strokeWidth={1.75} className="mr-1 text-[#A1A1AA]" />
                {new Date(run.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            </div>

            <div className="flex items-center space-x-2">
              {onDelete && (
                <button
                  id="btn-detail-modal-delete"
                  onClick={() => {
                    onDelete(run.id, run.distance, run.duration);
                  }}
                  data-haptic="light"
                  title="Delete Run (requires confirmation)"
                  aria-label="Delete Run"
                  className="bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-[#D4D4D8] hover:text-white px-3 py-1.5 rounded-full flex items-center space-x-1.5 font-semibold text-[12px] active:scale-95 transition-colors cursor-pointer"
                >
                  <Trash2 size={14} strokeWidth={1.75} className="shrink-0" />
                  <span>Delete</span>
                </button>
              )}
              <button
                onClick={onClose}
                data-haptic="light"
                className="w-9 h-9 rounded-full bg-[#141414] border border-[#262626] hover:border-[#3F3F46] text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Close"
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
          </div>

          {/* Interactive Map View OR Timer Session Banner OR Privacy-Protected Summary Banner */}
          {isTimerSession ? (
            <div className="pt-[calc(4.25rem+var(--safe-top))] pb-7 px-5 bg-[#0A0A0A] border-b border-[#262626] flex flex-col items-center justify-center text-center gap-2.5">
              <div className="w-14 h-14 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-center text-white">
                {renderMapActivityIcon(activityMeta.id, 26)}
              </div>
              <div>
                <p className="text-[16px] font-semibold text-white">{activityMeta.label}</p>
                <p className="text-[12px] text-[#A1A1AA] mt-0.5 inline-flex items-center gap-1.5">
                  <Timer size={12} />
                  <span>Timer Session · No GPS map required</span>
                </p>
              </div>
            </div>
          ) : hidePreciseRoute ? (
            <div className="pt-[calc(4rem+var(--safe-top))] pb-6 px-5 bg-[#0A0A0A] border-b border-[#262626] flex flex-col items-center justify-center text-center gap-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#141414] border border-[#262626] flex items-center justify-center text-[#93C5FD]">
                <Shield size={22} strokeWidth={1.75} />
              </div>
              <div>
                <p className="text-[14px] font-semibold text-white">
                  {athleteName ? `${athleteName}'s Club Activity` : 'Club Activity Summary'}
                </p>
                <p className="text-[12px] text-[#A1A1AA] mt-0.5 max-w-xs mx-auto">
                  Precise GPS map routes and start/finish locations are hidden in club views for member privacy.
                </p>
              </div>
            </div>
          ) : (
            <div className="relative isolate z-0 flex-1 w-full min-h-[180px]">
              <RunDetailMapLibreView
                routeCoords={routeCoords}
                partnerCoords={partnerCoords}
              />

            {/* Map Legend Overlay */}
            <div className="absolute bottom-4 left-3 right-3 z-20 flex items-center justify-between gap-1.5 px-3.5 py-2 rounded-xl bg-[#141414]/95 border border-[#262626] text-[11px] font-medium text-white select-none">
              <div className="flex items-center space-x-3 whitespace-nowrap">
                <span className="inline-flex items-center">
                  <span className="w-3 h-1.5 rounded-full bg-[#B026FF] mr-1.5 inline-block shrink-0"></span>
                  <span className="font-bold">You</span>
                </span>
                {isDuo && (
                  <span className="inline-flex items-center">
                    <span className="w-3 h-1.5 rounded-full bg-[#00E5FF] mr-1.5 inline-block shrink-0"></span>
                    <span className="font-bold text-[#D4D4D8] truncate max-w-[120px]">{partnerName}</span>
                  </span>
                )}
              </div>
              <div className="flex items-center space-x-2 text-[10px] text-[#A1A1AA]">
                <span className="flex items-center">
                  <span className="w-2 h-2 rounded-full bg-[#22c55e] mr-1 inline-block"></span>
                  Start
                </span>
                <span className="flex items-center">
                  <span className="w-2 h-2 rounded-full bg-[#B026FF] mr-1 inline-block"></span>
                  Finish
                </span>
              </div>
            </div>
          </div>
          )}

          {/* Bottom Stats Sheet */}
          <div className={`relative z-20 shrink-0 bg-[#141414] border-t border-[#262626] text-white px-4 sm:px-5 pt-4 pb-[max(1.25rem,calc(var(--safe-bottom)+1rem))] max-h-[68dvh] overflow-y-auto no-scrollbar ${hidePreciseRoute || isTimerSession ? 'flex-1' : 'rounded-t-2xl -mt-3'}`}>
            <div className="relative z-10">
            <div className="w-10 h-1 rounded-full bg-[#3F3F46] mx-auto mb-3" />

            {/* Duo Head-to-Head Banner if Duo */}
            {isDuo && (
              <div className="bg-[#1C1C1E] border border-[#262626] rounded-xl p-2.5 mb-3 flex items-center justify-between gap-2 text-[12px]">
                <div className="flex items-center space-x-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-white shrink-0"></span>
                  <span className="font-bold text-white truncate">
                    {formatMapSessionTitle('duo', run.activityType, partnerName)}
                  </span>
                </div>
                <span className="font-mono font-bold text-[#D4D4D8] shrink-0">
                  Combined: {((run.distance || 0) + partnerDist).toFixed(2)} km
                </span>
              </div>
            )}

            {/* Big Hero Metric */}
            {isTimerSession ? (
              <>
                <div className="flex items-baseline justify-between gap-2 mb-3.5">
                  <div>
                    <span className="font-dotted text-[34px] sm:text-[38px] font-bold tracking-tight text-white leading-none tabular-nums">
                      {formatTime(run.duration || 0)}
                    </span>
                    <span className="text-[13px] font-semibold ml-2 text-[#A1A1AA]">Timer</span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] uppercase tracking-wider text-[#71717A] font-bold">Sport</div>
                    <div className="text-[14px] font-bold text-white">{activityMeta.shortLabel}</div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-[#262626]">
                  <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                    <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                      <Clock size={11} strokeWidth={1.75} className="mr-0.5 text-[#A1A1AA]" /> Time
                    </span>
                    <span className="text-[14px] font-bold text-white tabular-nums">{formatTime(run.duration || 0)}</span>
                  </div>
                  <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                    <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                      <Flame size={11} strokeWidth={1.75} className="mr-0.5 text-[#A1A1AA]" /> Cal
                    </span>
                    <span className="text-[14px] font-bold text-white tabular-nums">
                      {typeof run.calories === 'number'
                        ? run.calories
                        : Math.round(((run.duration || 0) / 60) * activityMeta.kcalPerMin)} kcal
                    </span>
                  </div>
                  <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                    <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                      Mode
                    </span>
                    <span className="text-[13px] font-bold text-white truncate max-w-full">
                      Timer
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <>
            {/* Big Hero Distance */}
            <div className="flex items-baseline justify-between gap-2 mb-3.5">
              <div>
                <span className="font-dotted text-[30px] sm:text-[34px] font-bold tracking-tight text-white leading-none tabular-nums">
                  {run.distance?.toFixed(2) || '0.00'}
                </span>
                <span className="text-[14px] sm:text-[15px] font-semibold ml-1.5 text-[#A1A1AA]">km</span>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] uppercase tracking-wider text-[#71717A] font-bold">Your Time</div>
                <div className="font-dotted text-[18px] sm:text-[20px] font-bold text-white tabular-nums">{formatTime(run.duration || 0)}</div>
              </div>
            </div>

            {/* Metric Grid */}
            <div className="grid grid-cols-2 min-[390px]:grid-cols-4 gap-2 pt-2.5 border-t border-[#262626]">
              <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                  <Zap size={11} strokeWidth={1.75} className="mr-0.5 text-[#A1A1AA]" />
                  {activityMeta.metricMode === 'speed' ? 'Avg Speed' : 'Pace'}
                </span>
                <span className="text-[14px] font-bold text-white tabular-nums">
                  {activityMeta.metricMode === 'speed'
                    ? `${formatSpeedKmhFromTotals(Number(run.distance || 0), Number(run.duration || 0))} km/h`
                    : `${formatPace(run.distance, run.duration)}/km`}
                </span>
              </div>

              {activityMeta.tracksSteps && !isVehicleRide ? (
                <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                  <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                    <Footprints size={11} strokeWidth={1.75} className="mr-0.5 text-[#A1A1AA]" /> Steps
                  </span>
                  <span className="text-[14px] font-bold text-white tabular-nums">
                    {(run.steps || Math.round((run.distance || 0) * 1320)).toLocaleString()}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                  <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                    Mode
                  </span>
                  <span className="text-[13px] font-bold text-white truncate max-w-full">
                    {activityMeta.shortLabel}
                  </span>
                </div>
              )}

              <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                  <Flame size={11} strokeWidth={1.75} className="mr-0.5 text-[#A1A1AA]" /> Cal
                </span>
                <span className="text-[14px] font-bold text-white tabular-nums">
                  {typeof run.calories === 'number'
                    ? run.calories
                    : Math.round((run.distance || 0) * activityMeta.kcalPerKm)} kcal
                </span>
              </div>

              <div className="flex flex-col items-center p-2.5 rounded-xl bg-[#1C1C1E] border border-[#262626]">
                <span className="text-[9.5px] uppercase tracking-wider text-[#71717A] font-semibold flex items-center mb-0.5">
                  <Clock size={11} strokeWidth={1.75} className="mr-0.5 text-[#A1A1AA]" /> Time
                </span>
                <span className="text-[14px] font-bold text-white tabular-nums">{formatTime(run.duration || 0)}</span>
              </div>
            </div>
              </>
            )}

            {/* Duo Partner Performance Box */}
            {isDuo && !isTimerSession && (
              <div className="mt-3 p-3 rounded-xl bg-[#1C1C1E] border border-[#262626] flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className="w-8 h-8 rounded-full bg-[#141414] border border-[#3F3F46] text-white flex items-center justify-center font-bold text-[12px]">
                    {partnerName.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-[#A1A1AA] block">{partnerName}'s Result</span>
                    <span className="text-[13px] font-mono font-bold text-white">
                      {partnerDist.toFixed(2)} km •{' '}
                      {activityMeta.metricMode === 'speed'
                        ? `${formatSpeedKmhFromTotals(partnerDist, partnerDur)} km/h`
                        : `${formatPace(partnerDist, partnerDur)}/km`}
                    </span>
                    {activityMeta.tracksSteps && !isVehicleRide && (
                      <span className="text-[11px] font-mono font-medium text-[#A1A1AA] block">
                        {(run.partnerSteps || Math.round(partnerDist * 1320)).toLocaleString()} steps
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right">
                  <div className="px-2.5 py-1 rounded-full bg-[#141414] border border-[#262626] text-white text-[11px] font-bold mb-1">
                    {Math.abs(run.distance - partnerDist) < 0.05 ? 'Tied' : run.distance > partnerDist ? '+Ahead' : 'Partner Ahead'}
                  </div>
                  {activityMeta.tracksSteps && !isVehicleRide && (
                    <span className="text-[10px] text-[#71717A] block font-mono">
                      Team: {((run.steps || Math.round((run.distance || 0) * 1320)) + (run.partnerSteps || Math.round(partnerDist * 1320))).toLocaleString()} steps
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Owner Club Visibility Control */}
            {isOwnerRun && (
              <div className="mt-3.5 rounded-xl bg-[#0A0A0A] border border-[#262626] px-3.5 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-white flex items-center gap-1.5">
                    {visibility === 'private' ? (
                      <EyeOff size={13} className="text-[#A1A1AA]" />
                    ) : (
                      <Eye size={13} className="text-[#93C5FD]" />
                    )}
                    <span>{visibility === 'private' ? 'Only You (Hidden from Clubs)' : 'Shared with Joined Clubs'}</span>
                  </p>
                  <p className="text-[11px] text-[#71717A] mt-0.5">
                    {visibility === 'private'
                      ? 'Excluded from club activity feeds and weekly stats.'
                      : 'Stats appear in matching clubs without your GPS map.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={savingVisibility}
                  onClick={handleToggleClubVisibility}
                  className="px-3 py-1.5 rounded-lg bg-[#1C1C1E] border border-[#3F3F46] hover:border-white text-[11.5px] font-semibold text-white shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {savingVisibility ? 'Saving...' : visibility === 'private' ? 'Share' : 'Make Private'}
                </button>
              </div>
            )}

            {/* Action Buttons */}
            <div className={`mt-4 grid ${hidePreciseRoute || isTimerSession ? 'grid-cols-1' : 'grid-cols-2'} gap-2.5`}>
              {!hidePreciseRoute && !isTimerSession && (
                <button
                  type="button"
                  onClick={() => setShowShareComposer(true)}
                  data-haptic="medium"
                  className="w-full h-11 rounded-full bg-white hover:bg-[#E4E4E7] text-[#0A0A0A] font-bold text-[13px] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Share2 size={15} strokeWidth={1.75} />
                  <span>Post Map Image</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                data-haptic="light"
                className="w-full h-11 rounded-full bg-[#1C1C1E] border border-[#262626] hover:border-[#3F3F46] text-white font-bold text-[13px] active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center whitespace-nowrap"
              >
                Close
              </button>
            </div>
            </div>
          </div>
        </motion.div>

        {!hidePreciseRoute && !isTimerSession && (
          <RunShareCardModal
            isOpen={showShareComposer}
            onClose={() => setShowShareComposer(false)}
            run={{
              id: run.id,
              title: formatMapSessionTitle(isDuo ? 'duo' : 'solo', run.activityType, isDuo ? partnerName : null),
              distance: typeof run.distance === 'number' ? run.distance : 0,
              duration: typeof run.duration === 'number' ? run.duration : 0,
              pace: typeof run.pace === 'number' ? run.pace : undefined,
              steps: run.steps,
              calories: run.calories,
              mode: isDuo ? 'duo' : (run.type || 'solo'),
              partnerName: isDuo ? partnerName : null,
              partnerDistance: isDuo ? partnerDist : null,
              date: run.date,
              route: Array.isArray(run.route) ? run.route : [],
              partnerRoute: isDuo && Array.isArray(run.partnerRoute) ? run.partnerRoute : null,
            }}
          />
        )}
      </div>
    </AnimatePresence>,
    document.body
  );
}
