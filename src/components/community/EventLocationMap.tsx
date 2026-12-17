import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  MapPin,
  Search,
  Crosshair,
  Navigation,
  Copy,
  Check,
  Plus,
  Minus,
  Loader2,
  X,
  Layers,
  Satellite,
  Map as MapIcon,
  Moon,
  Mountain,
} from 'lucide-react';
import {
  NearbyPlaceResult,
  reverseGeocodePlaceName,
  searchNearbyPlaces,
} from '@/src/utils/routeRouting';
import {
  MAP_THEMES,
  MAP_THEME_LIST,
  createMapThemeStyle,
  getSavedMapTheme,
  saveMapTheme,
  type MapThemeId,
} from '@/src/utils/mapLibreOsm';

const DEFAULT_CENTER: [number, number] = [13.0827, 80.2707];

function createVenuePinElement(isStartLine: boolean): HTMLDivElement {
  const badgeText = isStartLine ? 'START' : 'VENUE';
  const el = document.createElement('div');
  el.style.pointerEvents = 'none';
  el.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-22px);pointer-events:none;">
      <div style="padding:3px 8px;border-radius:8px;background:rgba(10,10,10,0.92);border:1.5px solid #B026FF;color:#FFFFFF;font-size:10px;font-weight:700;letter-spacing:0.06em;white-space:nowrap;box-shadow:0 4px 14px rgba(176,38,255,0.45);margin-bottom:4px;">
        ${badgeText}
      </div>
      <div style="width:26px;height:26px;border-radius:9999px;background:#B026FF;border:3px solid #FFFFFF;box-shadow:0 0 0 4px rgba(176,38,255,0.32),0 6px 14px rgba(0,0,0,0.65);display:flex;align-items:center;justify-content:center;">
        <div style="width:7px;height:7px;border-radius:9999px;background:#FFFFFF;"></div>
      </div>
    </div>
  `;
  return el;
}

export interface EventLocationMapProps {
  mode: 'picker' | 'view';
  lat: number | null;
  lng: number | null;
  locationName?: string;
  meetingPoint?: string;
  isStartLine?: boolean;
  heightClass?: string;
  onChangeLocation?: (coords: { lat: number; lng: number; resolvedName?: string }) => void;
}

export function EventLocationMap({
  mode,
  lat,
  lng,
  locationName = '',
  meetingPoint = '',
  isStartLine = false,
  heightClass = 'h-56',
  onChangeLocation,
}: EventLocationMapProps) {
  const hasValidPin =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    (lat !== 0 || lng !== 0);

  const [mapCenter, setMapCenter] = useState<[number, number]>(
    hasValidPin ? [lat as number, lng as number] : DEFAULT_CENTER
  );
  const [mapZoom, setMapZoom] = useState<number>(hasValidPin ? 16 : 12);

  // Picker search & GPS states
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<NearbyPlaceResult[]>([]);
  const [locatingGps, setLocatingGps] = useState(false);
  const [resolvingAddress, setResolvingAddress] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [copiedCoords, setCopiedCoords] = useState(false);
  const [mapTheme, setMapTheme] = useState<MapThemeId>(() => getSavedMapTheme('dark'));
  const mapThemeRef = useRef<MapThemeId>(mapTheme);
  mapThemeRef.current = mapTheme;
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const pinMarkerRef = useRef<maplibregl.Marker | null>(null);
  const onPickRef = useRef<(pickedLat: number, pickedLng: number) => void>(() => {});

  // Keep map centered when external lat/lng changes
  useEffect(() => {
    if (hasValidPin && lat !== null && lng !== null) {
      setMapCenter([lat, lng]);
      setMapZoom(16);
    }
  }, [lat, lng, hasValidPin]);

  // If picker opens with no pin yet, silently center near user's rough GPS if permitted
  useEffect(() => {
    if (mode !== 'picker' || hasValidPin || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapCenter([pos.coords.latitude, pos.coords.longitude]);
        setMapZoom(14);
      },
      () => {
        // Leave default center silently
      },
      { timeout: 4500, maximumAge: 60000 }
    );
  }, [mode, hasValidPin]);

  const handleSearchAddress = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setResults([]);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setSearching(true);
    setStatusMessage('');
    try {
      const origin = hasValidPin && lat !== null && lng !== null ? { lat, lng } : { lat: mapCenter[0], lng: mapCenter[1] };
      const found = await searchNearbyPlaces(q, origin, controller.signal);
      setResults(found);
      if (found.length === 0) {
        setStatusMessage('No matching places found. Tap directly on the map to drop a pin.');
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setStatusMessage('Search unavailable right now. Tap the map or use GPS.');
      }
    } finally {
      setSearching(false);
    }
  };

  const handleSelectSearchResult = (item: NearbyPlaceResult) => {
    setMapCenter([item.lat, item.lng]);
    setMapZoom(17);
    setResults([]);
    setSearchQuery(item.title);
    setStatusMessage('');
    onChangeLocation?.({
      lat: item.lat,
      lng: item.lng,
      resolvedName: item.title,
    });
  };

  const handleMapTap = async (pickedLat: number, pickedLng: number) => {
    setMapCenter([pickedLat, pickedLng]);
    setMapZoom((prev) => (prev < 15 ? 16 : prev));
    setResults([]);
    setStatusMessage('');
    onChangeLocation?.({ lat: pickedLat, lng: pickedLng });

    setResolvingAddress(true);
    try {
      const name = await reverseGeocodePlaceName({ lat: pickedLat, lng: pickedLng });
      onChangeLocation?.({ lat: pickedLat, lng: pickedLng, resolvedName: name });
    } finally {
      setResolvingAddress(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setStatusMessage('GPS is not supported in this browser. Search an address or tap the map.');
      return;
    }
    setLocatingGps(true);
    setStatusMessage('');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const pickedLat = pos.coords.latitude;
        const pickedLng = pos.coords.longitude;
        setMapCenter([pickedLat, pickedLng]);
        setMapZoom(17);
        onChangeLocation?.({ lat: pickedLat, lng: pickedLng });

        try {
          const name = await reverseGeocodePlaceName({ lat: pickedLat, lng: pickedLng });
          onChangeLocation?.({ lat: pickedLat, lng: pickedLng, resolvedName: name });
        } finally {
          setLocatingGps(false);
        }
      },
      () => {
        setLocatingGps(false);
        setStatusMessage('Location permission denied. Search an address or tap directly on the map.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  onPickRef.current = handleMapTap;

  // Initialize MapLibre GL JS + OpenStreetMap map
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: createMapThemeStyle(mapThemeRef.current),
      center: [mapCenter[1], mapCenter[0]],
      zoom: mapZoom,
      maxZoom: 21,
      attributionControl: false,
      scrollZoom: mode === 'picker',
    });

    mapRef.current = map;

    const handleLoad = () => map.resize();
    const handleClick = (e: maplibregl.MapMouseEvent) => {
      setIsThemeMenuOpen(false);
      if (mode === 'picker') {
        onPickRef.current(e.lngLat.lat, e.lngLat.lng);
      }
    };

    map.on('load', handleLoad);
    map.on('click', handleClick);

    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => map.resize())
      : null;
    ro?.observe(container);

    return () => {
      ro?.disconnect();
      map.off('load', handleLoad);
      map.off('click', handleClick);
      pinMarkerRef.current?.remove();
      pinMarkerRef.current = null;
      map.remove();
      if (mapRef.current === map) mapRef.current = null;
    };
  }, [mode]);

  // Update map base theme live across Satellite, Street, Night Dark, Terrain
  const prevThemeRef = useRef<MapThemeId>(mapTheme);
  useEffect(() => {
    if (prevThemeRef.current === mapTheme) return;
    prevThemeRef.current = mapTheme;
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(createMapThemeStyle(mapTheme));
  }, [mapTheme]);

  // Smoothly sync MapLibre viewport when center/zoom updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ center: [mapCenter[1], mapCenter[0]], zoom: mapZoom, duration: 350 });
  }, [mapCenter[0], mapCenter[1], mapZoom]);

  // Manage Venue / Start pin Marker
  useEffect(() => {
    const map = mapRef.current;
    pinMarkerRef.current?.remove();
    pinMarkerRef.current = null;
    if (!map || !hasValidPin || lat === null || lng === null) return;

    const marker = new maplibregl.Marker({
      element: createVenuePinElement(isStartLine),
      anchor: 'center',
    })
      .setLngLat([lng, lat])
      .addTo(map);
    pinMarkerRef.current = marker;

    return () => {
      marker.remove();
      if (pinMarkerRef.current === marker) pinMarkerRef.current = null;
    };
  }, [hasValidPin, lat, lng, isStartLine, mode]);

  const handleCopyCoords = () => {
    if (!hasValidPin || lat === null || lng === null) return;
    const text = `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
    navigator.clipboard?.writeText(text);
    setCopiedCoords(true);
    setTimeout(() => setCopiedCoords(false), 1800);
  };

  const directionsUrl =
    hasValidPin && lat !== null && lng !== null
      ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
      : locationName
      ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(locationName)}`
      : null;

  return (
    <div className="space-y-2.5">
      {/* Picker Mode: Address Search + GPS Trigger */}
      {mode === 'picker' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                size={14}
                strokeWidth={1.75}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#71717A] pointer-events-none"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearchAddress();
                  }
                }}
                placeholder={
                  isStartLine
                    ? 'Search start point, park, or road...'
                    : 'Search gym, stadium, court, or address...'
                }
                className="w-full h-11 pl-9 pr-8 rounded-xl bg-[#1C1C1E] border border-[#262626] text-white placeholder:text-[#71717A] text-[13px] focus:outline-none focus:border-white transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setResults([]);
                    setStatusMessage('');
                  }}
                  aria-label="Clear place search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-white p-1 cursor-pointer"
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSearchAddress()}
              disabled={searching || !searchQuery.trim()}
              className="h-11 px-3.5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] disabled:opacity-45 text-white text-[12.5px] font-semibold shrink-0 cursor-pointer transition-colors"
            >
              {searching ? <Loader2 size={14} className="animate-spin" /> : 'Find'}
            </button>

            <button
              type="button"
              onClick={handleUseCurrentGps}
              disabled={locatingGps}
              title="Use my current GPS location"
              className="h-11 px-3 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-white text-[12px] font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
            >
              {locatingGps ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <Crosshair size={14} strokeWidth={1.8} />
              )}
              <span className="hidden sm:inline">My GPS</span>
            </button>
          </div>

          {/* Search Suggestions Dropdown */}
          {results.length > 0 && (
            <div className="bg-[#141414] border border-[#2E2E32] rounded-xl overflow-hidden divide-y divide-[#222226] max-h-44 overflow-y-auto">
              {results.map((item) => (
                <button
                  key={item.place_id}
                  type="button"
                  onClick={() => handleSelectSearchResult(item)}
                  className="w-full px-3.5 py-2.5 text-left hover:bg-[#1C1C1E] transition-colors flex items-start gap-2.5 cursor-pointer"
                >
                  <MapPin size={14} className="text-[#B026FF] shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[12.5px] font-medium text-white block truncate">
                      {item.title}
                    </span>
                    {item.subtitle && (
                      <span className="text-[11px] text-[#71717A] block truncate">
                        {item.subtitle}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {statusMessage && (
            <p className="text-[11.5px] text-[#A1A1AA]">{statusMessage}</p>
          )}
        </div>
      )}

      {/* Interactive Map Frame (MapLibre GL JS) */}
      <div
        className={`relative w-full ${heightClass} rounded-2xl overflow-hidden border border-[#262626]`}
        style={{ background: MAP_THEMES[mapTheme].backgroundColor }}
      >
        <div ref={mapContainerRef} className="w-full h-full z-0" />

        {/* Top-Right Map Theme Selector */}
        <div className="absolute top-2.5 right-2.5 z-[460]">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsThemeMenuOpen((prev) => !prev);
            }}
            aria-label={`Map theme: ${MAP_THEMES[mapTheme].label}`}
            title={`Map theme: ${MAP_THEMES[mapTheme].label}`}
            className="w-10 h-10 rounded-xl bg-[#0A0A0A]/90 border border-[#3F3F46] text-white hover:bg-[#1C1C1E] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Layers size={15} strokeWidth={2} />
          </button>

          {isThemeMenuOpen && (
            <>
              <button
                type="button"
                aria-label="Close map theme menu"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsThemeMenuOpen(false);
                }}
                className="fixed inset-0 z-10 cursor-default bg-transparent"
              />
              <div className="absolute right-0 top-11 z-20 w-48 rounded-xl bg-[#141414]/95 backdrop-blur-md border border-[#2E2E32] p-1.5 shadow-2xl">
                <p className="px-2 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#A1A1AA]">
                  Map Theme
                </p>
                <div className="flex flex-col gap-0.5">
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
                        onClick={(e) => {
                          e.stopPropagation();
                          setMapTheme(themeItem.id);
                          saveMapTheme(themeItem.id);
                          setIsThemeMenuOpen(false);
                        }}
                        className={`min-h-[40px] w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                          isSelected ? 'bg-white/15 text-white' : 'hover:bg-white/10 text-[#E4E4E7]'
                        }`}
                      >
                        <span
                          className="w-6 h-6 rounded-md shrink-0 flex items-center justify-center border border-white/25"
                          style={{ background: themeItem.swatchStyle }}
                        >
                          <ThemeIcon
                            size={12}
                            className={themeItem.isDarkBase ? 'text-white' : 'text-[#0A0A0A]'}
                          />
                        </span>
                        <span className="min-w-0 flex-1 text-[12px] font-medium truncate">
                          {themeItem.label}
                        </span>
                        {isSelected && <Check size={13} className="text-[#00E5FF] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="absolute right-2.5 bottom-2.5 z-[450] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              mapRef.current?.zoomIn();
            }}
            aria-label="Zoom in"
            className="w-9 h-9 rounded-xl bg-[#0A0A0A]/90 border border-[#3F3F46] text-white hover:bg-[#1C1C1E] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Plus size={15} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              mapRef.current?.zoomOut();
            }}
            aria-label="Zoom out"
            className="w-9 h-9 rounded-xl bg-[#0A0A0A]/90 border border-[#3F3F46] text-white hover:bg-[#1C1C1E] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Minus size={15} strokeWidth={2} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const target = hasValidPin && lat !== null && lng !== null ? [lng, lat] : [mapCenter[1], mapCenter[0]];
              mapRef.current?.easeTo({ center: target as [number, number], zoom: 16, duration: 350 });
            }}
            aria-label="Recenter on pin"
            className="w-9 h-9 rounded-xl bg-[#0A0A0A]/90 border border-[#3F3F46] text-white hover:bg-[#1C1C1E] flex items-center justify-center cursor-pointer transition-colors"
          >
            <Crosshair size={14} strokeWidth={2} />
          </button>
        </div>

        {/* Top subtle instruction overlay for Picker */}
        {mode === 'picker' && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 right-14 z-[420] flex items-center justify-between gap-2">
            <div className="px-3 py-1.5 rounded-xl bg-[#0A0A0A]/85 backdrop-blur-sm border border-[#2E2E32] text-[11px] text-[#E4E4E7] flex items-center gap-1.5">
              <MapPin size={12} className="text-[#B026FF] shrink-0" />
              <span>
                {resolvingAddress
                  ? 'Resolving pinned location...'
                  : hasValidPin
                  ? isStartLine
                    ? 'Start point pinned · tap map to move'
                    : 'Venue pinned · tap map to move'
                  : isStartLine
                  ? 'Tap map, search, or use GPS to pin start line'
                  : 'Tap map, search, or use GPS to pin venue'}
              </span>
            </div>
          </div>
        )}

        {/* View Mode fallback notice if legacy event has no coordinates */}
        {mode === 'view' && !hasValidPin && (
          <div className="absolute inset-0 z-[430] bg-[#0A0A0A]/75 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 text-center">
            <MapPin size={22} className="text-[#A1A1AA] mb-2" />
            <p className="text-[13px] font-semibold text-white">Exact map pin not set yet</p>
            <p className="text-[11.5px] text-[#A1A1AA] mt-0.5 max-w-xs">
              {locationName || 'Venue location listed below.'}
            </p>
          </div>
        )}
      </div>

      {/* Footer Info Row */}
      {mode === 'picker' ? (
        <div className="flex items-center justify-between text-[11.5px] text-[#A1A1AA] px-0.5">
          <span className="truncate">
            {hasValidPin && lat !== null && lng !== null
              ? `Pinned coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`
              : 'No pin selected yet'}
          </span>
          {hasValidPin && (
            <span className="text-[#D4D4D8] font-medium shrink-0 ml-2">
              {isStartLine ? 'Start Line Marked' : 'Venue Marked'}
            </span>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold text-white leading-snug">
              {locationName || 'Event Venue'}
            </p>
            {meetingPoint && (
              <p className="text-[12px] text-[#A1A1AA] mt-0.5">
                {isStartLine ? 'Start Point' : 'Check-in Spot'}: {meetingPoint}
              </p>
            )}
            {hasValidPin && lat !== null && lng !== null && (
              <p className="text-[11px] font-mono text-[#71717A] tabular-nums mt-0.5">
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasValidPin && (
              <button
                type="button"
                onClick={handleCopyCoords}
                className="h-10 px-3 rounded-xl bg-[#1C1C1E] hover:bg-[#262626] border border-[#2E2E32] text-[#E4E4E7] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedCoords ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedCoords ? 'Copied' : 'Coords'}</span>
              </button>
            )}
            {directionsUrl && (
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-10 px-3.5 rounded-xl bg-[#2554C6] hover:bg-[#1E46A8] text-white text-[12px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Navigation size={13} strokeWidth={2} />
                <span>Directions</span>
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
