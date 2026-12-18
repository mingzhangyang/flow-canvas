import { createRenderQueue } from './render-queue';
import { isArtTheme, normalizeRenderConfig, type MermaidRenderConfig } from '../config/mermaid-config';
import type { ChartThemeStyle } from '../config/chart-themes';
import type { RenderOptions } from './preview';
import { createSecureMermaidConfig, prepareMermaidSource, validateStaticSvg, type ValidatedSvg } from './mermaid-security';

type MermaidApi = (typeof import('mermaid'))['default'];

let mermaidLoader: Promise<MermaidApi> | null = null;
let themesLoader: Promise<typeof import('../config/chart-themes')['CHART_THEMES']> | null = null;
const enqueue = createRenderQueue();
let idCounter = 0;

function loadMermaid() {
  if (!mermaidLoader) {
    mermaidLoader = import('mermaid').then((mod) => mod.default).catch((error) => {
      mermaidLoader = null;
      throw error;
    });
  }
  return mermaidLoader;
}

// FC4.1: art theme styles are a chunk of their own, loaded on first use.
function loadArtStyle(config: MermaidRenderConfig): Promise<ChartThemeStyle | undefined> {
  const { theme } = normalizeRenderConfig(config);
  if (!isArtTheme(theme)) return Promise.resolve(undefined);
  if (!themesLoader) {
    themesLoader = import('../config/chart-themes').then((mod) => mod.CHART_THEMES).catch((error) => {
      themesLoader = null;
      throw error;
    });
  }
  return themesLoader.then((themes) => themes[theme]);
}

// The Gantt width helper is a small chunk of its own, loaded beside Mermaid,
// and only for Gantt charts (the header check here is a cheap pre-filter).
let ganttLoader: Promise<typeof import('./gantt-width')['ganttLayoutWidth']> | null = null;
function ganttWidth(source: string): Promise<number | null> {
  if (!/(?:^|\n)\s*gantt\b/.test(source)) return Promise.resolve(null);
  if (!ganttLoader) {
    ganttLoader = import('./gantt-width').then((mod) => mod.ganttLayoutWidth).catch((error) => {
      ganttLoader = null;
      throw error;
    });
  }
  return ganttLoader.then((layoutWidth) => layoutWidth(source));
}

// Mermaid has global configuration. Serialize initialization and rendering together,
// including export, and skip queued requests that no longer belong to the editor.
// FC3.2: `shouldStart` is checked once the queue has taken the job and Mermaid
// has loaded, so a render is not started while the user is typing; `onMeasured`
// receives the Mermaid execution time, without queue wait or chunk loading.
export function renderMermaid(
  code: string,
  config: MermaidRenderConfig,
  kind: 'svg' | 'png',
  { signal, shouldStart = () => true, onMeasured, background = false }: RenderOptions = {},
): Promise<ValidatedSvg | null> {
  const isCancelled = () => signal?.aborted;
  const render = async () => {
    if (isCancelled()) return null;
    const source = prepareMermaidSource(code);
    const [mermaid, art, ganttLayout] = await Promise.all([loadMermaid(), loadArtStyle(config), ganttWidth(source)]);
    const secureConfig = createSecureMermaidConfig(config, kind, art, { ganttWidth: ganttLayout });
    if (isCancelled() || !shouldStart()) return null;

    const id = `mermaid-${kind}-${Date.now()}-${idCounter++}`;
    // Keep measurement possible, but never append Mermaid's temporary error SVG
    // directly to the page or to the zoomable preview.
    const host = document.createElement('div');
    host.dataset.flowcanvasRenderHost = '';
    host.setAttribute('aria-hidden', 'true');
    Object.assign(host.style, {
      position: 'fixed', left: '-10000px', top: '0',
      visibility: 'hidden', pointerEvents: 'none',
    });
    document.body.appendChild(host);
    try {
      const started = performance.now();
      mermaid.initialize(secureConfig);
      const { svg } = await mermaid.render(id, source, host);
      if (!isCancelled()) onMeasured?.(performance.now() - started);
      return isCancelled() ? null : validateStaticSvg(svg);
    } finally {
      // Even when the renderer throws or cancellation occurs mid-render, remove
      // the request-owned host (including its temporary SVG or sandbox iframe).
      host.remove();
    }
  };

  return enqueue(render, signal, { background });
}
