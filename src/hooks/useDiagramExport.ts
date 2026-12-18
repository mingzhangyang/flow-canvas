import { useLayoutEffect, useRef, useState } from 'react';
import type { DiagramDocument } from '../domain/document';
import { currentResult, type PreviewState } from '../utils/preview';
import { getExportSettings } from './useExportSettings';
import { exportDiagram, PngSizeError, type ExportFormat } from '../utils/diagram-export';

export function useDiagramExport(doc: DiagramDocument, preview: PreviewState, report: (message: string) => void) {
  const result = currentResult(preview, doc);
  const lifetime = useRef<AbortController | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);

  // Metadata-only updates preserve the exact verified result.
  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    setIsExportingPng(false);
    report('');
    return () => controller.abort();
  }, [result, report]);

  async function download(format: ExportFormat) {
    const signal = lifetime.current?.signal;
    const png = format === 'png';
    if (!result || !signal || signal.aborted || (png && isExportingPng)) return;
    if (png) setIsExportingPng(true);
    const label = format.toUpperCase();
    try {
      const started = await exportDiagram(doc, preview, format, signal, getExportSettings());
      if (started && !signal.aborted) report(`${label} export started`);
    } catch (error) {
      if (!signal.aborted) report(png && error instanceof PngSizeError
        ? 'PNG too large. Download as SVG instead.' : `${label} export failed`);
    } finally {
      if (png && !signal.aborted) setIsExportingPng(false);
    }
  }

  return { canExport: result !== null, isExportingPng, download };
}
