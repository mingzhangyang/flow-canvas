import { type ComponentProps, useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createRetryableImport } from '../utils/retryable-import';
import { ChunkErrorBoundary, RetryOrReloadButton, useRetryableChunk } from './ChunkRecovery';

// FC4.2: the public gallery is a route chunk of its own.
// Not React.lazy: a chunk that fails to load (offline before the service
// worker is installed, or an old tab after a deploy) would throw to the root
// and blank the whole app, and lazy remembers the failure. The shared
// retryable loader forgets a failure so Try again fetches again.
const galleryChunk = createRetryableImport(() => import('./GalleryPage'));

type GalleryPageProps = ComponentProps<typeof import('./GalleryPage')['GalleryPage']>;

export function GalleryRoute(props: GalleryPageProps) {
  const gallery = useRetryableChunk(galleryChunk);
  const { load } = gallery;

  useEffect(() => {
    if (!galleryChunk.current()) load();
  }, [load]);

  const Page = gallery.module?.GalleryPage;
  if (Page) {
    return (
      <ChunkErrorBoundary key={gallery.attempt} onError={gallery.fail}>
        <Page {...props} />
      </ChunkErrorBoundary>
    );
  }

  if (gallery.status === 'failed') {
    return (
      <main className="flex min-h-[100dvh] items-center justify-center bg-background px-4 text-foreground">
        <section
          data-testid="gallery-failed"
          aria-labelledby="gallery-failed-title"
          className="w-full max-w-md space-y-4 rounded-fc-lg border border-border/70 bg-background/95 p-5 shadow-lg"
        >
          <h1 id="gallery-failed-title" className="text-base font-semibold">Gallery</h1>
          <p role="alert" className="text-sm text-muted-foreground">
            {gallery.needsReload
              ? 'The gallery still couldn\'t open. Reload the page to load it again. Your diagram is safe.'
              : 'The gallery couldn\'t open. Check your connection and try again. Your diagram is safe.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <RetryOrReloadButton needsReload={gallery.needsReload} onRetry={load} />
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
