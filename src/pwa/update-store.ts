// FC4.4: what the service worker has told the page. A tiny external store in
// the entry; the registration itself (workbox-window) is a lazy chunk
// (pwa/register.ts) loaded after the page has loaded.

export interface PwaStatus {
  /** A new version is installed and waits for the user to reload. */
  needRefresh: boolean;
  /**
   * Another window activated the new version. This page keeps running the
   * version it loaded until the user reloads it; it is never reloaded for
   * them, because windows on the same route share one draft key.
   */
  updatedElsewhere: boolean;
  /** The app shell is cached: the app now opens without a network. */
  offlineReady: boolean;
  /** Autosave failed, so a reload would lose the draft (workspace.volatile). */
  draftAtRisk: boolean;
}

type Listener = () => void;

let status: PwaStatus = { needRefresh: false, updatedElsewhere: false, offlineReady: false, draftAtRisk: false };
let applyUpdate: (() => Promise<void>) | null = null;
// Set only in the window where the user chose Reload.
let reloadRequested = false;
const listeners = new Set<Listener>();

export const pwaStatus = {
  get: () => status,
  subscribe(listener: Listener) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  set(patch: Partial<PwaStatus>) {
    if (Object.entries(patch).every(([key, value]) => status[key as keyof PwaStatus] === value)) return;
    status = { ...status, ...patch };
    listeners.forEach((listener) => listener());
  },
  /** Set by pwa/register.ts once the service worker is registered. */
  setUpdater(update: () => Promise<void>) {
    applyUpdate = update;
  },
  /**
   * The user chose Reload in this window: activate the waiting version (this
   * window reloads when it takes control, see `onNewVersionActive`), or, if
   * another window already activated it, just reload. The editor flushes
   * unsynced text on beforeunload.
   */
  async update() {
    reloadRequested = true;
    if (status.updatedElsewhere) {
      window.location.reload();
      return;
    }
    await applyUpdate?.();
  },
  /** The new version controls this page: reload only if this page asked. */
  onNewVersionActive() {
    if (reloadRequested) window.location.reload();
    else pwaStatus.set({ needRefresh: false, updatedElsewhere: true });
  },
  /**
   * Whether a reload is the user's own update choice. The lost-draft warning
   * on beforeunload stays quiet then, because the user already confirmed it.
   */
  reloadingForUpdate: () => reloadRequested,
};
