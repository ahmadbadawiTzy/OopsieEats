import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import {
  AppCheck,
  getToken as getAppCheckToken,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  ReCaptchaV3Provider,
} from 'firebase/app-check';
import {
  ActionCodeSettings,
  Auth,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  initializeAuth,
} from 'firebase/auth';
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

export const firebaseAppCheckConfig = {
  siteKey: (import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY ?? '').trim(),
  provider: ((import.meta.env.VITE_FIREBASE_APP_CHECK_PROVIDER ?? 'recaptcha_v3').trim().toLowerCase() ===
  'recaptcha_enterprise'
    ? 'recaptcha_enterprise'
    : 'recaptcha_v3') as 'recaptcha_v3' | 'recaptcha_enterprise',
};

export function isFirebaseConfigured(): boolean {
  return firebaseConfig.apiKey.trim() !== '' && firebaseConfig.projectId.trim() !== '';
}

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;
let appCheckInstance: AppCheck | null = null;

export function initFirebaseAppCheck(app?: FirebaseApp): AppCheck | null {
  if (appCheckInstance) {
    return appCheckInstance;
  }
  const siteKey = firebaseAppCheckConfig.siteKey;
  if (!siteKey || import.meta.env.MODE === 'test' || typeof window === 'undefined') {
    return null;
  }

  // Debug token ONLY permitted in local dev, never in production builds.
  const debugToken = import.meta.env.DEV
    ? (import.meta.env.VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN ?? '').trim()
    : '';
  if (debugToken) {
    (globalThis as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN =
      debugToken === 'true' ? true : debugToken;
  }

  const targetApp = app ?? getFirebaseApp();
  const provider =
    firebaseAppCheckConfig.provider === 'recaptcha_enterprise'
      ? new ReCaptchaEnterpriseProvider(siteKey)
      : new ReCaptchaV3Provider(siteKey);

  appCheckInstance = initializeAppCheck(targetApp, {
    provider,
    isTokenAutoRefreshEnabled: true,
  });
  return appCheckInstance;
}

export function isAppCheckEnabled(): boolean {
  return Boolean(appCheckInstance || firebaseAppCheckConfig.siteKey);
}

export async function getAppCheckTokenHeader(): Promise<Record<string, string>> {
  if (!appCheckInstance) {
    initFirebaseAppCheck();
  }
  if (!appCheckInstance) {
    return {};
  }
  try {
    const result = await getAppCheckToken(appCheckInstance, false);
    if (result?.token) {
      return { 'X-Firebase-AppCheck': result.token };
    }
  } catch {
    // Non-blocking until App Check enforcement is enabled in Firebase Console
  }
  return {};
}

/**
 * Membangun ActionCodeSettings yang aman untuk email verifikasi & reset kata sandi.
 * Hanya menerima same-origin HTTPS (atau localhost/127.0.0.1 di mode development)
 * untuk mencegah open redirect melalui tautan autentikasi.
 */
export function buildSafeAuthActionCodeSettings(
  originOverride?: string,
  isProd: boolean = import.meta.env.PROD,
): ActionCodeSettings | undefined {
  const rawOrigin = originOverride ?? (typeof window !== 'undefined' ? window.location.origin : '');
  if (!rawOrigin || rawOrigin === 'null') return undefined;
  try {
    const parsed = new URL(rawOrigin);
    const isLocalHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    const isAllowedScheme = parsed.protocol === 'https:' || (!isProd && parsed.protocol === 'http:' && isLocalHost);
    if (!isAllowedScheme || !parsed.hostname) {
      return undefined;
    }
    return {
      url: `${parsed.origin}/`,
      handleCodeInApp: false,
    };
  } catch {
    return undefined;
  }
}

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
    initFirebaseAppCheck(appInstance);
  }
  return appInstance;
}

export function getFirebaseAuth(): Auth {
  if (!authInstance) {
    authInstance = initializeAuth(getFirebaseApp(), {
      persistence: browserSessionPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
    try {
      authInstance.languageCode = 'id';
    } catch {
      // Abaikan pada mock test object yang bersifat read-only
    }
  }
  return authInstance;
}

export function getFirebaseDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseApp());
  }
  return dbInstance;
}
