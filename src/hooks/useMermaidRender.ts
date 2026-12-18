import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { DiagramDocument } from '../domain/document';
import type { EditorSync } from './workspace';
import { renderMermaid } from '../utils/mermaid-render';
import { createPreviewScheduler, projectPreview, type PreviewState, type PreviewTiming } from '../utils/preview';

// Runs once the next frame has been painted: a frame callback, then a task.
function afterPaint(run: () => void | Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => { timer = setTimeout(run, 0); });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}

// AppLayout stays mounted across mobile tab switches.
export function useMermaidRender(doc: DiagramDocument, sync: EditorSync) {
  const [state, setState] = useState<PreviewState>({ phase: 'empty' });
  const [timing, setTiming] = useState<PreviewTiming>({ cost: null, paused: false, requested: false });
  const [scheduler] = useState(() => createPreviewScheduler(renderMermaid, setState, undefined, {
    isEditing: sync.isPending, onTiming: setTiming, afterPaint,
  }));
  useLayoutEffect(() => scheduler.dispose, [scheduler]);
  useLayoutEffect(() => scheduler.submit(doc), [scheduler, doc]);
  // FC3.2: a render skipped while the user typed runs once typing stops, even
  // when the synced text turned out unchanged.
  useEffect(() => sync.subscribe(() => {
    if (!sync.isPending()) scheduler.resume();
  }), [sync, scheduler]);
  // Flush first: the newer text reaches the scheduler (and replaces this
  // request) before the zero-delay render is taken.
  const renderNow = useCallback(() => {
    sync.flush();
    scheduler.renderNow();
  }, [sync, scheduler]);
  useEffect(() => sync.onRenderRequest(renderNow), [sync, renderNow]);
  return { preview: projectPreview(state, doc), timing, renderNow };
}
