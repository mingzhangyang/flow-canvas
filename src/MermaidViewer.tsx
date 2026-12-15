import { type FC, useCallback, useEffect, useRef, useState } from 'react';
import { TransformWrapper, TransformComponent, useControls } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, Maximize, Download, FileImage, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { renderMermaid } from './utils/mermaid-render';

type MermaidTheme = 'default' | 'neutral' | 'dark' | 'forest' | 'base';
type MermaidSecurityLevel = 'strict' | 'loose' | 'antiscript' | 'sandbox';

export interface MermaidRenderConfig {
  theme: MermaidTheme;
  securityLevel: MermaidSecurityLevel;
  fontFamily: string;
  htmlLabels: boolean;
}

interface RenderSnapshot {
  code: string;
  config: MermaidRenderConfig;
  svgCode: string;
  error: string;
}

interface PreviewState {
  svgCode: string;
  error: string;
  isGenerating: boolean;
  canExport: boolean;
}

interface MermaidViewerProps {
  code: string;
  config: MermaidRenderConfig;
  preview: PreviewState;
  onCopyShareLink: () => void;
  shareStatus: string;
}

// Owned by AppLayout, so switching between mobile Code and Preview does not
// discard the last valid SVG or start a duplicate render.
export function useMermaidRender(code: string, config: MermaidRenderConfig): PreviewState {
  const [snapshot, setSnapshot] = useState<RenderSnapshot | null>(null);
  const hasCode = Boolean(code.trim());
  const isCurrent = snapshot !== null && snapshot.code === code && snapshot.config === config;

  useEffect(() => {
    if (!code.trim()) {
      setSnapshot(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const svg = await renderMermaid(code, config, 'svg', () => cancelled);
        if (!cancelled && svg !== null) {
          setSnapshot({ code, config, svgCode: svg, error: '' });
        }
      } catch (error: unknown) {
        if (!cancelled) {
          const message = (error as { message?: unknown } | null)?.message;
          setSnapshot((previous) => ({
            code, config, svgCode: previous?.svgCode ?? '',
            error: typeof message === 'string' && message ? message : 'Unable to render diagram.',
          }));
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [code, config]);

  // Only report errors for the current source/config. While computing, the old
  // image is visibly stale and cannot be exported as the current diagram.
  const svgCode = hasCode ? snapshot?.svgCode ?? '' : '';
  const error = hasCode && isCurrent ? snapshot.error : '';
  return {
    svgCode,
    error,
    isGenerating: hasCode && !isCurrent,
    canExport: hasCode && isCurrent && !error && Boolean(svgCode),
  };
}

const RESIZE_FIT_DEBOUNCE_MS = 120;

function getSvgDimensions(svgCode: string) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgCode, 'image/svg+xml');
  const svg = doc.documentElement;

  const parseValue = (value: string | null) => {
    if (!value || !/^\d+(?:\.\d+)?(?:px)?$/.test(value.trim())) return Number.NaN;
    return Number.parseFloat(value);
  };

  let width = parseValue(svg.getAttribute('width'));
  let height = parseValue(svg.getAttribute('height'));

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    const viewBox = svg.getAttribute('viewBox');
    if (viewBox) {
      const parts = viewBox
        .split(/[\s,]+/)
        .map((part) => Number.parseFloat(part))
        .filter((part) => Number.isFinite(part));

      if (parts.length === 4) {
        width = parts[2];
        height = parts[3];
      }
    }
  }

  return {
    width: Number.isFinite(width) && width > 0 ? Math.round(width) : 1200,
    height: Number.isFinite(height) && height > 0 ? Math.round(height) : 800,
  };
}

interface ViewerInnerProps {
  svgCode: string;
  error: string;
  canExport: boolean;
  onCopyShareLink: () => void;
  shareStatus: string;
  code: string;
  config: MermaidRenderConfig;
}

const ViewerInner: FC<ViewerInnerProps> = ({
  svgCode,
  error,
  canExport,
  onCopyShareLink,
  shareStatus,
  code,
  config,
}: ViewerInnerProps) => {
  const { zoomIn, zoomOut, centerView, zoomToElement } = useControls();
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [actionStatus, setActionStatus] = useState('');
  const diagramRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const resizeTimerRef = useRef<number | null>(null);
  const errorLine = error.match(/\bline\s+(\d+)\b/i)?.[1];
  const isSecurityError = error.startsWith('Security policy:');
  const [image, setImage] = useState<{ source: string; url: string; width: number; height: number } | null>(null);

  useEffect(() => {
    if (!svgCode) {
      setImage(null);
      return;
    }
    // SVG is displayed as an image, not as active DOM. The URL belongs to this
    // effect, including StrictMode cleanup and mobile preview unmounts.
    const url = URL.createObjectURL(new Blob([svgCode], { type: 'image/svg+xml;charset=utf-8' }));
    setImage({ source: svgCode, url, ...getSvgDimensions(svgCode) });
    return () => URL.revokeObjectURL(url);
  }, [svgCode]);
  const currentImage = image?.source === svgCode ? image : null;

  // useControls creates fresh callbacks on every React render. Refresh the
  // controls without restarting auto-fit or the ResizeObserver on metadata,
  // export status, or other unrelated viewer updates.
  const fitControlsRef = useRef({ zoomToElement, centerView });
  useEffect(() => {
    fitControlsRef.current = { zoomToElement, centerView };
  }, [zoomToElement, centerView]);

  const fitToView = useCallback(() => {
    const { zoomToElement, centerView } = fitControlsRef.current;
    if (diagramRef.current) {
      zoomToElement(diagramRef.current, undefined, 250);
    } else {
      centerView(1, 200);
    }
  }, []);

  useEffect(() => {
    // Auto-fit rendered SVG into viewport after DOM updates.
    if (currentImage) {
      const timer = setTimeout(() => {
        fitToView();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [currentImage, fitToView]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !currentImage) return;

    const observer = new ResizeObserver(() => {
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
      }
      resizeTimerRef.current = window.setTimeout(() => {
        fitToView();
      }, RESIZE_FIT_DEBOUNCE_MS);
    });

    observer.observe(viewport);

    return () => {
      observer.disconnect();
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
        resizeTimerRef.current = null;
      }
    };
  }, [currentImage, fitToView]);

  useEffect(() => {
    if (!actionStatus) return;
    const timer = setTimeout(() => setActionStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [actionStatus]);

  const handleDownload = () => {
    if (!canExport) return;
    try {
      const blob = new Blob([svgCode], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `flowchart-${Date.now()}.svg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      setActionStatus('SVG export started');
    } catch {
      setActionStatus('SVG export failed');
    }
  };

  const handleDownloadPng = async () => {
    if (!canExport || isExportingPng) return;
    setIsExportingPng(true);

    let svgUrl = '';
    let pngUrl = '';

    try {
      // Re-render without htmlLabels: SVG foreignObject elements taint the canvas,
      // causing canvas.toBlob() to throw a SecurityError.
      const exportSvg = await renderMermaid(code, { ...config, htmlLabels: false }, 'png');
      if (exportSvg === null) throw new Error('PNG render was cancelled.');

      const { width, height } = getSvgDimensions(exportSvg);
      const svgBlob = new Blob([exportSvg], { type: 'image/svg+xml;charset=utf-8' });
      svgUrl = URL.createObjectURL(svgBlob);

      const image = new Image();
      image.decoding = 'async';

      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Failed to load SVG for PNG export.'));
        image.src = svgUrl;
      });

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('Failed to initialize canvas context for PNG export.');
      }

      context.clearRect(0, 0, width, height);
      context.drawImage(image, 0, 0, width, height);

      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to generate PNG.'));
        }, 'image/png');
      });

      pngUrl = URL.createObjectURL(pngBlob);
      const link = document.createElement('a');
      link.href = pngUrl;
      link.download = `flowchart-${Date.now()}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setActionStatus('PNG export started');
    } catch {
      setActionStatus('PNG export failed');
    } finally {
      if (svgUrl) URL.revokeObjectURL(svgUrl);
      if (pngUrl) URL.revokeObjectURL(pngUrl);
      setIsExportingPng(false);
    }
  };

  return (
    <>
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col items-end gap-2 sm:inset-x-5 sm:bottom-5">
        {error ? (
          <section
            data-testid="preview-error"
            aria-label="Diagram error"
            className="pointer-events-auto max-h-[min(34dvh,12rem)] w-full max-w-xl self-center overflow-y-auto overscroll-contain rounded-xl border border-destructive/35 bg-background/95 p-3 text-xs text-destructive shadow-lg"
          >
            <div role="alert">
              <p className="font-semibold">{isSecurityError ? 'Rendering blocked for safety' : 'Syntax error'}{errorLine ? ` · Line ${errorLine}` : ''}</p>
              <p className="mt-1 line-clamp-2 whitespace-pre-wrap [overflow-wrap:anywhere]">{error.split(/\r?\n/).find((line) => line.trim())}</p>
            </div>
            {svgCode ? <p className="mt-1 text-muted-foreground">Showing last valid preview</p> : null}
            <details key={error} className="mt-1.5">
              <summary className="cursor-pointer font-medium focus-visible:outline-ring">Details</summary>
              <pre className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{error}</pre>
            </details>
          </section>
        ) : null}
        {actionStatus ? (
          <div
            role="status"
            className="fc-pill pointer-events-auto text-xs text-muted-foreground shadow-lg shadow-foreground/8"
          >
            {actionStatus}
          </div>
        ) : null}
        {shareStatus ? (
          <div
            role="status"
            className="fc-pill pointer-events-auto text-xs text-muted-foreground shadow-lg shadow-foreground/8"
          >
            {shareStatus}
          </div>
        ) : null}

        <div
          className="pointer-events-auto flex max-w-full flex-wrap justify-end items-center gap-2 rounded-[1.75rem] border border-border/70 bg-background/76 p-1.5 shadow-2xl shadow-foreground/14 ring-1 ring-foreground/8 backdrop-blur-xl supports-[backdrop-filter]:bg-background/62"
          aria-label="Viewer controls"
        >
          <div className="flex items-center gap-1 rounded-[1.35rem] bg-muted/42 p-1 shadow-inner">
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-2xl text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm"
              onClick={() => zoomOut()}
              aria-label="Zoom out"
              title="Zoom Out"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-2xl text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm"
              onClick={() => zoomIn()}
              aria-label="Zoom in"
              title="Zoom In"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="rounded-2xl text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm"
              onClick={fitToView}
              aria-label="Fit diagram to view"
              title="Fit to View"
            >
              <Maximize className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex items-center gap-1 rounded-[1.35rem] bg-primary/8 p-1 shadow-inner">
            <Button
              variant="ghost"
              size="sm"
              className="rounded-2xl px-2.5 text-primary hover:bg-primary/14 hover:text-primary"
              onClick={onCopyShareLink}
              aria-label="Copy share link"
              title="Share"
            >
              <Link2 className="h-4 w-4" />
              Share
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-2xl px-2.5 text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm"
              onClick={handleDownload}
              aria-label="Download as SVG"
              title="Download SVG"
              disabled={!canExport}
            >
              <Download className="h-4 w-4" />
              SVG
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="rounded-2xl px-2.5 text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm"
              onClick={handleDownloadPng}
              aria-label="Download as PNG"
              title="Download PNG"
              disabled={!canExport || isExportingPng}
            >
              <FileImage className="h-4 w-4" />
              {isExportingPng ? 'PNG...' : 'PNG'}
            </Button>
          </div>
        </div>
      </div>

      <div ref={viewportRef} data-testid="preview-viewport" className="absolute inset-0 w-full h-full overflow-hidden cursor-grab active:cursor-grabbing">
        <TransformComponent
          wrapperClass="w-full h-full"
          wrapperStyle={{ width: '100%', height: '100%' }}
          contentClass="w-max h-max p-12"
        >
            {currentImage ? (
              <div
                ref={diagramRef}
                className={`mermaid-wrapper transition-opacity duration-300 ${canExport ? '' : 'opacity-60 pointer-events-none'}`}
              >
                <img
                  data-testid="diagram-image"
                  src={currentImage.url}
                  width={currentImage.width}
                  height={currentImage.height}
                  alt="Mermaid diagram preview"
                  draggable={false}
                  className="block max-w-none"
                  onError={() => setActionStatus('Preview image failed to load')}
                />
              </div>
            ) : svgCode || error ? null : (
              <div className="fc-surface-soft fc-brand-wash m-auto flex w-full max-w-md flex-col items-center justify-center gap-1.5 border-dashed p-6 text-center text-muted-foreground">
                  <p className="text-sm font-semibold text-foreground">Ready to render</p>
                  <p className="text-xs">Type your Mermaid syntax to generate a diagram.</p>
              </div>
            )}
        </TransformComponent>
      </div>
    </>
  );
};

export const MermaidViewer: FC<MermaidViewerProps> = ({ code, config, preview, onCopyShareLink, shareStatus }) => {
  const { svgCode, error, isGenerating, canExport } = preview;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-dot-pattern">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_18%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent_26rem),radial-gradient(circle_at_82%_72%,color-mix(in_oklch,var(--accent)_18%,transparent),transparent_24rem)] opacity-80" />
      <div 
         className={`fc-pill absolute right-4 top-4 z-50 flex items-center justify-center text-muted-foreground transition-opacity duration-300 ${isGenerating && !error ? 'opacity-100' : 'opacity-0'}`}
      >
          <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin mr-2" />
          <p className="text-xs font-medium">Computing...</p>
      </div>

      <TransformWrapper
        initialScale={1}
        minScale={0.1}
        maxScale={10}
        centerOnInit={true}
        limitToBounds={false}
      >
        <ViewerInner svgCode={svgCode} error={error} canExport={canExport} onCopyShareLink={onCopyShareLink} shareStatus={shareStatus} code={code} config={config} />
      </TransformWrapper>
    </div>
  );
}
