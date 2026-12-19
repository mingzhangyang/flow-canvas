import { Component, type FC, type MutableRefObject, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TransformWrapper, TransformComponent, useControls, useTransformContext } from 'react-zoom-pan-pinch';
import { ZoomIn, ZoomOut, Maximize, Expand, Shrink, Workflow, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { DiagramDocument } from './domain/document';
import { HINT_AT, type PreviewState, type PreviewTiming } from './utils/preview';
import { getSvgDimensions } from './utils/svg-dimensions';
import { svgBlob } from './utils/diagram-export';
import { useDiagramExport } from './hooks/useDiagramExport';
import type { ViewStore } from './hooks/useViewState';
import { ZOOM_MAX, ZOOM_MIN } from './domain/view-state';
import { chartGround } from './config/mermaid-config';
import { ExportMenu } from './components/ExportMenu';
import { useReducedMotion } from './hooks/useReducedMotion';
import { errorLineOf } from './editor/error-line';
import {
  ZOOM_MOTION, clampScale, isPinch, stepScale, tweenView, wheelZoomFactor, zoomAroundPoint, zoomDuration,
  type ViewTransform,
} from './utils/zoom';

// FC4.5: the Share image panel (layouts, compositing, share sheet) is a lazy
// chunk, fetched when the Export menu opens so it is usually there by the
// click. Not React.lazy: a chunk that fails to load (offline before the
// service worker is installed, or an old tab after a deploy) would throw to
// the root and blank the app, and lazy remembers the failure. Like the other
// loaders, a failure is forgotten so the next attempt fetches again.
type ShareImagePanelModule = typeof import('./components/ShareImagePanel');
let shareImagePanel: ShareImagePanelModule | null = null;
let shareImageLoading: Promise<ShareImagePanelModule> | null = null;
function loadShareImagePanel() {
  shareImageLoading ??= import('./components/ShareImagePanel').then((module) => {
    shareImagePanel = module;
    return module;
  }, (error: unknown) => {
    shareImageLoading = null;
    throw error;
  });
  return shareImageLoading;
}
const prefetchShareImagePanel = () => { void loadShareImagePanel().catch(() => {}); };

/** FC4.5: an error inside the panel closes it with a message, not a blank app. */
interface BoundaryProps { onError: () => void; children: ReactNode }
class ShareImageBoundary extends Component<BoundaryProps, { failed: boolean }> {
  declare props: Readonly<BoundaryProps>;
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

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
  onShareLink: () => void;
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
const roundScale = (scale: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(scale * 1000) / 1000));
const controlClass = 'rounded-fc-full text-muted-foreground hover:bg-background/88 hover:text-foreground hover:shadow-sm pointer-coarse:size-10 max-[22.5rem]:pointer-coarse:size-9';

/** FC3.3: user gestures that make the zoom manual. */
export function useZoomMode(viewStore: ViewStore) {
  // Read at mount: the viewer remounts on the mobile switch and full screen.
  const [initial] = useState(() => viewStore.current().zoom);
  const mode = useRef<'fit' | 'manual'>(initial === 'fit' ? 'fit' : 'manual');
  // A saved scale is applied to the first image instead of fitting it.
  const restore = useRef(typeof initial === 'number' ? initial : null);
  // FC4.4: the running zoom step, if any. Steps that arrive while it runs
  // continue from where it is heading, so quick presses or wheel notches add
  // up evenly instead of compounding from a half-animated scale.
  const tween = useRef<{ to: ViewTransform; frame: number } | null>(null);
  const stopTween = useCallback(() => {
    if (tween.current) cancelAnimationFrame(tween.current.frame);
    tween.current = null;
  }, []);
  useEffect(() => stopTween, [stopTween]);
  return useMemo(() => ({ mode, restore, tween, stopTween }), [stopTween]);
}

/** Safari's trackpad pinch (GestureEvent, not in TypeScript's DOM types). */
type GestureLike = Event & { scale: number; clientX: number; clientY: number };

const ViewerInner: FC<MermaidViewerProps & { zoom: ReturnType<typeof useZoomMode> }> = ({
  draft, preview, timing, onRenderNow, onCopyShareLink, onShareLink, shareStatus, viewStore, controlsRef, fullscreen, onToggleFullscreen, zoom,
}) => {
  const renderRequested = timing.requested;
  const displayed = preview.phase === 'ready' ? preview.result
    : preview.phase === 'empty' ? null : preview.last;
  const svgCode = displayed?.svg;
  // FC4.1: the image is drawn on its theme's ground, as exports are.
  const ground = displayed ? chartGround(displayed.theme) : undefined;
  const error = preview.phase === 'failed' ? preview.error : '';
  const { setTransform, centerView, zoomToElement } = useControls();
  const transform = useTransformContext();
  const reducedMotion = useReducedMotion();
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const zoomMode = zoom.mode;
  const [actionStatus, setActionStatus] = useState('');
  const diagramRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const resizeTimerRef = useRef<number | null>(null);
  const { canExport, isExportingPng, download } = useDiagramExport(draft, preview, setActionStatus);
  const [shareImage, setShareImage] = useState<'closed' | 'loading' | 'open' | 'failed'>('closed');
  // Some engines (Firefox, Safari, older Chromium) remember a failed module
  // fetch for the page's lifetime, so a second failure offers a reload.
  const [shareImageFailures, setShareImageFailures] = useState(0);
  const openShareImage = useCallback(() => {
    if (shareImagePanel) return setShareImage('open');
    setShareImage('loading');
    loadShareImagePanel().then(
      () => {
        setShareImageFailures(0);
        setShareImage((state) => (state === 'loading' ? 'open' : state));
      },
      () => {
        setShareImageFailures((count) => count + 1);
        setShareImage('failed');
      },
    );
  }, []);
  const SharePanel = shareImage === 'open' ? shareImagePanel?.default : undefined;

  const errorLine = errorLineOf(error);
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
  const fitControlsRef = useRef({ zoomToElement, centerView, setTransform });
  useEffect(() => {
    fitControlsRef.current = { zoomToElement, centerView, setTransform };
  }, [zoomToElement, centerView, setTransform]);

  const fitToView = useCallback(() => {
    const { zoomToElement, centerView } = fitControlsRef.current;
    zoom.stopTween();
    const ms = zoomDuration(ZOOM_MOTION.fit, reducedMotionRef.current);
    if (diagramRef.current) {
      zoomToElement(diagramRef.current, undefined, ms);
    } else {
      centerView(1, ms);
    }
  }, [zoom]);

  // FC4.4: every zoom step goes through here. `ms` 0 jumps (reduced motion,
  // pinch); otherwise the step eases out over `ms`. The tween is our own, not
  // the library's: its animation cannot cancel a frame it has already queued,
  // which could land after a new step started and undo that step, and it
  // interpolates the scale linearly, which lets the zoom point drift.
  const baseView = useCallback((): ViewTransform => {
    // A pan, pinch or fit stops the tween; then the actual position counts.
    if (zoom.tween.current) return zoom.tween.current.to;
    const { scale, positionX, positionY } = transform.state;
    return { scale, positionX, positionY };
  }, [transform, zoom.tween]);
  const zoomTo = useCallback((next: ViewTransform, ms: number) => {
    zoomMode.current = 'manual';
    zoom.restore.current = null;
    zoom.stopTween();
    // A library animation still running (double-click zoom, fit) would keep
    // writing its own frames over the step; end it as the library does.
    if (transform.animation) {
      transform.animation = null;
      transform.isAnimating = false;
    }
    const apply = (view: ViewTransform) => {
      fitControlsRef.current.setTransform(view.positionX, view.positionY, view.scale, 0);
    };
    if (ms <= 0) {
      apply(next);
      return;
    }
    const { scale, positionX, positionY } = transform.state;
    const from = { scale, positionX, positionY };
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / ms;
      apply(tweenView(from, next, t));
      if (t < 1 && zoom.tween.current) zoom.tween.current.frame = requestAnimationFrame(tick);
      else zoom.tween.current = null;
    };
    zoom.tween.current = { to: next, frame: requestAnimationFrame(tick) };
  }, [zoomMode, zoom, transform]);
  /** A point in the wrapper's coordinates, from client coordinates or its center. */
  const wrapperPoint = useCallback((clientX?: number, clientY?: number) => {
    const wrapper = transform.wrapperComponent;
    if (!wrapper) return null;
    const rect = wrapper.getBoundingClientRect();
    return clientX === undefined || clientY === undefined
      ? { x: rect.width / 2, y: rect.height / 2 }
      : { x: clientX - rect.left, y: clientY - rect.top };
  }, [transform]);

  // FC3.3: Fit (button or Alt+0) returns to fit mode; zooming or panning
  // makes the zoom manual, and renders then keep it.
  const fitAction = useCallback(() => {
    zoomMode.current = 'fit';
    zoom.restore.current = null;
    viewStore.saveZoom('fit');
    fitToView();
  }, [zoomMode, zoom.restore, viewStore, fitToView]);
  const zoomBy = useCallback((direction: 'in' | 'out') => {
    const point = wrapperPoint();
    if (!point) return;
    const base = baseView();
    const scale = stepScale(base.scale, direction === 'in' ? 1 : -1);
    zoomMode.current = 'manual';
    zoom.restore.current = null;
    if (scale === base.scale) return;
    zoomTo(zoomAroundPoint(base, scale, point), zoomDuration(ZOOM_MOTION.button, reducedMotionRef.current));
  }, [zoomMode, zoom.restore, wrapperPoint, baseView, zoomTo]);

  // FC4.4: wheel, trackpad and Safari pinch. The library's own wheel zoom is
  // turned off (see TransformWrapper); touch pinch stays with the library,
  // which already scales in proportion to the fingers' distance.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    let touching = false;
    let gesture: { scale: number } | null = null;
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      // Safari reports a trackpad pinch as gesture events; ignore any wheel
      // events it may send alongside so the pinch is not applied twice.
      if (gesture) return;
      const point = wrapperPoint(event.clientX, event.clientY);
      if (!point) return;
      const pinch = isPinch(event);
      const base = pinch ? { ...transform.state } : baseView();
      const scale = clampScale(base.scale * wheelZoomFactor(event));
      zoomMode.current = 'manual';
      zoom.restore.current = null;
      if (scale === base.scale) return;
      // A pinch already moves continuously with the fingers; wheel notches,
      // with or without Ctrl, are animated so each one eases into place.
      const ms = pinch ? 0 : zoomDuration(ZOOM_MOTION.wheel, reducedMotionRef.current);
      zoomTo(zoomAroundPoint(base, scale, point), ms);
    };
    const onTouch = (event: TouchEvent) => { touching = event.touches.length > 0; };
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      // iOS sends gesture events for two-finger touches too; the library
      // handles those through touch events.
      if (touching) return;
      gesture = { scale: transform.state.scale };
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      if (!gesture) return;
      const { scale, clientX, clientY } = event as GestureLike;
      const point = wrapperPoint(clientX, clientY);
      if (!point || !Number.isFinite(scale)) return;
      const { scale: current, positionX, positionY } = transform.state;
      zoomTo(zoomAroundPoint({ scale: current, positionX, positionY }, gesture.scale * scale, point), 0);
    };
    const onGestureEnd = (event: Event) => {
      event.preventDefault();
      gesture = null;
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    viewport.addEventListener('touchstart', onTouch, { passive: true });
    viewport.addEventListener('touchend', onTouch, { passive: true });
    viewport.addEventListener('touchcancel', onTouch, { passive: true });
    viewport.addEventListener('gesturestart', onGestureStart);
    viewport.addEventListener('gesturechange', onGestureChange);
    viewport.addEventListener('gestureend', onGestureEnd);
    return () => {
      viewport.removeEventListener('wheel', onWheel);
      viewport.removeEventListener('touchstart', onTouch);
      viewport.removeEventListener('touchend', onTouch);
      viewport.removeEventListener('touchcancel', onTouch);
      viewport.removeEventListener('gesturestart', onGestureStart);
      viewport.removeEventListener('gesturechange', onGestureChange);
      viewport.removeEventListener('gestureend', onGestureEnd);
    };
  }, [transform, wrapperPoint, baseView, zoomTo, zoomMode, zoom.restore]);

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
      {/* FC4.4: messages sit along the bottom, clear of the vertical toolbar
          on the right (--fc-toolbar-room: its width plus a gap). */}
      <div className="pointer-events-none absolute left-[max(0.75rem,var(--fc-safe-x,0px))] right-[calc(max(0.75rem,var(--fc-safe-x,0px))+var(--fc-toolbar-room))] bottom-[max(0.75rem,var(--fc-safe-bottom,0px))] z-20 flex flex-col items-end gap-2 [--fc-toolbar-room:3.75rem] pointer-coarse:[--fc-toolbar-room:4.5rem] sm:left-[max(1.25rem,var(--fc-safe-x,0px))] sm:right-[calc(max(1.25rem,var(--fc-safe-x,0px))+var(--fc-toolbar-room))] sm:bottom-[max(1.25rem,var(--fc-safe-bottom,0px))]">
        {error ? (
          <section
            data-testid="preview-error"
            aria-label="Diagram error"
            className="pointer-events-auto max-h-[min(34dvh,12rem)] w-full max-w-xl self-center overflow-y-auto overscroll-contain rounded-fc-lg border border-destructive/35 bg-background/95 p-3 text-xs text-destructive shadow-lg"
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
        {shareImage === 'loading' ? (
          <div role="status" className="fc-pill pointer-events-auto text-xs text-muted-foreground shadow-lg shadow-foreground/8">
            Opening Share image…
          </div>
        ) : null}
        {shareImage === 'failed' ? (
          <section
            data-testid="share-image-failed"
            aria-label="Share image"
            className="pointer-events-auto flex w-full max-w-md items-center gap-2 self-end rounded-fc-lg border border-border/70 bg-background/95 py-2 pr-2 pl-3 text-xs shadow-lg"
          >
            <p role="alert" className="min-w-0 flex-1 text-foreground">
              {shareImageFailures < 2
                ? 'Share image couldn\'t open. Check your connection and try again. Your diagram is safe.'
                : 'Share image still couldn\'t open. Reload the page to load it again.'}
            </p>
            {shareImageFailures < 2 ? (
              <Button size="sm" variant="outline" className="rounded-full" onClick={openShareImage}>Try again</Button>
            ) : (
              // The draft is saved as it is edited; if it can't be, the
              // app's leave-page prompt still asks before the reload.
              <Button size="sm" variant="outline" className="rounded-full" onClick={() => window.location.reload()}>Reload</Button>
            )}
            <Button size="icon-xs" variant="ghost" aria-label="Dismiss" className="rounded-fc-full" onClick={() => setShareImage('closed')}>
              <X />
            </Button>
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
            className="pointer-events-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-2 self-center rounded-fc-lg border border-border/70 bg-background/95 px-3 py-2 text-xs shadow-lg"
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
      </div>

      {/* FC4.4: one vertical pill in the corner covers less of the chart
          than a row did. Zoom in sits above zoom out, as on maps. */}
      <div
        role="group"
        className="pointer-events-auto absolute right-[max(0.75rem,var(--fc-safe-x,0px))] bottom-[max(0.75rem,var(--fc-safe-bottom,0px))] z-20 flex flex-col items-center gap-1 rounded-fc-full border border-border/70 bg-background/76 p-1 shadow-2xl shadow-foreground/14 ring-1 ring-foreground/8 backdrop-blur-xl supports-[backdrop-filter]:bg-background/62 sm:right-[max(1.25rem,var(--fc-safe-x,0px))] sm:bottom-[max(1.25rem,var(--fc-safe-bottom,0px))]"
        aria-label="Viewer controls"
      >
        <div className="flex flex-col items-center gap-0.5 rounded-fc-full bg-muted/42 p-0.5 shadow-inner">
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

        <div className="flex items-center rounded-fc-full bg-primary/8 p-0.5 shadow-inner">
          <ExportMenu
            canExport={canExport}
            isExportingPng={isExportingPng}
            onDownload={download}
            onCopyShareLink={onCopyShareLink}
            onShareLink={onShareLink}
            onShareImage={openShareImage}
            onOpen={prefetchShareImagePanel}
          />
        </div>
      </div>
      {SharePanel ? (
        <ShareImageBoundary onError={() => setShareImage('failed')}>
          <SharePanel doc={draft} preview={preview} paused={timing.paused} onClose={() => setShareImage('closed')} />
        </ShareImageBoundary>
      ) : null}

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
                  className="fc-sheet-shadow block max-w-none"
                  style={{ backgroundColor: ground }}
                  data-ground={ground}
                  onError={() => setActionStatus('Preview image failed to load')}
                />
              </div>
            ) : null}
        </TransformComponent>
      </div>
      {/* FC4.4: the empty state sits outside the zoomable layer, centered in
          the pane, so zoom and pan never move or scale it. */}
      {!currentImage && !svgCode && !error ? (
        <div data-testid="preview-empty" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
          <div className="flex max-w-xs flex-col items-center gap-2 text-center">
            <span aria-hidden="true" className="mb-1 flex size-11 items-center justify-center rounded-fc-lg border border-border/70 bg-background/80 text-primary shadow-sm">
              <Workflow className="size-5" />
            </span>
            <p className="text-sm font-semibold text-foreground">Ready to render</p>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Write Mermaid in the editor, or open a template from the menu. The preview updates as you type.
            </p>
          </div>
        </div>
      ) : null}
    </>
  );
};

