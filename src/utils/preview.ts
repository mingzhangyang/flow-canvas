import type { ValidatedSvg } from './mermaid-security';
import { normalizeRenderConfig, type MermaidRenderConfig } from '../config/mermaid-config';
import type { DiagramDocument } from '../domain/document';

type Identity = Pick<DiagramDocument, 'lineage' | 'contentVersion'>;
export type VerifiedPreview = Identity & { readonly svg: ValidatedSvg };
export type PreviewState =
  | { phase: 'empty' }
  | { phase: 'pending'; request: Identity; last: VerifiedPreview | null }
  | { phase: 'failed'; request: Identity; last: VerifiedPreview | null; error: string }
  | { phase: 'ready'; request: Identity; result: VerifiedPreview };

function matches(a: Identity, b: Identity) {
  return a.lineage === b.lineage && a.contentVersion === b.contentVersion;
}

export function currentResult(state: PreviewState, doc: Identity): VerifiedPreview | null {
  return state.phase === 'ready' && matches(state.request, doc) && matches(state.result, doc)
    ? state.result : null;
}

// Also project during React render, before cleanup or the next effect can run.
export function projectPreview(state: PreviewState, doc: DiagramDocument): PreviewState {
  if (state.phase !== 'empty' && matches(state.request, doc)) return state;
  if (!doc.code.trim()) return { phase: 'empty' };
  const last = state.phase === 'empty' ? null : state.phase === 'ready' ? state.result : state.last;
  return {
    phase: 'pending',
    request: { lineage: doc.lineage, contentVersion: doc.contentVersion },
    last: last?.lineage === doc.lineage ? last : null,
  };
}

// FC3.1: while the editor holds unsynced text the preview describes older
// text. Show it as pending, keeping its image as the fallback, so the
// indicator is honest and export stays disabled until the new text renders.
export function holdWhileEditing(state: PreviewState, editing: boolean): PreviewState {
  if (!editing) return state;
  if (state.phase === 'ready') return { phase: 'pending', request: state.request, last: state.result };
  if (state.phase === 'failed') return { phase: 'pending', request: state.request, last: state.last };
  return state;
}

export const TEXT_RENDER_DELAY = 30;

type Renderer = (code: string, config: MermaidRenderConfig, kind: 'svg', signal: AbortSignal) => Promise<ValidatedSvg | null>;

function schedule(run: () => Promise<void>, ms: number) {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}

export function createPreviewScheduler(renderMermaid: Renderer, publish: (state: PreviewState) => void,
  later = schedule) {
  let state: PreviewState = { phase: 'empty' };
  let cancel = () => {};
  let lineage: symbol | undefined;
  let settings: MermaidRenderConfig | undefined;

  function update(next: PreviewState) {
    state = next;
    publish(next);
  }

  // FC3.1: `pending` is not published. The hook derives it during render with
  // projectPreview(lastPublished, doc), which equals this state: a pending
  // state's fallback is the last published ready/failed result of the lineage.
  // Publishing it only forced a second synchronous commit per edit. `empty`
  // is still published because it drops the last-good image (FC2.3).
  function track(next: PreviewState) {
    if (next.phase === 'empty') update(next);
    else state = next;
  }

  return {
    submit(doc: DiagramDocument) {
      const next = projectPreview(state, doc);
      if (next === state) return;
      // FC2.1 preserves the config reference across edits and equivalent updates.
      // Keep the original 200 ms for preset bursts, which can straddle 150 ms.
      // Text edits arrive after the editor's EDIT_SYNC_DELAY (120 ms) pause, so
      // last key -> render start stays at 150 ms.
      const delay = lineage !== doc.lineage ? 0 : settings !== doc.mermaidConfig ? 200 : TEXT_RENDER_DELAY;
      lineage = doc.lineage;
      settings = doc.mermaidConfig;
      cancel();
      cancel = () => {};
      track(next);
      if (next.phase !== 'pending') return;

      const { request, last } = next;
      const { code } = doc;
      const config = normalizeRenderConfig(doc.mermaidConfig);
      const controller = new AbortController();
      const { signal } = controller;
      const stop = later(async () => {
        if (signal.aborted) return;
        try {
          const svg = await renderMermaid(code, config, 'svg', signal);
          if (!signal.aborted && svg !== null) {
            update({ phase: 'ready', request, result: { ...request, svg } });
          }
        } catch (error) {
          if (signal.aborted) return;
          const message = (error as { message?: unknown } | null)?.message;
          update({ phase: 'failed', request, last,
            error: typeof message === 'string' && message ? message : 'Unable to render diagram.' });
        }
      }, delay);
      cancel = () => {
        stop();
        controller.abort();
      };
    },
    /** The scheduler's own state, including unpublished `pending`. */
    current: () => state,
    dispose() {
      cancel();
      lineage = settings = undefined;
      state = { phase: 'empty' };
    },
  };
}
