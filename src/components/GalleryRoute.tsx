import { Component, type ComponentProps, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

// FC4.2: the public gallery is a route chunk of its own.
// Not React.lazy: a chunk that fails to load (offline before the service
// worker is installed, or an old tab after a deploy) would throw to the root
// and blank the whole app, and lazy remembers the failure. Like the other
// loaders, a failure is forgotten so the next attempt fetches again.
type GalleryPageModule = typeof import('./GalleryPage');
let galleryPage: GalleryPageModule | null = null;
let galleryLoading: Promise<GalleryPageModule> | null = null;
function loadGalleryPage() {
  galleryLoading ??= import('./GalleryPage').then((module) => {
    galleryPage = module;
    return module;
  }, (error: unknown) => {
    galleryLoading = null;
    throw error;
  });
  return galleryLoading;
}

/** An error while the gallery renders shows the failure screen, not a blank app. */
interface BoundaryProps { onError: () => void; children: ReactNode }
class GalleryBoundary extends Component<BoundaryProps, { failed: boolean }> {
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

type GalleryPageProps = ComponentProps<GalleryPageModule['GalleryPage']>;

export function GalleryRoute(props: GalleryPageProps) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>(() => (galleryPage ? 'ready' : 'loading'));
  // Some engines (Firefox, Safari, older Chromium) remember a failed module
  // fetch for the page's lifetime, so a second failure offers a reload.
  const [failures, setFailures] = useState(0);
  // A new key remounts the boundary when Try again follows a render error.
  const [attempt, setAttempt] = useState(0);
  // One outcome per fetch: StrictMode runs the mount effect twice, and both
  // runs share the loader's pending promise, which would count one failure twice.
  const watching = useRef<Promise<GalleryPageModule> | null>(null);

  const load = useCallback(() => {
    if (galleryPage) {
      setAttempt((count) => count + 1);
      return setState('ready');
    }
    setState('loading');
    const pending = loadGalleryPage();
    if (watching.current === pending) return;
    watching.current = pending;
    pending.then(
      () => setState('ready'),
      () => {
        setFailures((count) => count + 1);
        setState('failed');
      },
    );
  }, []);

  useEffect(() => {
    if (!galleryPage) load();
  }, [load]);

  const Page = state === 'ready' ? galleryPage?.GalleryPage : undefined;
  if (Page) {
    return (
      <GalleryBoundary
        key={attempt}
        onError={() => {
          setFailures((count) => count + 1);
          setState('failed');
        }}
      >
        <Page {...props} />
      </GalleryBoundary>
    );
  }

  if (state === 'failed') {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-background px-4 text-foreground">
        <section
          data-testid="gallery-failed"
          aria-labelledby="gallery-failed-title"
          className="w-full max-w-md space-y-4 rounded-fc-lg border border-border/70 bg-background/95 p-5 shadow-lg"
        >
          <h1 id="gallery-failed-title" className="text-base font-semibold">Gallery</h1>
          <p role="alert" className="text-sm text-muted-foreground">
            {failures < 2
              ? 'The gallery couldn\'t open. Check your connection and try again. Your diagram is safe.'
              : 'The gallery still couldn\'t open. Reload the page to load it again. Your diagram is safe.'}
          </p>
          <div className="flex flex-wrap gap-2">
            {failures < 2 ? (
              <Button size="sm" variant="outline" className="rounded-full" onClick={load}>Try again</Button>
            ) : (
              // The draft is saved as it is edited; if it can't be, the
              // app's leave-page prompt still asks before the reload.
              <Button size="sm" variant="outline" className="rounded-full" onClick={() => window.location.reload()}>Reload</Button>
            )}
            <Button size="sm" className="rounded-full" onClick={() => props.onNavigate('/')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to editor
            </Button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background" aria-busy="true">
      <p role="status" className="text-xs text-muted-foreground">Opening gallery…</p>
    </main>
  );
}
