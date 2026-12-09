/**
 * Runtime configuration guard (fail-closed).
 *
 * The Web CMS must never silently connect to the production backend from a
 * preview/staging deployment. All hardcoded production fallbacks have been
 * removed from `firebase.ts` and `supabase.ts`; this module validates that the
 * environment is complete and internally consistent *before* any service is
 * constructed.
 *
 * Security notes:
 * - Only presence/absence and public identifiers are inspected here.
 * - Secret values are never logged or embedded in issue messages.
 */

export type AppEnv = 'production' | 'preview' | 'staging' | 'development';

/** Public production identifiers — used only to detect accidental reuse. */
export const PRODUCTION_FIREBASE_PROJECT_ID = 'nutriview-943cd';
export const PRODUCTION_SUPABASE_REF = 'rnfvudxqcwcwilcyicow';

export interface RuntimeConfigIssue {
  code: string;
  message: string;
}

export interface RuntimeConfigValidation {
  ok: boolean;
  issues: RuntimeConfigIssue[];
}

type EnvRecord = Record<string, string | undefined>;

const KNOWN_APP_ENVS: readonly AppEnv[] = ['production', 'preview', 'staging', 'development'];

const REQUIRED_FIREBASE_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_APP_ID',
] as const;

/** Explicit app envs allowed in a production build (no silent default). */
const PRODUCTION_BUILD_APP_ENVS: readonly AppEnv[] = ['production', 'preview', 'staging'];

