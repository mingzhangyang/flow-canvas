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

/**
 * FC4.5: where the diagram goes on a larger canvas (a social layout). The
 * canvas is still created and filled here, the only module that may; the
 * caller only computes the frame and draws its own text on top.
 */
export interface RasterFrame {
  width: number;
  height: number;
  x: number;
  y: number;
  drawWidth: number;
  drawHeight: number;
  /** Runs after the diagram is drawn, e.g. a caption with fillText. */
  decorate?: (context: CanvasRenderingContext2D) => void;
}

/**
 * Rasterizes validated SVG (FC1.3: nothing else may reach a canvas). Without
 * a frame the PNG has the diagram's own size, as Download PNG always did.
 */
export async function rasterizeSvg(svg: ValidatedSvg, signal: AbortSignal, ground: string | null, frame?: RasterFrame) {
  const { width, height } = frame ?? getSvgDimensions(svg);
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
    if (frame) {
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, frame.x, frame.y, frame.drawWidth, frame.drawHeight);
      frame.decorate?.(context);
    } else {
      context.drawImage(image, 0, 0, width, height);
    }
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

export interface ExportSvg {
  /** Re-rendered without HTML labels, grounded and re-validated. */
  svg: ValidatedSvg;
  ground: string | null;
  width: number;
  height: number;
}

/**
 * The SVG a PNG is made from: the current text re-rendered with HTML labels
 * off (an image cannot draw foreignObject reliably), on its theme's ground
 * unless transparent. Null when the result is no longer current.
 */
export async function renderExportSvg(doc: DiagramDocument, preview: PreviewState, signal: AbortSignal,
  { transparent = false }: ExportOptions = {}): Promise<ExportSvg | null> {
  const result = currentResult(preview, doc);
  if (!result || signal.aborted) return null;
  const ground = transparent ? null : chartGround(result.theme);
  const config = normalizeRenderConfig({ ...doc.mermaidConfig, htmlLabels: false });
  const rendered = await renderMermaid(doc.code, config, 'png', { signal });
  if (rendered === null || signal.aborted) return null;
  // FC4.1: the ground is added to validated SVG and re-validated.
  const svg = ground === null ? rendered : withSvgGround(rendered, ground);
  return { svg, ground, ...getSvgDimensions(svg) };
}

// The caller owns the lifetime of the current result. Keep SVG download
// synchronous with the click and share the preview execution slot for PNG.
export async function exportDiagram(doc: DiagramDocument, preview: PreviewState,
  format: ExportFormat, signal: AbortSignal, { transparent = false }: ExportOptions = {}) {
  const result = currentResult(preview, doc);
  if (!result || signal.aborted) return false;
  if (format === 'svg') {
    // FC4.1: the ground is added to validated SVG and re-validated.
    const ground = transparent ? null : chartGround(result.theme);
    downloadBlob(svgBlob(ground === null ? result.svg : withSvgGround(result.svg, ground)), exportFileName(format));
    return true;
  }

  const source = await renderExportSvg(doc, preview, signal, { transparent });
  if (source === null || signal.aborted) return false;
  const blob = await rasterizeSvg(source.svg, signal, source.ground);
  if (signal.aborted) return false;
  downloadBlob(blob, exportFileName(format));
  return true;
}
