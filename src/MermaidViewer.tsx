import { type FC, type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';
import { TransformWrapper, TransformComponent, useControls } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, Maximize, Download, Expand, FileImage, Link2, Shrink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DiagramDocument } from './domain/document';
import { HINT_AT, type PreviewState, type PreviewTiming } from './utils/preview';
import { getSvgDimensions } from './utils/svg-dimensions';
import { svgBlob } from './utils/diagram-export';
import { useDiagramExport } from './hooks/useDiagramExport';
import type { ViewStore } from './hooks/useViewState';
import { ZOOM_MAX, ZOOM_MIN } from './domain/view-state';

/** FC3.3: what the app's shortcuts can do with the mounted preview. */
export interface PreviewControls {
  zoomIn(): void;
  zoomOut(): void;
  fit(): void;
  focus(): void;
  /** FC3.3: after entering or leaving full screen, focus stays on its toggle. */
  focusFullscreenToggle(): void;
  /** Whether an element is inside the preview (viewport or its controls). */
  contains(element: Element | null): boolean;
}

interface MermaidViewerProps {
  draft: DiagramDocument;
  preview: PreviewState;
  /** FC3.2: measured render cost and whether live preview is paused. */
  timing: PreviewTiming;
  onRenderNow: () => void;
  onCopyShareLink: () => void;
  shareStatus: string;
  /** FC3.3: the zoom mode is read from and saved to the view state. */
  viewStore: ViewStore;
  controlsRef: MutableRefObject<PreviewControls | null>;
  fullscreen: boolean;
  onToggleFullscreen: () => void;
}

// The editor's Mod-Enter: Cmd on Apple platforms, Ctrl elsewhere.
const RENDER_KEY = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta+Enter' : 'Control+Enter';

const RESIZE_FIT_DEBOUNCE_MS = 120;
// TEMP debug (FC3.3 review, WebKit zoom): removed before merge.
const dbg = (label: string, extra = '') => {
  const g = window as typeof window & { __zoomLog?: string[] };
  (g.__zoomLog ??= []).push(`${performance.now().toFixed(0)} ${label} ${extra}`);
};
const dbgStack = () => (new Error().stack || '').split('\n').slice(4, 12).map((l) => l.replace(/https?:\/\/[^/]+/g, '').trim()).join(' < ');
const roundScale = (scale: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(scale * 1000) / 1000));
const controlClass = 'rounded-2xl text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm pointer-coarse:size-10';

/** FC3.3: user gestures that make the zoom manual. */
export function useZoomMode(viewStore: ViewStore) {
  // Read at mount: the viewer remounts on the mobile switch and full screen.
  const [initial] = useState(() => viewStore.current().zoom);
  const mode = useRef<'fit' | 'manual'>(initial === 'fit' ? 'fit' : 'manual');
  // A saved scale is applied to the first image instead of fitting it.
  const restore = useRef(typeof initial === 'number' ? initial : null);
  return { mode, restore };
}

