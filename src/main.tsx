import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { planConnectedAuthStartup } from './services/auth/bootstrapPolicy';
import { LOCAL_DEMO, type AppStartup } from './services/runtimeMode';
import './index.css';

declare const __DESCIP_PUBLIC_AUTH_CONFIG__: unknown;

// The original Garden Kitchen application is the only UI. Production builds
// gate it behind real Supabase auth (fail-closed without a valid public
// config); only the local demo mode uses the prototype's fixture accounts.
const startup: AppStartup = LOCAL_DEMO
  ? { kind: 'demo' }
  : planConnectedAuthStartup({
      href: window.location.href,
      config: __DESCIP_PUBLIC_AUTH_CONFIG__,
      getStorage: () => window.sessionStorage,
      replaceLocation: (path) => window.history.replaceState(null, '', path),
    });

createRoot(document.getElementById('root')!).render(<App startup={startup} />);
