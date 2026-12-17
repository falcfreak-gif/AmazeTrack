import React, { useEffect, useRef, type MutableRefObject, type RefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import type {
  DuoParticipantColor,
  PartnerConnectionStatus,
  SimpleLatLng,
} from '@/src/utils/duoSessionSync';
import {
  EMPTY_GEOJSON_FC,
  createAccuracyCircleGeoJson,
  toGeoJsonLineFeatureCollection,
} from '@/src/utils/mapLibreOsm';

export interface DuoMapLayersProps {
  map: maplibregl.Map | null;
  isStyleReady: boolean;
  mode: 'solo' | 'duo';
  route: readonly SimpleLatLng[];
  liveLocation: SimpleLatLng | null;
  myHeading: number | null;
  myColor: DuoParticipantColor;
  accuracy: number | null;
  isAutoCenter: boolean;
  runnerMarkerRef: RefObject<maplibregl.Marker | null>;
  syncRunnerOverlayRef?: MutableRefObject<((lng: number, lat: number) => void) | null>;

  // Partner props (Duo mode only)
  partnerName?: string;
  partnerPhotoUrl?: string;
  partnerColor?: DuoParticipantColor | null;
  partnerPosition?: SimpleLatLng | null;
  partnerHeading?: number | null;
  partnerRoute?: readonly SimpleLatLng[];
  partnerConnectionStatus?: PartnerConnectionStatus;
  isPartnerLocationStale?: boolean;
  partnerLastUpdateLabel?: string;
  isPartnerGhost?: boolean;
}

const SRC_MY_ROUTE = 'rt-src-my-route';
const SRC_PARTNER_ROUTE = 'rt-src-partner-route';
const SRC_ACC_OUTER = 'rt-src-acc-outer';
const SRC_ACC_INNER = 'rt-src-acc-inner';

const LAYER_IDS = [
  'rt-acc-outer-fill',
  'rt-acc-outer-line',
  'rt-acc-inner-fill',
  'rt-acc-inner-line',
  'rt-partner-route-aura',
  'rt-partner-route-casing',
  'rt-partner-route-core',
  'rt-my-route-aura',
  'rt-my-route-casing',
  'rt-my-route-core',
  'rt-my-route-highlight',
] as const;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createRunnerElement(mode: 'solo' | 'duo', myColor: DuoParticipantColor): HTMLDivElement {
  const showYouBadge = mode === 'duo';
  const height = showYouBadge ? 64 : 48;
  const el = document.createElement('div');
  el.className = 'rt-maplibre-runner-marker';
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; width: 56px; height: ${height}px; transform: translateY(${showYouBadge ? 8 : 0}px);">
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 48px; height: 48px;">
        <div id="rt-runner-heading-cone" style="position: absolute; top: 0; left: 0; width: 48px; height: 48px; transform: rotate(0deg); transform-origin: 24px 24px; pointer-events: none; z-index: 1; transition: transform 0.12s linear; will-change: transform; display: none;">
          <div style="position: absolute; top: -15px; left: 50%; transform: translateX(-50%); width: 0; height: 0; border-left: 6.5px solid transparent; border-right: 6.5px solid transparent; border-bottom: 15px solid ${myColor.secondary}; filter: drop-shadow(0 0 6px ${myColor.glow});"></div>
          <div style="position: absolute; top: -22px; left: 50%; transform: translateX(-50%); width: 44px; height: 36px; background: radial-gradient(circle at 50% 100%, ${myColor.halo} 0%, rgba(0, 0, 0, 0) 76%); clip-path: polygon(50% 100%, 0% 0%, 100% 0%);"></div>
        </div>
        <span style="position: absolute; width: 38px; height: 38px; border-radius: 9999px; background-color: ${myColor.halo}; animation: ping 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>
        <span style="width: 22px; height: 22px; border-radius: 9999px; background: radial-gradient(circle at 35% 35%, ${myColor.secondary} 0%, ${myColor.primary} 58%, ${myColor.casing} 100%); border: 3px solid #ffffff; box-shadow: 0 0 18px ${myColor.glow}, 0 3px 10px rgba(0,0,0,0.65); display: flex; align-items: center; justify-content: center; z-index: 3;">
          <span style="width: 7px; height: 7px; border-radius: 9999px; background-color: #ffffff;"></span>
        </span>
      </div>
      ${
        showYouBadge
          ? `<span style="margin-top: -5px; background: ${myColor.badgeBg}; color: ${myColor.badgeText}; font-size: 9px; font-weight: 800; padding: 1.5px 7px; border-radius: 9999px; border: 1.25px solid ${myColor.badgeBorder}; text-transform: uppercase; letter-spacing: 0.04em; line-height: 1.15; box-shadow: 0 2px 6px rgba(0,0,0,0.6); z-index: 4;">You</span>`
          : ''
      }
    </div>
  `;
  return el;
}

function createStartPinElement(letter: 'S' | 'P', bgColor: string, textColor: string): HTMLDivElement {
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 9999px; background-color: ${bgColor}; border: 2px solid #ffffff; box-shadow: 0 3px 8px rgba(0,0,0,0.6); color: ${textColor}; font-size: 10px; font-weight: 900; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; line-height: 1; text-align: center;">
      ${letter}
    </div>
  `;
  return el;
}

function createPartnerElement(params: {
  color: DuoParticipantColor;
  partnerName?: string;
  partnerPhotoUrl?: string;
  isStale: boolean;
  partnerConnectionStatus: PartnerConnectionStatus;
}): HTMLDivElement {
  const { color, partnerName, partnerPhotoUrl, isStale, partnerConnectionStatus } = params;
  const rawName = partnerName || 'Partner';
  const initial = escapeHtml(rawName.charAt(0).toUpperCase() || 'P');
  const shortName = escapeHtml(rawName.split(' ')[0] || 'Partner');
  const safePhoto = partnerPhotoUrl ? escapeHtml(partnerPhotoUrl) : '';
  const staleTag =
    partnerConnectionStatus === 'offline'
      ? 'STALE · OFF'
      : partnerConnectionStatus === 'reconnecting'
      ? 'STALE · SYNC'
      : 'STALE';

  const ringStyle = isStale
    ? `border: 2.5px dashed #F59E0B; opacity: 0.78; filter: saturate(0.55);`
    : `border: 2.5px solid #ffffff; box-shadow: 0 0 16px ${color.glow}, 0 4px 12px rgba(0,0,0,0.75);`;

  const pulseHtml = isStale
    ? ''
    : `<span style="position: absolute; top: 7px; width: 34px; height: 34px; border-radius: 9999px; background-color: ${color.halo}; animation: ping 1.6s cubic-bezier(0, 0, 0.2, 1) infinite;"></span>`;

  const badgeBorder = isStale ? 'rgba(245, 158, 11, 0.85)' : color.badgeBorder;
  const badgeText = isStale ? '#FDE68A' : color.badgeText;

  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="position: relative; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; width: 78px; height: ${isStale ? 74 : 62}px;">
      <div style="position: relative; display: flex; align-items: center; justify-content: center; width: 48px; height: 48px;">
        <div id="rt-partner-heading-cone" style="position: absolute; top: 0; left: 0; width: 48px; height: 48px; transform: rotate(0deg); transform-origin: 24px 24px; pointer-events: none; z-index: 1; transition: transform 0.12s linear; will-change: transform; display: none;">
          <div style="position: absolute; top: -13px; left: 50%; transform: translateX(-50%); width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 13px solid ${color.secondary}; filter: drop-shadow(0 0 5px ${color.glow});"></div>
        </div>
        ${pulseHtml}
        <span style="position: relative; width: 28px; height: 28px; border-radius: 9999px; background-color: ${color.primary}; ${ringStyle} display: flex; align-items: center; justify-content: center; color: ${color.casing}; font-size: 12px; font-weight: 900; font-family: ui-sans-serif, system-ui, sans-serif; overflow: hidden; flex-shrink: 0; z-index: 3;">
          ${safePhoto ? `<img src="${safePhoto}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.style.display='none'" />` : initial}
        </span>
      </div>
      <span style="margin-top: -5px; background: ${color.badgeBg}; color: ${badgeText}; font-size: 9px; font-weight: 800; padding: 2px 7px; border-radius: 9999px; max-width: 74px; text-align: center; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; border: 1.25px solid ${badgeBorder}; text-transform: uppercase; line-height: 1.15; box-shadow: 0 2px 6px rgba(0,0,0,0.6); z-index: 4;">
        ${shortName}
      </span>
      ${
        isStale
          ? `<span style="margin-top: 2px; background: rgba(24, 14, 4, 0.94); color: #FCD34D; font-size: 7.5px; font-weight: 800; padding: 1px 5px; border-radius: 9999px; border: 1px solid rgba(245, 158, 11, 0.7); white-space: nowrap; line-height: 1.15; z-index: 4;">${staleTag}</span>`
          : ''
      }
    </div>
  `;
  return el;
}

/**
 * Memoized MapLibre GL WebGL route + marker + accuracy ring layers for Solo and Duo sessions.
 */
export const DuoMapLayers = React.memo(function DuoMapLayers({
  map,
  isStyleReady,
  mode,
  route,
  liveLocation,
  myHeading,
  myColor,
  accuracy,
  runnerMarkerRef,
  syncRunnerOverlayRef,
  partnerName,
  partnerPhotoUrl,
  partnerColor,
  partnerPosition,
  partnerHeading,
  partnerRoute = [],
  partnerConnectionStatus = 'offline',
  isPartnerLocationStale = true,
  isPartnerGhost = false,
}: DuoMapLayersProps) {
  const startMarkerRef = useRef<maplibregl.Marker | null>(null);
  const partnerStartMarkerRef = useRef<maplibregl.Marker | null>(null);
  const partnerMarkerRef = useRef<maplibregl.Marker | null>(null);
  const accuracyRef = useRef<number | null>(accuracy);
  accuracyRef.current = accuracy;

  const activePartnerColor = partnerColor || myColor;
  const partnerIsStaleVisual =
    !isPartnerGhost && (isPartnerLocationStale || partnerConnectionStatus !== 'connected');

  // 1. Initialize GeoJSON Sources & Line/Polygon Layers once MapLibre style is ready
  useEffect(() => {
    if (!map || !isStyleReady) return;

    const ensureSource = (id: string) => {
      if (!map.getSource(id)) {
        map.addSource(id, { type: 'geojson', data: EMPTY_GEOJSON_FC });
      }
    };

    ensureSource(SRC_ACC_OUTER);
    ensureSource(SRC_ACC_INNER);
    ensureSource(SRC_PARTNER_ROUTE);
    ensureSource(SRC_MY_ROUTE);

    const addLayerIfMissing = (spec: maplibregl.LayerSpecification) => {
      if (!map.getLayer(spec.id)) {
        map.addLayer(spec);
      }
    };

    addLayerIfMissing({
      id: 'rt-acc-outer-fill',
      type: 'fill',
      source: SRC_ACC_OUTER,
      paint: { 'fill-color': myColor.primary, 'fill-opacity': 0.07 },
    });
    addLayerIfMissing({
      id: 'rt-acc-outer-line',
      type: 'line',
      source: SRC_ACC_OUTER,
      paint: { 'line-color': myColor.primary, 'line-opacity': 0.25, 'line-width': 1 },
    });
    addLayerIfMissing({
      id: 'rt-acc-inner-fill',
      type: 'fill',
      source: SRC_ACC_INNER,
      paint: { 'fill-color': myColor.primary, 'fill-opacity': 0.14 },
    });
    addLayerIfMissing({
      id: 'rt-acc-inner-line',
      type: 'line',
      source: SRC_ACC_INNER,
      paint: { 'line-color': myColor.secondary, 'line-opacity': 0.5, 'line-width': 1.4 },
    });

    addLayerIfMissing({
      id: 'rt-partner-route-aura',
      type: 'line',
      source: SRC_PARTNER_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': activePartnerColor.primary,
        'line-width': 14,
        'line-opacity': partnerIsStaleVisual ? 0.1 : 0.2,
      },
    });
    addLayerIfMissing({
      id: 'rt-partner-route-casing',
      type: 'line',
      source: SRC_PARTNER_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': activePartnerColor.casing,
        'line-width': 7,
        'line-opacity': partnerIsStaleVisual ? 0.65 : 0.9,
      },
    });
    addLayerIfMissing({
      id: 'rt-partner-route-core',
      type: 'line',
      source: SRC_PARTNER_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': activePartnerColor.primary,
        'line-width': 4.5,
        'line-opacity': partnerIsStaleVisual ? 0.65 : 1,
      },
    });

    addLayerIfMissing({
      id: 'rt-my-route-aura',
      type: 'line',
      source: SRC_MY_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': myColor.primary, 'line-width': 16, 'line-opacity': 0.22 },
    });
    addLayerIfMissing({
      id: 'rt-my-route-casing',
      type: 'line',
      source: SRC_MY_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': myColor.casing, 'line-width': 8, 'line-opacity': 0.92 },
    });
    addLayerIfMissing({
      id: 'rt-my-route-core',
      type: 'line',
      source: SRC_MY_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': myColor.primary, 'line-width': 5, 'line-opacity': 1 },
    });
    addLayerIfMissing({
      id: 'rt-my-route-highlight',
      type: 'line',
      source: SRC_MY_ROUTE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': myColor.secondary, 'line-width': 1.75, 'line-opacity': 0.9 },
    });

    // Expose imperative updater for 120Hz accuracy circle updates
    if (syncRunnerOverlayRef) {
      syncRunnerOverlayRef.current = (lng: number, lat: number) => {
        const acc = accuracyRef.current;
        const outerSrc = map.getSource(SRC_ACC_OUTER) as maplibregl.GeoJSONSource | undefined;
        const innerSrc = map.getSource(SRC_ACC_INNER) as maplibregl.GeoJSONSource | undefined;
        if (!outerSrc || !innerSrc) return;
        if (acc !== null && acc > 0 && acc < 150) {
          outerSrc.setData(createAccuracyCircleGeoJson({ lat, lng }, Math.min(acc * 1.4, 80)));
          innerSrc.setData(createAccuracyCircleGeoJson({ lat, lng }, Math.min(acc, 45)));
        } else {
          outerSrc.setData(EMPTY_GEOJSON_FC);
          innerSrc.setData(EMPTY_GEOJSON_FC);
        }
      };
    }

    return () => {
      if (syncRunnerOverlayRef) {
        syncRunnerOverlayRef.current = null;
      }
      try {
        for (const id of LAYER_IDS) {
          if (map.getLayer(id)) map.removeLayer(id);
        }
        for (const src of [SRC_MY_ROUTE, SRC_PARTNER_ROUTE, SRC_ACC_INNER, SRC_ACC_OUTER]) {
          if (map.getSource(src)) map.removeSource(src);
        }
      } catch {
        // Ignore if map was already removed
      }
    };
  }, [map, isStyleReady]);

  // 2. Sync dynamic layer colors/opacity when Duo mode or partner status changes
  useEffect(() => {
    if (!map || !isStyleReady) return;
    try {
      if (map.getLayer('rt-acc-outer-fill')) {
        map.setPaintProperty('rt-acc-outer-fill', 'fill-color', myColor.primary);
        map.setPaintProperty('rt-acc-outer-line', 'line-color', myColor.primary);
        map.setPaintProperty('rt-acc-inner-fill', 'fill-color', myColor.primary);
        map.setPaintProperty('rt-acc-inner-line', 'line-color', myColor.secondary);
        map.setPaintProperty('rt-my-route-aura', 'line-color', myColor.primary);
        map.setPaintProperty('rt-my-route-casing', 'line-color', myColor.casing);
        map.setPaintProperty('rt-my-route-core', 'line-color', myColor.primary);
        map.setPaintProperty('rt-my-route-highlight', 'line-color', myColor.secondary);
      }
      if (map.getLayer('rt-partner-route-core')) {
        map.setPaintProperty('rt-partner-route-aura', 'line-color', activePartnerColor.primary);
        map.setPaintProperty('rt-partner-route-aura', 'line-opacity', partnerIsStaleVisual ? 0.1 : 0.2);
        map.setPaintProperty('rt-partner-route-casing', 'line-color', activePartnerColor.casing);
        map.setPaintProperty('rt-partner-route-casing', 'line-opacity', partnerIsStaleVisual ? 0.65 : 0.9);
        map.setPaintProperty('rt-partner-route-core', 'line-color', activePartnerColor.primary);
        map.setPaintProperty('rt-partner-route-core', 'line-opacity', partnerIsStaleVisual ? 0.65 : 1);
        map.setPaintProperty(
          'rt-partner-route-core',
          'line-dasharray',
          partnerIsStaleVisual ? [2, 1.5] : undefined
        );
      }
    } catch {}
  }, [map, isStyleReady, myColor, activePartnerColor, partnerIsStaleVisual]);

  // 3. Sync My Route & Partner Route GeoJSON polylines
  useEffect(() => {
    if (!map || !isStyleReady) return;
    const src = map.getSource(SRC_MY_ROUTE) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(toGeoJsonLineFeatureCollection(route));
    }
  }, [map, isStyleReady, route]);

  useEffect(() => {
    if (!map || !isStyleReady) return;
    const src = map.getSource(SRC_PARTNER_ROUTE) as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData(
        mode === 'duo'
          ? toGeoJsonLineFeatureCollection(partnerRoute)
          : { type: 'FeatureCollection', features: [] }
      );
    }
  }, [map, isStyleReady, mode, partnerRoute]);

  // 4. Sync Accuracy Rings on coordinate or accuracy updates
  useEffect(() => {
    if (!map || !isStyleReady) return;
    const pos = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    const outerSrc = map.getSource(SRC_ACC_OUTER) as maplibregl.GeoJSONSource | undefined;
    const innerSrc = map.getSource(SRC_ACC_INNER) as maplibregl.GeoJSONSource | undefined;
    if (!outerSrc || !innerSrc) return;
    if (pos && accuracy !== null && accuracy > 0 && accuracy < 150) {
      outerSrc.setData(createAccuracyCircleGeoJson(pos, Math.min(accuracy * 1.4, 80)));
      innerSrc.setData(createAccuracyCircleGeoJson(pos, Math.min(accuracy, 45)));
    } else {
      outerSrc.setData(EMPTY_GEOJSON_FC);
      innerSrc.setData(EMPTY_GEOJSON_FC);
    }
  }, [map, isStyleReady, liveLocation, route, accuracy]);

  // 5. Manage Own Runner Live Marker
  useEffect(() => {
    if (!map) return;
    const pos = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    if (!pos) {
      runnerMarkerRef.current?.remove();
      (runnerMarkerRef as MutableRefObject<maplibregl.Marker | null>).current = null;
      return;
    }

    const el = createRunnerElement(mode, myColor);
    const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([pos.lng, pos.lat])
      .addTo(map);
    marker.getElement().style.zIndex = '20';
    (runnerMarkerRef as MutableRefObject<maplibregl.Marker | null>).current = marker;

    return () => {
      marker.remove();
      if (runnerMarkerRef.current === marker) {
        (runnerMarkerRef as MutableRefObject<maplibregl.Marker | null>).current = null;
      }
    };
  }, [map, mode, myColor, Boolean(liveLocation || route.length > 0)]);

  // Keep runner marker synced when liveLocation/route updates (the RAF controller handles 120Hz glide too)
  useEffect(() => {
    const pos = liveLocation || (route.length > 0 ? route[route.length - 1] : null);
    if (pos && runnerMarkerRef.current) {
      runnerMarkerRef.current.setLngLat([pos.lng, pos.lat]);
    }
  }, [liveLocation, route, runnerMarkerRef]);

  // 6. Manage Start Marker ('S')
  useEffect(() => {
    if (!map || route.length < 2) {
      startMarkerRef.current?.remove();
      startMarkerRef.current = null;
      return;
    }
    const first = route[0];
    if (!startMarkerRef.current) {
      const el = createStartPinElement('S', myColor.primary, '#ffffff');
      const m = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([first.lng, first.lat])
        .addTo(map);
      m.getElement().style.zIndex = '8';
      startMarkerRef.current = m;
    } else {
      startMarkerRef.current.setLngLat([first.lng, first.lat]);
    }
  }, [map, route.length >= 2, route[0]?.lat, route[0]?.lng, myColor.primary]);

  useEffect(() => {
    return () => {
      startMarkerRef.current?.remove();
      startMarkerRef.current = null;
    };
  }, [myColor.primary]);

  // 7. Manage Partner Start Pin ('P') & Partner Live Marker
  useEffect(() => {
    if (!map || mode !== 'duo' || partnerRoute.length < 2) {
      partnerStartMarkerRef.current?.remove();
      partnerStartMarkerRef.current = null;
      return;
    }
    const first = partnerRoute[0];
    if (!partnerStartMarkerRef.current) {
      const bg = partnerColor?.primary || '#00E5FF';
      const fg = partnerColor?.casing || '#021829';
      const el = createStartPinElement('P', bg, fg);
      const m = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([first.lng, first.lat])
        .addTo(map);
      m.getElement().style.zIndex = '7';
      partnerStartMarkerRef.current = m;
    } else {
      partnerStartMarkerRef.current.setLngLat([first.lng, first.lat]);
    }
  }, [map, mode, partnerRoute.length >= 2, partnerRoute[0]?.lat, partnerRoute[0]?.lng, partnerColor?.primary, partnerColor?.casing]);

  useEffect(() => {
    return () => {
      partnerStartMarkerRef.current?.remove();
      partnerStartMarkerRef.current = null;
    };
  }, [partnerColor?.primary]);

  useEffect(() => {
    if (!map || mode !== 'duo' || !partnerPosition) {
      partnerMarkerRef.current?.remove();
      partnerMarkerRef.current = null;
      return;
    }

    const el = createPartnerElement({
      color: activePartnerColor,
      partnerName,
      partnerPhotoUrl,
      isStale: partnerIsStaleVisual,
      partnerConnectionStatus,
    });
    const m = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([partnerPosition.lng, partnerPosition.lat])
      .addTo(map);
    m.getElement().style.zIndex = '18';
    partnerMarkerRef.current = m;

    return () => {
      m.remove();
      if (partnerMarkerRef.current === m) {
        partnerMarkerRef.current = null;
      }
    };
  }, [
    map,
    mode,
    Boolean(partnerPosition),
    activePartnerColor,
    partnerName,
    partnerPhotoUrl,
    partnerIsStaleVisual,
    partnerConnectionStatus,
  ]);

  useEffect(() => {
    if (partnerPosition && partnerMarkerRef.current) {
      partnerMarkerRef.current.setLngLat([partnerPosition.lng, partnerPosition.lat]);
    }
  }, [partnerPosition?.lat, partnerPosition?.lng]);

  // 8. Smooth Heading Cones synced to compass heading minus current MapLibre bearing
  useEffect(() => {
    const updateCones = () => {
      const mapBearing = map ? map.getBearing() : 0;
      const coneEl = document.getElementById('rt-runner-heading-cone');
      if (coneEl) {
        if (myHeading !== null && !Number.isNaN(myHeading)) {
          coneEl.style.display = 'block';
          coneEl.style.transform = `rotate(${myHeading - mapBearing}deg)`;
        } else {
          coneEl.style.display = 'none';
        }
      }

      const partnerConeEl = document.getElementById('rt-partner-heading-cone');
      if (partnerConeEl) {
        if (
          partnerHeading !== null &&
          partnerHeading !== undefined &&
          !Number.isNaN(partnerHeading) &&
          !isPartnerLocationStale
        ) {
          partnerConeEl.style.display = 'block';
          partnerConeEl.style.transform = `rotate(${partnerHeading - mapBearing}deg)`;
        } else {
          partnerConeEl.style.display = 'none';
        }
      }
    };

    updateCones();
    if (!map) return;
    map.on('rotate', updateCones);
    return () => {
      map.off('rotate', updateCones);
    };
  }, [map, myHeading, partnerHeading, isPartnerLocationStale, mode, Boolean(liveLocation), Boolean(partnerPosition)]);

  return null;
});
