import { registerSW } from 'virtual:pwa-register';
import { pwaStatus } from './update-store';

// FC4.4: registers the service worker (production builds only; see main.tsx).
// Loaded as its own chunk after the page's load event, so workbox-window is not
// in the entry bundle and registration never competes with the first render.

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
const MIN_CHECK_GAP_MS = 5 * 60 * 1000;

export function registerServiceWorker() {
  const update = registerSW({
    onNeedRefresh: () => pwaStatus.set({ needRefresh: true }),
    onOfflineReady: () => pwaStatus.set({ offlineReady: true }),
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // Long-lived tabs and installed apps also look for new versions: hourly,
      // and when the app comes back to the foreground (at most every 5 min).
      let lastCheck = Date.now();
      const check = () => {
        if (!navigator.onLine || registration.installing) return;
        lastCheck = Date.now();
        registration.update().catch(() => {});
      };
      window.setInterval(check, UPDATE_INTERVAL_MS);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > MIN_CHECK_GAP_MS) check();
      });
    },
    onRegisterError() {
      // Private windows and some embedded browsers refuse service workers;
      // the app keeps working online as before.
    },
  });
  pwaStatus.setUpdater(() => update(true));
}
