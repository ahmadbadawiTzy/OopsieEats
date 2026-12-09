import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { validateRuntimeConfig } from './src/core/env';

const publicKeys = new Set([
  'VITE_APP_ENV', 'VITE_CMS_USE_FIREBASE', 'VITE_ALLOW_PRODUCTION_BACKEND',
  'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_STORAGE_BUCKET', 'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_MEASUREMENT_ID', 'VITE_FIREBASE_APP_CHECK_SITE_KEY',
  'VITE_FIREBASE_APP_CHECK_PROVIDER',
]);

const isPlatformKey = (key: string) =>
  key === 'VITE_USER_NODE_ENV' || key.startsWith('VITE_VERCEL_');

const PRIVATE_SECRET_PATTERN =
  /(BEGIN\s+[A-Z ]*PRIVATE\s+KEY|gserviceaccount\.com|"private_key"|"type"\s*:\s*"service_account")/i;

function checkClientEnvironment(mode: string) {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const unexpected = Object.keys(env).filter(key => !publicKeys.has(key) && !isPlatformKey(key));
  if (unexpected.length > 0) {
    throw new Error(`Unexpected public environment variable: ${unexpected.join(', ')}. Review VITE_* names before building.`);
  }
  for (const [envKey, envVal] of Object.entries(env)) {
    if (typeof envVal === 'string' && PRIVATE_SECRET_PATTERN.test(envVal)) {
      throw new Error(`Refusing to bundle private credential material detected in ${envKey}.`);
    }
  }
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (key && !key.startsWith('sb_publishable_')) {
    let role;
    try {
      role = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString()).role;
    } catch { /* Fail closed on malformed keys. */ }
    if (role !== 'anon') throw new Error('Supabase requires a publishable or legacy anon key.');
  }
  if (process.env.VERCEL === '1') {
    const target = process.env.VERCEL_ENV;
    const validTarget = target === 'production'
      ? env.VITE_APP_ENV === 'production'
      : ['preview', 'staging'].includes(env.VITE_APP_ENV);
    const config = validateRuntimeConfig(env, true);
    if (!validTarget || !config.ok || !key || !env.VITE_SUPABASE_URL ||
        (target !== 'production' && env.VITE_ALLOW_PRODUCTION_BACKEND === 'true')) {
      throw new Error('Deployment target or public Firebase/Storage configuration is invalid.');
    }
  }
}

export default defineConfig(({ mode, command }) => {
  if (command === 'build') checkClientEnvironment(mode);
  return {
    plugins: [react()],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/firebase') || id.includes('node_modules/@firebase')) {
              return 'vendor-firebase';
            }
            if (id.includes('node_modules/@supabase')) {
              return 'vendor-supabase';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) {
              return 'vendor-react';
            }
            return undefined;
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/testSetup.ts'],
      css: true,
    },
  };
});
