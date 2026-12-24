import type { ReactNode } from 'react';
import { DiagramThumbnail } from './DiagramThumbnail';
import { GALLERY_SORT_OPTIONS, isGallerySort, type GallerySort } from '../domain/gallery-view';
import type { ThumbnailSource } from '../utils/thumbnails';

// FC4.2: the card and filter row shared by the public gallery and the library.

export function formatTimestamp(timestamp: number) {
  return new Date(timestamp).toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

interface GalleryCardProps {
  /** React's list key (the project has no React type declarations). */
  key?: string;
  title: string;
  description: string;
  tags: readonly string[];
  updatedAt: number;
  source: ThumbnailSource | null;
  activeTag: string;
  onTag: (tag: string) => void;
  badge?: ReactNode;
  highlighted?: boolean;
  size?: 'panel' | 'page';
  children: ReactNode;
}

export function GalleryCard({
  title, description, tags, updatedAt, source, activeTag, onTag, badge, highlighted = false, size = 'panel', children,
}: GalleryCardProps) {
  const isPage = size === 'page';
  return (
    <article
      aria-label={title}
      className={`fc-surface flex flex-col gap-2.5 ${isPage ? 'p-3.5' : 'p-3'} ${highlighted ? 'ring-2 ring-primary/35' : ''}`}
    >
      <DiagramThumbnail source={source} />
      <div className="flex items-start justify-between gap-2">
        <h3 className={`min-w-0 break-words font-semibold tracking-tight ${isPage ? 'text-base' : 'text-sm'}`}>{title}</h3>
        {badge}
      </div>
      {description ? <p className={`line-clamp-2 break-words text-muted-foreground ${isPage ? 'text-sm' : 'text-xs'}`}>{description}</p> : null}
      {tags.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              aria-pressed={tag === activeTag}
              title={tag === activeTag ? 'Show all tags' : `Show only #${tag}`}
              onClick={() => onTag(tag === activeTag ? '' : tag)}
              className={`fc-chip transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${tag === activeTag ? 'bg-primary text-primary-foreground' : 'bg-primary/12 text-primary hover:bg-primary/20'}`}
            >
              #{tag}
            </button>
          ))}
        </div>
      ) : null}
      <p className="mt-auto text-[11px] text-muted-foreground">Updated {formatTimestamp(updatedAt)}</p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </article>
  );
}

const selectClass = 'h-9 rounded-fc-md border border-input bg-background px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

interface GalleryFilterProps {
  sort: GallerySort;
  onSortChange: (sort: GallerySort) => void;
  tag: string;
  tags: readonly string[];
  onTagChange: (tag: string) => void;
}

/** Sort and tag selects, placed in each gallery's existing search row. */
export function GalleryFilters({ sort, onSortChange, tag, tags, onTagChange }: GalleryFilterProps) {
  return (
    <>
      <select
        aria-label="Sort diagrams"
        className={selectClass}
        value={sort}
        onChange={(event) => { if (isGallerySort(event.target.value)) onSortChange(event.target.value); }}
      >
        {GALLERY_SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      <select
        aria-label="Filter by tag"
        className={`${selectClass} max-w-[10rem]`}
        value={tag}
        onChange={(event) => onTagChange(event.target.value)}
        disabled={tags.length === 0 && !tag}
      >
        <option value="">All tags</option>
        {tags.map((name) => <option key={name} value={name}>#{name}</option>)}
      </select>
    </>
  );
}
