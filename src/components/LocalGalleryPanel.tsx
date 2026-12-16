import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLatestRequest } from '../hooks/useLatestRequest';
import { Copy, Download, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { deleteLocalDiagram, getLocalDiagram, listLocalDiagrams, type LocalDiagram, type LocalDiagramSummary } from '../utils/local-gallery';

interface LocalGalleryPanelProps {
  currentLocalDiagramId: string | null;
  onLoadDiagram: (diagram: LocalDiagram) => boolean;
  onSaveCurrent: () => Promise<LocalDiagram | null>;
  onDuplicateCurrent: () => Promise<LocalDiagram | null>;
  onLocalDiagramDeleted: (id: string) => void;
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

export function LocalGalleryPanel({
  currentLocalDiagramId,
  onLoadDiagram,
  onSaveCurrent,
  onDuplicateCurrent,
  onLocalDiagramDeleted,
  onStatusChange,
}: LocalGalleryPanelProps) {
  const [items, setItems] = useState<LocalDiagramSummary[]>([]);
  const [query, setQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [busyDiagramId, setBusyDiagramId] = useState('');

  const beginRequest = useLatestRequest();
  const submittedQuery = useRef('');
  const hasItems = items.length > 0;
  const currentItem = useMemo(
    () => currentLocalDiagramId ? items.find((item) => item.id === currentLocalDiagramId) : null,
    [currentLocalDiagramId, items],
  );

  const emptyMessage = submittedQuery.current
    ? 'No local diagrams match your search.'
    : 'Local library is empty. Save the current diagram to keep a private browser copy.';

  const loadList = async (search = submittedQuery.current) => {
    submittedQuery.current = search;
    const isCurrent = beginRequest();
    setIsLoading(true);
    setError('');
    try {
      const localItems = await listLocalDiagrams({ q: search || undefined });
      if (isCurrent()) setItems(localItems);
    } catch (err: any) {
      if (isCurrent()) setError(err?.message || 'Failed to load local library.');
    } finally {
      if (isCurrent()) setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, []);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void loadList(query.trim());
  };

  const handleSaveCurrent = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const saved = await onSaveCurrent();
      if (saved) {
        onStatusChange(`Saved "${saved.title}" locally`);
        await loadList();
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to save locally');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDuplicateCurrent = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const saved = await onDuplicateCurrent();
      if (saved) {
        onStatusChange(`Saved "${saved.title}" locally`);
        await loadList();
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to save locally');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadDiagram = async (id: string) => {
    if (busyDiagramId) return;
    setBusyDiagramId(id);
    const isCurrent = beginRequest();
    try {
      const diagram = await getLocalDiagram(id);
      if (!isCurrent()) return;
      const loaded = onLoadDiagram(diagram);
      if (loaded) {
        onStatusChange(`Loaded "${diagram.title}" from local library`);
      }
    } catch (err: any) {
      if (isCurrent()) onStatusChange(err?.message || 'Failed to load local diagram');
    } finally {
      setBusyDiagramId('');
    }
  };

  const handleCopyDiagram = async (id: string) => {
    if (busyDiagramId) return;
    setBusyDiagramId(id);
    try {
      const diagram = await getLocalDiagram(id);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(diagram.code);
        onStatusChange('Local diagram code copied');
      } else {
        window.prompt('Copy this Mermaid code:', diagram.code);
        onStatusChange('Local diagram code opened in prompt');
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to copy local diagram');
    } finally {
      setBusyDiagramId('');
    }
  };

  const handleDeleteDiagram = async (item: LocalDiagramSummary) => {
    if (busyDiagramId) return;
    if (!window.confirm(`Delete "${item.title}" from this browser?`)) return;

    setBusyDiagramId(item.id);
    try {
      await deleteLocalDiagram(item.id, item.updatedAt);
      onLocalDiagramDeleted(item.id);
      onStatusChange(`Deleted "${item.title}"`);
      await loadList();
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to delete local diagram');
    } finally {
      setBusyDiagramId('');
    }
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-3 pb-1">
      <section className="fc-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="border-primary/30" onClick={() => void handleSaveCurrent()} disabled={isSaving}>
            <Save className="h-3.5 w-3.5" />
            {currentLocalDiagramId ? 'Update Local' : 'Save Local'}
          </Button>
          <Button size="sm" variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10" onClick={() => void handleDuplicateCurrent()} disabled={isSaving}>
            <Save className="h-3.5 w-3.5" />
            Save Copy
          </Button>
          <Button size="sm" variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10" onClick={() => void loadList(query.trim())}>
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Private local library stored in this browser with IndexedDB. It is not uploaded unless you publish separately.
        </p>
        {currentItem ? (
          <p className="mt-1 text-[11px] text-muted-foreground">Current local item: {currentItem.title}</p>
        ) : null}
      </section>

      <section className="fc-surface p-3">
        <form className="flex flex-wrap items-center gap-2" onSubmit={handleSearchSubmit}>
          <div className="relative min-w-[16rem] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search local diagrams"
              className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <Button type="submit" size="sm" variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10">
            <Search className="h-3.5 w-3.5" />
            Search
          </Button>
        </form>
      </section>

      {error ? (
        <section className="fc-surface-soft border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </section>
      ) : null}

      {isLoading ? (
        <section className="fc-surface-soft p-6 text-center text-sm text-muted-foreground">Loading local library...</section>
      ) : hasItems ? (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <article key={item.id} className={`fc-surface fc-brand-wash p-3 transition-transform duration-200 hover:-translate-y-1 ${item.id === currentLocalDiagramId ? 'ring-2 ring-primary/35' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="min-w-0 break-words text-sm font-semibold tracking-tight">{item.title}</h3>
                {item.id === currentLocalDiagramId ? <span className="fc-chip bg-primary/12 text-primary">Current</span> : null}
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

              <div className="mt-3 grid grid-cols-3 gap-1.5">
                <Button
                  size="xs"
                  variant="outline"
                  className="bg-background/85 hover:bg-primary/10"
                  onClick={() => void handleLoadDiagram(item.id)}
                  disabled={busyDiagramId === item.id}
                >
                  <Download className="h-3 w-3" />
                  Load
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  className="bg-background/85 hover:bg-primary/10"
                  onClick={() => void handleCopyDiagram(item.id)}
                  disabled={busyDiagramId === item.id}
                >
                  <Copy className="h-3 w-3" />
                  Copy
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  className="bg-background/85 text-destructive hover:bg-destructive/10"
                  onClick={() => void handleDeleteDiagram(item)}
                  disabled={busyDiagramId === item.id}
                >
                  <Trash2 className="h-3 w-3" />
                  Delete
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
