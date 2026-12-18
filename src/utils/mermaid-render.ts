import { createRenderQueue } from './render-queue';
import type { MermaidRenderConfig } from '../config/mermaid-config';
import type { RenderOptions } from './preview';
import { createSecureMermaidConfig, prepareMermaidSource, validateStaticSvg, type ValidatedSvg } from './mermaid-security';

type MermaidApi = (typeof import('mermaid'))['default'];

let mermaidLoader: Promise<MermaidApi> | null = null;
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

// Mermaid has global configuration. Serialize initialization and rendering together,
// including export, and skip queued requests that no longer belong to the editor.
// FC3.2: `shouldStart` is checked once the queue has taken the job and Mermaid
// has loaded, so a render is not started while the user is typing; `onMeasured`
// receives the Mermaid execution time, without queue wait or chunk loading.
export function renderMermaid(
  code: string,
  config: MermaidRenderConfig,
  kind: 'svg' | 'png',
  { signal, shouldStart = () => true, onMeasured }: RenderOptions = {},
): Promise<ValidatedSvg | null> {
  const isCancelled = () => signal?.aborted;
  const render = async () => {
    if (isCancelled()) return null;
    const source = prepareMermaidSource(code);
    const secureConfig = createSecureMermaidConfig(config, kind);
    const mermaid = await loadMermaid();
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

  return enqueue(render, signal);
}
