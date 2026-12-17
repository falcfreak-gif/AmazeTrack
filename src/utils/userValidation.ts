import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  arrayRemove,
} from 'firebase/firestore';
import { db } from '@/src/firebase/config';

/**
 * Known sample, demo, bot, or pacer IDs that must never appear or remain in Firestore.
 */
export const SAMPLE_USER_IDS = new Set([
  'coach_sarah_run8',
  'ghost_pacer',
  'sample_user',
  'demo_user',
  'test_user',
  'guest_user',
]);

const SAMPLE_ID_PREFIXES = ['coach_', 'sample_', 'demo_', 'bot_', 'guest_', 'ghost_', 'test_'];

const BLOCKED_EMAIL_DOMAINS = [
  '@example.com',
  '@example.org',
  '@test.com',
  '@demo.com',
  '@sample.com',
  '@bot.local',
  '@guest.local',
];

const BLOCKED_EXACT_NAMES = new Set([
  'guest',
  'guest runner',
  'guest user',
  'anonymous',
  'sarah chen (pacer)',
  'pacer sarah',
  'apex pacer',
  'apex ghost pacer',
  'demo user',
  'sample user',
  'test user',
]);

const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Extracts a user's normalized email from either top-level `user.email`
 * or linked `providerData` entries (e.g. google.com).
 */
export function getResolvedUserEmail(user: User | null | undefined): string {
  if (!user) return '';
  const direct = (user.email || '').trim().toLowerCase();
  if (direct && BASIC_EMAIL_REGEX.test(direct)) return direct;

  if (Array.isArray(user.providerData)) {
    for (const p of user.providerData) {
      const providerEmail = (p?.email || '').trim().toLowerCase();
      if (providerEmail && BASIC_EMAIL_REGEX.test(providerEmail)) {
        return providerEmail;
      }
    }
  }
  return '';
}

/**
 * Verifies that a Firebase Auth session belongs to a real Google/Gmail account
 * (never anonymous, never missing email).
 */
export function isVerifiedGoogleAuthUser(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.isAnonymous) return false;

  const email = getResolvedUserEmail(user);
  if (!email || !BASIC_EMAIL_REGEX.test(email)) return false;
  if (BLOCKED_EMAIL_DOMAINS.some((domain) => email.endsWith(domain))) return false;

  const hasGoogleProvider = Array.isArray(user.providerData)
    ? user.providerData.some((p) => p?.providerId === 'google.com')
    : false;

  return hasGoogleProvider || Boolean(user.emailVerified);
}

/**
 * Checks whether a Firestore `users/{id}` document represents a genuine,
 * Google/Gmail-authenticated athlete (strictly rejecting guests, anonymous users,
 * sample/demo accounts, bots, and random profiles without a real email).
 */
export function isRealAuthenticatedUserDoc(id: string | undefined | null, data: any): boolean {
  if (!id || !data || typeof data !== 'object') return false;

  const normalizedId = id.trim().toLowerCase();
  if (SAMPLE_USER_IDS.has(normalizedId)) return false;
  if (SAMPLE_ID_PREFIXES.some((prefix) => normalizedId.startsWith(prefix))) return false;

  if (
    data.isGuest === true ||
    data.isAnonymous === true ||
    data.isBot === true ||
    data.isSample === true ||
    data.isDemo === true
  ) {
    return false;
  }

  // Must have a real email address from Google/Gmail login
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (!email || !BASIC_EMAIL_REGEX.test(email)) {
    return false;
  }
  if (BLOCKED_EMAIL_DOMAINS.some((domain) => email.endsWith(domain))) {
    return false;
  }

  // Reject explicit guest, sample, or pacer names
  const rawName = (
    data.name ||
    data.displayName ||
    data.fullName ||
    data.userName ||
    ''
  )
    .toString()
    .trim()
    .toLowerCase();

  if (
    BLOCKED_EXACT_NAMES.has(rawName) ||
    rawName.startsWith('guest ') ||
    rawName.includes('guest user') ||
    rawName.includes('ghost pacer') ||
    rawName.includes('sarah chen (pacer)')
  ) {
    return false;
  }

  return true;
}

/**
 * Returns true ONLY for explicit hardcoded sample/demo/bot/guest accounts that should be hidden
 * from Discover. Never hides real user documents even if older profiles lack an email field
 * or have a default display name.
 */
