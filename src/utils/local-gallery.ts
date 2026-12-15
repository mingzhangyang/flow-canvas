import { type MermaidRenderConfig } from '../MermaidViewer';
import { normalizeRenderConfig } from '../config/mermaid-config';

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
    super('Local diagram changed, was deleted, or has an unknown revision. Use Save Copy or load it again.');
    this.name = 'LocalDiagramConflictError';
  }
}

function getIndexedDb() {
  if (typeof window === 'undefined' || !window.indexedDB) {
    throw new Error('Local library is not available in this browser.');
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
    request.onerror = () => reject(request.error ?? new Error('Failed to open local library.'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, callback: (store: IDBObjectStore) => IDBRequest<T> | Promise<T>) {
  const db = await openLocalGalleryDb();

  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    let settled = false;

    transaction.oncomplete = () => {
      db.close();
    };
    transaction.onerror = () => {
      db.close();
      if (!settled) reject(transaction.error ?? new Error('Local library transaction failed.'));
    };
    transaction.onabort = () => {
      db.close();
      if (!settled) reject(transaction.error ?? new Error('Local library transaction aborted.'));
    };

    try {
      const result = callback(store);
      if (result instanceof IDBRequest) {
        result.onsuccess = () => {
          settled = true;
          resolve(result.result);
        };
        result.onerror = () => {
          settled = true;
          reject(result.error ?? new Error('Local library request failed.'));
        };
      } else {
        Promise.resolve(result)
          .then((value) => {
            settled = true;
            resolve(value);
          })
          .catch((error) => {
            settled = true;
            reject(error);
          });
      }
    } catch (error) {
      settled = true;
      reject(error);
    }
  });
}

function toSummary(diagram: LocalDiagram): LocalDiagramSummary {
  return {
    id: diagram.id,
    title: diagram.title,
    description: diagram.description,
    tags: diagram.tags,
    previewCode: diagram.code.slice(0, 280),
    createdAt: diagram.createdAt,
    updatedAt: diagram.updatedAt,
  };
}

export async function listLocalDiagrams(params?: { q?: string }) {
  const diagrams = await withStore<LocalDiagram[]>('readonly', (store) => store.getAll());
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
  const diagram = await withStore<LocalDiagram | undefined>('readonly', (store) => store.get(id));
  if (!diagram) {
    throw new Error('Local diagram not found.');
  }
  return { ...diagram, config: normalizeRenderConfig(diagram.config) };
}

export async function saveLocalDiagram(input: SaveLocalDiagramInput) {
  const db = await openLocalGalleryDb();
  return new Promise<LocalDiagram>((resolve, reject) => {
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(STORE_NAME, 'readwrite');
    } catch (error) {
      db.close();
      reject(error);
      return;
    }
    const store = transaction.objectStore(STORE_NAME);
    let saved: LocalDiagram;
    let failure: unknown;
    transaction.oncomplete = () => {
      db.close();
      resolve(saved);
    };
    transaction.onabort = () => {
      db.close();
      reject(failure ?? transaction.error ?? new Error('Local library transaction aborted.'));
    };

    const abort = (error: unknown) => {
      failure = error;
      transaction.abort();
    };

    // Read, compare and write under one readwrite transaction. A concurrent
    // update/delete cannot slip between the revision check and the write.
    try {
      if ('expectedUpdatedAt' in input) {
        const request = store.get(input.id);
        request.onsuccess = () => {
          const existing = request.result as LocalDiagram | undefined;
          if (!existing || input.expectedUpdatedAt !== existing.updatedAt || input.expectedUpdatedAt === null) {
            abort(new LocalDiagramConflictError());
            return;
          }
          try {
            saved = {
              ...existing,
              code: input.code,
              config: normalizeRenderConfig(input.config),
              // Advance even when two saves occur in the same millisecond or the clock moves backwards.
              updatedAt: Math.max(Date.now(), existing.updatedAt + 1),
            };
            store.put(saved);
          } catch (error) {
            abort(error);
          }
        };
      } else {
        const now = Date.now();
        saved = {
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
      }
    } catch (error) {
      abort(error);
    }
  });
}

export async function deleteLocalDiagram(id: string) {
  await withStore<undefined>('readwrite', (store) => store.delete(id));
}
