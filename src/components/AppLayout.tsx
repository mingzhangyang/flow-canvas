import type { DiagramDocument } from '../domain/document';
import { useMermaidRender } from '../hooks/useMermaidRender';
import type { EditorSync } from '../hooks/workspace';
import { holdWhileEditing } from '../utils/preview';
import { type ReactNode, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ViewStore } from '../hooks/useViewState';
import { SPLIT_MAX, SPLIT_MIN } from '../domain/view-state';
import { viewShortcut, type ShortcutTarget } from '../utils/view-shortcuts';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { MermaidViewer, type PreviewControls } from '../MermaidViewer';
import { MobileTopBar, type MobileView } from './MobileTopBar';
import { errorLine, errorLineOf } from '../editor/error-line';

const DESKTOP_QUERY = '(min-width: 48rem)';

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function isDesktopViewport() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

export function useIsDesktop() {
  return useSyncExternalStore(subscribeDesktop, isDesktopViewport, () => true);
}

// The desktop menu and the mobile sheet mark themselves while open. Read at
// key time, so a key pressed right after opening a menu is still caught.
const menuOpen = () => document.querySelector('[data-menu-open]') !== null;

/** Where a key went, for the view shortcuts. */
function shortcutTarget(element: Element | null): ShortcutTarget {
  if (!(element instanceof HTMLElement)) return 'other';
  if (element.closest('.cm-content')) return 'editor';
  if (element.id === 'mermaid-editor') return 'editor'; // the basic fallback editor
  if (element.isContentEditable || element.matches('input, textarea, select')) return 'text-field';
  return 'other';
}

const clampSplit = (value: number) => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, value));

// Whether the editor holds unsynced text. Ordinary state, not
// useSyncExternalStore: the editor clears the flag in the same task that
// commits the text, and both updates must land in one render. A forced sync
// render of the flag alone would briefly offer export for the old text.
function useEditing(sync: EditorSync) {
  const [editing, setEditing] = useState(sync.isPending);
  useEffect(() => {
    const update = () => setEditing(sync.isPending());
    update();
    return sync.subscribe(update);
  }, [sync]);
  return editing;
}

interface AppLayoutProps {
  mobileView: MobileView;
  onMobileViewChange: (view: MobileView) => void;
  onOpenMobileMenu: () => void;
  editorPanel: ReactNode;
  /** The menu can lie over the resize handle, which then must not take its pointer. */
  isDesktopMenuOpen: boolean;
  draftNotice?: ReactNode;
  draft: DiagramDocument;
  editorSync: EditorSync;
  onCopyShareLink: () => void;
  /** FC4.4: the system share sheet with the share link. */
  onShareLink: () => void;
  shareStatus: string;
  /** FC3.3: split width and preview zoom are restored from here. */
  viewStore: ViewStore;
  /** FC3.3: show the code and focus the editor (Alt+P on desktop). */
  onFocusCode: () => void;
}