export function isHiddenSampleOrBotUser(id: string | undefined | null, data: any): boolean {
  if (!id) return true;
  const normalizedId = id.trim().toLowerCase();
  if (SAMPLE_USER_IDS.has(normalizedId)) return true;
  if (SAMPLE_ID_PREFIXES.some((prefix) => normalizedId.startsWith(prefix))) return true;

  if (!data || typeof data !== 'object') return false;

  if (
    data.isGuest === true ||
    data.isAnonymous === true ||
    data.isBot === true ||
    data.isSample === true ||
    data.isDemo === true
  ) {
    return true;
  }

  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (email && BLOCKED_EMAIL_DOMAINS.some((domain) => email.endsWith(domain))) {
    return true;
  }

  const rawName = (
    data.name ||
    data.displayName ||
    data.fullName ||
    data.userName ||
    ''
  )
    .toString()
    .trim()
    .toLowerCase();

  if (
    BLOCKED_EXACT_NAMES.has(rawName) ||
    rawName.startsWith('guest ') ||
    rawName.includes('guest user') ||
    rawName.includes('ghost pacer') ||
    rawName.includes('sarah chen (pacer)')
  ) {
    return true;
  }

  return false;
}

/**
 * One-time-per-session Firestore hygiene pass:
 * Deletes ONLY explicit sample, demo, bot, or guest user documents from `users`
 * and removes stale sample IDs from the signed-in user's crewmates list.
 */
export async function purgeNonRealUsersFromFirestore(currentUid: string): Promise<void> {
  if (!currentUid) return;

  const sessionKey = `rt_real_users_purged_${currentUid}`;
  try {
    if (sessionStorage.getItem(sessionKey) === '1') return;
    sessionStorage.setItem(sessionKey, '1');
  } catch {
    // proceed if sessionStorage unavailable
  }

  try {
    const usersSnap = await getDocs(query(collection(db, 'users'), limit(500)));
    const deletableSampleIds: string[] = [];
    const sampleIds: string[] = [];

    usersSnap.forEach((docSnap) => {
      if (docSnap.id === currentUid) return;
      const data = docSnap.data();
      if (isHiddenSampleOrBotUser(docSnap.id, data)) {
        sampleIds.push(docSnap.id);
        // Only attempt top-level delete when firestore.rules explicitly allows it,
        // preventing PERMISSION_DENIED permanent write-stream errors.
        if (
          docSnap.id === 'coach_sarah_run8' ||
          data?.isGuest === true ||
          data?.isAnonymous === true ||
          data?.isBot === true ||
          data?.isSample === true
        ) {
          deletableSampleIds.push(docSnap.id);
        }
      }
    });

    // 1. Delete only rule-permitted sample/bot user docs sequentially
    for (const badId of deletableSampleIds) {
      await deleteDoc(doc(db, 'users', badId)).catch(() => {});
    }

    const idsToUnlinkSet = new Set<string>([...sampleIds, ...Array.from(SAMPLE_USER_IDS)]);

    // 2. Only update the current user's crewmate arrays if they actually contain sample IDs
    const currentUserSnap = await getDoc(doc(db, 'users', currentUid));
    if (currentUserSnap.exists()) {
      const userData = currentUserSnap.data();
      const existingCrewmates: string[] = Array.isArray(userData?.crewmates) ? userData.crewmates : [];
      const existingCrewmateIds: string[] = Array.isArray(userData?.crewmateIds) ? userData.crewmateIds : [];
      const badInArrays = Array.from(
        new Set(
          [...existingCrewmates, ...existingCrewmateIds].filter((id) => idsToUnlinkSet.has(id))
        )
      );

      if (badInArrays.length > 0) {
        await setDoc(
          doc(db, 'users', currentUid),
          {
            crewmates: arrayRemove(...badInArrays),
            crewmateIds: arrayRemove(...badInArrays),
          },
          { merge: true }
        ).catch(() => {});
      }
    }

    // 3. Only delete subcollection entries that actually exist (never blast blind parallel deletes)
    const [crewmatesSnap, connectionsSnap] = await Promise.all([
      getDocs(collection(db, 'users', currentUid, 'crewmates')).catch(() => null),
      getDocs(collection(db, 'users', currentUid, 'connections')).catch(() => null),
    ]);

    if (crewmatesSnap) {
      for (const d of crewmatesSnap.docs) {
        if (idsToUnlinkSet.has(d.id)) {
          await deleteDoc(d.ref).catch(() => {});
        }
      }
    }

    if (connectionsSnap) {
      for (const d of connectionsSnap.docs) {
        if (idsToUnlinkSet.has(d.id)) {
          await deleteDoc(d.ref).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.warn('Notice during non-real user cleanup:', err);
  }
}
