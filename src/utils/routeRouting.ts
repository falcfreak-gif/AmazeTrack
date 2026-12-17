export interface RoutePoint {
  lat: number;
  lng: number;
}

export interface PinnedDestination {
  lat: number;
  lng: number;
  name: string;
  pinnedByUid?: string;
  pinnedByName?: string;
  pinnedAt: number;
  isAutoLoop?: boolean;
  targetKm?: number;
}

export interface RouteStep {
  instruction: string;
  name: string;
  distanceMeters: number;
}

export interface ShortestRouteResult {
  coordinates: RoutePoint[];
  distanceMeters: number;
  durationSeconds: number;
  steps: RouteStep[];
  isFallbackDirect: boolean;
  isLoop?: boolean;
}

export interface RouteDirectionChevron {
  lat: number;
  lng: number;
  bearing: number;
}

export interface NearbyPlaceResult {
  place_id: number;
  display_name: string;
  title: string;
  subtitle: string;
  lat: number;
  lng: number;
  distanceMeters: number | null;
}

/**
 * Great-circle Haversine distance in meters between two coordinates.
 */
export function haversineDistanceMeters(a: RoutePoint, b: RoutePoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Forward compass bearing (0-360°, 0 = North, 90 = East) from point a to point b.
 */
export function computeRouteBearing(a: RoutePoint, b: RoutePoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Projects a coordinate offset by distance (meters) along a compass bearing (degrees).
 */
export function offsetCoordinate(origin: RoutePoint, distanceMeters: number, bearingDeg: number): RoutePoint {
  const R = 6371000;
  const angularDist = distanceMeters / R;
  const bearingRad = (bearingDeg * Math.PI) / 180;
  const lat1 = (origin.lat * Math.PI) / 180;
  const lng1 = (origin.lng * Math.PI) / 180;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angularDist) +
      Math.cos(lat1) * Math.sin(angularDist) * Math.cos(bearingRad)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(bearingRad) * Math.sin(angularDist) * Math.cos(lat1),
      Math.cos(angularDist) - Math.sin(lat1) * Math.sin(lat2)
    );

  return {
    lat: (lat2 * 180) / Math.PI,
    lng: (lng2 * 180) / Math.PI,
  };
}

/**
 * Light corner-preserving Chaikin smoothing for GPS trails with micro-jitter pruning
 * to eliminate stacked knots while keeping real turns and start/end points anchored.
 */
export function smoothRouteCoordinates(points: RoutePoint[], iterations = 1): RoutePoint[] {
  if (!Array.isArray(points) || points.length < 3) return points;

  // 1. Prune sub-meter duplicate/jitter vertices while strictly preserving first and last point
  const cleaned: RoutePoint[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const prev = cleaned[cleaned.length - 1];
    if (haversineDistanceMeters(prev, points[i]) >= 1.1) {
      cleaned.push(points[i]);
    }
  }
  cleaned.push(points[points.length - 1]);
  if (cleaned.length < 3) return cleaned;

  let current = cleaned;
  for (let iter = 0; iter < iterations; iter++) {
    const next: RoutePoint[] = [current[0]];
    for (let i = 0; i < current.length - 1; i++) {
      const p0 = current[i];
      const p1 = current[i + 1];
      if (i > 0) {
        next.push({
          lat: p0.lat * 0.75 + p1.lat * 0.25,
          lng: p0.lng * 0.75 + p1.lng * 0.25,
        });
      }
      if (i < current.length - 2) {
        next.push({
          lat: p0.lat * 0.25 + p1.lat * 0.75,
          lng: p0.lng * 0.25 + p1.lng * 0.75,
        });
      }
    }
    next.push(current[current.length - 1]);
    current = next;
  }
  return current;
}

/**
 * Samples evenly-spaced directional chevron waypoints + exact segment bearings along a route
 * for crisp Strava-style neon direction indicators.
 */
