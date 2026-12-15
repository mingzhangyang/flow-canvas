import type { MermaidRenderConfig } from '../MermaidViewer';

type MermaidApi = (typeof import('mermaid'))['default'];

let mermaidLoader: Promise<MermaidApi> | null = null;
let renderTail: Promise<unknown> = Promise.resolve();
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
export function renderMermaid(
  code: string,
  config: MermaidRenderConfig,
  kind: 'svg' | 'png',
  isCancelled: () => boolean = () => false,
): Promise<string | null> {
  const render = async () => {
    if (isCancelled()) return null;
    const mermaid = await loadMermaid();
    if (isCancelled()) return null;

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
      mermaid.initialize({
        startOnLoad: false,
        suppressErrorRendering: true,
        theme: config.theme,
        securityLevel: config.securityLevel,
        themeVariables: { fontFamily: config.fontFamily || 'inherit' },
        flowchart: { htmlLabels: config.htmlLabels },
      });
      const { svg } = await mermaid.render(id, code, host);
      return isCancelled() ? null : svg;
    } finally {
      // Even when the renderer throws or cancellation occurs mid-render, remove
      // the request-owned host (including its temporary SVG or sandbox iframe).
      host.remove();
    }
  };

  const result = renderTail.then(render);
  // A failed request must not poison subsequent preview or export requests.
  renderTail = result.catch(() => undefined);
  return result;
}
