import { useEffect, useMemo, useState } from 'react';
import { Copy, Download, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getGalleryDiagram, listGalleryDiagrams, type GalleryDiagramDetail, type GalleryDiagramSummary } from '../api/gallery';

interface GalleryPanelProps {
  onLoadDiagram: (diagram: GalleryDiagramDetail) => boolean;
  onStatusChange: (message: string) => void;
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

export function GalleryPanel({ onLoadDiagram, onStatusChange }: GalleryPanelProps) {
  const [items, setItems] = useState<GalleryDiagramSummary[]>([]);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [loadingDiagramId, setLoadingDiagramId] = useState('');

  const hasItems = items.length > 0;
  const trimmedQuery = query.trim();

  const emptyMessage = useMemo(() => {
    if (trimmedQuery) {
      return 'No diagrams match your search.';
    }
    return 'Gallery is empty. Publish your first diagram from the menu.';
  }, [trimmedQuery]);

  const loadList = async () => {
    setIsLoading(true);
    setError('');
    try {
      const payload = await listGalleryDiagrams({ q: trimmedQuery || undefined, limit: 40 });
      setItems(payload.items);
    } catch (err: any) {
      setError(err?.message || 'Failed to load gallery.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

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
    if (loadingDiagramId) return;

    setLoadingDiagramId(id);
    try {
      const diagram = await getGalleryDiagram(id);
      const loaded = onLoadDiagram(diagram);
      if (loaded) {
        onStatusChange(`Loaded "${diagram.title}" from gallery`);
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to load diagram');
    } finally {
      setLoadingDiagramId('');
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 pb-1">
      <section className="fc-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by title or description"
              className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <Button size="sm" variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10" onClick={() => void loadList()}>
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Public gallery stored in D1. Click any card to load it into the editor.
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
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item.id} className="fc-surface fc-brand-wash p-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 break-words text-sm font-semibold tracking-tight">{item.title}</h3>
                <span className="fc-chip bg-muted text-muted-foreground">{item.id}</span>
              </div>
              <p className="mt-1 min-h-8 break-words text-xs text-muted-foreground">{item.description || 'No description'}</p>

              <pre className="mt-2 max-h-28 overflow-auto rounded-md border bg-background/70 p-2 text-[11px] text-muted-foreground">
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
      ) : (
        <section className="fc-surface-soft p-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </section>
      )}
    </div>
  );
}
