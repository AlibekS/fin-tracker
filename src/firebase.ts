import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

/** Local development against `npm run emulators` (no real Firebase project needed). */
const useEmulators = import.meta.env.VITE_FIREBASE_EMULATORS === 'true';

const config = useEmulators
  ? { apiKey: 'demo-key', authDomain: '127.0.0.1', projectId: 'demo-fin-tracker', appId: 'demo-app' }
  : {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    };

export const isFirebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  app = initializeApp(config);
  auth = getAuth(app);
  auth.languageCode = 'ru';
  // Offline cache: the app opens instantly and works without network; writes sync later.
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    // Emulator-only helper for automated tests: sign in as a fake Google account without the popup.
    const a = auth;
    (window as unknown as Record<string, unknown>).__emulatorSignIn = (sub: string, email: string, name: string) =>
      signInWithCredential(a, GoogleAuthProvider.credential(JSON.stringify({ sub, email, name, email_verified: true })));
  }
}

export function getFirebase() {
  if (!app || !auth || !db) throw new Error('Firebase is not configured');
  return { app, auth, db };
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });
