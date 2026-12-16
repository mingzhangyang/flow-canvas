import { useLayoutEffect, useState } from 'react';
import type { DiagramDocument } from '../domain/document';
import { renderMermaid } from '../utils/mermaid-render';
import { createPreviewScheduler, projectPreview, type PreviewState } from '../utils/preview';

// AppLayout stays mounted across mobile tab switches.
export function useMermaidRender(doc: DiagramDocument) {
  const [state, setState] = useState<PreviewState>({ phase: 'empty' });
  const [scheduler] = useState(() => createPreviewScheduler(renderMermaid, setState));
  useLayoutEffect(() => scheduler.dispose, [scheduler]);
  useLayoutEffect(() => scheduler.submit(doc), [scheduler, doc]);
  return projectPreview(state, doc);
}
