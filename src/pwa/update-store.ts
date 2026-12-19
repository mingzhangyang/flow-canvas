// FC4.4: what the service worker has told the page. A tiny external store in
// the entry; the registration itself (workbox-window) is a lazy chunk
// (pwa/register.ts) loaded after the page has loaded.

export interface PwaStatus {
  /** A new version is installed and waits for the user to reload. */
  needRefresh: boolean;
  /** The app shell is cached: the app now opens without a network. */
  offlineReady: boolean;
}

type Listener = () => void;

let status: PwaStatus = { needRefresh: false, offlineReady: false };
let applyUpdate: (() => Promise<void>) | null = null;
const listeners = new Set<Listener>();

export const pwaStatus = {
  get: () => status,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  set(patch: Partial<PwaStatus>) {
    status = { ...status, ...patch };
    listeners.forEach((listener) => listener());
  },
  /** Set by pwa/register.ts once the service worker is registered. */
  setUpdater(update: () => Promise<void>) {
    applyUpdate = update;
  },
  /**
   * Activates the waiting version; the page reloads when it takes control.
   * The editor flushes unsynced text on beforeunload, and the unsaved-changes
   * guard still applies.
   */
  async update() {
    await applyUpdate?.();
  },
};