export function computeRouteDirectionChevrons(
  points: RoutePoint[],
  desiredSpacingMeters = 55,
  maxChevrons = 36
): RouteDirectionChevron[] {
  if (!Array.isArray(points) || points.length < 2) return [];

  let totalMeters = 0;
  const segLengths: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const d = haversineDistanceMeters(points[i], points[i + 1]);
    segLengths.push(d);
    totalMeters += d;
  }

  if (totalMeters < 18) return [];

  const adaptiveSpacing = Math.max(
    desiredSpacingMeters,
    totalMeters / Math.max(4, maxChevrons)
  );
  const chevrons: RouteDirectionChevron[] = [];
  let nextTargetDist = Math.min(adaptiveSpacing * 0.55, totalMeters * 0.25);
  let traversed = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const segLen = segLengths[i];
    if (segLen < 0.5) continue;

    const p0 = points[i];
    const p1 = points[i + 1];
    const bearing = computeRouteBearing(p0, p1);

    while (nextTargetDist <= traversed + segLen && chevrons.length < maxChevrons) {
      // Skip placing an arrow right on top of the final destination pin
      if (totalMeters - nextTargetDist < Math.min(20, adaptiveSpacing * 0.35)) {
        break;
      }
      const frac = Math.max(0, Math.min(1, (nextTargetDist - traversed) / segLen));
      chevrons.push({
        lat: p0.lat + (p1.lat - p0.lat) * frac,
        lng: p0.lng + (p1.lng - p0.lng) * frac,
        bearing,
      });
      nextTargetDist += adaptiveSpacing;
    }

    traversed += segLen;
  }

  return chevrons;
}

/**
 * Projects a runner's live position onto the nearest segment of a planned route
 * for sub-meter snapping and accurate remaining-distance calculation.
 */
export function sliceRemainingRoute(
  routePoints: RoutePoint[],
  runnerPos: RoutePoint
): {
  remaining: RoutePoint[];
  completed: RoutePoint[];
  offRouteMeters: number;
  remainingMeters: number;
} {
  if (!Array.isArray(routePoints) || routePoints.length < 2) {
    return {
      remaining: routePoints || [],
      completed: [],
      offRouteMeters: 0,
      remainingMeters: 0,
    };
  }

  const cosLat = Math.cos((runnerPos.lat * Math.PI) / 180) || 1;
  let bestSegIdx = 0;
  let bestDist = Infinity;
  let bestSnap: RoutePoint = routePoints[0];

  for (let i = 0; i < routePoints.length - 1; i++) {
    const a = routePoints[i];
    const b = routePoints[i + 1];
    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const px = runnerPos.lng * cosLat;
    const py = runnerPos.lat;

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-14 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;

    const proj: RoutePoint = {
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
    };
    const d = haversineDistanceMeters(runnerPos, proj);
    if (d < bestDist) {
      bestDist = d;
      bestSegIdx = i;
      bestSnap = proj;
    }
  }

  const anchorPoint = bestDist <= 28 ? bestSnap : runnerPos;
  const completed = [...routePoints.slice(0, bestSegIdx + 1), anchorPoint];
  const remaining = [anchorPoint, ...routePoints.slice(bestSegIdx + 1)];

  let remainingMeters = 0;
  for (let i = 0; i < remaining.length - 1; i++) {
    remainingMeters += haversineDistanceMeters(remaining[i], remaining[i + 1]);
  }

  return {
    remaining,
    completed,
    offRouteMeters: bestDist,
    remainingMeters,
  };
}

