import type { DiagramDocument } from '../domain/document';
import { chartGround, normalizeRenderConfig } from '../config/mermaid-config';
import { currentResult, type PreviewState } from './preview';
import { renderMermaid } from './mermaid-render';
import { withSvgGround, type ValidatedSvg } from './mermaid-security';
import { getSvgDimensions } from './svg-dimensions';
import { downloadBlob } from './download';

export type ExportFormat = 'svg' | 'png';

export function svgBlob(svg: ValidatedSvg) {
  return new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
}

export class PngSizeError extends RangeError {}

// Limit a single RGBA backing store to 128 MiB before allocating a canvas.
export function checkPngSize(width: number, height: number) {
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= 32767)
    || width * height > 32 * 1024 * 1024) {
    throw new PngSizeError('PNG dimensions exceed the export limit.');
  }
}

const exportFileName = (format: ExportFormat) => `flowchart-${Date.now()}.${format}`;

async function encodePng(svg: ValidatedSvg, signal: AbortSignal, ground: string | null) {
  const { width, height } = getSvgDimensions(svg);
  checkPngSize(width, height);
  const image = new Image();
  const canvas = document.createElement('canvas');
  const url = URL.createObjectURL(svgBlob(svg));
  const abort = () => image.removeAttribute('src');
  try {
    image.decoding = 'async';
    signal.addEventListener('abort', abort, { once: true });
    image.src = url;
    await image.decode();
    signal.throwIfAborted();

    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas context unavailable.');
    // FC4.1: fill the whole canvas first, so no engine's scaling or rounding
    // can leave a transparent edge.
    if (ground) {
      context.fillStyle = ground;
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(image, 0, 0, width, height);
    // toBlob snapshots the bitmap synchronously. Release our canvas and
    // decode URL in finally even if the browser delays its callback.
    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(new Error('PNG encoding failed.'));
      }, 'image/png');
    });
  } finally {
    signal.removeEventListener('abort', abort);
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

export interface ExportOptions {
  /** FC4.1: leave the background transparent instead of the theme's ground. */
  transparent?: boolean;
}

// The caller owns the lifetime of the current result. Keep SVG download
// synchronous with the click and share the preview execution slot for PNG.
export async function exportDiagram(doc: DiagramDocument, preview: PreviewState,
  format: ExportFormat, signal: AbortSignal, { transparent = false }: ExportOptions = {}) {
  const result = currentResult(preview, doc);
  if (!result || signal.aborted) return false;
  // FC4.1: the ground is added to validated SVG and re-validated.
  const ground = transparent ? null : chartGround(result.theme);
  const grounded = (svg: ValidatedSvg) => ground === null ? svg : withSvgGround(svg, ground);
  if (format === 'svg') {
    downloadBlob(svgBlob(grounded(result.svg)), exportFileName(format));
    return true;
  }

  const config = normalizeRenderConfig({ ...doc.mermaidConfig, htmlLabels: false });
  const svg = await renderMermaid(doc.code, config, 'png', { signal });
  if (svg === null || signal.aborted) return false;
  const blob = await encodePng(grounded(svg), signal, ground);
  if (signal.aborted) return false;
  downloadBlob(blob, exportFileName(format));
  return true;
}