function read(env: EnvRecord, key: string): string {
  const value = env[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function isKnownAppEnv(value: string): value is AppEnv {
  return (KNOWN_APP_ENVS as readonly string[]).includes(value);
}

/**
 * Resolve the effective app environment from `VITE_APP_ENV`.
 * Defaults to `production` for production builds and `development` otherwise.
 * Note: a production *build* additionally requires the value to be explicit —
 * see `validateRuntimeConfig`.
 */
export function getAppEnv(
  env: EnvRecord = import.meta.env,
  isProd: boolean = import.meta.env.PROD,
): AppEnv {
  const raw = read(env, 'VITE_APP_ENV').toLowerCase();
  if (isKnownAppEnv(raw)) {
    return raw;
  }
  return isProd ? 'production' : 'development';
}

/**
 * Validate the runtime configuration. Fail-closed: any issue means the app must
 * render a configuration error screen and make no backend calls.
 */
export function validateRuntimeConfig(
  env: EnvRecord = import.meta.env,
  isProd: boolean = import.meta.env.PROD,
): RuntimeConfigValidation {
  const issues: RuntimeConfigIssue[] = [];

  const rawAppEnv = read(env, 'VITE_APP_ENV').toLowerCase();
  const appEnv = getAppEnv(env, isProd);

  const useFirebaseFlag = read(env, 'VITE_CMS_USE_FIREBASE').toLowerCase();
  const liveFirebaseRequested = useFirebaseFlag === 'true';
  const demoModeExplicit = useFirebaseFlag === 'false';
  const allowProductionBackend = read(env, 'VITE_ALLOW_PRODUCTION_BACKEND').toLowerCase() === 'true';

  const firebaseProjectId = read(env, 'VITE_FIREBASE_PROJECT_ID');
  const firebaseAuthDomain = read(env, 'VITE_FIREBASE_AUTH_DOMAIN');
  const appCheckProvider = read(env, 'VITE_FIREBASE_APP_CHECK_PROVIDER').toLowerCase();
  const appCheckDebugToken = read(env, 'VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN');
  const supabaseUrl = read(env, 'VITE_SUPABASE_URL');
  const supabaseAnonKey = read(env, 'VITE_SUPABASE_ANON_KEY');

  // 0) Fail-closed secret guard: private keys or Firebase Admin service account
  //    credentials must NEVER be injected into client-bundled VITE_* variables.
  const secretPattern = /(BEGIN\s+[A-Z ]*PRIVATE\s+KEY|gserviceaccount\.com|"private_key"|"type"\s*:\s*"service_account")/i;
  for (const [key, rawVal] of Object.entries(env)) {
    if (!key.startsWith('VITE_') || typeof rawVal !== 'string') continue;
    if (secretPattern.test(rawVal)) {
      issues.push({
        code: 'PRIVATE_KEY_IN_CLIENT_ENV',
        message: `Variabel klien ${key} terdeteksi mengandung kredensial privat/service account. Hapus segera dari konfigurasi frontend.`,
      });
    }
  }

  // 1) Live Firebase (explicit or implied by a production build) requires the
  //    full public web config. Missing values must fail loudly, never fall back.
  if (liveFirebaseRequested || isProd) {
    const missing = REQUIRED_FIREBASE_KEYS.filter((key) => read(env, key) === '');
    if (missing.length > 0) {
      issues.push({
        code: 'FIREBASE_CONFIG_MISSING',
        message: `Konfigurasi Firebase belum lengkap. Variabel wajib: ${missing.join(', ')}.`,
      });
    }
  }

  // 1b) Validate Firebase authDomain format when provided (prevent protocol/path/wildcard injection).
  if (firebaseAuthDomain !== '' && !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(firebaseAuthDomain)) {
    issues.push({
      code: 'FIREBASE_AUTH_DOMAIN_INVALID',
      message: 'VITE_FIREBASE_AUTH_DOMAIN harus berupa hostname valid tanpa protokol atau wildcard.',
    });
  }

  // 1c) Validate App Check configuration when provided, and block debug tokens in production.
  if (appCheckProvider !== '' && appCheckProvider !== 'recaptcha_v3' && appCheckProvider !== 'recaptcha_enterprise') {
    issues.push({
      code: 'APP_CHECK_PROVIDER_INVALID',
      message: 'VITE_FIREBASE_APP_CHECK_PROVIDER hanya mendukung "recaptcha_v3" atau "recaptcha_enterprise".',
    });
  }
  if (isProd && appCheckDebugToken !== '') {
    issues.push({
      code: 'APP_CHECK_DEBUG_TOKEN_IN_PRODUCTION',
      message: 'VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN dilarang digunakan pada production build.',
    });
  }

  // 2) Supabase is all-or-nothing: a URL without an anon key (or vice versa)
  //    would produce a half-configured client.
  const hasSupabaseUrl = supabaseUrl !== '';
  const hasSupabaseAnonKey = supabaseAnonKey !== '';
  if (hasSupabaseUrl !== hasSupabaseAnonKey) {
    issues.push({
      code: 'SUPABASE_CONFIG_PARTIAL',
      message:
        'VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY harus diisi keduanya atau dikosongkan keduanya.',
    });
  }

  // 3) Non-production deployments must not point at the production backend
  //    unless a human explicitly opts in.
  if (appEnv !== 'production' && !allowProductionBackend) {
    const firebasePointsAtProduction =
      firebaseProjectId !== '' && firebaseProjectId === PRODUCTION_FIREBASE_PROJECT_ID;
    const supabasePointsAtProduction =
      supabaseUrl !== '' && supabaseUrl.includes(PRODUCTION_SUPABASE_REF);

    if (firebasePointsAtProduction || supabasePointsAtProduction) {
      const targets = [
        firebasePointsAtProduction ? 'Firebase' : null,
        supabasePointsAtProduction ? 'Supabase' : null,
      ]
        .filter((target): target is string => target !== null)
        .join(' & ');
      issues.push({
        code: 'PRODUCTION_BACKEND_IN_NON_PRODUCTION',
        message: `Deployment "${appEnv}" tidak boleh memakai backend produksi (${targets}). Gunakan backend staging/preview atau set VITE_ALLOW_PRODUCTION_BACKEND=true secara sadar.`,
      });
    }
  }

  // 4) A production build must not run the in-memory demo CMS unless explicitly
  //    allowed (prevents shipping a mock CMS by accident).
  if (isProd && demoModeExplicit) {
    issues.push({
      code: 'DEMO_MODE_IN_PRODUCTION',
      message:
        'Production build memakai VITE_CMS_USE_FIREBASE=false (demo/in-memory). Gunakan autentikasi Firebase.',
    });
  }

  // 5) Production builds must state their environment explicitly (even when
  //    VITE_CMS_USE_FIREBASE=true). This stops a preview deployment from being
  //    silently treated as "production" by default.
  if (isProd) {
    const explicitAppEnv = isKnownAppEnv(rawAppEnv) && PRODUCTION_BUILD_APP_ENVS.includes(rawAppEnv as AppEnv);
    if (!explicitAppEnv) {
      issues.push({
        code: 'APP_ENV_NOT_EXPLICIT_IN_PRODUCTION',
        message:
          'Production build wajib menetapkan VITE_APP_ENV secara eksplisit (production|preview|staging).',
      });
    }
  }

  return { ok: issues.length === 0, issues };
}