export function formatRouteDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '--';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  if (meters < 10000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatEstimatedRunTime(meters: number, paceMinPerKm = 6.0): string {
  if (!Number.isFinite(meters) || meters <= 0) return '< 1 min';
  const safePace = paceMinPerKm > 2.5 && paceMinPerKm < 15 ? paceMinPerKm : 6.0;
  const totalMinutes = Math.max(1, Math.round((meters / 1000) * safePace));
  if (totalMinutes < 60) return `~${totalMinutes} min`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `~${hrs}h ${mins}m` : `~${hrs}h`;
}

/**
 * Search OpenStreetMap Nominatim with nearby viewbox bias around the runner's current location.
 */
export async function searchNearbyPlaces(
  query: string,
  origin: RoutePoint | null,
  signal?: AbortSignal
): Promise<NearbyPlaceResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const params = new URLSearchParams({
    q: trimmed,
    format: 'json',
    addressdetails: '1',
    limit: '8',
  });

  if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
    // ~20km nearby search box bias (non-bounded so global fallback still works if nothing is nearby)
    const delta = 0.18;
    const left = (origin.lng - delta).toFixed(5);
    const right = (origin.lng + delta).toFixed(5);
    const top = (origin.lat + delta).toFixed(5);
    const bottom = (origin.lat - delta).toFixed(5);
    params.set('viewbox', `${left},${top},${right},${bottom}`);
  }

  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });

  if (!res.ok) {
    throw new Error(`Location search failed (${res.status})`);
  }

  const data = await res.json();
  if (!Array.isArray(data)) return [];

  const parsed: NearbyPlaceResult[] = data
    .map((item: any) => {
      const lat = parseFloat(item.lat);
      const lng = parseFloat(item.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
      const parts = String(item.display_name || '')
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const title = parts.slice(0, 2).join(', ') || 'Pinned Location';
      const subtitle = parts.slice(2, 5).join(', ');
      const distanceMeters = origin ? haversineDistanceMeters(origin, { lat, lng }) : null;
      return {
        place_id: Number(item.place_id) || Math.floor(Math.random() * 1e9),
        display_name: String(item.display_name || title),
        title,
        subtitle,
        lat,
        lng,
        distanceMeters,
      };
    })
    .filter(Boolean) as NearbyPlaceResult[];

  // Sort nearest locations first when origin is known
  if (origin) {
    parsed.sort((a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity));
  }

  return parsed;
}

/**
 * Reverse geocode coordinates into a short human-readable place name.
 */
