import { type MermaidRenderConfig, normalizeRenderConfig } from '../config/mermaid-config';

const DB_NAME = 'flowcanvas.local-gallery.v1';
const DB_VERSION = 1;
const STORE_NAME = 'diagrams';

export interface LocalDiagram {
  id: string;
  title: string;
  description: string;
  tags: string[];
  code: string;
  config: MermaidRenderConfig;
  createdAt: number;
  updatedAt: number;
}

export interface LocalDiagramSummary {
  id: string;
  title: string;
  description: string;
  tags: string[];
  previewCode: string;
  /** FC4.2: for the card's thumbnail. */
  code: string;
  config: MermaidRenderConfig;
  createdAt: number;
  updatedAt: number;
}

export type SaveLocalDiagramInput = {
  code: string;
  config: MermaidRenderConfig;
} & (
  | { id: string; expectedUpdatedAt: number | null }
  | { id?: undefined; title: string; description?: string; tags?: string[] }
);

export class LocalDiagramConflictError extends Error {
  constructor() {
    super('The library copy changed, was deleted, or has an unknown revision. Use Save Copy or open it again.');
    this.name = 'LocalDiagramConflictError';
  }
}

function getIndexedDb() {
  if (typeof window === 'undefined' || !window.indexedDB) {
    throw new Error('The library is not available in this browser.');
  }
  return window.indexedDB;
}

function generateLocalId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeTags(tags: string[] | undefined) {
  if (!tags) return [] as string[];
  return Array.from(new Set(tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean))).slice(0, 10);
}

function openLocalGalleryDb() {
  const indexedDb = getIndexedDb();

  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDb.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
        store.createIndex('title', 'title');
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open your library.'));
  });
}

// A request may succeed and still roll back. Only transaction completion
// commits a result, including the revision used for the next edit.
async function withStore<T>(
  mode: IDBTransactionMode,
  start: (store: IDBObjectStore, result: (value: T) => void, abort: (reason: unknown) => void) => void,
) {
  const db = await openLocalGalleryDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode);
      let value: T;
      let failure: unknown;
      transaction.oncomplete = () => resolve(value);
      transaction.onabort = () => reject(failure ?? transaction.error ?? new Error('Library transaction aborted.'));
      const abort = (reason: unknown) => {
        failure = reason;
        transaction.abort();
      };
      try {
        start(transaction.objectStore(STORE_NAME), result => { value = result; }, abort);
      } catch (error) {
        abort(error);
      }
    });
  } finally {
    db.close();
  }
}

function readStore<T>(read: (store: IDBObjectStore) => IDBRequest<T>) {
  return withStore<T>('readonly', (store, result) => {
    const request = read(store);
    request.onsuccess = () => result(request.result);
  });
}

// Compare and mutate under one lock so a stale list cannot delete a newer revision.
function changeDiagram<T>(id: string, revision: number | null, change: (store: IDBObjectStore, existing: LocalDiagram) => T) {
  return withStore<T>('readwrite', (store, result, abort) => {
    const request = store.get(id);
    request.onsuccess = () => {
      const existing = request.result as LocalDiagram | undefined;
      if (!existing || revision === null || existing.updatedAt !== revision) {
        abort(new LocalDiagramConflictError());
        return;
      }
      try {
        result(change(store, existing));
      } catch (error) {
        abort(error);
      }
    };
  });
}

function toSummary(diagram: LocalDiagram): LocalDiagramSummary {
  return {
    id: diagram.id,
    title: diagram.title,
    description: diagram.description,
    tags: diagram.tags,
    previewCode: diagram.code.slice(0, 280),
    code: diagram.code,
    config: normalizeRenderConfig(diagram.config),
    createdAt: diagram.createdAt,
    updatedAt: diagram.updatedAt,
  };
}

export async function listLocalDiagrams(params?: { q?: string }) {
  const diagrams = await readStore<LocalDiagram[]>((store) => store.getAll());
  const query = params?.q?.trim().toLowerCase() ?? '';

  return diagrams
    .filter((diagram) => {
      if (!query) return true;
      return diagram.title.toLowerCase().includes(query)
        || diagram.description.toLowerCase().includes(query)
        || diagram.tags.some((tag) => tag.includes(query));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(toSummary);
}

export async function getLocalDiagram(id: string) {
  const diagram = await readStore<LocalDiagram | undefined>((store) => store.get(id));
  if (!diagram) {
    throw new Error('This diagram is no longer in your library.');
  }
  return { ...diagram, config: normalizeRenderConfig(diagram.config) };
}

export async function saveLocalDiagram(input: SaveLocalDiagramInput) {
  if ('expectedUpdatedAt' in input) {
    return changeDiagram(input.id, input.expectedUpdatedAt, (store, existing) => {
      const saved = {
        ...existing,
        code: input.code,
        config: normalizeRenderConfig(input.config),
        updatedAt: Math.max(Date.now(), existing.updatedAt + 1),
      };
      store.put(saved);
      return saved;
    });
  }
  return withStore<LocalDiagram>('readwrite', (store, result) => {
    const now = Date.now();
    const saved = {
      id: generateLocalId(),
      title: input.title.trim().slice(0, 120) || 'Untitled Diagram',
      description: (input.description ?? '').trim().slice(0, 500),
      tags: normalizeTags(input.tags),
      code: input.code,
      config: normalizeRenderConfig(input.config),
      createdAt: now,
      updatedAt: now,
    };
    store.add(saved);
    result(saved);
  });
}

export function deleteLocalDiagram(id: string, expectedUpdatedAt: number) {
  return changeDiagram(id, expectedUpdatedAt, (store) => { store.delete(id); });
}
