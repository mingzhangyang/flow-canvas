// FC4.2: filter and sort for the gallery views. DOM-free. The local library
// applies these in memory; the public gallery asks the Worker for the same
// order (`sort`) and filter (`tag`).
export type GallerySort = 'updated' | 'created' | 'name';

export const GALLERY_SORT_OPTIONS: ReadonlyArray<{ value: GallerySort; label: string }> = [
  { value: 'updated', label: 'Last updated' },
  { value: 'created', label: 'Newest' },
  { value: 'name', label: 'Name' },
];

export function isGallerySort(value: unknown): value is GallerySort {
  return value === 'updated' || value === 'created' || value === 'name';
}

interface Sortable {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
}

const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** A new array in the chosen order; ties are broken by id so the order is stable. */
export function sortDiagrams<T extends Sortable>(items: readonly T[], sort: GallerySort): T[] {
  const tie = (a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const compare = sort === 'name'
    ? (a: T, b: T) => byName.compare(a.title, b.title) || tie(a, b)
    : sort === 'created'
      ? (a: T, b: T) => b.createdAt - a.createdAt || tie(b, a)
      : (a: T, b: T) => b.updatedAt - a.updatedAt || tie(b, a);
  return [...items].sort(compare);
}

export function filterByTag<T extends { tags: readonly string[] }>(items: readonly T[], tag: string): T[] {
  return tag ? items.filter((item) => item.tags.includes(tag)) : [...items];
}

/** Every tag used, sorted, plus the active one so it stays selectable. */
export function collectTags(items: ReadonlyArray<{ tags: readonly string[] }>, active = ''): string[] {
  const tags = new Set(items.flatMap((item) => item.tags));
  if (active) tags.add(active);
  return [...tags].sort(byName.compare);
}
