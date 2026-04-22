import React, { useEffect, useState } from 'react';
import mermaid from 'mermaid';
import { TransformWrapper, TransformComponent, useControls } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, Maximize, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface MermaidViewerProps {
  code: string;
}

mermaid.initialize({
  startOnLoad: false,
  theme: 'base',
  themeVariables: {
    fontFamily: 'inherit'
  },
  securityLevel: 'loose',
});

let idCounter = 0;

const ViewerInner: React.FC<{ svgCode: string, error: string }> = ({ svgCode, error }) => {
  const { zoomIn, zoomOut, resetTransform, centerView, fitToViewer } = useControls();

  useEffect(() => {
    // When a newly compiled SVG comes in, center it and fit to bounds after a tiny tick to ensure DOM is updated.
    if (svgCode && !error) {
      const timer = setTimeout(() => {
        centerView(1, 200); 
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [svgCode, error, centerView]);

  const handleDownload = () => {
    if (!svgCode) return;
    const blob = new Blob([svgCode], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `flowchart-${Date.now()}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="absolute bottom-6 right-6 z-10 flex gap-2 shadow-sm rounded-md border bg-background/80 backdrop-blur pb-0 p-1">
        <Button variant="ghost" size="icon" onClick={() => zoomIn()} title="Zoom In">
          <ZoomIn className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => zoomOut()} title="Zoom Out">
          <ZoomOut className="h-4 w-4 text-muted-foreground" />
        </Button>
        <Button variant="ghost" size="icon" onClick={() => centerView(1, 200)} title="Reset Zoom">
            <Maximize className="h-4 w-4 text-muted-foreground" />
        </Button>
        <div className="w-px h-auto bg-border mx-1 my-2"></div>
        <Button variant="ghost" size="icon" onClick={handleDownload} title="Download SVG" disabled={!svgCode || !!error}>
          <Download className="h-4 w-4 text-muted-foreground" />
        </Button>
      </div>
      
      <div className="absolute inset-0 w-full h-full overflow-hidden cursor-grab active:cursor-grabbing">
        <TransformComponent wrapperClass="w-full h-full" contentClass="w-max h-max p-12">
            {svgCode && !error ? (
              <div
                className="mermaid-wrapper transition-opacity duration-300 [&>svg]:max-w-none"
                dangerouslySetInnerHTML={{ __html: svgCode }}
              />
            ) : error ? (
              <div className="w-full max-w-lg m-auto flex flex-col items-center justify-center text-red-500 font-mono text-sm text-center p-4 bg-red-50/50 rounded-lg border border-red-200">
                <p className="font-semibold mb-2">Syntax Error</p>
                <pre className="whitespace-pre-wrap text-xs text-left w-full overflow-hidden truncate">{error}</pre>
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

export const MermaidViewer: React.FC<MermaidViewerProps> = ({ code }) => {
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
  }, [code]);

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
        <ViewerInner svgCode={svgCode} error={error} />
      </TransformWrapper>
    </div>
  );
}