const ViewerInner: FC<MermaidViewerProps & { zoom: ReturnType<typeof useZoomMode> }> = ({
  draft, preview, timing, onRenderNow, onCopyShareLink, shareStatus, viewStore, controlsRef, fullscreen, onToggleFullscreen, zoom,
}) => {
  const renderRequested = timing.requested;
  const displayed = preview.phase === 'ready' ? preview.result
    : preview.phase === 'empty' ? null : preview.last;
  const svgCode = displayed?.svg;
  const error = preview.phase === 'failed' ? preview.error : '';
  const { zoomIn, zoomOut, centerView, setTransform } = useControls();
  const zoomMode = zoom.mode;
  const [actionStatus, setActionStatus] = useState('');
  const diagramRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const resizeTimerRef = useRef<number | null>(null);
  const { canExport, isExportingPng, download } = useDiagramExport(draft, preview, setActionStatus);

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
    const url = URL.createObjectURL(svgBlob(svgCode));
    setImage({ source: svgCode, url, ...getSvgDimensions(svgCode) });
    return () => URL.revokeObjectURL(url);
  }, [svgCode]);
  const currentImage = image?.source === svgCode ? image : null;

  // useControls creates fresh callbacks on every React render. Refresh the
  // controls without restarting auto-fit or the ResizeObserver on metadata,
  // export status, or other unrelated viewer updates.
  const fitControlsRef = useRef({ setTransform, centerView, zoomIn, zoomOut });
  useEffect(() => {
    fitControlsRef.current = { setTransform, centerView, zoomIn, zoomOut };
  }, [setTransform, centerView, zoomIn, zoomOut]);

  const fitToView = useCallback(() => {
    dbg('fitToView', dbgStack());
    const { setTransform, centerView } = fitControlsRef.current;
    const diagram = diagramRef.current;
    const viewport = viewportRef.current;
    const width = diagram?.offsetWidth ?? 0;
    const height = diagram?.offsetHeight ?? 0;
    if (!diagram || !viewport || width === 0 || height === 0) {
      centerView(1, 200);
      return;
    }
    // The fit is computed from layout sizes, which transforms do not change.
    // zoomToElement measured the transformed rectangle and divided by the
    // library's scale; while an earlier zoom was still animating (seen on
    // WebKit) the two disagreed and the fit jumped to the maximum zoom.
    const scale = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN,
      Math.min(viewport.clientWidth / width, viewport.clientHeight / height)));
    const x = (viewport.clientWidth - width * scale) / 2 - diagram.offsetLeft * scale;
    const y = (viewport.clientHeight - height * scale) / 2 - diagram.offsetTop * scale;
    setTransform(x, y, scale, 250);
  }, []);

  // FC3.3: Fit (button or Alt+0) returns to fit mode; zooming or panning
  // makes the zoom manual, and renders then keep it.
  const fitAction = useCallback(() => {
    zoomMode.current = 'fit';
    zoom.restore.current = null;
    viewStore.saveZoom('fit');
    fitToView();
  }, [zoomMode, zoom.restore, viewStore, fitToView]);
  const zoomBy = useCallback((direction: 'in' | 'out') => {
    zoomMode.current = 'manual';
    zoom.restore.current = null;
    const { zoomIn, zoomOut } = fitControlsRef.current;
    dbg('zoomBy ' + direction);
    if (direction === 'in') zoomIn();
    else zoomOut();
  }, [zoomMode, zoom.restore]);

  // A different document (New, Open, an example, a library or shared
  // diagram) starts fitted: a zoom chosen for one diagram can leave another
  // tiny, huge or off screen. Edits of the same document keep it.
  const lineage = draft.lineage;
  const shownLineage = useRef(lineage);
  useEffect(() => {
    if (shownLineage.current === lineage) return;
    shownLineage.current = lineage;
    if (zoomMode.current === 'fit') return;
    zoomMode.current = 'fit';
    zoom.restore.current = null;
    viewStore.saveZoom('fit');
    fitToView();
  }, [lineage, zoomMode, zoom.restore, viewStore, fitToView]);

  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const api: PreviewControls = {
      zoomIn: () => zoomBy('in'),
      zoomOut: () => zoomBy('out'),
      fit: fitAction,
      focus: () => viewportRef.current?.focus(),
      focusFullscreenToggle: () => fullscreenButtonRef.current?.focus(),
      contains: (element) => !!element && !!viewportRef.current?.parentElement?.contains(element),
    };
    controlsRef.current = api;
    return () => {
      if (controlsRef.current === api) controlsRef.current = null;
    };
  }, [controlsRef, zoomBy, fitAction]);

  useEffect(() => {
    // Auto-fit rendered SVG into viewport after DOM updates, unless the user
    // chose a zoom. A restored scale is applied to the first image.
    if (currentImage) {
      const timer = setTimeout(() => {
        dbg('image effect', `mode=${zoomMode.current} restore=${zoom.restore.current}`);
        if (zoomMode.current === 'fit') fitToView();
        else if (zoom.restore.current !== null) {
          fitControlsRef.current.centerView(zoom.restore.current, 0);
          zoom.restore.current = null;
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [currentImage, fitToView, zoomMode, zoom.restore]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || !currentImage) return;

    const observer = new ResizeObserver(() => {
      if (resizeTimerRef.current !== null) {
        window.clearTimeout(resizeTimerRef.current);
      }
      resizeTimerRef.current = window.setTimeout(() => {
        if (zoomMode.current === 'fit') fitToView();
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
  }, [currentImage, fitToView, zoomMode]);

  useEffect(() => {
    if (!actionStatus) return;
    const timer = setTimeout(() => setActionStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [actionStatus]);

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

        {timing.paused && preview.phase === 'pending' ? (
          <section
            data-testid="preview-paused"
            aria-label="Live preview paused"
            className="pointer-events-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-2 self-center rounded-xl border border-border/70 bg-background/95 px-3 py-2 text-xs shadow-lg"
          >
            <p role="status" className="min-w-0 flex-1 text-muted-foreground">
              <span className="font-semibold text-foreground">Live preview paused.</span>{' '}
              This diagram takes about {((timing.cost ?? 0) / 1000).toFixed(1)} s to render.
            </p>
            <Button
              size="sm"
              className="rounded-full"
              onClick={onRenderNow}
              disabled={renderRequested}
              title={RENDER_KEY}
              aria-keyshortcuts={RENDER_KEY}
            >
              {renderRequested ? 'Rendering…' : 'Render now'}
            </Button>
          </section>
        ) : null}

        <div
          className="pointer-events-auto flex max-w-full flex-wrap justify-end items-center gap-2 rounded-[1.75rem] border border-border/70 bg-background/76 p-1.5 shadow-2xl shadow-foreground/14 ring-1 ring-foreground/8 backdrop-blur-xl supports-[backdrop-filter]:bg-background/62"
          aria-label="Viewer controls"
        >
          <div className="flex items-center gap-1 rounded-[1.35rem] bg-muted/42 p-1 shadow-inner">
            <Button
              variant="ghost"
              size="icon-sm"
              className={controlClass}
              onClick={() => zoomBy('out')}
              aria-label="Zoom out"
              aria-keyshortcuts="Alt+-"
              title="Zoom Out (Alt+-)"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className={controlClass}
              onClick={() => zoomBy('in')}
              aria-label="Zoom in"
              aria-keyshortcuts="Alt+="
              title="Zoom In (Alt+=)"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className={controlClass}
              onClick={fitAction}
              aria-label="Fit diagram to view"
              aria-keyshortcuts="Alt+0"
              title="Fit to View (Alt+0)"
            >
              <Maximize className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className={controlClass}
              ref={fullscreenButtonRef}
              onClick={onToggleFullscreen}
              aria-label={fullscreen ? 'Exit full screen' : 'Full screen preview'}
              aria-keyshortcuts="Alt+Enter"
              title={fullscreen ? 'Exit Full Screen (Esc)' : 'Full Screen (Alt+Enter)'}
            >
              {fullscreen ? <Shrink className="h-4 w-4" /> : <Expand className="h-4 w-4" />}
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
              onClick={() => download('svg')}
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
              onClick={() => download('png')}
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

      <div
        ref={viewportRef}
        data-testid="preview-viewport"
        tabIndex={-1}
        role="region"
        aria-label="Diagram preview"
        className="absolute inset-0 w-full h-full overflow-hidden cursor-grab outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset active:cursor-grabbing"
      >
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

export const MermaidViewer: FC<MermaidViewerProps> = (props) => {
  const { preview, timing, viewStore } = props;
  const zoom = useZoomMode(viewStore);
  const zoomMode = zoom.mode;
  const markManual = useCallback(() => {
    dbg('markManual', dbgStack());
    zoomMode.current = 'manual';
    zoom.restore.current = null;
  }, [zoomMode, zoom.restore]);
  const renderRequested = timing.requested;
  // Nothing renders while paused, unless Render now was pressed.
  const isGenerating = preview.phase === 'pending' && (!timing.paused || renderRequested);
  // FC3.2: a slow render blocks painting, so its hint appears at once (no fade)
  // and the scheduler waits one painted frame before starting Mermaid.
  const isLarge = isGenerating && (timing.cost ?? 0) >= HINT_AT;

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-dot-pattern">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_18%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent_26rem),radial-gradient(circle_at_82%_72%,color-mix(in_oklch,var(--accent)_18%,transparent),transparent_24rem)] opacity-80" />
      <div 
         data-testid="preview-progress"
         className={`fc-pill absolute right-4 top-4 z-50 flex items-center justify-center text-muted-foreground ${isLarge ? '' : 'transition-opacity duration-300'} ${isGenerating ? 'opacity-100' : 'opacity-0'}`}
      >
          <div className="w-3 h-3 border-2 border-primary border-t-transparent rounded-full animate-spin mr-2" />
          <p className="text-xs font-medium" role={isLarge ? 'status' : undefined}>{isLarge ? 'Rendering large diagram…' : 'Computing...'}</p>
      </div>

      <TransformWrapper
        initialScale={1}
        minScale={0.1}
        maxScale={10}
        centerOnInit={true}
        limitToBounds={false}
        onWheelStart={markManual}
        onPinchStart={markManual}
        onPanning={markManual}
        onZoomStart={markManual}
        onTransform={(_, state) => {
          const g = window as typeof window & { __lastScale?: number };
          if (Math.abs((g.__lastScale ?? 0) - state.scale) > 0.05 || state.scale >= 9.99) {
            dbg('onTransform', `scale=${state.scale.toFixed(3)} mode=${zoomMode.current} ${dbgStack()}`);
          }
          g.__lastScale = state.scale;
          if (zoomMode.current === 'manual') viewStore.saveZoom(roundScale(state.scale));
        }}
      >
        <ViewerInner {...props} zoom={zoom} />
      </TransformWrapper>
    </div>
  );
}
