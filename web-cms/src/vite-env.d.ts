/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Explicit deployment environment. Required for production builds. */
  readonly VITE_APP_ENV?: 'production' | 'preview' | 'staging' | 'development';
  /** Opt-in escape hatch to allow a non-production deploy to use production backend. */
  readonly VITE_ALLOW_PRODUCTION_BACKEND?: string;
  /** Opt-in escape hatch to allow the in-memory demo CMS in a production build. */
  readonly VITE_ALLOW_DEMO_MODE?: string;

  readonly VITE_CMS_USE_FIREBASE?: string;

  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MEASUREMENT_ID?: string;

  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
