import type { ValidatedSvg } from './mermaid-security';
import { normalizeRenderConfig, type ChartTheme, type MermaidRenderConfig } from '../config/mermaid-config';
import type { DiagramDocument } from '../domain/document';
import { EDIT_SYNC_DELAY } from '../editor/edit-buffer';

type Identity = Pick<DiagramDocument, 'lineage' | 'contentVersion'>;
/** FC4.1: `theme` is the chart theme the image was rendered with; the viewer paints its ground. */
export type VerifiedPreview = Identity & { readonly svg: ValidatedSvg; readonly theme: ChartTheme };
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
const CONFIG_RENDER_DELAY = 200;

// FC3.2: Mermaid renders in one main-thread task that blocks typing. A render
// starts only after the user has paused about as long as it will take.
/** Shortest pause from last key to render start: today's 150 ms. */
export const QUIET_MIN = EDIT_SYNC_DELAY + TEXT_RENDER_DELAY;
/** Longest pause asked for; slower diagrams wait this long or pause. */
export const QUIET_MAX = 1500;
/** A render this slow pauses live preview for the lineage. */
export const PAUSE_AT = 2000;
/** A render faster than this resumes live preview (hysteresis with PAUSE_AT). */
export const RESUME_BELOW = 1500;
/** Expected renders this slow wait one painted frame, so the hint is on screen. */
export const HINT_AT = 500;

export interface PreviewTiming {
  /** Last successful render's Mermaid execution time for this lineage, rounded to 100 ms; null when unknown. */
  readonly cost: number | null;
  /** Live preview is paused: edits schedule no render until renderNow(). */
  readonly paused: boolean;
  /** A render asked for with renderNow() is armed or running. */
  readonly requested: boolean;
}

export interface RenderOptions {
  signal?: AbortSignal;
  /** Checked immediately before Mermaid runs; false skips the render (returns null). */
  shouldStart?: () => boolean;
  /** Mermaid execution time (initialize + render) of a completed render. */
  onMeasured?: (ms: number) => void;
  /** FC4.2: wait behind every foreground render (gallery thumbnails). */
  background?: boolean;
}

type Renderer = (code: string, config: MermaidRenderConfig, kind: 'svg', options: RenderOptions) => Promise<ValidatedSvg | null>;
type Later = (run: () => void | Promise<void>, ms: number) => () => void;

function schedule(run: () => void | Promise<void>, ms: number) {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}