export const MermaidViewer: FC<MermaidViewerProps> = (props) => {
  const { preview, timing, viewStore } = props;
  const zoom = useZoomMode(viewStore);
  const zoomMode = zoom.mode;
  const markManual = useCallback(() => {
    zoomMode.current = 'manual';
    zoom.restore.current = null;
    // A pan or pinch takes over from any running zoom animation.
    zoom.stopTween();
  }, [zoomMode, zoom]);
  // FC4.4: the library's own animations (double-click zoom, pan inertia,
  // snapping back after an over-pinch) follow the reduce-motion setting too.
  const reducedMotion = useReducedMotion();
  const motion = (ms: number) => zoomDuration(ms, reducedMotion);
  const renderRequested = timing.requested;
  // Nothing renders while paused, unless Render now was pressed.
  const isGenerating = preview.phase === 'pending' && (!timing.paused || renderRequested);
  // FC3.2: a slow render blocks painting, so its hint appears at once (no fade)
  // and the scheduler waits one painted frame before starting Mermaid.
  const isLarge = isGenerating && (timing.cost ?? 0) >= HINT_AT;

  return (
    <div data-export-menu-bounds="" className="relative flex h-full w-full flex-col overflow-hidden bg-dot-pattern">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_18%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent_26rem),radial-gradient(circle_at_82%_72%,color-mix(in_oklch,var(--accent)_18%,transparent),transparent_24rem)] opacity-50" />
      <div 
         data-testid="preview-progress"
         className={`fc-pill absolute right-4 top-4 z-50 flex items-center justify-center text-muted-foreground ${isLarge ? '' : 'transition-opacity duration-300'} ${isGenerating ? 'opacity-100' : 'opacity-0'}`}
      >
          {/* Spin only while visible: a hidden pill that keeps spinning makes
              the browser paint a frame for it forever. */}
          <div className={`w-3 h-3 border-2 border-primary border-t-transparent rounded-full mr-2 ${isGenerating ? 'animate-spin' : ''}`} />
          <p className="text-xs font-medium" role={isLarge ? 'status' : undefined}>{isLarge ? 'Rendering large diagram…' : 'Computing...'}</p>
      </div>

      <TransformWrapper
        initialScale={1}
        minScale={0.1}
        maxScale={10}
        centerOnInit={true}
        limitToBounds={false}
        // Wheel and trackpad zoom are handled in ViewerInner (FC4.4).
        wheel={{ disabled: true }}
        doubleClick={{ animationTime: motion(200) }}
        zoomAnimation={{ animationTime: motion(200) }}
        autoAlignment={{ animationTime: motion(200), velocityAlignmentTime: motion(400) }}
        velocityAnimation={{ disabled: reducedMotion }}
        onPinchStart={markManual}
        onPanning={markManual}
        onZoomStart={markManual}
        onTransform={(_, state) => {
          if (zoomMode.current === 'manual') viewStore.saveZoom(roundScale(state.scale));
        }}
      >
        <ViewerInner {...props} zoom={zoom} />
      </TransformWrapper>
    </div>
  );
}
