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
  const allowDemoMode = read(env, 'VITE_ALLOW_DEMO_MODE').toLowerCase() === 'true';

  const firebaseProjectId = read(env, 'VITE_FIREBASE_PROJECT_ID');
  const supabaseUrl = read(env, 'VITE_SUPABASE_URL');
  const supabaseAnonKey = read(env, 'VITE_SUPABASE_ANON_KEY');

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
  if (isProd && demoModeExplicit && !allowDemoMode) {
    issues.push({
      code: 'DEMO_MODE_IN_PRODUCTION',
      message:
        'Production build memakai VITE_CMS_USE_FIREBASE=false (demo/in-memory). Set VITE_ALLOW_DEMO_MODE=true hanya jika ini memang disengaja.',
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
