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
