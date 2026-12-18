import type { DiagramDocument } from '../domain/document';
import type { DraftWorkspace } from '../utils/persistence';

export type Workspace = DraftWorkspace<DiagramDocument>;

export interface EditorFeedback {
  activateCodeTab: () => void;
  focusMobileEditor: () => void;
  reportStatus: (message: string) => void;
}

export interface EditorGuard {
  isCurrentNavigation: () => boolean;
  isCurrentDocument: () => boolean;
}

// FC3.1: the channel between the editor and the workspace. The editor binds
// its flush (run before every document read) and reports whether it holds
// unsynced text, which the preview shows as pending so export never offers a
// result for text that is no longer on screen.
export interface EditorSync {
  bind(flush: () => void): () => void;
  flush(): void;
  setPending(pending: boolean): void;
  isPending(): boolean;
  subscribe(listener: () => void): () => void;
  /** FC3.2: the editor asks the preview to render now (Mod-Enter). */
  requestRender(): void;
  onRenderRequest(listener: () => void): () => void;
}

export function createEditorSync(): EditorSync {
  let flushEditor: (() => void) | null = null;
  let pending = false;
  const listeners = new Set<() => void>();
  const renderListeners = new Set<() => void>();
  return {
    bind(flush) {
      flushEditor = flush;
      return () => {
        if (flushEditor === flush) flushEditor = null;
      };
    },
    flush: () => flushEditor?.(),
    setPending(next) {
      if (next === pending) return;
      pending = next;
      listeners.forEach((listener) => listener());
    },
    isPending: () => pending,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    requestRender: () => renderListeners.forEach((listener) => listener()),
    onRenderRequest(listener) {
      renderListeners.add(listener);
      return () => renderListeners.delete(listener);
    },
  };
}

// Expose only the document operations needed by the editor, never the mutable refs.
export interface DocumentActions {
  draft: DiagramDocument;
  readDraft: () => DiagramDocument;
  commitDraft: (draft: DiagramDocument) => void;
  confirmDiscardChanges: (action: string) => boolean;
  isCurrentEditor: () => boolean;
  captureEditor: () => EditorGuard;
  beginFileRead: () => EditorGuard;
  navigateToGallery: () => void;
}

// Called from event handlers, never from a React updater or render.
export function commitDocument(
  base: Workspace,
  draft: DiagramDocument,
  persist: (draft: DiagramDocument, sharePath: string | null) => boolean,
): Workspace {
  if (draft === base.draft) return base;
  const saved = persist(draft, base.sharePath);
  return {
    ...base,
    draft,
    pendingSharedId: null,
    loadError: null,
    storageWarning: saved ? null : 'Autosave failed. Your current draft is not fully backed up; save a file or local library copy.',
    volatile: !saved,
  };
}
