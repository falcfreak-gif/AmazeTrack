import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import type { GeoCoord } from './runTelemetry';

export interface GeoJsonLineFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: {
      type: 'LineString';
      coordinates: [number, number][];
    };
  }>;
}

export interface GeoJsonPolygonFeatureCollection {
  type: 'FeatureCollection';
  features: Array<{
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: {
      type: 'Polygon';
      coordinates: [number, number][][];
    };
  }>;
}

export const EMPTY_GEOJSON_FC: GeoJsonLineFeatureCollection = {
  type: 'FeatureCollection',
  features: [],
};

export const OSM_TILE_URLS = ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'];
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

export const SATELLITE_TILE_URLS = [
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
];
export const SATELLITE_ATTRIBUTION = 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export const DARK_TILE_URLS = [
  'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
  'https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
  'https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png',
];
export const DARK_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>';

export const TERRAIN_TILE_URLS = [
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
];
export const TERRAIN_ATTRIBUTION = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ, TomTom, Intermap, iPC, USGS, FAO, NPS, NRCAN, GeoBase, Kadaster NL, Ordnance Survey';

export type MapThemeId = 'satellite' | 'osm' | 'dark' | 'terrain';

export interface MapThemeDefinition {
  id: MapThemeId;
  label: string;
  shortLabel: string;
  subtitle: string;
  tiles: string[];
  attribution: string;
  maxzoom: number;
  backgroundColor: string;
  isDarkBase: boolean;
  swatchStyle: string;
  paint: {
    'raster-brightness-min'?: number;
    'raster-brightness-max'?: number;
    'raster-contrast'?: number;
    'raster-saturation'?: number;
  };
}

export const MAP_THEMES: Record<MapThemeId, MapThemeDefinition> = {
  satellite: {
    id: 'satellite',
    label: 'Satellite',
    shortLabel: 'Satellite',
    subtitle: 'Aerial HD imagery',
    tiles: SATELLITE_TILE_URLS,
    attribution: SATELLITE_ATTRIBUTION,
    maxzoom: 19,
    backgroundColor: '#0A1318',
    isDarkBase: true,
    swatchStyle: 'linear-gradient(135deg, #0D2922 0%, #1C4B3B 45%, #2D5E40 72%, #112536 100%)',
    paint: {
      'raster-brightness-max': 0.96,
      'raster-contrast': 0.08,
      'raster-saturation': 0.05,
    },
  },
  osm: {
    id: 'osm',
    label: 'Street (OSM)',
    shortLabel: 'Street',
    subtitle: 'OpenStreetMap roads',
    tiles: OSM_TILE_URLS,
    attribution: OSM_ATTRIBUTION,
    maxzoom: 19,
    backgroundColor: '#ECEAE7',
    isDarkBase: false,
    swatchStyle: 'linear-gradient(135deg, #F5F2EB 0%, #E4E9DA 50%, #D4DFEC 100%)',
    paint: {
      'raster-brightness-max': 0.97,
      'raster-contrast': 0.05,
    },
  },
  dark: {
    id: 'dark',
    label: 'Night Dark',
    shortLabel: 'Dark',
    subtitle: 'High-contrast night',
    tiles: DARK_TILE_URLS,
    attribution: DARK_ATTRIBUTION,
    maxzoom: 20,
    backgroundColor: '#0B0B0D',
    isDarkBase: true,
    swatchStyle: 'linear-gradient(135deg, #0B0D12 0%, #191D26 55%, #262C3B 100%)',
    paint: {
      'raster-brightness-max': 1,
      'raster-contrast': 0.08,
    },
  },
  terrain: {
    id: 'terrain',
    label: 'Terrain',
    shortLabel: 'Terrain',
    subtitle: 'Contours & trails',
    tiles: TERRAIN_TILE_URLS,
    attribution: TERRAIN_ATTRIBUTION,
    maxzoom: 19,
    backgroundColor: '#E5EBDC',
    isDarkBase: false,
    swatchStyle: 'linear-gradient(135deg, #DCE7CE 0%, #C7DAB0 50%, #E4D7BA 100%)',
    paint: {
      'raster-brightness-max': 0.96,
      'raster-contrast': 0.08,
    },
  },
};

export const MAP_THEME_LIST: MapThemeDefinition[] = [
  MAP_THEMES.satellite,
  MAP_THEMES.osm,
  MAP_THEMES.dark,
  MAP_THEMES.terrain,
];

const MAP_THEME_STORAGE_KEY = 'rt_map_theme';

export function isValidMapThemeId(value: unknown): value is MapThemeId {
  return value === 'satellite' || value === 'osm' || value === 'dark' || value === 'terrain';
}

export function getSavedMapTheme(fallback: MapThemeId = 'osm'): MapThemeId {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(MAP_THEME_STORAGE_KEY);
      if (isValidMapThemeId(saved)) {
        return saved;
      }
    }
  } catch {
    // Ignore storage read restrictions
  }
  return fallback;
}

export function saveMapTheme(theme: MapThemeId): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MAP_THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage write restrictions
  }
}

