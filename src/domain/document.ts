import { DEFAULT_MERMAID_CONFIG, normalizeRenderConfig, reconcileRenderConfig, type MermaidRenderConfig } from '../config/mermaid-config';

export const DEFAULT_DIAGRAM_FILE_NAME = 'untitled.mmd';

export interface DocumentSnapshot {
  code: string;
  mermaidConfig: MermaidRenderConfig;
  currentFileName: string;
  currentLocalDiagramId: string | null;
  // The library revision is independent of file-export timestamps.
  localDiagramRevision: number | null;
  lastSavedAt: number | null;
  isDirty: boolean;
  // Source-only downloads cannot discharge pending render settings.
  configDirty: boolean;
}

export function createSnapshot(code: string, mermaidConfig: unknown = DEFAULT_MERMAID_CONFIG): DocumentSnapshot {
  return {
    code,
    mermaidConfig: normalizeRenderConfig(mermaidConfig),
    currentFileName: DEFAULT_DIAGRAM_FILE_NAME,
    currentLocalDiagramId: null,
    localDiagramRevision: null,
    lastSavedAt: null,
    isDirty: false,
    configDirty: false,
  };
}

export type DiagramDocument = Readonly<DocumentSnapshot & {
  lineage: symbol;
  contentVersion: number;
}>;

export function restoreDocument(snapshot: DocumentSnapshot): DiagramDocument {
  return startDocument({ ...snapshot, mermaidConfig: normalizeRenderConfig(snapshot.mermaidConfig) });
}

function startDocument(snapshot: DocumentSnapshot): DiagramDocument {
  return {
    ...snapshot,
    isDirty: snapshot.isDirty || snapshot.configDirty,
    lineage: Symbol(),
    contentVersion: 0,
  };
}

type LibraryRecord = { id: string; updatedAt: number };

// New files, examples and imports all establish a clean baseline.
export function openDocument(code = '', config: unknown = DEFAULT_MERMAID_CONFIG,
  currentFileName = DEFAULT_DIAGRAM_FILE_NAME, record?: LibraryRecord): DiagramDocument {
  return startDocument({
    ...createSnapshot(code, config),
    currentFileName,
    currentLocalDiagramId: record?.id ?? null,
    localDiagramRevision: record?.updatedAt ?? null,
    lastSavedAt: record?.updatedAt ?? null,
  });
}

export function editCode(doc: DiagramDocument, code: string): DiagramDocument {
  return code === doc.code ? doc : { ...doc, code, contentVersion: doc.contentVersion + 1, isDirty: true };
}

export function editConfig(doc: DiagramDocument, value: unknown): DiagramDocument {
  const mermaidConfig = reconcileRenderConfig(doc.mermaidConfig, value);
  if (mermaidConfig === doc.mermaidConfig) return doc;
  return { ...doc, mermaidConfig, contentVersion: doc.contentVersion + 1, configDirty: true, isDirty: true };
}

export function fileDownloaded(doc: DiagramDocument, currentFileName: string, lastSavedAt: number): DiagramDocument {
  return { ...doc, currentFileName, lastSavedAt, isDirty: doc.configDirty };
}

export function unlinkDocument(doc: DiagramDocument, id: string): DiagramDocument {
  if (doc.currentLocalDiagramId !== id) return doc;
  return { ...doc, currentLocalDiagramId: null, localDiagramRevision: null, lastSavedAt: null,
    configDirty: true, isDirty: true };
}

// A conflict (null result) invalidates only the link used for this write.
export function finishLibrarySave(
  doc: DiagramDocument,
  submitted: DiagramDocument,
  copy: boolean,
  result: (LibraryRecord & { fileName: string }) | null,
): DiagramDocument {
  if (doc === submitted && result) {
    return { ...doc, currentLocalDiagramId: result.id, currentFileName: result.fileName,
      localDiagramRevision: result.updatedAt, lastSavedAt: result.updatedAt, isDirty: false, configDirty: false };
  }
  const id = submitted.currentLocalDiagramId;
  if (copy || !id || doc.lineage !== submitted.lineage || doc.currentLocalDiagramId !== id
    || doc.localDiagramRevision !== submitted.localDiagramRevision) return doc;
  // Later edits and downloads survive. Only advance the optimistic write token.
  return result ? { ...doc, localDiagramRevision: result.updatedAt } : unlinkDocument(doc, id);
}
