import { type FC, useEffect, useRef, useState } from 'react';
import { TransformWrapper, TransformComponent, useControls } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, Maximize, Download, FileImage, Link2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

type MermaidTheme = 'default' | 'neutral' | 'dark' | 'forest' | 'base';
type MermaidSecurityLevel = 'strict' | 'loose' | 'antiscript' | 'sandbox';

export interface MermaidRenderConfig {
  theme: MermaidTheme;
  securityLevel: MermaidSecurityLevel;
  fontFamily: string;
  htmlLabels: boolean;
}

interface MermaidViewerProps {
  code: string;
  config: MermaidRenderConfig;
  onCopyShareLink: () => void;
  shareStatus: string;
}

type MermaidApi = (typeof import('mermaid'))['default'];

let mermaidLoader: Promise<MermaidApi> | null = null;

async function loadMermaid() {
  if (!mermaidLoader) {
    mermaidLoader = import('mermaid').then((mod) => mod.default);
  }
  return mermaidLoader;
}

function buildMermaidConfig(config: MermaidRenderConfig) {
  return {
    startOnLoad: false,
    theme: config.theme,
    securityLevel: config.securityLevel,
    themeVariables: {
      fontFamily: config.fontFamily || 'inherit',
    },
    flowchart: {
      htmlLabels: config.htmlLabels,
    },
  };
}

let idCounter = 0;
const RESIZE_FIT_DEBOUNCE_MS = 120;

function getSvgDimensions(svgCode: string) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgCode, 'image/svg+xml');
  const svg = doc.documentElement;

  const parseValue = (value: string | null) => {
    if (!value) return Number.NaN;
    return Number.parseFloat(value.replace('px', ''));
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
  onCopyShareLink: () => void;
  shareStatus: string;
  code: string;
  config: MermaidRenderConfig;
}

const ViewerInner: FC<ViewerInnerProps> = ({
  svgCode,
  error,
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

  const fitToView = () => {
    if (diagramRef.current) {
      zoomToElement(diagramRef.current, undefined, 250);
    } else {
      centerView(1, 200);
    }
  };

  useEffect(() => {
    // Auto-fit rendered SVG into viewport after DOM updates.
    if (svgCode && !error) {
      const timer = setTimeout(() => {
        fitToView();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [svgCode, error, zoomToElement, centerView]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !svgCode || error) return;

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
  }, [svgCode, error, zoomToElement, centerView]);

  useEffect(() => {
    if (!actionStatus) return;
    const timer = setTimeout(() => setActionStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [actionStatus]);

  const handleDownload = () => {
    if (!svgCode) return;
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
    if (!svgCode || isExportingPng) return;
    setIsExportingPng(true);

    let svgUrl = '';
    let pngUrl = '';

    try {
      // Re-render without htmlLabels: SVG foreignObject elements taint the canvas,
      // causing canvas.toBlob() to throw a SecurityError.
      const mermaid = await loadMermaid();
      mermaid.initialize(buildMermaidConfig({ ...config, htmlLabels: false }));
      const id = `mermaid-png-${Date.now()}-${idCounter++}`;
      const { svg: exportSvg } = await mermaid.render(id, code);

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
      <div className="pointer-events-none absolute bottom-24 right-5 z-20 flex flex-col items-end gap-2">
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
      </div>

      <div
        className="absolute bottom-5 right-5 z-10 flex max-w-[calc(100%_-_2.5rem)] items-center gap-2 rounded-[1.75rem] border border-border/70 bg-background/76 p-1.5 shadow-2xl shadow-foreground/14 ring-1 ring-foreground/8 backdrop-blur-xl supports-[backdrop-filter]:bg-background/62"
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
            disabled={!svgCode || !!error}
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
            disabled={!svgCode || !!error || isExportingPng}
          >
            <FileImage className="h-4 w-4" />
            {isExportingPng ? 'PNG...' : 'PNG'}
          </Button>
        </div>
      </div>
      
      <div ref={viewportRef} className="absolute inset-0 w-full h-full overflow-hidden cursor-grab active:cursor-grabbing">
        <TransformComponent
          wrapperClass="w-full h-full"
          wrapperStyle={{ width: '100%', height: '100%' }}
          contentClass="w-max h-max p-12"
        >
            {svgCode && !error ? (
              <div
                ref={diagramRef}
                className="mermaid-wrapper transition-opacity duration-300 [&>svg]:max-w-none"
                dangerouslySetInnerHTML={{ __html: svgCode }}
              />
            ) : error ? (
              <div className="fc-surface-soft m-auto flex w-full max-w-lg flex-col items-center justify-center border-destructive/30 bg-destructive/10 p-5 text-center font-mono text-sm text-destructive">
                <p className="font-semibold mb-2">Syntax Error</p>
                <pre className="whitespace-pre-wrap text-xs text-left w-full max-h-56 overflow-auto">{error}</pre>
              </div>
            ) : (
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

export const MermaidViewer: FC<MermaidViewerProps> = ({ code, config, onCopyShareLink, shareStatus }: MermaidViewerProps) => {
  const [svgCode, setSvgCode] = useState<string>('');
  const [error, setError] = useState<string>('');
  
  // Track previous code to avoid clearing the display if we don't need to.
  // We simply update "isGenerating" based on internal state.
  const [isGenerating, setIsGenerating] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    
    if (!code.trim()) {
      setSvgCode('');
      setError('');
      setIsGenerating(false);
      return;
    }

    setIsGenerating(true);

    const renderChart = async () => {
      try {
        const mermaid = await loadMermaid();
        mermaid.initialize(buildMermaidConfig(config));
        const id = `mermaid-svg-${Date.now()}-${idCounter++}`;
        const { svg } = await mermaid.render(id, code);
        
        if (!isCancelled) {
          setError('');
          setSvgCode(svg);
          setIsGenerating(false);
        }
      } catch (err: any) {
        if (!isCancelled) {
           setError(err?.message || 'Syntax Error');
           setIsGenerating(false);
        }
      }
    };
    
    // Slight debounce for compilation
    const timeout = setTimeout(renderChart, 200);
    
    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    }
  }, [code, config]);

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
        <ViewerInner svgCode={svgCode} error={error} onCopyShareLink={onCopyShareLink} shareStatus={shareStatus} code={code} config={config} />
      </TransformWrapper>
    </div>
  );
}
