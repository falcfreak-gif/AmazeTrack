// High-resolution HTML5 Canvas renderer for Strava-style Run Map & Distance Image Posts.
// Supports real OpenStreetMap/Carto/Esri tiles, custom user photo overlays with glowing GPS route
// traces, and dark editorial posters — exported cleanly without CORS canvas tainting.

import { formatPaceSafe } from './runTelemetry';
import { isUltraHdEnabled } from './displayPerformance';

export interface RouteLatLng {
  lat: number;
  lng: number;
}

export interface RunShareData {
  id?: string;
  title?: string;
  distance: number; // km
  duration: number; // seconds
  pace?: number; // min/km
  steps?: number;
  calories?: number;
  mode?: 'solo' | 'duo' | 'group' | string;
  partnerName?: string | null;
  partnerDistance?: number | null;
  date?: number;
  route?: RouteLatLng[];
  partnerRoute?: RouteLatLng[] | null;
  athleteName?: string;
}

export type CardBackgroundMode = 'map' | 'photo' | 'poster';
export type CardMapStyle = 'satellite';
export type CardLayoutStyle = 'classic' | 'story' | 'compact';
export type CardAspectRatio = '4:5' | '9:16';

export interface RouteCardOptions {
  backgroundMode: CardBackgroundMode;
  mapStyle: CardMapStyle;
  layout: CardLayoutStyle;
  aspectRatio: CardAspectRatio;
  routeColor: string;
  customTitle: string;
  photoDataUrl?: string | null;
  showPartnerRoute?: boolean;
}

const TILE_SIZE = 256;

function formatDurationClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const clampedLat = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sinLat = Math.sin((clampedLat * Math.PI) / 180);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function getTileUrl(_style: CardMapStyle, z: number, x: number, y: number): string {
  const maxTile = Math.pow(2, z);
  const wrappedX = ((x % maxTile) + maxTile) % maxTile;
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wrappedX}`;
}

function loadCorsImage(url: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(img);
      }
    };
    img.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    };
    img.src = url;
  });
}

function normalizeValidRoute(points?: RouteLatLng[] | null): RouteLatLng[] {
  if (!Array.isArray(points)) return [];
  return points.filter(
    (p) =>
      p &&
      typeof p.lat === 'number' &&
      typeof p.lng === 'number' &&
      isFinite(p.lat) &&
      isFinite(p.lng) &&
      Math.abs(p.lat) <= 90 &&
      Math.abs(p.lng) <= 180
  );
}

/**
 * Generates a graceful schematic fallback curve if a run had fewer than 2 GPS coordinates
 * (e.g. indoor/quick test) so the Strava card still looks authentic.
 */
function buildFallbackSchematicPoints(
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  seed: number
): Array<{ x: number; y: number }> {
  const s = Math.abs(seed || 17) % 100;
  const raw = [
    { x: 0.12, y: 0.78 },
    { x: 0.24, y: 0.62 - (s % 7) * 0.015 },
    { x: 0.36, y: 0.66 },
    { x: 0.48, y: 0.42 + (s % 5) * 0.015 },
    { x: 0.62, y: 0.48 },
    { x: 0.74, y: 0.28 },
    { x: 0.88, y: 0.22 },
  ];
  return raw.map((pt) => ({
    x: boxX + pt.x * boxW,
    y: boxY + pt.y * boxH,
  }));
}

/**
 * Projects GPS coordinates into a target bounding box while preserving geographic aspect ratio.
 */
function projectRouteToBox(
  primary: RouteLatLng[],
  secondary: RouteLatLng[],
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
): {
  primaryPts: Array<{ x: number; y: number }>;
  secondaryPts: Array<{ x: number; y: number }>;
} {
  const all = [...primary, ...secondary];
  if (all.length < 2) {
    return { primaryPts: [], secondaryPts: [] };
  }

  // Project using Mercator at z=16 so aspect ratio matches real geography accurately
  const projAll = all.map((p) => latLngToWorldPixel(p.lat, p.lng, 16));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of projAll) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const spanX = Math.max(maxX - minX, 0.0001);
  const spanY = Math.max(maxY - minY, 0.0001);
  const scale = Math.min(boxW / spanX, boxH / spanY);

  const drawnW = spanX * scale;
  const drawnH = spanY * scale;
  const offsetX = boxX + (boxW - drawnW) / 2;
  const offsetY = boxY + (boxH - drawnH) / 2;

  const mapList = (list: RouteLatLng[]) =>
    list.map((p) => {
      const w = latLngToWorldPixel(p.lat, p.lng, 16);
      return {
        x: offsetX + (w.x - minX) * scale,
        y: offsetY + (w.y - minY) * scale,
      };
    });

  return {
    primaryPts: mapList(primary),
    secondaryPts: mapList(secondary),
  };
}

function drawTopographicBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  warmAccent = true
) {
  const bgGrad = ctx.createLinearGradient(0, 0, w, h);
  bgGrad.addColorStop(0, '#1C1618');
  bgGrad.addColorStop(0.52, '#161316');
  bgGrad.addColorStop(1, '#100E11');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  if (warmAccent) {
    const glow1 = ctx.createRadialGradient(w * 0.84, h * 0.14, 10, w * 0.84, h * 0.14, w * 0.65);
    glow1.addColorStop(0, 'rgba(255, 109, 41, 0.16)');
    glow1.addColorStop(0.55, 'rgba(69, 48, 39, 0.14)');
    glow1.addColorStop(1, 'rgba(22, 19, 22, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle topographic contour grid lines (clean athletic map aesthetic)
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.038)';
  ctx.lineWidth = 1.5;
  const gridStep = Math.round(w / 10);
  for (let x = gridStep; x < w; x += gridStep) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = gridStep; y < h; y += gridStep) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Soft curved elevation contours
  ctx.strokeStyle = 'rgba(255, 138, 76, 0.055)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    const baseY = h * (0.14 + i * 0.14);
    ctx.moveTo(-40, baseY);
    ctx.bezierCurveTo(
      w * 0.28,
      baseY - 75 + (i % 2) * 55,
      w * 0.65,
      baseY + 80 - (i % 3) * 40,
      w + 40,
      baseY - 25
    );
    ctx.stroke();
  }
  ctx.restore();
}

async function drawRealMapTiles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  primary: RouteLatLng[],
  secondary: RouteLatLng[],
  mapStyle: CardMapStyle,
  safePadTop: number,
  safePadBottom: number
): Promise<{
  primaryPts: Array<{ x: number; y: number }>;
  secondaryPts: Array<{ x: number; y: number }>;
  tilesLoaded: boolean;
}> {
  const all = [...primary, ...secondary];
  if (all.length === 0) {
    drawTopographicBackdrop(ctx, w, h, true);
    return { primaryPts: [], secondaryPts: [], tilesLoaded: false };
  }

  // Find bounding box in lat/lng
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of all) {
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lng < minLng) minLng = p.lng;
    if (p.lng > maxLng) maxLng = p.lng;
  }

  const centerLat = (minLat + maxLat) / 2;
  const centerLng = (minLng + maxLng) / 2;
  const usableW = w * 0.72;
  const usableH = Math.max(220, (h - safePadTop - safePadBottom) * 0.76);

  // Pick optimal zoom level (11..17) so entire route fits comfortably inside usable area
  let bestZoom = 15;
  if (all.length >= 2) {
    for (let z = 17; z >= 10; z--) {
      const p1 = latLngToWorldPixel(maxLat, minLng, z);
      const p2 = latLngToWorldPixel(minLat, maxLng, z);
      const spanW = Math.abs(p2.x - p1.x);
      const spanH = Math.abs(p2.y - p1.y);
      if (spanW <= usableW && spanH <= usableH) {
        bestZoom = z;
        break;
      }
      bestZoom = z;
    }
  }

  const centerWorld = latLngToWorldPixel(centerLat, centerLng, bestZoom);
  const routeCenterScreenY = safePadTop + (h - safePadTop - safePadBottom) * 0.5;
  const topLeftWorldX = centerWorld.x - w / 2;
  const topLeftWorldY = centerWorld.y - routeCenterScreenY;

  const startTileX = Math.floor(topLeftWorldX / TILE_SIZE);
  const endTileX = Math.floor((topLeftWorldX + w) / TILE_SIZE);
  const startTileY = Math.floor(topLeftWorldY / TILE_SIZE);
  const endTileY = Math.floor((topLeftWorldY + h) / TILE_SIZE);
  const maxTileIndex = Math.pow(2, bestZoom) - 1;

  // Draw solid fallback base first
  drawTopographicBackdrop(ctx, w, h, false);

  const tileTasks: Array<{ tx: number; ty: number; promise: Promise<HTMLImageElement | null> }> = [];
  for (let tx = startTileX; tx <= endTileX; tx++) {
    for (let ty = startTileY; ty <= endTileY; ty++) {
      if (ty < 0 || ty > maxTileIndex) continue;
      const url = getTileUrl(mapStyle, bestZoom, tx, ty);
      tileTasks.push({ tx, ty, promise: loadCorsImage(url, 4000) });
    }
  }

  const loadedImages = await Promise.all(tileTasks.map((t) => t.promise));
  let loadedCount = 0;

  loadedImages.forEach((img, idx) => {
    if (!img) return;
    loadedCount += 1;
    const { tx, ty } = tileTasks[idx];
    const drawX = Math.floor(tx * TILE_SIZE - topLeftWorldX);
    const drawY = Math.floor(ty * TILE_SIZE - topLeftWorldY);
    try {
      ctx.drawImage(img, drawX, drawY, TILE_SIZE + 1, TILE_SIZE + 1);
    } catch {
      // ignore tile draw issue
    }
  });

  // Subtle cinematic grade over satellite tiles for guaranteed typography contrast
  if (loadedCount > 0) {
    ctx.fillStyle = 'rgba(16, 13, 16, 0.28)';
    ctx.fillRect(0, 0, w, h);
  }

  const mapToCanvas = (list: RouteLatLng[]) =>
    list.map((p) => {
      const world = latLngToWorldPixel(p.lat, p.lng, bestZoom);
      return {
        x: world.x - topLeftWorldX,
        y: world.y - topLeftWorldY,
      };
    });

  return {
    primaryPts: mapToCanvas(primary),
    secondaryPts: mapToCanvas(secondary),
    tilesLoaded: loadedCount > 0,
  };
}

function drawSmoothPolyline(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  color: string,
  lineWidth: number,
  glowColor?: string,
  dashed = false
) {
  if (pts.length < 2) return;

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (dashed) {
    ctx.setLineDash([14, 10]);
  }

  // Soft outer luminous halo (Strava signature route glow)
  if (glowColor) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = lineWidth * 2.5;
    ctx.shadowColor = color;
    ctx.shadowBlur = 22;
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Dark outline for high visibility over bright photos or light maps
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.lineWidth = lineWidth + 4;
  ctx.stroke();

  // Crisp core route stroke
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
  ctx.restore();
}

function drawRouteEndpoints(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  routeColor: string,
  radius = 11
) {
  if (pts.length < 2) return;
  const start = pts[0];
  const end = pts[pts.length - 1];

  // Start Marker (Emerald ring)
  ctx.save();
  ctx.beginPath();
  ctx.arc(start.x, start.y, radius + 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(start.x, start.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#10B981';
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();

  // Finish Marker (Accent core with crisp white halo)
  ctx.beginPath();
  ctx.arc(end.x, end.y, radius + 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(end.x, end.y, radius + 1, 0, Math.PI * 2);
  ctx.fillStyle = routeColor;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#FFFFFF';
  ctx.stroke();
  ctx.restore();
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawBrandMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  align: 'left' | 'right' | 'center' = 'left'
) {
  ctx.save();
  ctx.font = '800 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#FF8A4C';
  ctx.fillText('AMAZETRACK', x, y);
  ctx.restore();
}

/**
 * Renders the complete Strava-style Run Map & Covered Distance graphic onto a provided HTMLCanvasElement.
 */
export async function renderRunShareCard(
  canvas: HTMLCanvasElement,
  run: RunShareData,
  options: RouteCardOptions
): Promise<void> {
  const width = 1080;
  const height = options.aspectRatio === '9:16' ? 1920 : 1350;
  const renderScale = isUltraHdEnabled() ? 4 / 3 : 1; // 1440x1800 / 1440x2560 Ultra-HD QHD backing buffer
  canvas.width = Math.round(width * renderScale);
  canvas.height = Math.round(height * renderScale);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const primaryRoute = normalizeValidRoute(run.route);
  const secondaryRoute =
    options.showPartnerRoute !== false ? normalizeValidRoute(run.partnerRoute) : [];

  const isDuo = (run.mode === 'duo') && Boolean(run.partnerName);
  const distKm = typeof run.distance === 'number' && isFinite(run.distance) ? Math.max(0, run.distance) : 0;
  const durationSec = typeof run.duration === 'number' && isFinite(run.duration) ? Math.max(0, run.duration) : 0;
  const computedPace =
    typeof run.pace === 'number' && run.pace > 0 && isFinite(run.pace)
      ? run.pace
      : distKm > 0.005 && durationSec > 0
      ? durationSec / 60 / distKm
      : 0;

  const distanceText = `${distKm.toFixed(2)} km`;
  const paceText = `${formatPaceSafe(computedPace, "'", `--'--"`)} /km`;
  const timeText = formatDurationClock(durationSec);
  const dateText = new Date(run.date || Date.now()).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const displayTitle =
    options.customTitle.trim() ||
    (isDuo ? `Duo Run with ${run.partnerName}` : run.title || 'Solo Run');

  // 1. RENDER BACKGROUND LAYER
  let routePoints: Array<{ x: number; y: number }> = [];
  let partnerPoints: Array<{ x: number; y: number }> = [];

  const topSafe = options.layout === 'story' ? 200 : 170;
  const bottomSafe =
    options.layout === 'classic' ? 430 : options.layout === 'story' ? 360 : 340;

  if (options.backgroundMode === 'photo' && options.photoDataUrl) {
    drawTopographicBackdrop(ctx, width, height, false);
    const photoImg = await loadCorsImage(options.photoDataUrl, 5000);
    if (photoImg) {
      // Center-crop cover draw
      const imgAspect = photoImg.naturalWidth / Math.max(1, photoImg.naturalHeight);
      const canvasAspect = width / height;
      let sx = 0;
      let sy = 0;
      let sw = photoImg.naturalWidth;
      let sh = photoImg.naturalHeight;

      if (imgAspect > canvasAspect) {
        sw = photoImg.naturalHeight * canvasAspect;
        sx = (photoImg.naturalWidth - sw) / 2;
      } else {
        sh = photoImg.naturalWidth / canvasAspect;
        sy = (photoImg.naturalHeight - sh) / 2;
      }
      ctx.drawImage(photoImg, sx, sy, sw, sh, 0, 0, width, height);
    }
  } else if (options.backgroundMode === 'map') {
    const mapResult = await drawRealMapTiles(
      ctx,
      width,
      height,
      primaryRoute,
      secondaryRoute,
      options.mapStyle,
      topSafe,
      bottomSafe
    );
    routePoints = mapResult.primaryPts;
    partnerPoints = mapResult.secondaryPts;
  } else {
    // Dark Editorial Poster
    drawTopographicBackdrop(ctx, width, height, true);
  }

  // 2. COMPUTE PROJECTED ROUTE TRACE FOR PHOTO / POSTER / FALLBACK MODES
  if (options.backgroundMode !== 'map' || routePoints.length < 2) {
    let boxX = width * 0.14;
    let boxY = height * 0.22;
    let boxW = width * 0.72;
    let boxH = height * 0.38;

    if (options.layout === 'story') {
      boxX = width * 0.16;
      boxY = height * 0.56;
      boxW = width * 0.68;
      boxH = height * 0.26;
    } else if (options.layout === 'compact') {
      boxX = 88;
      boxY = height - 470;
      boxW = 360;
      boxH = 190;
    } else if (options.backgroundMode === 'photo') {
      // Float Strava route trace cleanly in upper-middle third over the photo
      boxX = width * 0.18;
      boxY = height * 0.18;
      boxW = width * 0.64;
      boxH = height * 0.34;
    }

    if (primaryRoute.length >= 2) {
      const projected = projectRouteToBox(primaryRoute, secondaryRoute, boxX, boxY, boxW, boxH);
      routePoints = projected.primaryPts;
      partnerPoints = projected.secondaryPts;
    } else {
      routePoints = buildFallbackSchematicPoints(boxX, boxY, boxW, boxH, run.date || 11);
      partnerPoints = [];
    }
  }

  // 3. MEASURED CONTRAST SCRIMS (guarantees crisp readability over bright skies, maps, or photos)
  const topScrim = ctx.createLinearGradient(0, 0, 0, 260);
  topScrim.addColorStop(0, 'rgba(14, 11, 14, 0.76)');
  topScrim.addColorStop(0.65, 'rgba(14, 11, 14, 0.28)');
  topScrim.addColorStop(1, 'rgba(14, 11, 14, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, 260);

  if (options.layout === 'classic') {
    const botScrim = ctx.createLinearGradient(0, height - 560, 0, height);
    botScrim.addColorStop(0, 'rgba(14, 11, 14, 0)');
    botScrim.addColorStop(0.32, 'rgba(14, 11, 14, 0.68)');
    botScrim.addColorStop(1, 'rgba(14, 11, 14, 0.94)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height - 560, width, 560);
  } else if (options.layout === 'story') {
    const centerScrim = ctx.createRadialGradient(
      width / 2,
      height * 0.44,
      60,
      width / 2,
      height * 0.44,
      width * 0.88
    );
    centerScrim.addColorStop(0, 'rgba(12, 10, 13, 0.56)');
    centerScrim.addColorStop(1, 'rgba(12, 10, 13, 0.24)');
    ctx.fillStyle = centerScrim;
    ctx.fillRect(0, 0, width, height);

    const botScrim = ctx.createLinearGradient(0, height - 300, 0, height);
    botScrim.addColorStop(0, 'rgba(12, 10, 13, 0)');
    botScrim.addColorStop(1, 'rgba(12, 10, 13, 0.84)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height - 300, width, 300);
  } else {
    // Compact layout scrim
    const botScrim = ctx.createLinearGradient(0, height - 520, 0, height);
    botScrim.addColorStop(0, 'rgba(14, 11, 14, 0)');
    botScrim.addColorStop(0.45, 'rgba(14, 11, 14, 0.55)');
    botScrim.addColorStop(1, 'rgba(14, 11, 14, 0.88)');
    ctx.fillStyle = botScrim;
    ctx.fillRect(0, height - 520, width, 520);
  }

  // 4. DRAW ROUTE POLYLINE(S)
  if (options.layout !== 'compact') {
    if (partnerPoints.length >= 2) {
      drawSmoothPolyline(ctx, partnerPoints, '#38BDF8', 7, 'rgba(56, 189, 248, 0.25)', true);
    }
    drawSmoothPolyline(
      ctx,
      routePoints,
      options.routeColor,
      options.layout === 'story' ? 11 : 10,
      `${options.routeColor}40`,
      false
    );
    drawRouteEndpoints(ctx, routePoints, options.routeColor, 11);
  }

  // 5. TOP EDITORIAL HEADER (Date + Title + AmazeTrack Brand)
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;

  ctx.font = '700 30px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const truncatedTitle = displayTitle.length > 28 ? `${displayTitle.slice(0, 27)}…` : displayTitle;
  ctx.fillText(truncatedTitle, 64, 58);

  ctx.font = '600 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = 'rgba(235, 228, 224, 0.78)';
  const metaLine = run.athleteName ? `${run.athleteName}  ·  ${dateText}` : dateText;
  ctx.fillText(metaLine, 64, 102);

  drawBrandMark(ctx, width - 64, 78, 'right');
  ctx.restore();

  // 6. LAYOUT-SPECIFIC STRAVA METRICS OVERLAY
  if (options.layout === 'classic') {
    const baseY = height - 335;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 16;

    // Hero Distance label + numeral
    ctx.font = '700 24px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(255, 195, 165, 0.85)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('COVERED DISTANCE', 64, baseY);

    ctx.font = '900 124px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(distKm.toFixed(2), 64, baseY + 116);

    const numW = ctx.measureText(distKm.toFixed(2)).width;
    ctx.font = '800 46px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = options.routeColor;
    ctx.fillText('km', 64 + numW + 16, baseY + 114);

    // Subtle hairline divider
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(64, baseY + 150, width - 128, 2);

    // 3-Column Metrics Row: Avg Pace | Moving Time | Steps or Combined Duo
    const metricsY = baseY + 206;
    const colW = (width - 128) / 3;
    const statsCols = [
      { label: 'AVG PACE', value: paceText },
      { label: 'TIME', value: timeText },
      isDuo && typeof run.partnerDistance === 'number'
        ? {
            label: 'DUO TOTAL',
            value: `${(distKm + run.partnerDistance).toFixed(2)} km`,
          }
        : {
            label: 'STEPS',
            value: (run.steps || Math.round(distKm * 1320)).toLocaleString(),
          },
    ];

    statsCols.forEach((col, i) => {
      const cx = 64 + i * colW;
      ctx.font = '700 21px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = 'rgba(218, 210, 206, 0.72)';
      ctx.fillText(col.label, cx, metricsY);

      ctx.font = '800 44px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(col.value, cx, metricsY + 54);
    });
    ctx.restore();
  } else if (options.layout === 'story') {
    // Iconic Strava Transparent/Centered Story Layout
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
    ctx.shadowBlur = 22;

    const topStatsY = options.aspectRatio === '9:16' ? 420 : 310;

    ctx.font = '700 24px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.fillText('Distance', width / 2, topStatsY);

    ctx.font = '900 128px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(distanceText, width / 2, topStatsY + 114);

    // Secondary Pace & Time row centered
    const rowY = topStatsY + 215;
    ctx.font = '700 23px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.76)';
    ctx.fillText('Pace', width * 0.31, rowY);
    ctx.fillText('Time', width * 0.69, rowY);

    ctx.font = '800 56px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(paceText, width * 0.31, rowY + 62);
    ctx.fillText(timeText, width * 0.69, rowY + 62);

    // Subtle bottom attribution
    ctx.font = '700 22px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.fillText(
      isDuo ? `Duo Run with ${run.partnerName}  ·  AmazeTrack` : 'Tracked on AmazeTrack',
      width / 2,
      height - 64
    );
    ctx.restore();
  } else {
    // Compact Corner Card Layout (Unobstructed Photo / Map Hero)
    const cardX = 56;
    const cardW = 540;
    const cardH = 385;
    const cardY = height - cardH - 58;

    ctx.save();
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 34);
    ctx.fillStyle = 'rgba(22, 18, 21, 0.84)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.stroke();

    // Draw compact route inside upper portion of card
    const miniBoxX = cardX + 34;
    const miniBoxY = cardY + 28;
    const miniBoxW = cardW - 68;
    const miniBoxH = 155;
    const miniPts =
      primaryRoute.length >= 2
        ? projectRouteToBox(primaryRoute, secondaryRoute, miniBoxX, miniBoxY, miniBoxW, miniBoxH)
        : {
            primaryPts: buildFallbackSchematicPoints(
              miniBoxX,
              miniBoxY,
              miniBoxW,
              miniBoxH,
              run.date || 11
            ),
            secondaryPts: [],
          };

    if (miniPts.secondaryPts.length >= 2) {
      drawSmoothPolyline(ctx, miniPts.secondaryPts, '#38BDF8', 5, undefined, true);
    }
    drawSmoothPolyline(
      ctx,
      miniPts.primaryPts,
      options.routeColor,
      8,
      `${options.routeColor}38`,
      false
    );
    drawRouteEndpoints(ctx, miniPts.primaryPts, options.routeColor, 8);

    // Compact Distance + Pace + Time text
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = '900 76px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(distanceText, cardX + 34, cardY + 282);

    ctx.font = '700 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = 'rgba(232, 224, 220, 0.88)';
    ctx.fillText(`${paceText}   ·   ${timeText}`, cardX + 34, cardY + 340);
    ctx.restore();
  }
}

/**
 * Exports the rendered canvas to a Firestore-safe compressed JPEG Data URL (<= 560 KB).
 */
export function exportCanvasToFirestoreDataUrl(
  canvas: HTMLCanvasElement,
  maxBytes = 560_000
): string {
  // Downscale gently to 1200px wide for ultra-crisp Retina feed display well under Firestore's 1MB doc cap
  const targetW = Math.min(canvas.width, 1200);
  const scale = targetW / Math.max(1, canvas.width);
  const targetH = Math.round(canvas.height * scale);

  const out = document.createElement('canvas');
  out.width = targetW;
  out.height = targetH;
  const octx = out.getContext('2d');
  if (octx) {
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';
    octx.drawImage(canvas, 0, 0, targetW, targetH);
  }

  let quality = 0.88;
  let dataUrl = out.toDataURL('image/jpeg', quality);
  while (dataUrl.length > maxBytes && quality > 0.45) {
    quality -= 0.08;
    dataUrl = out.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

/**
 * Exports full-resolution PNG Blob for native mobile sharing or gallery download.
 */
export function exportCanvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0);
  });
}
