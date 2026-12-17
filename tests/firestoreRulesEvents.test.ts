import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');

test('Firestore rules accept separated Event fields and nullable clubPrivacy/clubEventKind', () => {
  assert.match(rulesText, /data\.clubPrivacy == null \|\| data\.clubPrivacy in \['public', 'private', 'invite_only'\]/);
  assert.match(
    rulesText,
    /data\.clubEventKind == null \|\| data\.clubEventKind in \['social', 'workout', 'competition', 'group_run', 'training', 'race'\]/
  );
  assert.match(rulesText, /data\.eventFormat in \['social', 'workout', 'competition'\]/);
  assert.match(rulesText, /data\.eventMode in \['in_person', 'virtual', 'hybrid'\]/);
  assert.match(rulesText, /data\.visibility in \['public', 'unlisted', 'members_only'\]/);
  assert.match(rulesText, /data\.environment in \['outdoor', 'indoor', 'mixed'\]/);
  assert.match(rulesText, /data\.status in \['draft', 'upcoming', 'registration_closed'/);
});

test('Firestore rules enforce club admin/owner role for club events while allowing private clubs to host public events', () => {
  assert.match(rulesText, /isClubAdminOrOwner\(incoming\(\)\.communityId\)/);
  // Old restriction that blocked private clubs from creating public events must be gone
  assert.doesNotMatch(
    rulesText,
    /isClubAdminOrOwner\(incoming\(\)\.communityId\)\s*&&\s*\(isClubPublic\(incoming\(\)\.communityId\) \|\| incoming\(\)\.isPublic == false\)/
  );
});

test('Firestore rules enforce draft, members_only, and unlisted visibility boundaries', () => {
  assert.match(rulesText, /function isEventDraftData\(data\)/);
  assert.match(rulesText, /function isEventMembersOnlyData\(data\)/);
  assert.match(rulesText, /function isEventUnlistedData\(data\)/);
  assert.match(rulesText, /function canGetEventData\(data\)/);
  // Draft & unlisted & members_only must have isPublic == false so list queries never leak them
  assert.match(rulesText, /data\.status != 'draft' \|\| data\.isPublic == false/);
  assert.match(rulesText, /data\.visibility != 'unlisted' \|\| data\.isPublic == false/);
  assert.match(rulesText, /data\.visibility != 'members_only' \|\| \(\s*data\.keys\(\)\.hasAny\(\['communityId'\]\)/);
});

test('Firestore rules block client-side paid event creation while payments are disabled', () => {
  assert.match(
    rulesText,
    /\(!incoming\(\)\.keys\(\)\.hasAny\(\['registrationType'\]\) \|\| incoming\(\)\.registrationType == 'free'\)/
  );
});

test('Firestore rules restrict /events/{eventId}/privateDetails to managers and confirmed attendees only', () => {
  assert.match(rulesText, /match \/privateDetails\/\{detailId\}/);
  assert.match(rulesText, /function isConfirmedEventAttendee\(eventId\)/);
  assert.match(rulesText, /isEventManagerData\(get\(\/databases\/\$\(database\)\/documents\/events\/\$\(eventId\)\)\.data\) \|\|\s*isConfirmedEventAttendee\(eventId\)/);
});

test('Firestore rules lock core event edits after start/completion/cancellation and prevent attendee self-check-in or approval bypass', () => {
  assert.match(rulesText, /function hasLockedEventCoreChanged\(prev, next\)/);
  assert.match(rulesText, /!\(existing\(\)\.status in \['in_progress', 'completed', 'cancelled'\]\) \|\|\s*!hasLockedEventCoreChanged\(existing\(\), incoming\(\)\)/);
  assert.match(rulesText, /function isValidAttendeeSelfWrite\(data, prev, evt\)/);
  assert.match(rulesText, /requiresApprovalBypass/);
  assert.match(rulesText, /managerOnlyKeys = \['checkedInAt'/);
});
