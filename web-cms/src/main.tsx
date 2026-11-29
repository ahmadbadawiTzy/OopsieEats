import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { validateRuntimeConfig } from './core/env';
import type { RuntimeConfigIssue } from './core/env';
import { FirebaseCmsDataService, InMemoryCmsDataService } from './services/cmsRepository';
import './styles/neo-cms.css';

// Fail-closed runtime guard: validate the environment BEFORE constructing any
// service. An invalid config must never reach Firebase/Supabase.
const runtimeConfig = validateRuntimeConfig();

// Semantics of VITE_CMS_USE_FIREBASE are unchanged: "true" forces live Firebase,
// "false" forces the in-memory demo service, and production builds default to
// live Firebase only when the flag is unset. Unlike before, the fallback is
// safe because `validateRuntimeConfig` rejects missing/ambiguous configuration.
const useLiveFirebase =
  import.meta.env.VITE_CMS_USE_FIREBASE === 'true' ||
  (import.meta.env.PROD && import.meta.env.VITE_CMS_USE_FIREBASE !== 'false');

function ConfigErrorScreen({ issues }: { issues: RuntimeConfigIssue[] }) {
  return (
    <div
      role="alert"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: '#0f172a',
        color: '#e2e8f0',
        fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '640px',
          border: '1px solid #334155',
          borderRadius: '16px',
          padding: '28px',
          background: '#111c33',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.35)',
        }}
      >
        <p style={{ margin: 0, fontSize: '13px', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#f59e0b' }}>
          OopsieEats Web CMS
        </p>
        <h1 style={{ margin: '10px 0 8px', fontSize: '24px', lineHeight: 1.25 }}>
          Konfigurasi environment tidak valid
        </h1>
        <p style={{ margin: '0 0 20px', color: '#94a3b8', lineHeight: 1.6 }}>
          Aplikasi dihentikan sebelum melakukan panggilan backend apa pun (fail-closed).
          Perbaiki environment variables di Vercel Project Settings, lalu deploy ulang.
        </p>
        <ul style={{ margin: 0, paddingLeft: '20px', display: 'grid', gap: '12px' }}>
          {issues.map((issue) => (
            <li key={issue.code} style={{ lineHeight: 1.55 }}>
              <code style={{ color: '#fbbf24', fontSize: '12px' }}>{issue.code}</code>
              <div style={{ color: '#e2e8f0' }}>{issue.message}</div>
            </li>
          ))}
        </ul>
        <p style={{ margin: '22px 0 0', fontSize: '13px', color: '#94a3b8', lineHeight: 1.6 }}>
          Preview/staging tidak boleh memakai backend produksi kecuali
          <code style={{ margin: '0 4px', color: '#fbbf24' }}>VITE_ALLOW_PRODUCTION_BACKEND=true</code>
          di-set secara sadar. Lihat <code style={{ color: '#fbbf24' }}>docs/DEPLOYMENT_VERCEL.md</code>.
        </p>
      </div>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root')!);

if (!runtimeConfig.ok) {
  root.render(
    <React.StrictMode>
      <ConfigErrorScreen issues={runtimeConfig.issues} />
    </React.StrictMode>,
  );
} else {
  const service = useLiveFirebase ? new FirebaseCmsDataService() : new InMemoryCmsDataService();

  root.render(
    <React.StrictMode>
      <App service={service} />
    </React.StrictMode>,
  );
}
