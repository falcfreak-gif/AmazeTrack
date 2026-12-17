import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ExtendedGpsKalmanFilter,
  GpsKalmanFilter,
  haversineMeters,
} from '../src/utils/runTelemetry';
import {
  MAP_THEMES,
  MAP_THEME_LIST,
  OSM_TILE_URLS,
  SATELLITE_TILE_URLS,
  DARK_TILE_URLS,
  TERRAIN_TILE_URLS,
  createAccuracyCircleGeoJson,
  createMapThemeStyle,
  createOsmMapStyle,
  isValidMapThemeId,
  toGeoJsonLineFeatureCollection,
} from '../src/utils/mapLibreOsm';

function offsetMeters(lat: number, lng: number, dNorthM: number, dEastM: number) {
  const latRad = (lat * Math.PI) / 180;
  return {
    lat: lat + dNorthM / 111132.954,
    lng: lng + dEastM / (111412.84 * Math.cos(latRad)),
  };
}

test('ExtendedGpsKalmanFilter converges stationary noisy fixes and tightens posterior accuracy', () => {
  const ekf = new ExtendedGpsKalmanFilter(2.2);
  const truePos = { lat: 13.0827, lng: 80.2707 };
  let t = 1_700_000_000_000;

  // Seed with an initial noisy fix (+10m NE)
  const first = offsetMeters(truePos.lat, truePos.lng, 10, 10);
  const initOut = ekf.process(first.lat, first.lng, 14, t, 0.1, null);
  assert.equal(initOut.gain, 1);

  // Feed alternating symmetric GPS jitter around true position with ZUPT (speed < 0.35 m/s)
  const offsets: Array<[number, number]> = [
    [-8, 6],
    [7, -7],
    [-5, -4],
    [5, 5],
    [-3, 3],
    [3, -3],
    [-2, 2],
    [2, -2],
    [0, 1],
    [0, -1],
  ];

  let lastResult = initOut;
  for (const [dn, de] of offsets) {
    t += 1000;
    const noisy = offsetMeters(truePos.lat, truePos.lng, dn, de);
    lastResult = ekf.process(noisy.lat, noisy.lng, 10, t, 0.12, null);
  }

  const finalErrorMeters = haversineMeters(truePos, { lat: lastResult.lat, lng: lastResult.lng });
  assert.ok(finalErrorMeters < 4.5, `Expected EKF stationary error < 4.5m, got ${finalErrorMeters.toFixed(2)}m`);
  assert.ok(lastResult.estimatedAccuracyMeters < 10, 'Expected posterior covariance to tighten below 10m');
  assert.ok(lastResult.speedMps < 0.35, `Expected ZUPT velocity damping, got ${lastResult.speedMps.toFixed(2)} m/s`);
});

test('ExtendedGpsKalmanFilter gates multipath teleport spikes via Chi-squared Mahalanobis threshold', () => {
  const ekf = new ExtendedGpsKalmanFilter(2.2);
  const base = { lat: 13.0827, lng: 80.2707 };
  let t = 1_700_000_000_000;

  // Establish steady northward jog (~3.0 m/s)
  for (let i = 0; i < 6; i++) {
    const pt = offsetMeters(base.lat, base.lng, i * 3.0, 0);
    ekf.process(pt.lat, pt.lng, 6, t, 3.0, 0);
    t += 1000;
  }

  const expected = offsetMeters(base.lat, base.lng, 6 * 3.0, 0);
  // Inject a sudden +95m lateral urban-canyon multipath spike
  const spike = offsetMeters(expected.lat, expected.lng, 0, 95);
  const gated = ekf.process(spike.lat, spike.lng, 12, t, 3.0, 0);

  assert.ok(gated.mahalanobisSq > 9.21, `Expected Mahalanobis^2 > 9.21 for multipath spike, got ${gated.mahalanobisSq}`);
  const driftFromExpected = haversineMeters(expected, { lat: gated.lat, lng: gated.lng });
  assert.ok(
    driftFromExpected < 20,
    `Expected EKF to attenuate 95m spike strongly (<20m shift), got ${driftFromExpected.toFixed(2)}m`
  );
});

test('ExtendedGpsKalmanFilter fuses nonlinear GNSS Doppler speed and heading Jacobians smoothly', () => {
  const ekf = new ExtendedGpsKalmanFilter(2.0);
  const start = { lat: 37.7749, lng: -122.4194 };
  let t = 1_700_000_000_000;

  // Runner moving East (heading 90 deg) at 3.5 m/s
  for (let i = 0; i < 5; i++) {
    const pt = offsetMeters(start.lat, start.lng, 0, i * 3.5);
    ekf.process(pt.lat, pt.lng, 6, t, 3.5, 90);
    t += 1000;
  }

  // Smooth turn toward North-East (45 deg) at 3.8 m/s
  const turned = offsetMeters(start.lat, start.lng, 2.7, 4 * 3.5 + 2.7);
  const res = ekf.process(turned.lat, turned.lng, 6, t, 3.8, 45);

  assert.ok(res.speedMps > 2.8 && res.speedMps < 4.5, `Expected realistic fused speed, got ${res.speedMps}`);
  assert.ok(res.headingDeg !== null && res.headingDeg >= 20 && res.headingDeg <= 95, `Expected EKF heading update, got ${res.headingDeg}`);
  assert.ok(new GpsKalmanFilter() instanceof ExtendedGpsKalmanFilter);
});

