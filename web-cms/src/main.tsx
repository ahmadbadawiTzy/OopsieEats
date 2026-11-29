import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { validateRuntimeConfig } from './core/env';
import { FirebaseCmsDataService, InMemoryCmsDataService } from './services/cmsRepository';
import './styles/neo-cms.css';

// Fail-closed runtime guard: validate the environment BEFORE constructing any
// service. An invalid config must never reach Firebase/Supabase.
const runtimeConfig = validateRuntimeConfig();

const root = ReactDOM.createRoot(document.getElementById('root')!);

if (!runtimeConfig.ok) {
  root.render(<main role="alert">OopsieEats CMS sedang tidak tersedia. Hubungi pengelola.</main>);
} else {
  const localSimulation = import.meta.env.DEV && import.meta.env.VITE_CMS_USE_FIREBASE !== 'true';
  const service = localSimulation ? new InMemoryCmsDataService() : new FirebaseCmsDataService();
  root.render(<React.StrictMode><App service={service} /></React.StrictMode>);
}
