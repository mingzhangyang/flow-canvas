// A lazy chunk that can be fetched again after a failure.
//
// React.lazy and a bare `import()` promise both remember a rejected fetch, so
// a chunk that failed once (offline before the service worker is installed, or
// an old tab after a deploy) could never load without a reload. This keeps one
// fetch in flight, remembers the module once it arrives, and forgets a failure
// so the next load() fetches again.
//
// The caller passes the `import('./x')` thunk, so the dynamic import stays a
// string literal in the module that owns the chunk (see architecture.test.ts).
// Some engines (Firefox, Safari, older Chromium) still answer a repeat fetch
// from their own memory of the failure until the page reloads; see
// offersReload below.

export interface RetryableImport<T> {
  /** The pending or finished fetch; a failed fetch is replaced on the next call. */
  load(): Promise<T>;
  /** The module, once it has loaded; null before then. */
  current(): T | null;
  /** Starts the fetch early and ignores a failure; load() reports it later. */
  prefetch(): void;
}

export function createRetryableImport<T>(importer: () => Promise<T>): RetryableImport<T> {
  let loaded: T | null = null;
  let pending: Promise<T> | null = null;
  const load = () => {
    pending ??= importer().then((module) => {
      loaded = module;
      return module;
    }, (error: unknown) => {
      pending = null;
      throw error;
    });
    return pending;
  };
  return {
    load,
    current: () => loaded,
    prefetch: () => { load().catch(() => {}); },
  };
}

/**
 * After this many failures a recovery screen offers Reload instead of Try
 * again: the engines that remember a failed module fetch keep failing until
 * the page reloads.
 */
export const FAILURES_BEFORE_RELOAD = 2;

export const offersReload = (failures: number) => failures >= FAILURES_BEFORE_RELOAD;
