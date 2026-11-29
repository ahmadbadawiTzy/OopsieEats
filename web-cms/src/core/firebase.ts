import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, initializeAuth, inMemoryPersistence } from 'firebase/auth';
import { Firestore, getFirestore } from 'firebase/firestore';

/**
 * Firebase public web config, sourced exclusively from build-time env vars.
 * No production fallbacks: an unset variable stays empty so that a
 * misconfigured deployment fails closed instead of silently using production.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID ?? '',
};

export function isFirebaseConfigured(): boolean {
  return firebaseConfig.apiKey.trim() !== '' && firebaseConfig.projectId.trim() !== '';
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp {
  if (!appInstance) {
    if (!isFirebaseConfigured() && import.meta.env.MODE !== 'test') {
      throw new Error(
        'Firebase belum dikonfigurasi: VITE_FIREBASE_API_KEY dan VITE_FIREBASE_PROJECT_ID wajib diisi. ' +
          'Tidak ada fallback ke backend produksi; set env secara eksplisit.',
      );
    }
    // In Vitest the Firebase SDK is mocked and no real credentials exist; the
    // guard above is still enforced in dev/preview/production builds.
    appInstance = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = initializeAuth(getFirebaseApp(), { persistence: inMemoryPersistence });
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseApp());
  }
  return dbInstance;
}
