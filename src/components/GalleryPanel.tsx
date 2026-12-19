import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLatestRequest } from '../hooks/useLatestRequest';
import { CopyPlus, ExternalLink, Library, Link2, RefreshCw, Search, SearchX } from 'lucide-react';
import { EmptyState } from './EmptyState';
import { Button } from '@/components/ui/button';
import { GalleryCard, GalleryFilters } from './GalleryCard';
import { thumbnailSource } from '../utils/thumbnails';
import { collectTags, type GallerySort } from '../domain/gallery-view';
import { getGalleryDiagram, listGalleryDiagrams, type GalleryDiagramDetail, type GalleryDiagramSummary } from '../api/gallery';

interface GalleryPanelProps {
  onLoadDiagram: (diagram: GalleryDiagramDetail) => boolean;
  /** FC4.2: open a copy as a new local document. */
  onReuseDiagram: (diagram: GalleryDiagramDetail) => boolean;
  onStatusChange: (message: string) => void;
  variant?: 'panel' | 'page';
}

export function GalleryPanel({ onLoadDiagram, onReuseDiagram, onStatusChange, variant = 'panel' }: GalleryPanelProps) {
  const [items, setItems] = useState<GalleryDiagramSummary[]>([]);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [loadingDiagramId, setLoadingDiagramId] = useState('');
  const [sort, setSort] = useState<GallerySort>('updated');
  const [tag, setTag] = useState('');
  // Tags seen in any loaded page, so the list does not shrink to the active filter.
  const [seenTags, setSeenTags] = useState<string[]>([]);
  const tags = useMemo(() => collectTags([{ tags: seenTags }], tag), [seenTags, tag]);

  const isPage = variant === 'page';
  const hasItems = items.length > 0;
  const beginRequest = useLatestRequest();
  const submittedQuery = useRef('');
  const listLimit = isPage ? 24 : 40;

  const filtered = !!(submittedQuery.current || tag);

  const loadList = async (targetPage = 1, append = false, filter: { sort: GallerySort; tag: string } = { sort, tag }) => {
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
      const payload = await listGalleryDiagrams({
        q: submittedQuery.current || undefined, tag: filter.tag || undefined, sort: filter.sort, limit: listLimit, page: targetPage,
      });
      if (!isCurrent()) return;
      setSeenTags((prev) => collectTags([{ tags: prev }, ...payload.items]));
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

  const changeFilter = (next: { sort: GallerySort; tag: string }) => {
    setSort(next.sort);
    setTag(next.tag);
    void loadList(1, false, next);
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

  const handleLoadDiagram = async (id: string, reuse = false) => {
    setLoadingDiagramId(id);
    const isCurrent = beginRequest();
    try {
      const diagram = await getGalleryDiagram(id);
      if (!isCurrent()) return;
      const loaded = reuse ? onReuseDiagram(diagram) : onLoadDiagram(diagram);
      if (loaded) {
        onStatusChange(reuse ? `Opened a copy of "${diagram.title}"` : `Loaded "${diagram.title}" from gallery`);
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
              className={`${isPage ? 'h-10' : 'h-9'} w-full rounded-fc-md border border-input bg-background pl-8 pr-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50`}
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
          <GalleryFilters
            sort={sort}
            onSortChange={(next) => changeFilter({ sort: next, tag })}
            tag={tag}
            tags={tags}
            onTagChange={(next) => changeFilter({ sort, tag: next })}
          />
        </form>
        <p className="mt-2 text-xs text-muted-foreground">
          {isPage
            ? 'Use copy starts a new document from a diagram. Open views the published original as a shared copy.'
            : 'Public gallery stored in D1. Use copy starts a new document from a diagram.'}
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
          <section aria-label="Gallery diagrams" className={`grid gap-3 ${isPage ? 'sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
            {items.map((item) => {
              const busy = loadingDiagramId === item.id;
              return (
                <GalleryCard
                  key={item.id}
                  title={item.title}
                  description={item.description}
                  tags={item.tags}
                  updatedAt={item.updatedAt}
                  source={thumbnailSource(item.code, item.config)}
                  activeTag={tag}
                  onTag={(next) => changeFilter({ sort, tag: next })}
                  size={isPage ? 'page' : 'panel'}
                >
                  <Button size="xs" className="flex-1" title="Open a copy as a new document" onClick={() => void handleLoadDiagram(item.id, true)} disabled={busy}>
                    <CopyPlus className="h-3 w-3" />
                    {busy ? 'Loading...' : 'Use copy'}
                  </Button>
                  <Button size="xs" variant="outline" className="flex-1 bg-background/85 hover:bg-primary/10" title="Open the published diagram as a shared copy" onClick={() => void handleLoadDiagram(item.id)} disabled={busy}>
                    <ExternalLink className="h-3 w-3" />
                    Open
                  </Button>
                  <Button size="icon-xs" variant="outline" className="bg-background/85 hover:bg-primary/10" aria-label={`Copy link to ${item.title}`} title="Copy link" onClick={() => void handleCopyShareLink(item.id)}>
                    <Link2 className="h-3 w-3" />
                  </Button>
                </GalleryCard>
              );
            })}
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
      ) : filtered ? (
        <EmptyState icon={SearchX} title="No diagrams match your search.">Try other words, or another tag.</EmptyState>
      ) : (
        <EmptyState icon={Library} title="Gallery is empty.">
          {isPage
            ? 'Publish a diagram from the editor to start building the collection.'
            : 'Publish your first diagram from the menu.'}
        </EmptyState>
      )}
    </div>
  );
}
