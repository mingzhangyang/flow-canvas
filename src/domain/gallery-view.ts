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

const byTag = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/**
 * The name sort key, matching the Worker's `ORDER BY lower(title)`: SQLite's
 * built-in lower() (D1 has no ICU) folds ASCII letters only and compares the
 * result as UTF-8 bytes, which is Unicode code-point order. Doing exactly the
 * same here keeps the public gallery and the Local library in one order,
 * Chinese and other non-ASCII titles included (CJK sorts by code point, which
 * follows the Unicode radical-stroke layout rather than pinyin).
 */
export function nameSortKey(title: string): string {
  return title.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/** Code-point order (= UTF-8 byte order); plain `<` compares UTF-16 units. */
export function compareCodePoints(a: string, b: string): number {
  const left = a[Symbol.iterator]();
  const right = b[Symbol.iterator]();
  for (;;) {
    const x = left.next();
    const y = right.next();
    if (x.done || y.done) return x.done ? (y.done ? 0 : -1) : 1;
    const difference = x.value.codePointAt(0)! - y.value.codePointAt(0)!;
    if (difference) return difference;
  }
}

/** A new array in the chosen order; ties are broken by id so the order is stable. */
export function sortDiagrams<T extends Sortable>(items: readonly T[], sort: GallerySort): T[] {
  const tie = (a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const compare = sort === 'name'
    ? (a: T, b: T) => compareCodePoints(nameSortKey(a.title), nameSortKey(b.title)) || tie(a, b)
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
  return [...tags].sort(byTag.compare);
}