export interface SchedulerOptions {
  /** Whether the editor holds unsynced text. A due render is skipped while it does. */
  isEditing?: () => boolean;
  /** Called only when the rounded cost or the paused mode changes. */
  onTiming?: (timing: PreviewTiming) => void;
  /** Runs once the next frame has been painted. Injected so this module stays DOM-free. */
  afterPaint?: Later;
  /** Runs in the next task; ends a renderNow() request. */
  nextTask?: Later;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (cost: number | null) => cost === null ? null : Math.round(cost / 100) * 100;

/** Delay after a same-lineage edit reaches the scheduler, for a given render cost. */
export function renderDelay(cost: number | null, kind: 'text' | 'config') {
  const quiet = clamp(cost ?? 0, QUIET_MIN, QUIET_MAX);
  return Math.max(kind === 'text' ? TEXT_RENDER_DELAY : CONFIG_RENDER_DELAY, quiet - EDIT_SYNC_DELAY);
}

export function createPreviewScheduler(renderMermaid: Renderer, publish: (state: PreviewState) => void,
  later: Later = schedule, options: SchedulerOptions = {}) {
  const {
    isEditing = () => false, onTiming = () => {},
    afterPaint = (run) => later(run, 0), nextTask = (run) => later(run, 0),
  } = options;
  let state: PreviewState = { phase: 'empty' };
  let cancel = () => {};
  let lineage: symbol | undefined;
  let settings: MermaidRenderConfig | undefined;
  let doc: DiagramDocument | undefined;
  let cost: number | null = null;
  let paused = false;
  let published: PreviewTiming = { cost: null, paused: false, requested: false };
  // The armed or running job came from renderNow().
  let requesting = false;
  // A job is armed or running for the current state.
  let active = false;
  // renderNow() also applies to a submit later in the same task: the flush
  // before it commits newer text, which React hands over before the next task.
  let requested = false;
  let stopExpiry = () => {};

  function update(next: PreviewState) {
    state = next;
    publish(next);
  }

  function publishTiming() {
    const next = { cost: round(cost), paused, requested: requesting };
    if (next.cost === published.cost && next.paused === published.paused && next.requested === published.requested) return;
    published = next;
    onTiming(next);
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

  function stop() {
    cancel();
    cancel = () => {};
    active = false;
    requesting = false;
  }

  function settle() {
    active = false;
    requesting = false;
  }

  // Arms one render of the current pending state. Replaced by any later arm.
  function arm(delay: number, gated: boolean) {
    stop();
    if (state.phase !== 'pending' || !doc) return;
    const { request, last } = state;
    const { code } = doc;
    const config = normalizeRenderConfig(doc.mermaidConfig);
    const controller = new AbortController();
    const { signal } = controller;
    // A gated render is skipped while the user is typing; a requested one is not.
    const shouldStart = () => !gated || !isEditing();
    let measured: number | null = null;
    let stopWait = () => {};
    const run = async () => {
      if (signal.aborted) return;
      if (!shouldStart()) {
        settle();
        return;
      }
      try {
        const svg = await renderMermaid(code, config, 'svg', {
          signal, shouldStart, onMeasured: (ms) => { measured = ms; },
        });
        if (signal.aborted) return;
        // null without abort: the gate skipped it. resume() re-arms.
        if (svg === null) {
          settle();
          publishTiming();
          return;
        }
        settle();
        update({ phase: 'ready', request, result: { ...request, svg, theme: config.theme } });
        if (measured !== null) {
          cost = measured;
          if (!paused && cost >= PAUSE_AT) paused = true;
          else if (paused && cost < RESUME_BELOW) paused = false;
        }
        publishTiming();
      } catch (error) {
        if (signal.aborted) return;
        settle();
        // A failed render leaves the cost alone: syntax errors fail early.
        const message = (error as { message?: unknown } | null)?.message;
        update({ phase: 'failed', request, last,
          error: typeof message === 'string' && message ? message : 'Unable to render diagram.' });
        publishTiming();
      }
    };
    // Expected slow renders let the "rendering" hint paint before Mermaid blocks.
    const stopTimer = later(() => {
      if (cost !== null && cost >= HINT_AT) stopWait = afterPaint(run, 0);
      else return run();
    }, delay);
    active = true;
    requesting = !gated;
    cancel = () => {
      stopTimer();
      stopWait();
      controller.abort();
    };
  }

  return {
    submit(next: DiagramDocument) {
      doc = next;
      const projected = projectPreview(state, next);
      if (projected === state) return;
      const replaced = lineage !== next.lineage;
      const configChanged = settings !== next.mermaidConfig;
      lineage = next.lineage;
      settings = next.mermaidConfig;
      if (replaced) {
        cost = null;
        paused = false;
      }
      stop();
      track(projected);
      if (projected.phase === 'pending') {
        // FC2.1 preserves the config reference across edits and equivalent updates.
        // Text edits arrive after the editor's EDIT_SYNC_DELAY pause; for cheap
        // diagrams last key -> render start stays at 150 ms (FC3.1). Preset bursts
        // keep at least 200 ms because they can straddle 150 ms. A paused lineage
        // renders only on request.
        if (replaced) arm(0, true);
        else if (requested) arm(0, false);
        else if (!paused) arm(renderDelay(cost, configChanged ? 'config' : 'text'), true);
      }
      publishTiming();
    },
    /** Renders the current text at once, in either mode. Flush the editor first. */
    renderNow() {
      requested = true;
      stopExpiry();
      stopExpiry = nextTask(() => { requested = false; }, 0);
      if (state.phase === 'pending') arm(0, false);
      publishTiming();
    },
    /** The editor stopped holding unsynced text: re-arm a render the gate skipped. */
    resume() {
      if (state.phase === 'pending' && !active && !paused) arm(renderDelay(cost, 'text'), true);
      publishTiming();
    },
    /** The scheduler's own state, including unpublished `pending`. */
    current: () => state,
    timing: () => published,
    dispose() {
      stop();
      stopExpiry();
      requested = false;
      lineage = settings = doc = undefined;
      cost = null;
      paused = false;
      state = { phase: 'empty' };
    },
  };
}
