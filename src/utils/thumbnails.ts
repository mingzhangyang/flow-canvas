// FC4.2: gallery thumbnails, rendered in the browser from each diagram's own
// code and theme. Nothing is stored: results live in a small in-memory cache
// for as long as the page is open. Every thumbnail goes through the same path
// as the preview (renderMermaid: source gate, strict config, validated SVG),
// as a background job behind the editor's renders.
import { normalizeRenderConfig, type ChartTheme, type MermaidRenderConfig } from '../config/mermaid-config';
import type { ValidatedSvg } from './mermaid-security';
import type { RenderOptions } from './preview';
import { renderMermaid } from './mermaid-render';
import { DiagramSecurityError, THUMBNAIL_CODE_MAX } from './mermaid-source';

export interface ThumbnailSource {
  code: string;
  config: MermaidRenderConfig;
}

export type Thumbnail =
  | { ok: true; svg: ValidatedSvg; theme: ChartTheme }
  /** `transient`: the failure may not repeat (a chunk failed to load, a timeout); it is not cached. */
  | { ok: false; transient?: true };

/**
 * FC4.2 (review): failures that will repeat for the same source and settings:
 * the source gate or SVG validation (DiagramSecurityError) and Mermaid's
 * parsers (jison errors carry `hash`; Langium parsers throw MermaidParseError;
 * an unknown header is UnknownDiagramError). Anything else — a lazy chunk that
 * failed to load, a network or timeout error — is transient and retried.
 */
export function isLastingRenderFailure(error: unknown) {
  if (error instanceof DiagramSecurityError) return true;
  if (!(error instanceof Error)) return false;
  if (error.name === 'MermaidParseError' || error.name === 'UnknownDiagramError') return true;
  if ('hash' in error && typeof (error as { hash?: unknown }).hash === 'object') return true;
  return /^(?:Parse error|Lexical error|Lexer error|Parsing failed|Parser error)/i.test(error.message);
}

type Renderer = (code: string, config: MermaidRenderConfig, kind: 'svg', options: RenderOptions) => Promise<ValidatedSvg | null>;

export interface ThumbnailServiceOptions {
  /** Requests admitted at once: waiting in the render queue or rendering. */
  limit?: number;
  /** Results kept, least recently used first out. */
  cacheSize?: number;
  /** Runs the next admission after a render settles, so input can run in between. */
  yieldTask?: (run: () => void) => void;
}

/**
 * The thumbnail source for a diagram, or null when it is too large to render
 * as a thumbnail (the card then says "Open to preview"). The same limit as the
 * public gallery's list, so a large library diagram cannot stall the Library tab
 * or keep the editor's preview waiting.
 */
export function thumbnailSource(code: string | undefined, config: MermaidRenderConfig | undefined): ThumbnailSource | null {
  return typeof code === 'string' && code.length <= THUMBNAIL_CODE_MAX && config ? { code, config } : null;
}

export function thumbnailKey({ code, config }: ThumbnailSource) {
  const { theme, fontFamily, htmlLabels } = normalizeRenderConfig(config);
  return JSON.stringify([theme, fontFamily, htmlLabels, code]);
}

export function createThumbnailService(render: Renderer, {
  limit = 2, cacheSize = 48, yieldTask = (run) => { setTimeout(run, 0); },
}: ThumbnailServiceOptions = {}) {
  const cache = new Map<string, Thumbnail>();
  const waiting: Array<() => void> = [];
  let active = 0;

  const remember = (key: string, value: Thumbnail) => {
    cache.delete(key);
    cache.set(key, value);
    while (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
  };

  const pump = () => {
    while (active < limit && waiting.length) waiting.shift()!();
  };

  const settle = () => {
    active -= 1;
    yieldTask(pump);
  };

  function request(source: ThumbnailSource, signal?: AbortSignal): Promise<Thumbnail | null> {
    const key = thumbnailKey(source);
    const cached = cache.get(key);
    if (cached) {
      remember(key, cached);
      return Promise.resolve(cached);
    }
    if (signal?.aborted) return Promise.resolve(null);
    // Callers pass sources from thumbnailSource(); never render an oversized one.
    if (source.code.length > THUMBNAIL_CODE_MAX) return Promise.resolve({ ok: false });
    const config = normalizeRenderConfig(source.config);
    return new Promise((resolve) => {
      const start = () => {
        signal?.removeEventListener('abort', drop);
        if (signal?.aborted) return resolve(null);
        const hit = cache.get(key);
        if (hit) return resolve(hit);
        active += 1;
        render(source.code, config, 'svg', { signal, background: true }).then((svg) => {
          if (svg === null) return resolve(null);
          const value: Thumbnail = { ok: true, svg, theme: config.theme };
          remember(key, value);
          resolve(value);
        }, (error: unknown) => {
          if (!isLastingRenderFailure(error)) return resolve({ ok: false, transient: true });
          const value: Thumbnail = { ok: false };
          remember(key, value);
          resolve(value);
        }).finally(settle);
      };
      const drop = () => {
        const index = waiting.indexOf(start);
        if (index >= 0) waiting.splice(index, 1);
        resolve(null);
      };
      signal?.addEventListener('abort', drop, { once: true });
      waiting.push(start);
      pump();
    });
  }

  return {
    request,
    /** For tests: admitted requests and waiting requests. */
    stats: () => ({ active, waiting: waiting.length, cached: cache.size }),
  };
}

export type ThumbnailService = ReturnType<typeof createThumbnailService>;

let shared: ThumbnailService | null = null;

/** The page's one service. */
export function thumbnailService() {
  shared ??= createThumbnailService(renderMermaid);
  return shared;
}
