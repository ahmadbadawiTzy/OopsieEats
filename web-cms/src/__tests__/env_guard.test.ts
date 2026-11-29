import { describe, expect, it } from 'vitest';
import {
  PRODUCTION_FIREBASE_PROJECT_ID,
  PRODUCTION_SUPABASE_REF,
  getAppEnv,
  validateRuntimeConfig,
} from '../core/env';

/**
 * Pure unit tests for the runtime configuration guard.
 * No network, no Firebase/Supabase SDK — only the validation contract.
 */

const VALID_FIREBASE = {
  VITE_FIREBASE_API_KEY: 'test-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'test-project.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: 'test-project-id',
  VITE_FIREBASE_APP_ID: '1:000:web:test',
};

function codes(result: ReturnType<typeof validateRuntimeConfig>): string[] {
  return result.issues.map((issue) => issue.code);
}

describe('getAppEnv', () => {
  it('reads a known VITE_APP_ENV value', () => {
    expect(getAppEnv({ VITE_APP_ENV: 'staging' }, false)).toBe('staging');
  });

  it('defaults to production for production builds and development otherwise', () => {
    expect(getAppEnv({}, true)).toBe('production');
    expect(getAppEnv({}, false)).toBe('development');
  });

  it('falls back when VITE_APP_ENV is unknown', () => {
    expect(getAppEnv({ VITE_APP_ENV: 'prod' }, false)).toBe('development');
  });
});

describe('validateRuntimeConfig — fail-closed basics', () => {
  it('rejects a production build with no environment variables at all', () => {
    const result = validateRuntimeConfig({}, true);

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('FIREBASE_CONFIG_MISSING');
    expect(codes(result)).toContain('APP_ENV_NOT_EXPLICIT_IN_PRODUCTION');
  });

  it('rejects live Firebase when required keys are missing', () => {
    const result = validateRuntimeConfig(
      {
        VITE_APP_ENV: 'preview',
        VITE_CMS_USE_FIREBASE: 'true',
        VITE_FIREBASE_API_KEY: 'only-a-key',
      },
      false,
    );

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('FIREBASE_CONFIG_MISSING');
    const message = result.issues.find((i) => i.code === 'FIREBASE_CONFIG_MISSING')?.message ?? '';
    // Missing keys are named, but never values.
    expect(message).toContain('VITE_FIREBASE_PROJECT_ID');
    expect(message).not.toContain('only-a-key');
  });

  it('rejects a half-configured Supabase client', () => {
    const result = validateRuntimeConfig(
      { ...VALID_FIREBASE, VITE_APP_ENV: 'preview', VITE_SUPABASE_URL: 'https://staging.supabase.co' },
      false,
    );

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('SUPABASE_CONFIG_PARTIAL');
  });

  it('accepts a complete, non-production configuration', () => {
    const result = validateRuntimeConfig(
      {
        ...VALID_FIREBASE,
        VITE_APP_ENV: 'preview',
        VITE_CMS_USE_FIREBASE: 'true',
        VITE_SUPABASE_URL: 'https://stagingref.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_staging',
      },
      false,
    );

    expect(result).toEqual({ ok: true, issues: [] });
  });
});

describe('validateRuntimeConfig — production backend isolation', () => {
  it('rejects the production Firebase project in a preview deployment', () => {
    const result = validateRuntimeConfig(
      {
        ...VALID_FIREBASE,
        VITE_FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID,
        VITE_APP_ENV: 'preview',
        VITE_CMS_USE_FIREBASE: 'true',
      },
      false,
    );

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('PRODUCTION_BACKEND_IN_NON_PRODUCTION');
  });

  it('rejects the production Supabase URL in a staging deployment', () => {
    const result = validateRuntimeConfig(
      {
        ...VALID_FIREBASE,
        VITE_APP_ENV: 'staging',
        VITE_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_x',
      },
      false,
    );

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('PRODUCTION_BACKEND_IN_NON_PRODUCTION');
  });

  it('allows a non-production deploy to opt in explicitly', () => {
    const result = validateRuntimeConfig(
      {
        ...VALID_FIREBASE,
        VITE_FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID,
        VITE_APP_ENV: 'preview',
        VITE_CMS_USE_FIREBASE: 'true',
        VITE_ALLOW_PRODUCTION_BACKEND: 'true',
      },
      false,
    );

    expect(result.ok).toBe(true);
  });

  it('does not block the production backend when appEnv is production', () => {
    const result = validateRuntimeConfig(
      {
        ...VALID_FIREBASE,
        VITE_FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID,
        VITE_APP_ENV: 'production',
        VITE_CMS_USE_FIREBASE: 'true',
        VITE_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_prod',
      },
      true,
    );

    expect(result.ok).toBe(true);
  });
});

describe('validateRuntimeConfig — production demo mode guard', () => {
  const prodBase = {
    ...VALID_FIREBASE,
    VITE_FIREBASE_PROJECT_ID: PRODUCTION_FIREBASE_PROJECT_ID,
    VITE_APP_ENV: 'production',
  };

  it('rejects VITE_CMS_USE_FIREBASE=false in a production build', () => {
    const result = validateRuntimeConfig({ ...prodBase, VITE_CMS_USE_FIREBASE: 'false' }, true);

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('DEMO_MODE_IN_PRODUCTION');
  });

  it('rejects demo mode in production even with VITE_ALLOW_DEMO_MODE=true', () => {
    const result = validateRuntimeConfig(
      {
        ...prodBase,
        VITE_CMS_USE_FIREBASE: 'false',
        VITE_ALLOW_DEMO_MODE: 'true',
      },
      true,
    );

    expect(result.ok).toBe(false);
  });

  it('requires an explicit VITE_APP_ENV in production builds even when live Firebase is requested', () => {
    const result = validateRuntimeConfig(
      { ...VALID_FIREBASE, VITE_CMS_USE_FIREBASE: 'true' },
      true,
    );

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('APP_ENV_NOT_EXPLICIT_IN_PRODUCTION');
  });

  it('requires an explicit VITE_APP_ENV in production builds without live Firebase', () => {
    const result = validateRuntimeConfig(
      { ...VALID_FIREBASE, VITE_CMS_USE_FIREBASE: 'false', VITE_ALLOW_DEMO_MODE: 'true' },
      true,
    );

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('APP_ENV_NOT_EXPLICIT_IN_PRODUCTION');
  });

  it('accepts a fully valid production configuration', () => {
    const result = validateRuntimeConfig(
      {
        ...prodBase,
        VITE_CMS_USE_FIREBASE: 'true',
        VITE_SUPABASE_URL: `https://${PRODUCTION_SUPABASE_REF}.supabase.co`,
        VITE_SUPABASE_ANON_KEY: 'sb_publishable_prod',
      },
      true,
    );

    expect(result.ok).toBe(true);
    expect(result.issues).toHaveLength(0);
  });
});