export async function reverseGeocodePlaceName(point: RoutePoint): Promise<string> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?lat=${point.lat}&lon=${point.lng}&format=json&zoom=17`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return `Pinned (${point.lat.toFixed(4)}, ${point.lng.toFixed(4)})`;
    const data = await res.json();
    const addr = data?.address || {};
    const primary =
      data?.name ||
      addr.park ||
      addr.leisure ||
      addr.amenity ||
      addr.road ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.village ||
      addr.town;
    const secondary = addr.suburb || addr.city || addr.town || addr.state;
    if (primary && secondary && primary !== secondary) {
      return `${primary}, ${secondary}`;
    }
    if (primary) return primary;
    if (typeof data?.display_name === 'string' && data.display_name.trim()) {
      return data.display_name.split(',').slice(0, 2).join(',').trim();
    }
  } catch {
    // Fallback to formatted coords
  }
  return `Pinned (${point.lat.toFixed(4)}, ${point.lng.toFixed(4)})`;
}

function buildStepInstruction(step: any): string {
  const maneuver = step?.maneuver || {};
  const type: string = maneuver.type || '';
  const modifier: string = maneuver.modifier || '';
  const name: string = step?.name ? ` onto ${step.name}` : '';

  if (type === 'depart') return `Head ${modifier || 'forward'}${name}`;
  if (type === 'arrive') return 'Arrive at destination';
  if (type === 'roundabout' || type === 'rotary') {
    const exit = maneuver.exit ? ` (exit ${maneuver.exit})` : '';
    return `Take roundabout${exit}${name}`;
  }
  if (modifier) {
    const dir = modifier.replace(/_/g, ' ');
    return `Turn ${dir}${name}`;
  }
  return `Continue${name}`;
}

/**
 * Finds the shortest pedestrian / running path between origin and destination
 * using OSM foot routing (selecting minimum distance across alternatives),
 * with seamless direct-line fallback if routing servers are unreachable.
 */
export async function fetchShortestWalkingRoute(
  origin: RoutePoint,
  destination: RoutePoint,
  signal?: AbortSignal
): Promise<ShortestRouteResult> {
  const directDistance = haversineDistanceMeters(origin, destination);

  // Very close destinations (< 18m): return direct short segment immediately
  if (directDistance < 18) {
    return {
      coordinates: [origin, destination],
      distanceMeters: directDistance,
      durationSeconds: Math.max(5, Math.round(directDistance / 2.2)),
      steps: [{ instruction: 'Arrive at destination', name: '', distanceMeters: directDistance }],
      isFallbackDirect: true,
    };
  }

  const coordsParam = `${origin.lng},${origin.lat};${destination.lng},${destination.lat}`;
  const queryParams = 'overview=full&geometries=geojson&steps=true&alternatives=true';

  const endpoints = [
    `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordsParam}?${queryParams}`,
    `https://router.project-osrm.org/route/v1/foot/${coordsParam}?${queryParams}`,
  ];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7500);

      const onExternalAbort = () => controller.abort();
      if (signal) {
        if (signal.aborted) {
          clearTimeout(timeoutId);
          throw new DOMException('Aborted', 'AbortError');
        }
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }

      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onExternalAbort);

      if (!res.ok) continue;

      const data = await res.json();
      if (data?.code !== 'Ok' || !Array.isArray(data?.routes) || data.routes.length === 0) {
        continue;
      }

      // Strictly pick the alternative with the SHORTEST distance
      const shortest = data.routes.reduce((best: any, candidate: any) => {
        const bestDist = typeof best?.distance === 'number' ? best.distance : Infinity;
        const candDist = typeof candidate?.distance === 'number' ? candidate.distance : Infinity;
        return candDist < bestDist ? candidate : best;
      }, data.routes[0]);

      const rawCoords: [number, number][] = shortest?.geometry?.coordinates || [];
      if (rawCoords.length < 2) continue;

      const routePoints: RoutePoint[] = rawCoords.map(([lng, lat]) => ({ lat, lng }));

      // Visually connect exact origin and exact destination pin if snapped slightly off-road
      if (haversineDistanceMeters(origin, routePoints[0]) > 6) {
        routePoints.unshift(origin);
      }
      if (haversineDistanceMeters(destination, routePoints[routePoints.length - 1]) > 6) {
        routePoints.push(destination);
      }

      const steps: RouteStep[] = [];
      const legs = Array.isArray(shortest.legs) ? shortest.legs : [];
      for (const leg of legs) {
        if (Array.isArray(leg.steps)) {
          for (const s of leg.steps) {
            steps.push({
              instruction: buildStepInstruction(s),
              name: typeof s.name === 'string' ? s.name : '',
              distanceMeters: typeof s.distance === 'number' ? s.distance : 0,
            });
          }
        }
      }

      const distanceMeters =
        typeof shortest.distance === 'number' && shortest.distance > 0
          ? shortest.distance
          : directDistance;
      const durationSeconds =
        typeof shortest.duration === 'number' && shortest.duration > 0
          ? shortest.duration
          : Math.round(distanceMeters / 2.5);

      return {
        coordinates: routePoints,
        distanceMeters,
        durationSeconds,
        steps,
        isFallbackDirect: false,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal?.aborted) {
        throw err;
      }
      // Try next routing provider
    }
  }

  // Graceful direct geodesic fallback when offline or routing servers are unreachable
  return {
    coordinates: [origin, destination],
    distanceMeters: directDistance,
    durationSeconds: Math.max(10, Math.round(directDistance / 2.5)),
    steps: [
      {
        instruction: 'Head directly toward pinned destination',
        name: '',
        distanceMeters: directDistance,
      },
    ],
    isFallbackDirect: true,
  };
}

