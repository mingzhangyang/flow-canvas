import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {setupAnalytics} from './analytics';
import {UpdatePrompt} from './components/UpdatePrompt';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <UpdatePrompt />
  </StrictMode>,
);

// FC4.4: the service worker exists only in production builds (pwa.config.ts).
// It is registered after load, from a lazy chunk.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => { void import('./pwa/register').then((module) => module.registerServiceWorker()); };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}

// Visits to the public site are counted after load too (see analytics.ts).
if (import.meta.env.PROD) {
  if (document.readyState === 'complete') setupAnalytics();
  else window.addEventListener('load', setupAnalytics, { once: true });
}
