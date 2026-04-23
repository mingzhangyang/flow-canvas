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

const ViewerInner: FC<{ svgCode: string, error: string, onCopyShareLink: () => void, shareStatus: string }> = ({
  svgCode,
  error,
  onCopyShareLink,
  shareStatus,
}) => {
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
      const { width, height } = getSvgDimensions(svgCode);
      const svgBlob = new Blob([svgCode], { type: 'image/svg+xml;charset=utf-8' });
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
      {shareStatus ? (
        <div role="status" className="absolute bottom-20 right-6 z-20 text-xs text-muted-foreground bg-background/90 border shadow-sm px-2.5 py-1 rounded-md">
          {shareStatus}
        </div>
      ) : null}
      {actionStatus ? (
        <div role="status" className="absolute bottom-[7.5rem] right-6 z-20 text-xs text-muted-foreground bg-background/90 border shadow-sm px-2.5 py-1 rounded-md">
          {actionStatus}
        </div>
      ) : null}

      <div className="absolute bottom-6 right-6 z-10 flex gap-2 shadow-sm rounded-md border bg-background/80 backdrop-blur pb-0 p-1">
        <Button variant="ghost" size="icon" onClick={() => zoomIn()} aria-label="Zoom in" title="Zoom In">
          <ZoomIn className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => zoomOut()} aria-label="Zoom out" title="Zoom Out">
          <ZoomOut className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" onClick={fitToView} aria-label="Fit diagram to view" title="Fit to View">
            <Maximize className="h-4 w-4 text-muted-foreground" />
        </Button>
        <div className="w-px h-auto bg-border mx-1 my-2"></div>
        <Button variant="ghost" size="icon" onClick={onCopyShareLink} aria-label="Copy share link" title="Share">
          <Link2 className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" onClick={handleDownload} aria-label="Download as SVG" title="Download SVG" disabled={!svgCode || !!error}>
          <Download className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" onClick={handleDownloadPng} aria-label="Download as PNG" title="Download PNG" disabled={!svgCode || !!error || isExportingPng}>
          <FileImage className="h-4 w-4 text-muted-foreground" />
        </Button>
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
              <div className="w-full max-w-lg m-auto flex flex-col items-center justify-center text-red-500 font-mono text-sm text-center p-4 bg-red-50/50 rounded-lg border border-red-200">
                <p className="font-semibold mb-2">Syntax Error</p>
                <pre className="whitespace-pre-wrap text-xs text-left w-full max-h-56 overflow-auto">{error}</pre>
              </div>
            ) : (
              <div className="w-full text-muted-foreground flex flex-col items-center justify-center gap-2 m-auto">
                  <p>Type your syntax to generate a diagram</p>
              </div>
            )}
        </TransformComponent>
      </div>
    </>
  );
};

export const MermaidViewer: FC<MermaidViewerProps> = ({ code, config, onCopyShareLink, shareStatus }) => {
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
    <div className="w-full h-full relative group bg-dot-pattern flex flex-col">
      <div 
         className={`absolute top-4 right-4 z-50 flex items-center justify-center text-muted-foreground bg-background/90 border shadow-sm px-3 py-1.5 rounded-full transition-opacity duration-300 ${isGenerating && !error ? 'opacity-100' : 'opacity-0'}`}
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
        <ViewerInner svgCode={svgCode} error={error} onCopyShareLink={onCopyShareLink} shareStatus={shareStatus} />
      </TransformWrapper>
    </div>
  );
}