/**
 * Builds a MapLibre GL StyleSpecification for any of the 4 supported map themes.
 */
export function createMapThemeStyle(themeId: MapThemeId): StyleSpecification {
  const theme = MAP_THEMES[themeId] ?? MAP_THEMES.osm;
  const sourceKey = theme.id === 'osm' ? 'osm' : `basemap-${theme.id}`;
  return {
    version: 8,
    name: `AmazeTrack ${theme.label}`,
    sources: {
      [sourceKey]: {
        type: 'raster',
        tiles: theme.tiles,
        tileSize: 256,
        maxzoom: theme.maxzoom,
        attribution: theme.attribution,
      },
    },
    layers: [
      {
        id: `${sourceKey}-background`,
        type: 'background',
        paint: {
          'background-color': theme.backgroundColor,
        },
      },
      {
        id: `${sourceKey}-raster-tiles`,
        type: 'raster',
        source: sourceKey,
        minzoom: 0,
        maxzoom: 22,
        paint: theme.paint,
      },
    ],
  };
}

/**
 * Builds a clean MapLibre GL StyleSpecification backed directly by OpenStreetMap tiles.
 */
export function createOsmMapStyle(options?: { dark?: boolean }): StyleSpecification {
  const isDark = options?.dark ?? false;
  return {
    version: 8,
    name: isDark ? 'AmazeTrack OSM Dark' : 'AmazeTrack OpenStreetMap',
    sources: {
      osm: {
        type: 'raster',
        tiles: OSM_TILE_URLS,
        tileSize: 256,
        maxzoom: 19,
        attribution: OSM_ATTRIBUTION,
      },
    },
    layers: [
      {
        id: 'osm-background',
        type: 'background',
        paint: {
          'background-color': isDark ? '#0B0B0D' : '#ECEAE7',
        },
      },
      {
        id: 'osm-raster-tiles',
        type: 'raster',
        source: 'osm',
        minzoom: 0,
        maxzoom: 22,
        paint: isDark
          ? {
              'raster-brightness-min': 0.02,
              'raster-brightness-max': 0.88,
              'raster-contrast': 0.14,
              'raster-saturation': -0.22,
            }
          : {
              'raster-brightness-max': 0.96,
              'raster-contrast': 0.06,
            },
      },
    ],
  };
}

export function toLngLatTuple(pt: GeoCoord): [number, number] {
  return [pt.lng, pt.lat];
}

export function toGeoJsonLineFeatureCollection(
  points: readonly GeoCoord[]
): GeoJsonLineFeatureCollection {
  if (!points || points.length < 2) {
    return { type: 'FeatureCollection', features: [] };
  }
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: points.map((p) => [p.lng, p.lat]),
        },
      },
    ],
  };
}

/**
 * Generates a geodesic polygon approximation (in GeoJSON [lng, lat]) for an accuracy ring of `radiusMeters`.
 */
export function createAccuracyCircleGeoJson(
  center: GeoCoord | null,
  radiusMeters: number,
  steps = 48
): GeoJsonPolygonFeatureCollection {
  if (!center || !Number.isFinite(radiusMeters) || radiusMeters <= 0) {
    return { type: 'FeatureCollection', features: [] };
  }

  const earthRadius = 6378137;
  const latRad = (center.lat * Math.PI) / 180;
  const dLat = radiusMeters / earthRadius;
  const dLng = radiusMeters / (earthRadius * Math.max(1e-4, Math.cos(latRad)));

  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const theta = (i / steps) * 2 * Math.PI;
    const pLat = center.lat + ((dLat * Math.sin(theta)) * 180) / Math.PI;
    const pLng = center.lng + ((dLng * Math.cos(theta)) * 180) / Math.PI;
    ring.push([pLng, pLat]);
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [ring],
        },
      },
    ],
  };
}

/**
 * Fits a MapLibre GL map instance cleanly around a set of WGS84 `{ lat, lng }` coordinates.
 */
export function fitMapLibreToCoords(
  map: maplibregl.Map | null,
  coords: readonly GeoCoord[],
  options?: {
    padding?: number | { top: number; bottom: number; left: number; right: number };
    maxZoom?: number;
    animate?: boolean;
  }
): void {
  if (!map || !coords || coords.length === 0) return;

  if (coords.length === 1) {
    const single = coords[0];
    map.easeTo({
      center: [single.lng, single.lat],
      zoom: options?.maxZoom ?? 16,
      duration: options?.animate === false ? 0 : 450,
    });
    return;
  }

  const bounds = new maplibregl.LngLatBounds(
    [coords[0].lng, coords[0].lat],
    [coords[0].lng, coords[0].lat]
  );
  for (let i = 1; i < coords.length; i++) {
    bounds.extend([coords[i].lng, coords[i].lat]);
  }

  map.fitBounds(bounds, {
    padding: options?.padding ?? 50,
    maxZoom: options?.maxZoom ?? 17,
    duration: options?.animate === false ? 0 : 500,
  });
}
