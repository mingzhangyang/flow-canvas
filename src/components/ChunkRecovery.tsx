import { Component, type ReactNode, useCallback, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { offersReload, type RetryableImport } from '../utils/retryable-import';

// Shared recovery for lazy chunks (the gallery route; meant for the share
// image panel too). A chunk that fails to fetch or throws while rendering
// shows the owner's failure screen with Try again, then Reload, instead of
// unmounting the whole app. Each owner writes its own messages and layout.

export type ChunkStatus = 'loading' | 'ready' | 'failed';

/** An error while the chunk renders calls onError and renders nothing, not a blank app. */
interface BoundaryProps { onError: () => void; children: ReactNode }
export class ChunkErrorBoundary extends Component<BoundaryProps, { failed: boolean }> {
  declare props: Readonly<BoundaryProps>;
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export interface RetryableChunk<T> {
  status: ChunkStatus;
  /** The module while status is 'ready'. */
  module: T | null;
  /** Failed fetches and render errors so far. */
  failures: number;
  /** True once Try again is unlikely to help; offer Reload instead. */
  needsReload: boolean;
  /** Use as the ChunkErrorBoundary key: a new value remounts it after a render error. */
  attempt: number;
  /** Fetches the chunk, or shows it again if it has already loaded. */
  load: () => void;
  /** Records a failure, e.g. from ChunkErrorBoundary's onError. */
  fail: () => void;
}

export function useRetryableChunk<T>(chunk: RetryableImport<T>): RetryableChunk<T> {
  const [status, setStatus] = useState<ChunkStatus>(() => (chunk.current() ? 'ready' : 'loading'));
  const [failures, setFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);
  // One outcome per fetch: StrictMode runs a mount effect twice, and both
  // runs share the loader's pending promise, which would count one failure twice.
  const watching = useRef<Promise<T> | null>(null);

  const fail = useCallback(() => {
    setFailures((count) => count + 1);
    setStatus('failed');
  }, []);

  const load = useCallback(() => {
    if (chunk.current()) {
      setAttempt((count) => count + 1);
      setStatus('ready');
      return;
    }
    setStatus('loading');
    const pending = chunk.load();
    if (watching.current === pending) return;
    watching.current = pending;
    pending.then(() => setStatus('ready'), fail);
  }, [chunk, fail]);

  return {
    status,
    module: status === 'ready' ? chunk.current() : null,
    failures,
    needsReload: offersReload(failures),
    attempt,
    load,
    fail,
  };
}

/** Try again while a retry can help, Reload after that. */
export function RetryOrReloadButton({ needsReload, onRetry }: { needsReload: boolean; onRetry: () => void }) {
  return needsReload ? (
    // The draft is saved as it is edited; if it can't be, the app's
    // leave-page prompt still asks before the reload.
    <Button size="sm" variant="outline" className="rounded-full" onClick={() => window.location.reload()}>Reload</Button>
  ) : (
    <Button size="sm" variant="outline" className="rounded-full" onClick={onRetry}>Try again</Button>
  );
}