/**
 * Generates a Strava-style road/trail-snapped circular running loop starting and ending
 * at the runner's current GPS position for a requested target distance (e.g. 2 km, 5 km, 10 km).
 */
export async function fetchAutoRunningLoop(
  origin: RoutePoint,
  targetKm: number,
  initialBearingDeg = 35,
  signal?: AbortSignal
): Promise<ShortestRouteResult> {
  const safeKm = Math.max(1, Math.min(25, targetKm));
  // Real road networks have ~1.35x detour factor over straight triangle legs
  const legRadiusMeters = (safeKm * 1000) / (3.35 * 1.32);

  const wp1 = offsetCoordinate(origin, legRadiusMeters, initialBearingDeg);
  const wp2 = offsetCoordinate(origin, legRadiusMeters * 1.08, (initialBearingDeg + 118) % 360);
  const wp3 = offsetCoordinate(origin, legRadiusMeters * 0.92, (initialBearingDeg + 236) % 360);

  const waypoints = [origin, wp1, wp2, wp3, origin];
  const coordsParam = waypoints.map((p) => `${p.lng},${p.lat}`).join(';');
  const queryParams = 'overview=full&geometries=geojson&steps=true';

  const endpoints = [
    `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${coordsParam}?${queryParams}`,
    `https://router.project-osrm.org/route/v1/foot/${coordsParam}?${queryParams}`,
  ];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8500);
      const onExternalAbort = () => controller.abort();

      if (signal) {
        if (signal.aborted) {
          clearTimeout(timeoutId);
          throw new DOMException('Aborted', 'AbortError');
        }
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }

      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onExternalAbort);

      if (!res.ok) continue;

      const data = await res.json();
      const route = data?.routes?.[0];
      const rawCoords: [number, number][] = route?.geometry?.coordinates || [];
      if (data?.code !== 'Ok' || rawCoords.length < 3) continue;

      const coordinates: RoutePoint[] = rawCoords.map(([lng, lat]) => ({ lat, lng }));
      if (haversineDistanceMeters(origin, coordinates[0]) > 6) {
        coordinates.unshift(origin);
      }
      if (haversineDistanceMeters(origin, coordinates[coordinates.length - 1]) > 6) {
        coordinates.push(origin);
      }

      const steps: RouteStep[] = [];
      const legs = Array.isArray(route.legs) ? route.legs : [];
      for (const leg of legs) {
        if (Array.isArray(leg.steps)) {
          for (const s of leg.steps) {
            steps.push({
              instruction: buildStepInstruction(s),
              name: typeof s.name === 'string' ? s.name : '',
              distanceMeters: typeof s.distance === 'number' ? s.distance : 0,
            });
          }
        }
      }

      const distanceMeters =
        typeof route.distance === 'number' && route.distance > 0
          ? route.distance
          : safeKm * 1000;
      const durationSeconds =
        typeof route.duration === 'number' && route.duration > 0
          ? route.duration
          : Math.round(distanceMeters / 2.5);

      return {
        coordinates,
        distanceMeters,
        durationSeconds,
        steps,
        isFallbackDirect: false,
        isLoop: true,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError' && signal?.aborted) {
        throw err;
      }
    }
  }

  // Smooth geometric loop fallback if routing servers are offline
  const fallbackLoop = smoothRouteCoordinates(waypoints, 2);
  let fallbackMeters = 0;
  for (let i = 0; i < fallbackLoop.length - 1; i++) {
    fallbackMeters += haversineDistanceMeters(fallbackLoop[i], fallbackLoop[i + 1]);
  }
  return {
    coordinates: fallbackLoop,
    distanceMeters: fallbackMeters,
    durationSeconds: Math.round(fallbackMeters / 2.5),
    steps: [
      {
        instruction: `Follow auto-mapped ${safeKm} km loop`,
        name: '',
        distanceMeters: fallbackMeters,
      },
    ],
    isFallbackDirect: true,
    isLoop: true,
  };
}
