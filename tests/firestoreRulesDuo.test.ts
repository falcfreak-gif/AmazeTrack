import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesContent = fs.readFileSync(rulesPath, 'utf8');

function extractBlock(source: string, startMarker: string): string {
  const startIdx = source.indexOf(startMarker);
  assert.notEqual(startIdx, -1, `Expected to find block starting with: ${startMarker}`);
  // Begin brace matching AFTER the header marker so path wildcards like {sessionId} aren't counted
  const bodyOpenIdx = source.indexOf('{', startIdx + startMarker.length);
  assert.notEqual(bodyOpenIdx, -1, `Expected opening brace after: ${startMarker}`);
  let depth = 0;
  for (let i = bodyOpenIdx; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return source.slice(startIdx, i + 1);
      }
    }
  }
  throw new Error(`Unclosed block for: ${startMarker}`);
}

test('9. Firestore rules deny non-participant access and remove loose substring regexes on runs and duoSessions', () => {
  // Loose substring regex matching (e.g. runId.matches('.*' + request.auth.uid + '.*')) MUST NOT exist
  assert.equal(
    rulesContent.includes("runId.matches('.*' + request.auth.uid + '.*')"),
    false,
    'Loose substring regex on runId must be removed'
  );
  assert.equal(
    rulesContent.includes("sessionId.matches('.*' + request.auth.uid + '.*')"),
    false,
    'Loose substring regex on sessionId must be removed'
  );

  // Exact 3-token canonical ID helper must check exact token membership, not substring
  const canonicalHelper = extractBlock(rulesContent, 'function isCanonicalDuoSessionIdForUser(sessionId)');
  assert.match(canonicalHelper, /sessionId\.split\('_'\)/);
  assert.match(canonicalHelper, /parts\.size\(\) == 3/);
  assert.match(canonicalHelper, /'duo' in parts/);
  assert.match(canonicalHelper, /request\.auth\.uid in parts/);

  // duoSessions and top-level runs list rules MUST scope strictly to resource.data.participants
  const duoBlock = extractBlock(rulesContent, '\n    match /duoSessions/{sessionId}');
  const runsBlock = extractBlock(rulesContent, '\n    match /runs/{runId}');

  assert.match(
    duoBlock,
    /allow list:\s*if isSignedIn\(\) && \(\s*\(resource\.data\.participants is list && request\.auth\.uid in resource\.data\.participants\)/
  );
  assert.match(
    runsBlock,
    /allow list:\s*if isSignedIn\(\) && \(\s*\(resource\.data\.participants is list && request\.auth\.uid in resource\.data\.participants\)/
  );

  // Participants array must be immutable on update once set
  assert.match(duoBlock, /request\.resource\.data\.participants == resource\.data\.participants/);
  assert.match(runsBlock, /request\.resource\.data\.participants == resource\.data\.participants/);
});

test('10. Firestore rules enforce strict per-participant write isolation on telemetry and routeChunks', () => {
  const duoBlock = extractBlock(rulesContent, 'match /duoSessions/{sessionId}');
  const participantsBlock = extractBlock(duoBlock, 'match /participants/{participantId}');
  const routeChunksBlock = extractBlock(participantsBlock, 'match /routeChunks/{chunkId}');

  // Participants telemetry write MUST enforce request.auth.uid == participantId and validation helper
  assert.match(
    participantsBlock,
    /allow create, update:\s*if isSignedIn\(\) && isValidId\(sessionId\) && isValidId\(participantId\) &&\s*request\.auth\.uid == participantId &&\s*isValidDuoParticipantTelemetry\(request\.resource\.data, participantId\) &&\s*canAccessDuoSubresource\(sessionId\);/
  );

  // Participants telemetry read MUST enforce session participant membership
  assert.match(
    participantsBlock,
    /allow get:\s*if isSignedIn\(\) && isValidId\(sessionId\) && isValidId\(participantId\) &&\s*\(\s*canAccessDuoSubresource\(sessionId\)/
  );

  // RouteChunks write MUST enforce request.auth.uid == participantId and chunk validation
  assert.match(
    routeChunksBlock,
    /allow create, update:\s*if isSignedIn\(\) && isValidId\(sessionId\) && isValidId\(participantId\) && isValidId\(chunkId\) &&\s*request\.auth\.uid == participantId &&\s*isValidDuoRouteChunk\(request\.resource\.data\) &&\s*canAccessDuoSubresource\(sessionId\);/
  );

  // Payload bounds on telemetry & routeChunks
  const telemetryHelper = extractBlock(rulesContent, 'function isValidDuoParticipantTelemetry(data, participantId)');
  assert.match(telemetryHelper, /data\.uid == participantId/);
  assert.match(telemetryHelper, /data\.uid == request\.auth\.uid/);
  assert.match(telemetryHelper, /data\.recentPoints\.size\(\) <= 25/);

  const chunkHelper = extractBlock(rulesContent, 'function isValidDuoRouteChunk(data)');
  assert.match(chunkHelper, /data\.points\.size\(\) <= 50/);
  assert.match(chunkHelper, /isValidDuoLatLng\(data\.points\[0\]\)/);
  assert.match(chunkHelper, /data\.startPointIndex is int/);
});

test('11. Duo session header rules accept waiting_for_partner/countdown/active and RunTracking includes startPointIndex on routeChunks', () => {
  const headerHelper = extractBlock(rulesContent, 'function isValidDuoSessionHeader(data)');
  assert.match(headerHelper, /'waiting_for_partner'/);
  assert.match(headerHelper, /'countdown'/);
  assert.match(headerHelper, /'active'/);

  const participantHelper = extractBlock(rulesContent, 'function isDuoSessionParticipant(sessionId)');
  assert.match(participantHelper, /isCanonicalDuoSessionIdForUser\(sessionId\)/);

  const runTrackingSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/run/RunTracking.tsx'),
    'utf8'
  );
  assert.match(runTrackingSrc, /startPointIndex:\s*chunk\.startPointIndex/);
  assert.match(runTrackingSrc, /resolveDuoStartTransaction/);
});