export function AppLayout({
  mobileView,
  onMobileViewChange,
  onOpenMobileMenu,
  editorPanel,
  isDesktopMenuOpen,
  draftNotice,
  draft,
  editorSync,
  onCopyShareLink,
  onShareLink,
  shareStatus,
  viewStore,
  onFocusCode,
}: AppLayoutProps) {
  const isDesktop = useIsDesktop();
  // Changes on the first keystroke of a burst and at sync, not on every key.
  // editorPanel is a stable element here, so the editor does not re-render.
  const editing = useEditing(editorSync);
  const render = useMermaidRender(draft, editorSync);
  const preview = holdWhileEditing(render.preview, editing);
  const [fullscreen, setFullscreen] = useState(false);
  // FC4.4: the editor marks the line a syntax error names.
  const failedAt = preview.phase === 'failed' ? errorLineOf(preview.error) : null;
  useEffect(() => { errorLine.set(failedAt); }, [failedAt]);
  useEffect(() => () => errorLine.set(null), []);
  const controlsRef = useRef<PreviewControls | null>(null);
  // Whether this page asked the browser for full screen, so leaving the
  // browser's full screen (its own Escape) also leaves the app's.
  const browserFullscreenRef = useRef(false);

  const fullscreenRef = useRef(false);
  const showFullscreen = useCallback((next: boolean) => {
    fullscreenRef.current = next;
    setFullscreen(next);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const next = !fullscreenRef.current;
    if (next) {
      // Best effort: the app fills the window either way.
      if (document.fullscreenEnabled && !document.fullscreenElement) {
        document.documentElement.requestFullscreen()
          .then(() => {
            // Left again before the browser answered.
            if (fullscreenRef.current) browserFullscreenRef.current = true;
            else document.exitFullscreen().catch(() => {});
          }, () => {});
      }
    } else {
      browserFullscreenRef.current = false;
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
    showFullscreen(next);
  }, [showFullscreen]);

  // The preview remounts in another tree when full screen changes, which
  // would drop focus to <body>. Put it on the full-screen toggle instead.
  // (Leaving to the mobile Code view shows no preview; focusing the editor
  // there would open the on-screen keyboard, so focus is left alone.)
  const shownFullscreen = useRef(fullscreen);
  useEffect(() => {
    if (shownFullscreen.current === fullscreen) return;
    shownFullscreen.current = fullscreen;
    controlsRef.current?.focusFullscreenToggle();
  }, [fullscreen]);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement && browserFullscreenRef.current) {
        browserFullscreenRef.current = false;
        showFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (browserFullscreenRef.current && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, [showFullscreen]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (fullscreen && event.key === 'Escape') {
        event.preventDefault();
        toggleFullscreen();
        return;
      }
      const shortcut = viewShortcut(event, { target: shortcutTarget(event.target as Element | null), blocked: menuOpen() });
      if (!shortcut) return;
      event.preventDefault();
      const controls = controlsRef.current;
      if (shortcut === 'zoom-in') controls?.zoomIn();
      else if (shortcut === 'zoom-out') controls?.zoomOut();
      else if (shortcut === 'fit') controls?.fit();
      else if (shortcut === 'fullscreen') toggleFullscreen();
      else if (fullscreen) toggleFullscreen();
      else if (!isDesktop) onMobileViewChange(mobileView === 'editor' ? 'preview' : 'editor');
      else if (controls?.contains(document.activeElement)) onFocusCode();
      else controls?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen, isDesktop, mobileView, onMobileViewChange, onFocusCode, toggleFullscreen]);

  const viewer = (
    <MermaidViewer
      draft={draft}
      preview={preview}
      timing={render.timing}
      onRenderNow={render.renderNow}
      onCopyShareLink={onCopyShareLink}
      onShareLink={onShareLink}
      shareStatus={shareStatus}
      viewStore={viewStore}
      controlsRef={controlsRef}
      fullscreen={fullscreen}
      onToggleFullscreen={toggleFullscreen}
    />
  );

  if (fullscreen) {
    return (
      // FC4.4: full screen runs edge to edge; the controls keep clear of the
      // home indicator and rounded corners through these variables.
      <div className="fixed inset-0 z-50 flex bg-background [--fc-safe-bottom:env(safe-area-inset-bottom)] [--fc-safe-x:max(env(safe-area-inset-left),env(safe-area-inset-right))]" data-testid="fullscreen-preview">
        <div className="relative h-full w-full min-h-0 overflow-hidden">{viewer}</div>
      </div>
    );
  }

  const split = viewStore.current().split;

  return (
    <div className="fc-app-glow relative flex h-[100dvh] flex-col overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-dot-pattern opacity-35" />
      <MobileTopBar
        mobileView={mobileView}
        onMobileViewChange={onMobileViewChange}
        onOpenMenu={onOpenMobileMenu}
        previewFailed={preview.phase === 'failed'}
      />

      {draftNotice}
      <div className="relative z-10 flex min-h-0 flex-grow overflow-hidden p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] md:p-3">
        {isDesktop ? (
          <div className="flex w-full h-full">
            {/* Sizes as strings are percentages; numbers would be pixels. */}
            <ResizablePanelGroup
              orientation="horizontal"
              defaultLayout={{ editor: split, preview: 100 - split }}
              onLayoutChanged={(layout) => {
                if (Number.isFinite(layout.editor)) viewStore.save({ split: clampSplit(layout.editor) });
              }}
            >
              {/* The header menu may be wider than this panel, so the panel does not
                  clip; the tabs below the header do. The library sets overflow
                  inline, which only `style` can override. */}
              <ResizablePanel id="editor" minSize={`${SPLIT_MIN}%`} maxSize={`${SPLIT_MAX}%`} className="fc-surface flex flex-col z-20" style={{ overflow: 'visible' }}>
                {editorPanel}
              </ResizablePanel>
              <ResizableHandle className="mx-2 rounded-fc-full bg-transparent transition-colors duration-[var(--fc-motion-fast)] hover:bg-primary/15" withHandle disabled={isDesktopMenuOpen} />
              <ResizablePanel id="preview" minSize={`${100 - SPLIT_MAX}%`} className="fc-surface relative min-h-0 overflow-hidden">
                {viewer}
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        ) : (
          <div className="flex w-full h-full">
            {mobileView === 'editor' ? (
              <div className="fc-surface w-full h-full flex flex-col overflow-hidden">
                {editorPanel}
              </div>
            ) : (
              <div className="fc-surface w-full h-full relative min-h-0 overflow-hidden">
                {viewer}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