test('ExtendedGpsKalmanFilter resets cleanly after GPS outage (> 20s)', () => {
  const ekf = new ExtendedGpsKalmanFilter(2.0);
  ekf.process(13.0827, 80.2707, 8, 1_700_000_000_000, 2.5, 0);

  // 25 seconds later at a new block
  const resetRes = ekf.process(13.095, 80.285, 7, 1_700_000_025_000, 3.0, 90);
  assert.equal(resetRes.gain, 1);
  assert.equal(resetRes.mahalanobisSq, 0);
  assert.ok(Math.abs(resetRes.lat - 13.095) < 1e-6);
});

test('MapLibre GL JS + OpenStreetMap helpers build valid OSM style and GeoJSON layers', () => {
  const lightStyle = createOsmMapStyle({ dark: false });
  const darkStyle = createOsmMapStyle({ dark: true });

  assert.equal(lightStyle.version, 8);
  assert.ok(OSM_TILE_URLS[0].includes('tile.openstreetmap.org'));
  assert.deepEqual((lightStyle.sources.osm as any).tiles, OSM_TILE_URLS);
  assert.ok((darkStyle.sources.osm as any).attribution.includes('OpenStreetMap'));

  const lineFc = toGeoJsonLineFeatureCollection([
    { lat: 13.08, lng: 80.27 },
    { lat: 13.081, lng: 80.271 },
  ]);
  assert.equal(lineFc.features.length, 1);
  // MapLibre GeoJSON strictly uses [lng, lat] order
  assert.deepEqual(lineFc.features[0].geometry.coordinates[0], [80.27, 13.08]);

  const circleFc = createAccuracyCircleGeoJson({ lat: 13.08, lng: 80.27 }, 15);
  assert.equal(circleFc.features.length, 1);
  assert.equal(circleFc.features[0].geometry.coordinates[0].length, 49);
});

test('All map views migrated to MapLibre GL JS + OpenStreetMap with zero Leaflet references in src/', () => {
  const srcRoot = path.resolve(process.cwd(), 'src');

  function collectFiles(dir: string): string[] {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    const files: string[] = [];
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        files.push(...collectFiles(full));
      } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
        files.push(full);
      }
    }
    return files;
  }

  const srcFiles = collectFiles(srcRoot);
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(
      !content.includes('react-leaflet') && !content.includes("from 'leaflet'"),
      `Unexpected Leaflet import remaining in ${path.relative(process.cwd(), file)}`
    );
  }

  const runTracking = fs.readFileSync(path.join(srcRoot, 'pages/run/RunTracking.tsx'), 'utf8');
  const duoLayers = fs.readFileSync(path.join(srcRoot, 'components/run/DuoMapLayers.tsx'), 'utf8');
  const detailModal = fs.readFileSync(path.join(srcRoot, 'components/run/RunDetailModal.tsx'), 'utf8');
  const eventMap = fs.readFileSync(path.join(srcRoot, 'components/community/EventLocationMap.tsx'), 'utf8');

  assert.ok(runTracking.includes("from 'maplibre-gl'"));
  assert.ok(runTracking.includes('ExtendedGpsKalmanFilter'));
  assert.ok(runTracking.includes('createMapThemeStyle'));
  assert.ok(duoLayers.includes("from 'maplibre-gl'"));
  assert.ok(detailModal.includes("from 'maplibre-gl'"));
  assert.ok(detailModal.includes('createMapThemeStyle'));
  assert.ok(eventMap.includes("from 'maplibre-gl'"));
  assert.ok(eventMap.includes('createMapThemeStyle'));
});

test('MapLibre exposes Satellite imagery plus 3 additional selectable map themes', () => {
  assert.equal(MAP_THEME_LIST.length, 4);
  const ids = MAP_THEME_LIST.map((t) => t.id);
  assert.deepEqual(ids, ['satellite', 'osm', 'dark', 'terrain']);

  assert.ok(SATELLITE_TILE_URLS[0].startsWith('https://'));
  assert.ok(OSM_TILE_URLS[0].startsWith('https://'));
  assert.ok(DARK_TILE_URLS[0].startsWith('https://'));
  assert.ok(TERRAIN_TILE_URLS[0].startsWith('https://'));

  for (const theme of MAP_THEME_LIST) {
    assert.equal(isValidMapThemeId(theme.id), true);
    const style = createMapThemeStyle(theme.id);
    assert.equal(style.version, 8);
    const sourceEntries = Object.values(style.sources);
    assert.equal(sourceEntries.length, 1);
    assert.equal((sourceEntries[0] as any).type, 'raster');
    assert.deepEqual((sourceEntries[0] as any).tiles, MAP_THEMES[theme.id].tiles);
    assert.ok((sourceEntries[0] as any).attribution.length > 0);
  }
  assert.equal(isValidMapThemeId('invalid-theme'), false);
});
