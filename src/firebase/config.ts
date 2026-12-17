import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

// 1. Initialize Auth with standard getAuth(app) so IndexedDB, localStorage,
// sessionStorage, and OAuth popup/redirect state all work reliably across browsers.
export const auth = getAuth(app);

// 2. Initialize Firestore with explicit database ID and auto-detected long-polling.
// Using auto-detection (instead of forcing long-polling) lets Firestore connect over fast
// native Fetch/WebChannel streaming while still falling back automatically behind restrictive
// proxies, preventing 10-second backend handshake timeouts.
function createFirestoreInstance() {
  const settings = {
    experimentalAutoDetectLongPolling: true,
  };
  try {
    return databaseId
      ? initializeFirestore(app, settings, databaseId)
      : initializeFirestore(app, settings);
  } catch {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}

export const db = createFirestoreInstance();

// 3. Guard against Firestore's irreversible internal AsyncQueue failure (ID: b815)
// and promptly reconnect Firestore when browser connectivity returns.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    void enableNetwork(db).catch(() => {});
  });

  const RECOVERY_KEY = 'tg_firestore_b815_recovery_ts';
  const tryRecoverFromFatalFirestoreAssertion = (rawError: unknown) => {
    const msg =
      typeof rawError === 'string'
        ? rawError
        : rawError instanceof Error
          ? rawError.message
          : String((rawError as { message?: unknown })?.message ?? rawError ?? '');

    if (!msg.includes('INTERNAL ASSERTION FAILED') || !msg.includes('b815')) {
      return;
    }

    try {
      const lastRecovery = Number(sessionStorage.getItem(RECOVERY_KEY) || '0');
      if (Date.now() - lastRecovery < 30_000) return;
      sessionStorage.setItem(RECOVERY_KEY, String(Date.now()));
    } catch {
      // Proceed if sessionStorage is unavailable
    }

    window.location.reload();
  };

  window.addEventListener('error', (event) => {
    tryRecoverFromFatalFirestoreAssertion(event.error ?? event.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    tryRecoverFromFatalFirestoreAssertion(event.reason);
  });
}

// Validate Cloud Firestore connectivity on startup when online
async function testConnection(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();
