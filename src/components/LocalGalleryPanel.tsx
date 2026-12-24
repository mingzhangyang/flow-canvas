import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLatestRequest } from '../hooks/useLatestRequest';
import { CopyPlus, FileCode2, FolderOpen, Library, RefreshCw, Save, Search, SearchX, Trash2 } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Button } from '@/components/ui/button';
import { GalleryCard, GalleryFilters } from './GalleryCard';
import { thumbnailSource } from '../utils/thumbnails';
import { collectTags, filterByTag, sortDiagrams, type GallerySort } from '../domain/gallery-view';
import { deleteLocalDiagram, getLocalDiagram, listLocalDiagrams, type LocalDiagram, type LocalDiagramSummary } from '../utils/local-gallery';

interface LocalGalleryPanelProps {
  currentLocalDiagramId: string | null;
  onLoadDiagram: (diagram: LocalDiagram) => boolean;
  /** FC4.2: open a copy as a new document, unlinked from the library item. */
  onReuseDiagram: (diagram: LocalDiagram) => boolean;
  onSaveCurrent: () => Promise<LocalDiagram | null>;
  onDuplicateCurrent: () => Promise<LocalDiagram | null>;
  onLocalDiagramDeleted: (id: string) => void;
  onStatusChange: (message: string) => void;
}

export function LocalGalleryPanel({
  currentLocalDiagramId,
  onLoadDiagram,
  onReuseDiagram,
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
  const [sort, setSort] = useState<GallerySort>('updated');
  const [tag, setTag] = useState('');

  const beginRequest = useLatestRequest();
  const submittedQuery = useRef('');
  const tags = useMemo(() => collectTags(items, tag), [items, tag]);
  const visibleItems = useMemo(() => sortDiagrams<LocalDiagramSummary>(filterByTag<LocalDiagramSummary>(items, tag), sort), [items, tag, sort]);
  const hasItems = visibleItems.length > 0;
  const currentItem = useMemo(
    () => currentLocalDiagramId ? items.find((item) => item.id === currentLocalDiagramId) : null,
    [currentLocalDiagramId, items],
  );

  const filtered = !!(submittedQuery.current || tag);

  const loadList = async (search = submittedQuery.current) => {
    submittedQuery.current = search;
    const isCurrent = beginRequest();
    setIsLoading(true);
    setError('');
    try {
      const localItems = await listLocalDiagrams({ q: search || undefined });
      if (isCurrent()) setItems(localItems);
    } catch (err: any) {
      if (isCurrent()) setError(err?.message || 'Failed to load your library.');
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
        onStatusChange(`Saved "${saved.title}" to your library`);
        await loadList();
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to save to your library');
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
        onStatusChange(`Saved "${saved.title}" to your library`);
        await loadList();
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to save to your library');
    } finally {
      setIsSaving(false);
    }
  };

  const handleLoadDiagram = async (id: string, reuse = false) => {
    if (busyDiagramId) return;
    setBusyDiagramId(id);
    const isCurrent = beginRequest();
    try {
      const diagram = await getLocalDiagram(id);
      if (!isCurrent()) return;
      const loaded = reuse ? onReuseDiagram(diagram) : onLoadDiagram(diagram);
      if (loaded) {
        onStatusChange(reuse ? `Opened a copy of "${diagram.title}"` : `Loaded "${diagram.title}" from your library`);
      }
    } catch (err: any) {
      if (isCurrent()) onStatusChange(err?.message || 'Failed to load the diagram');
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
        onStatusChange('Diagram code copied');
      } else {
        window.prompt('Copy this Mermaid code:', diagram.code);
        onStatusChange('Diagram code opened in prompt');
      }
    } catch (err: any) {
      onStatusChange(err?.message || 'Failed to copy the diagram');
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
      onStatusChange(err?.message || 'Failed to delete the diagram');
    } finally {
      setBusyDiagramId('');
    }
  };

  // The panel lives in a resizable sidebar, so its layout follows the panel's
  // own width, not the window's. A card needs 244 px to keep its buttons on one
  // row: two fit from 32rem, three from 48rem.
  return (
    <div className="@container mx-auto w-full max-w-3xl space-y-3 pb-1">
      <section className="fc-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="border-primary/30" onClick={() => void handleSaveCurrent()} disabled={isSaving}>
            <Save className="h-3.5 w-3.5" />
            {currentLocalDiagramId ? 'Update in Library' : 'Save to Library'}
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
          Saved only in this browser; clearing site data removes it. Nothing is uploaded unless you publish.
        </p>
        {currentItem ? (
          <p className="mt-1 text-[11px] text-muted-foreground">Current library item: {currentItem.title}</p>
        ) : null}
      </section>

      <section className="fc-surface p-3">
        <form className="flex flex-wrap items-center gap-2" onSubmit={handleSearchSubmit}>
          <div className="relative min-w-[min(16rem,100%)] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search your library"
              className="h-9 w-full rounded-fc-md border border-input bg-background pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <Button type="submit" size="sm" variant="outline" className="border-primary/30 bg-primary/5 hover:bg-primary/10">
            <Search className="h-3.5 w-3.5" />
            Search
          </Button>
          <GalleryFilters sort={sort} onSortChange={setSort} tag={tag} tags={tags} onTagChange={setTag} />
        </form>
      </section>

      {error ? (
        <section className="fc-surface-soft border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </section>
      ) : null}

      {isLoading ? (
        <section role="status" className="fc-surface-soft p-6 text-center text-sm text-muted-foreground">Loading your library…</section>
      ) : hasItems ? (
        <section aria-label="Library diagrams" className="grid gap-3 @min-[32rem]:grid-cols-2 @min-[48rem]:grid-cols-3">
          {visibleItems.map((item) => {
            const busy = busyDiagramId === item.id;
            return (
              <GalleryCard
                key={item.id}
                title={item.title}
                description={item.description}
                tags={item.tags}
                updatedAt={item.updatedAt}
                source={thumbnailSource(item.code, item.config)}
                activeTag={tag}
                onTag={setTag}
                highlighted={item.id === currentLocalDiagramId}
                badge={item.id === currentLocalDiagramId ? <span className="fc-chip shrink-0 bg-primary/12 text-primary">Current</span> : null}
              >
                <Button size="xs" variant="outline" className="flex-1 bg-background/85 hover:bg-primary/10" title="Open this item; Update in Library saves back to it" onClick={() => void handleLoadDiagram(item.id)} disabled={busy}>
                  <FolderOpen className="h-3 w-3" />
                  Open
                </Button>
                <Button size="xs" variant="outline" className="flex-1 bg-background/85 hover:bg-primary/10" title="Open a copy as a new document" onClick={() => void handleLoadDiagram(item.id, true)} disabled={busy}>
                  <CopyPlus className="h-3 w-3" />
                  Use copy
                </Button>
                <div className="ml-auto flex gap-1.5">
                  <Button size="icon-xs" variant="outline" className="bg-background/85 hover:bg-primary/10" aria-label={`Copy code of ${item.title}`} title="Copy code" onClick={() => void handleCopyDiagram(item.id)} disabled={busy}>
                    <FileCode2 className="h-3 w-3" />
                  </Button>
                  <Button size="icon-xs" variant="outline" className="bg-background/85 text-destructive hover:bg-destructive/10" aria-label={`Delete ${item.title}`} title="Delete" onClick={() => void handleDeleteDiagram(item)} disabled={busy}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              </GalleryCard>
            );
          })}
        </section>
      ) : filtered ? (
        <EmptyState
          icon={SearchX}
          title="No library diagrams match your search."
          action={(
            <Button size="sm" variant="outline" onClick={() => { setQuery(''); setTag(''); void loadList(''); }}>
              Clear search and filters
            </Button>
          )}
        >
          Try other words, or another tag.
        </EmptyState>
      ) : (
        <EmptyState
          icon={Library}
          title="Your library is empty."
          action={(
            <Button size="sm" onClick={() => void handleSaveCurrent()} disabled={isSaving}>
              <Save className="h-3.5 w-3.5" />
              Save current diagram
            </Button>
          )}
        >
          Save the current diagram to keep a private copy in this browser. Nothing is uploaded unless you publish.
        </EmptyState>
      )}
    </div>
  );
}
