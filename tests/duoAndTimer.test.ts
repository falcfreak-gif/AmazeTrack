import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { MAP_ACTIVITY_OPTIONS } from '../src/types/mapActivity.ts';
import {
  isActivityTimerOnly,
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
  shouldRecoverSharedSession,
  shouldAutoRecoverDuoSession,
  isStaleDuoSessionHeader,
  buildDuoLobbyConnectUpdate,
  resolveDuoStartTransaction,
  computeDuoMapBounds,
  resolvePartnerFocusTarget,
  DUO_WAITING_LOBBY_TTL_MS,
  DUO_COUNTDOWN_TTL_MS,
  DUO_ACTIVE_SESSION_IDLE_TTL_MS,
  DUO_ACTIVE_SESSION_MAX_AGE_MS,
  type DuoRoutePoint,
} from '../src/utils/duoSessionSync.ts';

import {
  saveActiveRunSession,
  getActiveRunSession,
  clearActiveRunSession,
  type ActiveRunSession,
  type KeyValueStorage,
} from '../src/utils/activeRunStorage.ts';

function createMemoryStorage(): KeyValueStorage {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

test('1. Duo identity-stable colors & canonical session IDs match across both devices', () => {
  const uidA = 'runner_alpha_99';
  const uidB = 'runner_zeta_12';

  assert.equal(getCanonicalDuoSessionId(uidA, uidB), getCanonicalDuoSessionId(uidB, uidA));
  assert.deepEqual(getSortedParticipants(uidA, uidB), getSortedParticipants(uidB, uidA));

  const participants = getSortedParticipants(uidA, uidB);
  const colorAOnDeviceA = getDuoParticipantColor(uidA, participants);
  const colorBOnDeviceA = getDuoParticipantColor(uidB, participants);
  const colorAOnDeviceB = getDuoParticipantColor(uidA, participants);
  const colorBOnDeviceB = getDuoParticipantColor(uidB, participants);

  assert.equal(colorAOnDeviceA.primary, colorAOnDeviceB.primary);
  assert.equal(colorBOnDeviceA.primary, colorBOnDeviceB.primary);
  assert.notEqual(colorAOnDeviceA.primary, colorBOnDeviceA.primary, 'Runners must have distinct colors');
});

test('2. Monotonic telemetry ordering rejects out-of-order and stale updates, and filters invalid GPS points', () => {
  const current = {
    seq: 10,
    locationUpdatedAt: 100000,
    serverUpdatedAtMs: 100500,
    clientUpdatedAt: 100000,
  };

  // Delayed packet with lower seq must be rejected (prevents runner moving backward on map)
  assert.equal(
    shouldAcceptTelemetryUpdate(current, {
      seq: 9,
      locationUpdatedAt: 101000,
      serverUpdatedAtMs: 101000,
      clientUpdatedAt: 101000,
    }),
    false
  );

  // Equal seq with older server timestamp must be rejected
  assert.equal(
    shouldAcceptTelemetryUpdate(current, {
      seq: 10,
      locationUpdatedAt: 100000,
      serverUpdatedAtMs: 100400,
      clientUpdatedAt: 100000,
    }),
    false
  );

  // Strictly higher seq must be accepted
  assert.equal(
    shouldAcceptTelemetryUpdate(current, {
      seq: 11,
      locationUpdatedAt: 102000,
      serverUpdatedAtMs: 102000,
      clientUpdatedAt: 102000,
    }),
    true
  );

  // Coordinate validation
  assert.equal(isValidCoordinate(37.7749, -122.4194), true);
  assert.equal(isValidCoordinate(0, 0), false);
  assert.equal(isValidCoordinate(95, 10), false);
  assert.equal(isValidCoordinate(NaN, -122), false);

  // Route point filtering: reject invalid, deduplicate micro-jitter (< 0.8m), reject out-of-order seq/time
  const p0: DuoRoutePoint = { lat: 37.7749, lng: -122.4194, t: 1000, seq: 1 };
  const pJitter: DuoRoutePoint = { lat: 37.774901, lng: -122.419401, t: 2000, seq: 2 };
  const pMove: DuoRoutePoint = { lat: 37.77505, lng: -122.4194, t: 5000, seq: 3 };
  const pOutOfOrder: DuoRoutePoint = { lat: 37.7752, lng: -122.4194, t: 4000, seq: 2 };

  const accepted0 = validateAndFilterRoutePoint(p0, null);
  assert.ok(accepted0);
  assert.equal(validateAndFilterRoutePoint(pJitter, accepted0), null);
  const acceptedMove = validateAndFilterRoutePoint(pMove, accepted0);
  assert.ok(acceptedMove);
  assert.equal(validateAndFilterRoutePoint(pOutOfOrder, acceptedMove), null);
});

test('3. Connection hysteresis, stale location marking, and incremental route recovery on reconnect', () => {
  const now = 1_700_000_000_000;

  // Brief 4-second delay must NOT falsely flash offline or stale
  const fresh = classifyPartnerConnection({
    lastHeartbeatMs: now - 4_000,
    lastLocationMs: now - 4_000,
    isAppOpen: true,
    nowMs: now,
  });
  assert.equal(fresh.status, 'connected');
  assert.equal(fresh.isLocationStale, false);

  // 15-second delay transitions to reconnecting + marks location stale
  const reconnecting = classifyPartnerConnection({
    lastHeartbeatMs: now - 15_000,
    lastLocationMs: now - 15_000,
    isAppOpen: true,
    nowMs: now,
  });
  assert.equal(reconnecting.status, 'reconnecting');
  assert.equal(reconnecting.isLocationStale, true);

  // 35-second delay transitions to offline + stale
  const offline = classifyPartnerConnection({
    lastHeartbeatMs: now - 35_000,
    lastLocationMs: now - 35_000,
    isAppOpen: true,
    nowMs: now,
  });
  assert.equal(offline.status, 'offline');
  assert.equal(offline.isLocationStale, true);

  // Backgrounded partner (isAppOpen: false) during grace window shows reconnecting, not live
  const backgrounded = classifyPartnerConnection({
    lastHeartbeatMs: now - 12_000,
    lastLocationMs: now - 12_000,
    isAppOpen: false,
    nowMs: now,
  });
  assert.equal(backgrounded.status, 'reconnecting');
  assert.equal(backgrounded.isLocationStale, true);

  assert.equal(formatLastUpdateAgo(now - 2_000, now), 'Just now');
  assert.equal(formatLastUpdateAgo(now - 18_000, now), '18s ago');
  assert.equal(formatLastUpdateAgo(now - 125_000, now), '2m 5s ago');

  // Incremental route chunks preserve full route across reconnect without losing points
  const fullRoute: DuoRoutePoint[] = Array.from({ length: 85 }, (_, i) => ({
    lat: 37.77 + i * 0.0001,
    lng: -122.41 - i * 0.0001,
    t: 1000 + i * 2000,
    seq: i + 1,
  }));

  const firstFlush = buildIncrementalRouteChunks(fullRoute.slice(0, 62), 0, 40);
  assert.equal(firstFlush.chunksToWrite.length, 2);
  assert.equal(firstFlush.nextFlushedCount, 62);

  const secondFlush = buildIncrementalRouteChunks(fullRoute, firstFlush.nextFlushedCount, 40);
  assert.equal(secondFlush.chunksToWrite.length, 2); // chunk 1 updated (40->80) + chunk 2 created (80->85)
  assert.equal(secondFlush.nextFlushedCount, 85);

  const chunkMap = new Map(firstFlush.chunksToWrite.map((c) => [c.chunkIndex, c]));
  for (const c of secondFlush.chunksToWrite) chunkMap.set(c.chunkIndex, c);

  const recovered = mergeIncrementalRouteChunks(chunkMap, fullRoute.slice(-5));
  assert.equal(recovered.length, 85);
  assert.equal(recovered[0].lat, fullRoute[0].lat);
  assert.equal(recovered[84].lat, fullRoute[84].lat);
});

test('4. Duo map controls: Fit Both bounds and Partner focus status messaging (live vs stale vs unavailable)', () => {
  const bounds = computeDuoMapBounds({
    myLocation: { lat: 37.7749, lng: -122.4194 },
    myRoute: [
      { lat: 37.774, lng: -122.42 },
      { lat: 37.7749, lng: -122.4194 },
    ],
    partnerLocation: { lat: 37.781, lng: -122.411 },
    partnerRoute: [
      { lat: 37.779, lng: -122.413 },
      { lat: 37.781, lng: -122.411 },
    ],
  });

  assert.ok(bounds);
  assert.equal(bounds.maxZoom, 17);
  assert.equal(bounds.pointCount, 6);
  assert.deepEqual(bounds.southWest, [37.774, -122.42]);
  assert.deepEqual(bounds.northEast, [37.781, -122.411]);

  const now = 1_700_000_000_000;

  // Partner location unavailable
  const unavailable = resolvePartnerFocusTarget({
    partnerName: 'Maya',
    partnerLocation: null,
    partnerRoute: [],
    connectionStatus: 'offline',
    isLocationStale: true,
    lastLocationMs: null,
    nowMs: now,
  });
  assert.equal(unavailable.status, 'unavailable');
  assert.equal(unavailable.target, null);
  assert.match(unavailable.notice, /not available/i);

  // Partner location stale (last known) -> centers on last known AND clearly states it is stale
  const stale = resolvePartnerFocusTarget({
    partnerName: 'Maya',
    partnerLocation: { lat: 37.781, lng: -122.411 },
    partnerRoute: [],
    connectionStatus: 'reconnecting',
    isLocationStale: true,
    lastLocationMs: now - 24_000,
    nowMs: now,
  });
  assert.equal(stale.status, 'stale');
  assert.deepEqual(stale.target, { lat: 37.781, lng: -122.411 });
  assert.match(stale.notice, /last known/i);
  assert.match(stale.notice, /24s ago/i);

  // Partner live -> centers cleanly with live status
  const live = resolvePartnerFocusTarget({
    partnerName: 'Maya',
    partnerLocation: { lat: 37.781, lng: -122.411 },
    partnerRoute: [],
    connectionStatus: 'connected',
    isLocationStale: false,
    lastLocationMs: now - 2_000,
    nowMs: now,
  });
  assert.equal(live.status, 'live');
  assert.deepEqual(live.target, { lat: 37.781, lng: -122.411 });
  assert.match(live.notice, /live location/i);
});

test('5. Shared Duo countdown synchronization & reconnect recovery without duplicate start', () => {
  const sharedStartEpoch = 1_700_000_010_000;

  // Device A receives at +200ms, Device B receives delayed at +1200ms
  const devA = computeSynchronizedCountdown({
    countdownStartAt: sharedStartEpoch,
    durationSec: 3,
    nowMs: sharedStartEpoch + 200,
  });
  const devB = computeSynchronizedCountdown({
    countdownStartAt: sharedStartEpoch,
    durationSec: 3,
    nowMs: sharedStartEpoch + 1200,
  });
  const bothAtFinish = computeSynchronizedCountdown({
    countdownStartAt: sharedStartEpoch,
    durationSec: 3,
    nowMs: sharedStartEpoch + 3050,
  });

  assert.equal(devA.remainingSec, 3);
  assert.equal(devB.remainingSec, 2);
  assert.equal(bothAtFinish.isComplete, true);
  assert.equal(bothAtFinish.remainingSec, 0);

  const guard = new DuoSessionLifecycleGuard();

  // Reconnect recovery into an active shared session
  assert.equal(
    shouldRecoverSharedSession({
      localStatus: 'ready',
      remoteState: 'active',
      runInstanceId: 'duo_inst_1',
      guard,
    }),
    'recover_active'
  );

  // Reconnect recovery into countdown
  assert.equal(
    shouldRecoverSharedSession({
      localStatus: 'ready',
      remoteState: 'countdown',
      runInstanceId: 'duo_inst_2',
      guard,
    }),
    'recover_countdown'
  );

  // Already tracking -> no duplicate recovery
  assert.equal(
    shouldRecoverSharedSession({
      localStatus: 'tracking',
      remoteState: 'active',
      runInstanceId: 'duo_inst_1',
      guard,
    }),
    'none'
  );

  // Already finished instance -> never re-enter active session on stale snapshot
  guard.claimFinish('duo_inst_1');
  assert.equal(
    shouldRecoverSharedSession({
      localStatus: 'ready',
      remoteState: 'active',
      runInstanceId: 'duo_inst_1',
      guard,
    }),
    'none'
  );
});

test('6. Lifecycle idempotency guard prevents duplicate countdowns, starts, finishes, cancellations, and saves', () => {
  const guard = new DuoSessionLifecycleGuard();
  const id = 'duo_inst_42';

  assert.equal(guard.claimCountdown(id), true);
  assert.equal(guard.claimCountdown(id), false, 'Duplicate countdown must be blocked');

  assert.equal(guard.claimActiveStart(id), true);
  assert.equal(guard.claimActiveStart(id), false, 'Duplicate active start must be blocked');

  assert.equal(guard.claimFinish(id), true);
  assert.equal(guard.claimFinish(id), false, 'Duplicate finish must be blocked');

  assert.equal(guard.claimRunSave(id), true);
  assert.equal(guard.claimRunSave(id), false, 'Duplicate personal run save must be blocked');

  const cancelId = 'duo_inst_43';
  assert.equal(guard.claimCancel(cancelId), true);
  assert.equal(guard.claimCancel(cancelId), false, 'Duplicate cancel must be blocked');
});

test('7. Capability-driven timer-only mode: indoor activities never mount map or request GPS', () => {
  // Capability metadata check across the ENTIRE sport catalog (never sport-name matching)
  const timerSports = MAP_ACTIVITY_OPTIONS.filter((opt) => opt.trackingMode === 'timer');
  const gpsSports = MAP_ACTIVITY_OPTIONS.filter((opt) => opt.trackingMode === 'gps');

  assert.ok(timerSports.length > 0, 'Expected timer-only sports in catalog');
  assert.ok(gpsSports.length > 0, 'Expected GPS sports in catalog');

  for (const sport of timerSports) {
    assert.equal(isActivityTimerOnly(sport.id), true, `Expected ${sport.id} to be timer-only`);
  }
  for (const sport of gpsSports) {
    assert.equal(isActivityTimerOnly(sport.id), false, `Expected ${sport.id} to be GPS-tracked`);
  }

  // Spot-check representative indoor & outdoor sports
  assert.equal(isActivityTimerOnly('badminton'), true);
  assert.equal(isActivityTimerOnly('table_tennis'), true);
  assert.equal(isActivityTimerOnly('running'), false);
  assert.equal(isActivityTimerOnly('cycling'), false);
  assert.equal(isActivityTimerOnly('hiking'), false);

  // Structural verification on RunTracking.tsx:
  // MapContainer and geolocation APIs must be guarded behind isTimerOnlyActivity
  const runTrackingSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/run/RunTracking.tsx'),
    'utf8'
  );

  assert.match(runTrackingSrc, /const isTimerOnlyActivity = isActivityTimerOnly\(activityType\);/);
  assert.match(runTrackingSrc, /\{isTimerOnlyActivity && status !== 'summary' && \(/);
  assert.match(runTrackingSrc, /data-testid="timer-only-session-view"/);
  assert.match(runTrackingSrc, /Est\. Calories/);
  assert.match(
    runTrackingSrc,
    /\{!isTimerOnlyActivity && \(\s*<div className="absolute inset-0 z-0/
  );
  assert.match(
    runTrackingSrc,
    /if \(isTimerOnlyActivityRef\.current\) return;\s*if \(!\('geolocation' in navigator\)\)/
  );
  assert.match(
    runTrackingSrc,
    /if \(isTimerOnlyActivity\) return;\s*requestLocationFix\(\);/
  );
  assert.match(
    runTrackingSrc,
    /if \(isTimerOnlyActivity\) return;\s*if \(typeof navigator !== 'undefined' && 'permissions' in navigator/
  );
});

test('8. Multi-user local session isolation prevents cross-account session or route leakage', () => {
  const storage = createMemoryStorage();
  const now = Date.now();
  const userASession: ActiveRunSession = {
    userId: 'user_A',
    status: 'tracking',
    mode: 'solo',
    activityType: 'running',
    distance: 0.45,
    duration: 60,
    movingTime: 60,
    currentPace: 5.5,
    avgPace: 5.5,
    stepCount: 610,
    cadence: 165,
    elevationGain: 4,
    route: [
      { lat: 37.7749, lng: -122.4194, time: now - 30_000 },
      { lat: 37.776, lng: -122.418, time: now - 5_000 },
    ],
    splits: [],
    startedAt: now - 60_000,
    activeSegmentStartTime: now - 60_000,
    accumulatedSeconds: 0,
    lastActiveTimestamp: now,
  };

  // Seed a legacy unscoped key to verify it is ignored and purged
  storage.setItem('tandemgo_active_run_session', JSON.stringify({ ...userASession, userId: 'legacy_leak' }));

  saveActiveRunSession(userASession, storage);

  // User A can restore their own session
  const restoredForA = getActiveRunSession('user_A', storage);
  assert.ok(restoredForA);
  assert.equal(restoredForA.userId, 'user_A');
  assert.equal(restoredForA.route.length, 2);

  // User B MUST NOT see User A's active session or route
  const restoredForB = getActiveRunSession('user_B', storage);
  assert.equal(restoredForB, null);

  // Signed-out user MUST NOT see any session
  assert.equal(getActiveRunSession(null, storage), null);

  // Legacy unscoped key was removed
  assert.equal(storage.getItem('tandemgo_active_run_session'), null);

  // Clearing User A's session removes only User A's scoped key
  const userBSession: ActiveRunSession = {
    ...userASession,
    userId: 'user_B',
    activityType: 'badminton',
    distance: 0,
    route: [],
  };
  saveActiveRunSession(userBSession, storage);
  clearActiveRunSession('user_A', storage);

  assert.equal(getActiveRunSession('user_A', storage), null);
  assert.ok(getActiveRunSession('user_B', storage));
});

test('11. Incremental route chunks include required startPointIndex and stale Duo headers are detected', () => {
  const fullRoute: DuoRoutePoint[] = Array.from({ length: 45 }, (_, i) => ({
    lat: 37.77 + i * 0.0001,
    lng: -122.41 - i * 0.0001,
    t: 1000 + i * 1500,
    seq: i + 1,
  }));

  const flushed = buildIncrementalRouteChunks(fullRoute, 0, 40);
  assert.equal(flushed.chunksToWrite.length, 2);
  assert.equal(flushed.chunksToWrite[0].startPointIndex, 0);
  assert.equal(flushed.chunksToWrite[1].startPointIndex, 40);

  const now = 1_700_000_000_000;

  assert.equal(isStaleDuoSessionHeader(null, now), true);
  assert.equal(isStaleDuoSessionHeader({ state: 'finished', lastUpdated: now - 1000 }, now), true);
  assert.equal(
    isStaleDuoSessionHeader({ state: 'waiting_for_partner', lastUpdated: now - 30_000 }, now),
    false
  );
  assert.equal(
    isStaleDuoSessionHeader({ state: 'waiting_for_partner', lastUpdated: now - DUO_WAITING_LOBBY_TTL_MS - 5000 }, now),
    true
  );
  assert.equal(
    isStaleDuoSessionHeader(
      { state: 'countdown', runInstanceId: 'run_1', countdownStartAt: now - 4000, lastUpdated: now - 4000 },
      now
    ),
    false
  );
  assert.equal(
    isStaleDuoSessionHeader(
      { state: 'countdown', runInstanceId: 'run_1', countdownStartAt: now - DUO_COUNTDOWN_TTL_MS - 1000 },
      now
    ),
    true
  );
  assert.equal(
    isStaleDuoSessionHeader(
      {
        state: 'active',
        runInstanceId: 'run_2',
        countdownStartAt: now - 60_000,
        lastUpdated: now - DUO_ACTIVE_SESSION_IDLE_TTL_MS - 5000,
      },
      now
    ),
    true
  );
  assert.equal(
    isStaleDuoSessionHeader(
      {
        state: 'active',
        runInstanceId: 'run_3',
        countdownStartAt: now - DUO_ACTIVE_SESSION_MAX_AGE_MS - 5000,
        lastUpdated: now - 5000,
      },
      now
    ),
    true
  );
});

test('12. Duo lobby connect & atomic Start transaction preserve fresh waiting partner and emit canonical status', () => {
  const now = 1_700_000_000_000;
  const uidA = 'runner_a';
  const uidB = 'runner_b';
  const duoRunId = getCanonicalDuoSessionId(uidA, uidB);

  // Connecting over a stale active session resets readyMap and clears stale runInstanceId
  const resetUpdate = buildDuoLobbyConnectUpdate({
    myUid: uidB,
    partnerUid: uidA,
    duoRunId,
    existing: {
      state: 'active',
      runInstanceId: 'old_run',
      readyMap: { [uidA]: true, [uidB]: true },
      lastUpdated: now - 3_600_000,
    },
    inviteAccepted: true,
    nowMs: now,
  });
  assert.equal(resetUpdate.state, 'ready');
  assert.equal(resetUpdate.status, 'ready');
  assert.equal(resetUpdate.runInstanceId, null);
  assert.deepEqual(resetUpdate.readyMap, { [uidA]: false, [uidB]: false });

  // Accepting an invite while the inviter already tapped Start preserves partner ready state
  const preserveWaiting = buildDuoLobbyConnectUpdate({
    myUid: uidB,
    partnerUid: uidA,
    duoRunId,
    existing: {
      state: 'waiting_for_partner',
      status: 'waiting_for_partner',
      readyMap: { [uidA]: true, [uidB]: false },
      lastUpdated: now - 10_000,
    },
    inviteAccepted: true,
    nowMs: now,
  });
  assert.equal(preserveWaiting.state, 'waiting_for_partner');
  assert.equal(preserveWaiting.status, 'waiting_for_partner');
  assert.deepEqual(preserveWaiting.readyMap, { [uidA]: true, [uidB]: false });

  // First runner taps Start -> writes canonical waiting_for_partner (never rejected 'waiting')
  const firstStart = resolveDuoStartTransaction({
    myUid: uidA,
    partnerUid: uidB,
    duoRunId,
    myDisplayName: 'Alex',
    existing: { state: 'ready', lastUpdated: now - 2000 },
    activityType: 'running',
    activityLabel: 'Run',
    trackingMode: 'gps',
    nowMs: now,
  });
  assert.equal(firstStart.action, 'waiting');
  if (firstStart.action === 'waiting') {
    assert.equal(firstStart.headerPayload.status, 'waiting_for_partner');
    assert.equal(firstStart.headerPayload.state, 'waiting_for_partner');
    assert.equal(firstStart.headerPayload.readyMap[uidA], true);
    assert.equal(firstStart.headerPayload.readyMap[uidB], false);
  }

  // Second runner taps Start while first runner is waiting -> transitions atomically to countdown
  const secondStart = resolveDuoStartTransaction({
    myUid: uidB,
    partnerUid: uidA,
    duoRunId,
    myDisplayName: 'Sam',
    existing: firstStart.action === 'waiting' ? firstStart.headerPayload : null,
    activityType: 'running',
    activityLabel: 'Run',
    trackingMode: 'gps',
    nowMs: now + 3000,
  });
  assert.equal(secondStart.action, 'start_countdown');
  if (secondStart.action === 'start_countdown') {
    assert.equal(secondStart.headerPayload.status, 'countdown');
    assert.equal(secondStart.headerPayload.state, 'countdown');
    assert.equal(secondStart.headerPayload.bothConfirmed, true);
    assert.ok(secondStart.runInstanceId.startsWith('duo_'));
  }

  // Stale active session from hours ago does NOT hijack a fresh Start tap
  const overStaleActive = resolveDuoStartTransaction({
    myUid: uidA,
    partnerUid: uidB,
    duoRunId,
    existing: {
      state: 'active',
      runInstanceId: 'old_run_99',
      countdownStartAt: now - DUO_ACTIVE_SESSION_MAX_AGE_MS - 60_000,
      lastUpdated: now - DUO_ACTIVE_SESSION_IDLE_TTL_MS - 60_000,
    },
    activityType: 'running',
    trackingMode: 'gps',
    nowMs: now,
  });
  assert.equal(overStaleActive.action, 'waiting');

  // Ghost recovery guard blocks unconfirmed user from jumping into an unconfirmed old active session
  const guard = new DuoSessionLifecycleGuard();
  assert.equal(
    shouldAutoRecoverDuoSession({
      header: {
        state: 'active',
        runInstanceId: 'duo_ghost',
        countdownStartAt: now - 180_000,
        lastUpdated: now - 180_000,
        readyMap: { [uidA]: true, [uidB]: true },
      },
      myUid: uidA,
      userReadyToStart: false,
      localStatus: 'ready',
      sessionMountTimeMs: now - 2000,
      guard,
      nowMs: now,
    }),
    'none'
  );

  // Valid countdown with current user confirmed recovers countdown
  assert.equal(
    shouldAutoRecoverDuoSession({
      header: {
        state: 'countdown',
        runInstanceId: 'duo_live_1',
        countdownStartAt: now - 1500,
        lastUpdated: now - 1500,
        readyMap: { [uidA]: true, [uidB]: true },
      },
      myUid: uidA,
      userReadyToStart: true,
      localStatus: 'ready',
      sessionMountTimeMs: now - 5000,
      guard,
      nowMs: now,
    }),
    'recover_countdown'
  );
});

