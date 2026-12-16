import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useLatestRequest } from '../hooks/useLatestRequest';
import { Copy, Download, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getGalleryDiagram, listGalleryDiagrams, type GalleryDiagramDetail, type GalleryDiagramSummary } from '../api/gallery';

interface GalleryPanelProps {
  onLoadDiagram: (diagram: GalleryDiagramDetail) => boolean;
  onStatusChange: (message: string) => void;
  variant?: 'panel' | 'page';
}

function formatTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function GalleryPanel({ onLoadDiagram, onStatusChange, variant = 'panel' }: GalleryPanelProps) {
  const [items, setItems] = useState<GalleryDiagramSummary[]>([]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [loadingDiagramId, setLoadingDiagramId] = useState('');

  const isPage = variant === 'page';
  const hasItems = items.length > 0;
  const beginRequest = useLatestRequest();
  const submittedQuery = useRef('');
  const listLimit = isPage ? 24 : 40;

  const emptyMessage = submittedQuery.current
    ? 'No diagrams match your search.'
    : isPage
      ? 'Gallery is empty. Publish a diagram from the editor to start building the collection.'
      : 'Gallery is empty. Publish your first diagram from the menu.';

  const loadList = async (targetPage = 1, append = false) => {
    const isCurrent = beginRequest();
    if (!append) {
      submittedQuery.current = query.trim();
      setItems([]);
      setHasMore(false);
    }
    setLoadingDiagramId('');
    setIsLoading(true);
    setError('');
    try {
      const payload = await listGalleryDiagrams({ q: submittedQuery.current || undefined, limit: listLimit, page: targetPage });
      if (!isCurrent()) return;
      setItems((prev) => append ? [...prev, ...payload.items] : payload.items);
      setPage(payload.page);
      setHasMore(payload.hasMore);
    } catch (err: any) {
      if (isCurrent()) setError(err?.message || 'Failed to load gallery.');
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void loadList(1, false);
  };

  const handleCopyShareLink = async (id: string) => {
    const link = `${window.location.origin}/d/${id}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(link);
        onStatusChange('Gallery link copied');
        return;
      }
      throw new Error('Clipboard unavailable');
    } catch {
      window.prompt('Copy this gallery link:', link);
      onStatusChange('Gallery link opened in prompt');
    }
  };

  const handleLoadDiagram = async (id: string) => {
    setLoadingDiagramId(id);
    const isCurrent = beginRequest();
    try {
      const diagram = await getGalleryDiagram(id);
      if (!isCurrent()) return;
      const loaded = onLoadDiagram(diagram);
      if (loaded) {
        onStatusChange(`Loaded "${diagram.title}" from gallery`);
      }
    } catch (err: any) {
      if (isCurrent()) onStatusChange(err?.message || 'Failed to load diagram');
    } finally {
      if (isCurrent()) setLoadingDiagramId('');
    }
  };

  return (
    <div className={`mx-auto w-full space-y-3 pb-1 ${isPage ? 'max-w-7xl' : 'max-w-3xl'}`}>
      <section className={`${isPage ? 'fc-surface p-4 sm:p-5' : 'fc-surface p-3'}`}>
        <form className="flex flex-wrap items-center gap-2" onSubmit={handleSearchSubmit}>
          <div className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by title or description"
              className={`${isPage ? 'h-10' : 'h-9'} w-full rounded-lg border border-input bg-background pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50`}
            />
          </div>
          <Button type="submit" size={isPage ? 'default' : 'sm'} variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10">
            <Search className="h-3.5 w-3.5" />
            Search
          </Button>
          <Button type="button" size={isPage ? 'default' : 'sm'} variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10" onClick={() => void loadList(1, false)}>
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </form>
        <p className="mt-2 text-xs text-muted-foreground">
          {isPage
            ? 'Use Load to open a gallery diagram in the editor, or copy a permanent link for sharing.'
            : 'Public gallery stored in D1. Click Load to open a diagram in the editor.'}
        </p>
      </section>

      {error ? (
        <section className="fc-surface-soft border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </section>
      ) : null}

      {isLoading ? (
        <section className="fc-surface-soft p-6 text-center text-sm text-muted-foreground">Loading gallery...</section>
      ) : hasItems ? (
        <>
          <section className={`grid gap-3 ${isPage ? 'sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
            {items.map((item) => (
              <article key={item.id} className={`fc-surface fc-brand-wash flex flex-col transition-transform duration-200 hover:-translate-y-1 ${isPage ? 'p-4' : 'p-3'}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className={`min-w-0 break-words font-semibold tracking-tight ${isPage ? 'text-base' : 'text-sm'}`}>{item.title}</h3>
                <span className="fc-chip bg-muted text-muted-foreground">{item.id}</span>
              </div>
              <p className={`mt-1 break-words text-muted-foreground ${isPage ? 'min-h-10 text-sm' : 'min-h-8 text-xs'}`}>{item.description || 'No description'}</p>

              <pre className={`mt-2 overflow-auto rounded-md border bg-background/70 p-2 text-[11px] text-muted-foreground ${isPage ? 'max-h-36 flex-1' : 'max-h-28'}`}>
                {item.previewCode}
              </pre>

              <div className="mt-2 flex flex-wrap gap-1">
                {item.tags.length > 0 ? item.tags.map((tag) => (
                  <span key={tag} className="fc-chip bg-primary/12 text-primary">#{tag}</span>
                )) : <span className="text-[11px] text-muted-foreground">No tags</span>}
              </div>

              <p className="mt-2 text-[11px] text-muted-foreground">Updated {formatTimestamp(item.updatedAt)}</p>

              <div className="mt-3 flex gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  className="flex-1 bg-background/85 hover:bg-primary/10"
                  onClick={() => void handleLoadDiagram(item.id)}
                  disabled={loadingDiagramId === item.id}
                >
                  <Download className="h-3 w-3" />
                  {loadingDiagramId === item.id ? 'Loading...' : 'Load'}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  className="flex-1 bg-background/85 hover:bg-primary/10"
                  onClick={() => void handleCopyShareLink(item.id)}
                >
                  <Copy className="h-3 w-3" />
                  Copy Link
                </Button>
              </div>
              </article>
            ))}
          </section>

          {hasMore ? (
            <div className="flex justify-center pt-2">
              <Button variant="outline" disabled={isLoading} onClick={() => void loadList(page + 1, true)}>
                <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                {isLoading ? 'Loading...' : 'Load More'}
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <section className="fc-surface-soft p-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </section>
      )}
    </div>
  );
}
