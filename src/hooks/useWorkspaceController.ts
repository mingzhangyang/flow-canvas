import { useEffect, useRef, useState } from 'react';
import { pwaStatus } from '../pwa/update-store';
import { getGalleryDiagram, type GalleryDiagramDetail } from '../api/gallery';
import { openDocument, type DiagramDocument } from '../domain/document';
import { copyFileName, titleToFileName } from '../utils/file-name';
import { getShareSource, loadWorkspace, persistDraft } from '../utils/persistence';
import { commitDocument, createEditorSync, type DocumentActions, type EditorFeedback, type Workspace } from './workspace';

type AppRoute = 'editor' | 'gallery' | 'about' | 'privacy' | 'terms';

function getRouteFromPath(pathname: string): AppRoute {
  if (pathname === '/gallery') return 'gallery';
  if (pathname === '/about') return 'about';
  if (pathname === '/privacy') return 'privacy';
  if (pathname === '/terms') return 'terms';
  return 'editor';
}

const galleryDraft = (diagram: GalleryDiagramDetail) =>
  openDocument(diagram.code, diagram.config, titleToFileName(diagram.title));

interface WorkspaceOptions extends EditorFeedback {
  defaultCode: string;
  closeMenu: () => void;
}

export function useWorkspaceController({
  defaultCode, closeMenu, activateCodeTab, focusMobileEditor, reportStatus,
}: WorkspaceOptions) {
  const [workspace, setWorkspace] = useState(() => loadWorkspace(defaultCode));
  const workspaceRef = useRef(workspace);

  // Returning to the same URL must not revive work started before leaving it.
  const navigationRef = useRef(0);
  const { pendingSharedId, sharePath } = workspace;
  const [route, setRoute] = useState<AppRoute>(() => getRouteFromPath(window.location.pathname));
  // Update the ref synchronously so asynchronous work can reject stale completions.
  // Storage writes happen outside React state updaters, including under StrictMode.
  const installWorkspace = (next: Workspace) => {
    workspaceRef.current = next;
    setWorkspace(next);
  };

  // FC3.1: the editor keeps recent keystrokes until a pause. Every read of the
  // workspace flushes them first, so saves, prompts and navigation see the text
  // on screen. The editor's buffer clears itself before committing, so the
  // flush that commitDraft runs from inside a flush is a no-op.
  const [editorSync] = useState(createEditorSync);
  const latest = () => {
    editorSync.flush();
    return workspaceRef.current;
  };

  const commitDraft = (draft: DiagramDocument) => {
    const base = latest();
    const next = commitDocument(base, draft, persistDraft);
    if (next !== base) installWorkspace(next);
  };

  const confirmDiscardChanges = (action: string) => {
    const current = latest();
    if (!current.draft.isDirty && !current.volatile) return true;
    return window.confirm(`Discard unsaved changes before ${action}?`);
  };

  const confirmWorkspaceSwitch = () => !latest().volatile
    || window.confirm('Autosave failed. Leave this diagram and discard the in-memory changes?');

  // File reads distinguish edits from navigation so cancellation feedback
  // can still be shown in the initiating editor.
  const captureEditor = () => {
    const expected = latest();
    const navigation = navigationRef.current;
    return {
      isCurrentNavigation: () => navigationRef.current === navigation
        && getRouteFromPath(window.location.pathname) === 'editor'
        && (getShareSource(window.location)?.path ?? null) === expected.sharePath,
      isCurrentDocument: () => latest() === expected,
    };
  };

  const beginFileRead = () => {
    const current = latest();
    if (current.pendingSharedId) {
      installWorkspace({ ...current, pendingSharedId: null, loadError: 'Shared load interrupted. Reload to retry.' });
    }
    return captureEditor();
  };

  useEffect(() => {
    // FC4.4: the update prompt words its Reload button by this.
    pwaStatus.set({ draftAtRisk: workspace.volatile });
    if (!workspace.volatile) return;
    const warn = (event: BeforeUnloadEvent) => {
      // The user chose "Reload anyway" in the update prompt.
      if (pwaStatus.reloadingForUpdate()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [workspace.volatile]);

  const navigateToPath = (path: '/' | '/gallery' | '/about' | '/privacy' | '/terms') => {
    const target = path === '/' ? latest().sharePath ?? '/' : path;
    if (window.location.pathname + window.location.search !== target) {
      navigationRef.current += 1;
      window.history.pushState(null, '', target);
    }
    setRoute(getRouteFromPath(path));
    closeMenu();
  };

  const returnToLocalDraft = () => {
    if (!confirmWorkspaceSwitch()) return;
    installWorkspace(loadWorkspace(defaultCode, { pathname: '/', search: '' }));
    navigateToPath('/');
    activateCodeTab();
    reportStatus('');
  };
  const navigateToGallery = () => navigateToPath('/gallery');

  const handleLoadFromGallery = (diagram: GalleryDiagramDetail) => {
    if (window.location.pathname !== '/gallery' || latest() !== workspace) return false;
    if (!confirmWorkspaceSwitch()) return false;
    const path = `/d/${encodeURIComponent(diagram.id)}`;
    const next = loadWorkspace(defaultCode, { pathname: path, search: '' });
    if (!next.sharePath) {
      reportStatus('Invalid shared diagram ID.');
      return false;
    }
    // An existing tab-local working copy takes precedence over the published original.
    if (next.pendingSharedId) {
      installWorkspace({ ...next, draft: galleryDraft(diagram), pendingSharedId: null });
    } else installWorkspace(next);
    navigateToPath('/');
    activateCodeTab();
    focusMobileEditor();
    reportStatus('');
    return true;
  };

  // FC4.2: Use copy from the public gallery opens the diagram as a new
  // document in the local draft (never as the /d/:id shared copy), behind the
  // same checks as leaving a workspace and discarding unsaved changes.
  const handleReuseFromGallery = (diagram: GalleryDiagramDetail) => {
    const current = latest();
    if (window.location.pathname !== '/gallery' || current !== workspace) return false;
    if (!confirmWorkspaceSwitch()) return false;
    const local = current.sharePath === null ? current : loadWorkspace(defaultCode, { pathname: '/', search: '' });
    if ((local.draft.isDirty || local.volatile)
      && !window.confirm(`Discard unsaved changes before opening a copy of "${diagram.title}"?`)) return false;
    const next = commitDocument(local, openDocument(diagram.code, diagram.config, copyFileName(diagram.title)), persistDraft);
    installWorkspace(next);
    navigateToPath('/');
    activateCodeTab();
    focusMobileEditor();
    reportStatus('');
    return true;
  };

  useEffect(() => {
    const handlePopState = () => {
      // Keystrokes from before Back/Forward belong to the workspace being left.
      const current = latest();
      navigationRef.current += 1;
      closeMenu();
      const nextRoute = getRouteFromPath(window.location.pathname);
      if (nextRoute === 'editor') {
        const nextSharePath = getShareSource(window.location)?.path ?? null;
        if (nextSharePath !== current.sharePath) {
          if (!confirmWorkspaceSwitch()) {
            window.history.replaceState(null, '', current.sharePath ?? '/');
            setRoute('editor');
            return;
          }
          installWorkspace(loadWorkspace(defaultCode));
          activateCodeTab();
          reportStatus('');
        }
      }
      setRoute(nextRoute);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [defaultCode, closeMenu, activateCodeTab, reportStatus]);

  useEffect(() => {
    if (route !== 'editor' || !pendingSharedId) return;
    const expected = latest();
    let cancelled = false;
    const isCurrent = () => !cancelled && latest() === expected
      && getShareSource(window.location)?.path === expected.sharePath;
    const loadSharedDiagram = async () => {
      try {
        const diagram = await getGalleryDiagram(pendingSharedId);
        if (!isCurrent()) return;
        installWorkspace({ ...expected, draft: galleryDraft(diagram), pendingSharedId: null, loadError: null });
        activateCodeTab();
        focusMobileEditor();
        reportStatus(`Loaded "${diagram.title}"`);
      } catch (err: unknown) {
        if (!isCurrent()) return;
        installWorkspace({
          ...expected,
          pendingSharedId: null,
          loadError: err instanceof Error ? err.message : 'Failed to load shared diagram',
        });
      }
    };
    void loadSharedDiagram();
    return () => { cancelled = true; };
  }, [route, pendingSharedId, sharePath, activateCodeTab, focusMobileEditor, reportStatus]);

  const retrySharedLoad = () => {
    const current = latest();
    const source = getShareSource(window.location);
    if (!source?.id || source.path !== current.sharePath) return;
    installWorkspace({ ...current, loadError: null, pendingSharedId: source.id });
  };

  return {
    route, workspace, navigateToPath, navigateToGallery, returnToLocalDraft, retrySharedLoad, handleLoadFromGallery, handleReuseFromGallery,
    editorSync,
    documentActions: {
      draft: workspace.draft,
      readDraft: () => latest().draft,
      isCurrentEditor: () => workspaceRef.current === workspace && getRouteFromPath(window.location.pathname) === 'editor',
      captureEditor, commitDraft, confirmDiscardChanges, beginFileRead, navigateToGallery,
    } satisfies DocumentActions,
  };
}
