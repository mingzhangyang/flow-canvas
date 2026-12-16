import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';
import { type MermaidRenderConfig } from './MermaidViewer';
import { EXAMPLES } from './examples';
import { EditorPanel, type EditorTab } from './components/EditorPanel';
import { type MobileView } from './components/MobileTopBar';
import { AppLayout } from './components/AppLayout';
import { GalleryPage } from './components/GalleryPage';
import { InfoPage, type InfoPageKind } from './components/InfoPage';
import { createDraft, getInitialAppState, getInitialDarkMode, getShareSource, persistDraft, persistDarkMode, type DraftSnapshot, type DraftWorkspace } from './utils/persistence';
import { DEFAULT_DIAGRAM_FILE_NAME, useEditorFileActions } from './hooks/useEditorFileActions';
import { normalizeRenderConfig, reconcileRenderConfig } from './config/mermaid-config';
import { getGalleryDiagram, publishDiagramToGallery, type GalleryDiagramDetail } from './api/gallery';
import { LocalDiagramConflictError, saveLocalDiagram, type LocalDiagram } from './utils/local-gallery';

type AppRoute = 'editor' | 'gallery' | InfoPageKind;

function getRouteFromPath(pathname: string): AppRoute {
  if (pathname === '/gallery') return 'gallery';
  if (pathname === '/about') return 'about';
  if (pathname === '/privacy') return 'privacy';
  if (pathname === '/terms') return 'terms';
  return 'editor';
}

function titleToFileName(title: string) {
  const normalized = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .toLowerCase();

  if (!normalized) {
    return DEFAULT_DIAGRAM_FILE_NAME;
  }

  return `${normalized.slice(0, 60)}.mmd`;
}

export default function App() {
  const [workspace, setWorkspace] = useState(() => getInitialAppState(EXAMPLES[0].code));
  const workspaceRef = useRef(workspace);
  // Content edits create new snapshots without replacing the document lineage.
  const documentLineageRef = useRef(0);
  // Returning to the same URL must not revive work started before leaving it.
  const navigationRef = useRef(0);
  const { draft, sharePath, pendingSharedId, storageWarning, loadError } = workspace;
  const { code, mermaidConfig, isDirty, currentFileName, currentLocalDiagramId, lastSavedAt } = draft;
  const [route, setRoute] = useState<AppRoute>(() => getRouteFromPath(window.location.pathname));
  const [activeTab, setActiveTab] = useState<EditorTab>('code');
  const [isDark, setIsDark] = useState(() => getInitialDarkMode());
  const [mobileView, setMobileView] = useState<MobileView>('preview');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [galleryStatus, setGalleryStatus] = useState('');
  const [isPublishingToGallery, setIsPublishingToGallery] = useState(false);
  // Update the ref synchronously so asynchronous work can reject stale completions.
  // Storage writes happen outside React state updaters, including under StrictMode.
  const installWorkspace = (next: DraftWorkspace, preserveLineage = false) => {
    if (!preserveLineage) documentLineageRef.current += 1;
    workspaceRef.current = next;
    setWorkspace(next);
  };

  const commitDraft = (patch: Partial<DraftSnapshot>, replacesDocument = false) => {
    const base = workspaceRef.current;
    const nextDraft = {
      ...base.draft,
      ...patch,
      mermaidConfig: reconcileRenderConfig(base.draft.mermaidConfig, patch.mermaidConfig ?? base.draft.mermaidConfig),
    };
    const saved = persistDraft(nextDraft, base.sharePath);
    installWorkspace({
      ...base,
      draft: nextDraft,
      pendingSharedId: null,
      loadError: null,
      storageWarning: saved ? null : 'Autosave failed. Your current draft is not fully backed up; save a file or local library copy.',
      volatile: !saved,
    }, !replacesDocument);
  };

  const confirmDiscardChanges = (action: string) => {
    if (!workspaceRef.current.draft.isDirty && !workspaceRef.current.volatile) return true;
    return window.confirm(`Discard unsaved changes before ${action}?`);
  };

  const confirmWorkspaceSwitch = () => !workspaceRef.current.volatile
    || window.confirm('Autosave failed. Leave this diagram and discard the in-memory changes?');

  // Install one whole snapshot when changing documents; code and metadata never
  // get persisted independently. Starting an import also invalidates a pending share.
  const beginFileRead = () => {
    const current = workspaceRef.current;
    if (current.pendingSharedId) {
      installWorkspace({ ...current, pendingSharedId: null, loadError: 'Shared load interrupted. Reload to retry.' });
    }
    const expected = workspaceRef.current;
    const navigation = navigationRef.current;
    return {
      isCurrentNavigation: () => navigationRef.current === navigation
        && getRouteFromPath(window.location.pathname) === 'editor'
        && (getShareSource(window.location)?.path ?? null) === expected.sharePath,
      isCurrentDocument: () => workspaceRef.current === expected,
    };
  };

  const {
    fileInputRef,
    shareStatus,
    handleNewFile,
    handleOpenFile,
    handleFileChange,
    handleSaveFile,
    handleSaveAsFile,
    handleCopyShareLink,
  } = useEditorFileActions({
    code,
    mermaidConfig,
    currentFileName,
    confirmDiscardChanges,
    beginFileRead,
    replaceFile: (fileCode, fileName) => commitDraft({
      code: fileCode,
      currentFileName: fileName,
      currentLocalDiagramId: null,
      localDiagramRevision: null,
      lastSavedAt: null,
      configDirty: false,
      isDirty: false,
    }, true),
    markSaved: (fileName) => {
      const { configDirty } = workspaceRef.current.draft;
      commitDraft({ currentFileName: fileName, lastSavedAt: Date.now(), isDirty: configDirty });
      if (configDirty) setGalleryStatus('File contains code only. Save to Local to keep your settings.');
    },
    onFileStatus: setGalleryStatus,
    activateCodeTab: () => setActiveTab('code'),
    focusMobileEditor: () => setMobileView('editor'),
  });

  useEffect(() => {
    if (!workspace.volatile) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [workspace.volatile]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    persistDarkMode(isDark);
  }, [isDark]);

  useEffect(() => {
    if (!galleryStatus) return;
    const timer = setTimeout(() => setGalleryStatus(''), 3500);
    return () => clearTimeout(timer);
  }, [galleryStatus]);

  const toggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const navigateToPath = (path: '/' | '/gallery' | '/about' | '/privacy' | '/terms') => {
    const target = path === '/' ? workspaceRef.current.sharePath ?? '/' : path;
    if (window.location.pathname + window.location.search !== target) {
      navigationRef.current += 1;
      window.history.pushState(null, '', target);
    }
    setRoute(getRouteFromPath(path));
    setIsMobileMenuOpen(false);
  };

  const returnToLocalDraft = () => {
    if (!confirmWorkspaceSwitch()) return;
    installWorkspace(getInitialAppState(EXAMPLES[0].code, { pathname: '/', search: '' }));
    navigateToPath('/');
    setActiveTab('code');
    setGalleryStatus('');
  };
  const navigateToGallery = () => navigateToPath('/gallery');

  const handleExampleChange = (name: string) => {
    if (!confirmDiscardChanges(`loading the "${name}" example`)) {
      return;
    }
    const example = EXAMPLES.find((item) => item.name === name);
    if (example) {
      commitDraft({
        code: example.code,
        currentFileName: DEFAULT_DIAGRAM_FILE_NAME,
        currentLocalDiagramId: null,
        localDiagramRevision: null,
        lastSavedAt: null,
        configDirty: false,
        isDirty: false,
      }, true);
    }
  };

  const handleCodeChange = (value: string) => {
    commitDraft({ code: value, isDirty: true });
  };

  const handleMermaidConfigChange: Dispatch<SetStateAction<MermaidRenderConfig>> = (updater) => {
    const previous = workspaceRef.current.draft.mermaidConfig;
    const next = reconcileRenderConfig(previous, typeof updater === 'function' ? updater(previous) : updater);
    if (previous !== next) commitDraft({ mermaidConfig: next, configDirty: true, isDirty: true });
  };

  const handleOpenMobileMenu = () => {
    if (mobileView !== 'editor') {
      setMobileView('editor');
    }
    setIsMobileMenuOpen(true);
  };

  const galleryDraft = (diagram: GalleryDiagramDetail): DraftSnapshot => ({
    ...createDraft(diagram.code, normalizeRenderConfig(diagram.config)),
    currentFileName: titleToFileName(diagram.title),
  });

  const handleLoadFromGallery = (diagram: GalleryDiagramDetail) => {
    if (window.location.pathname !== '/gallery' || workspaceRef.current !== workspace) return false;
    if (!confirmWorkspaceSwitch()) return false;
    const path = `/d/${encodeURIComponent(diagram.id)}`;
    const next = getInitialAppState(EXAMPLES[0].code, { pathname: path, search: '' });
    if (!next.sharePath) {
      setGalleryStatus('Invalid shared diagram ID.');
      return false;
    }
    // An existing tab-local working copy takes precedence over the published original.
    if (next.pendingSharedId) {
      installWorkspace({ ...next, draft: galleryDraft(diagram), pendingSharedId: null });
    } else installWorkspace(next);
    navigateToPath('/');
    setActiveTab('code');
    setMobileView('editor');
    setGalleryStatus('');
    return true;
  };

  const handleLoadFromLocalLibrary = (diagram: LocalDiagram) => {
    if (workspaceRef.current !== workspace || getRouteFromPath(window.location.pathname) !== 'editor') return false;
    if (!confirmDiscardChanges('loading a local diagram')) return false;
    commitDraft({
      code: diagram.code,
      mermaidConfig: normalizeRenderConfig(diagram.config),
      currentFileName: titleToFileName(diagram.title),
      currentLocalDiagramId: diagram.id,
      localDiagramRevision: diagram.updatedAt,
      lastSavedAt: diagram.updatedAt,
      configDirty: false,
      isDirty: false,
    }, true);
    setActiveTab('code');
    setMobileView('editor');
    return true;
  };

  const handleSaveToLocalLibrary = async (forceCopy = false) => {
    const originalWorkspace = workspaceRef.current;
    const originalLineage = documentLineageRef.current;
    const { code, mermaidConfig, currentLocalDiagramId, localDiagramRevision, currentFileName } = originalWorkspace.draft;
    const isSameLinkedDocument = () => !forceCopy && currentLocalDiagramId !== null
      && documentLineageRef.current === originalLineage
      && workspaceRef.current.draft.currentLocalDiagramId === currentLocalDiagramId
      && workspaceRef.current.draft.localDiagramRevision === localDiagramRevision;
    if (!code.trim()) {
      setGalleryStatus('Cannot save an empty diagram');
      return null;
    }

    let saved: LocalDiagram;
    try {
      if (currentLocalDiagramId && !forceCopy) {
        saved = await saveLocalDiagram({
          id: currentLocalDiagramId,
          expectedUpdatedAt: localDiagramRevision,
          code,
          config: mermaidConfig,
        });
      } else {
        const defaultTitle = currentFileName.replace(/\.[^.]+$/, '') || 'Untitled Diagram';
        const titleInput = window.prompt('Local diagram title:', defaultTitle);
        if (titleInput === null) return null;
        const description = window.prompt('Description (optional):', '') ?? '';
        const tagsInput = window.prompt('Tags (comma separated, optional):', '') ?? '';
        saved = await saveLocalDiagram({
          title: titleInput.trim() || defaultTitle,
          description: description.trim(),
          tags: tagsInput.split(',').map((item) => item.trim()).filter(Boolean),
          code,
          config: mermaidConfig,
        });
      }
    } catch (error) {
      if (error instanceof LocalDiagramConflictError && isSameLinkedDocument()) {
        // Retain the working copy, but do not let a stale ID overwrite or resurrect a library item.
        // Its full backing snapshot is no longer guaranteed to contain these settings.
        commitDraft({ currentLocalDiagramId: null, localDiagramRevision: null, lastSavedAt: null, configDirty: true, isDirty: true });
      }
      throw error;
    }

    // Only an unchanged snapshot may adopt the saved content metadata.
    if (workspaceRef.current === originalWorkspace) {
      commitDraft({
        currentLocalDiagramId: saved.id,
        localDiagramRevision: saved.updatedAt,
        currentFileName: titleToFileName(saved.title),
        lastSavedAt: saved.updatedAt,
        configDirty: false,
        isDirty: false,
      });
    } else if (isSameLinkedDocument()) {
      // The library committed this document's previous snapshot. Advance only
      // its revision; keep later edits, filename, export timestamp and dirty state.
      commitDraft({ localDiagramRevision: saved.updatedAt });
    }
    return saved;
  };

  const handleLocalDiagramDeleted = (id: string) => {
    if (workspaceRef.current.draft.currentLocalDiagramId === id) {
      // A source-only download cannot replace the deleted full snapshot.
      commitDraft({ currentLocalDiagramId: null, localDiagramRevision: null, lastSavedAt: null, configDirty: true, isDirty: true });
    }
  };

  const handlePublishToGallery = async () => {
    if (!code.trim()) {
      setGalleryStatus('Cannot publish an empty diagram');
      return;
    }

    const defaultTitle = currentFileName.replace(/\.[^.]+$/, '') || 'Untitled Diagram';
    const titleInput = window.prompt('Gallery title:', defaultTitle);
    if (titleInput === null) return;

    const descriptionInput = window.prompt('Description (optional):', '') ?? '';
    const tagsInput = window.prompt('Tags (comma separated, optional):', '') ?? '';

    const title = titleInput.trim() || defaultTitle;
    const description = descriptionInput.trim();
    const tags = tagsInput
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);

    const navigation = navigationRef.current;
    const isCurrent = () => navigationRef.current === navigation && workspaceRef.current === workspace;
    setIsPublishingToGallery(true);
    try {
      const result = await publishDiagramToGallery({
        title,
        description,
        tags,
        code,
        config: mermaidConfig,
      });

      if (!isCurrent()) return;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(result.shareUrl);
          if (!isCurrent()) return;
          setGalleryStatus('Published to gallery. Link copied');
        } else {
          throw new Error('Clipboard unavailable');
        }
      } catch {
        if (!isCurrent()) return;
        window.prompt('Diagram published. Copy this link:', result.shareUrl);
        setGalleryStatus('Published to gallery');
      }

      navigateToGallery();
    } catch (err: any) {
      if (isCurrent()) setGalleryStatus(err?.message || 'Failed to publish');
    } finally {
      setIsPublishingToGallery(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (route !== 'editor' || event.defaultPrevented) return;
      if (!(event.metaKey || event.ctrlKey)) return;

      const key = event.key.toLowerCase();

      if (key === 's') {
        event.preventDefault();
        if (event.shiftKey) {
          handleSaveAsFile();
        } else {
          handleSaveFile();
        }
        return;
      }

      if (key === 'o' && !event.shiftKey) {
        event.preventDefault();
        handleOpenFile();
        return;
      }

      if (key === 'n' && !event.shiftKey) {
        event.preventDefault();
        handleNewFile();
        return;
      }

      if (key === 'c' && event.shiftKey) {
        event.preventDefault();
        void handleCopyShareLink();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [route, handleCopyShareLink, handleNewFile, handleOpenFile, handleSaveAsFile, handleSaveFile]);

  useEffect(() => {
    if (mobileView !== 'editor') {
      setIsMobileMenuOpen(false);
    }
  }, [mobileView]);

  useEffect(() => {
    const handlePopState = () => {
      navigationRef.current += 1;
      setIsMobileMenuOpen(false);
      const nextRoute = getRouteFromPath(window.location.pathname);
      if (nextRoute === 'editor') {
        const nextSharePath = getShareSource(window.location)?.path ?? null;
        if (nextSharePath !== workspaceRef.current.sharePath) {
          if (!confirmWorkspaceSwitch()) {
            window.history.replaceState(null, '', workspaceRef.current.sharePath ?? '/');
            setRoute('editor');
            return;
          }
          installWorkspace(getInitialAppState(EXAMPLES[0].code));
          setActiveTab('code');
          setGalleryStatus('');
        }
      }
      setRoute(nextRoute);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (route !== 'editor' || !pendingSharedId) return;
    const expected = workspaceRef.current;
    let cancelled = false;
    const loadSharedDiagram = async () => {
      try {
        const diagram = await getGalleryDiagram(pendingSharedId);
        if (cancelled || workspaceRef.current !== expected || getShareSource(window.location)?.path !== expected.sharePath) return;
        installWorkspace({ ...expected, draft: galleryDraft(diagram), pendingSharedId: null, loadError: null });
        setActiveTab('code');
        setMobileView('editor');
        setGalleryStatus(`Loaded "${diagram.title}"`);
      } catch (err: unknown) {
        if (cancelled || workspaceRef.current !== expected || getShareSource(window.location)?.path !== expected.sharePath) return;
        installWorkspace({
          ...expected,
          pendingSharedId: null,
          loadError: err instanceof Error ? err.message : 'Failed to load shared diagram',
        });
      }
    };
    void loadSharedDiagram();
    return () => { cancelled = true; };
  }, [route, pendingSharedId, sharePath]);

  const retrySharedLoad = () => {
    const current = workspaceRef.current;
    const source = getShareSource(window.location);
    if (!source?.id || source.path !== current.sharePath) return;
    installWorkspace({ ...current, loadError: null, pendingSharedId: source.id });
  };

  const editorPanel = (
    <EditorPanel
      code={code}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      mermaidConfig={mermaidConfig}
      setMermaidConfig={handleMermaidConfigChange}
      onNewFile={handleNewFile}
      onOpenFile={handleOpenFile}
      onSaveFile={handleSaveFile}
      onSaveAsFile={handleSaveAsFile}
      examples={EXAMPLES}
      onExampleChange={handleExampleChange}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onCodeChange={handleCodeChange}
      onPublishToGallery={handlePublishToGallery}
      onOpenGalleryPage={navigateToGallery}
      onOpenInfoPage={navigateToPath}
      onLoadFromLocalLibrary={handleLoadFromLocalLibrary}
      onSaveToLocalLibrary={() => handleSaveToLocalLibrary(false)}
      onSaveCopyToLocalLibrary={() => handleSaveToLocalLibrary(true)}
      onLocalDiagramDeleted={handleLocalDiagramDeleted}
      onGalleryStatusChange={setGalleryStatus}
      galleryStatus={galleryStatus}
      isPublishingToGallery={isPublishingToGallery}
      isMobileMenuOpen={isMobileMenuOpen}
      onMobileMenuOpenChange={setIsMobileMenuOpen}
      currentFileName={currentFileName}
      currentLocalDiagramId={currentLocalDiagramId}
      isDirty={isDirty}
      lastSavedAt={lastSavedAt}
    />
  );

  if (route === 'gallery') {
    return (
      <GalleryPage
        isDark={isDark}
        status={galleryStatus}
        onToggleTheme={toggleTheme}
        onNavigate={navigateToPath}
        onLoadDiagram={handleLoadFromGallery}
        onStatusChange={setGalleryStatus}
      />
    );
  }

  if (route === 'about' || route === 'privacy' || route === 'terms') {
    return (
      <InfoPage
        kind={route}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onNavigate={navigateToPath}
      />
    );
  }

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".mmd,.mermaid,.txt,text/plain"
        className="hidden"
        onChange={handleFileChange}
      />
      <AppLayout
        mobileView={mobileView}
        onMobileViewChange={setMobileView}
        onOpenMobileMenu={handleOpenMobileMenu}
        editorPanel={editorPanel}
        draftNotice={(sharePath || storageWarning) ? (
          <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2 text-xs">
            <div className="min-w-0 flex-1 space-y-1">
              {sharePath ? <p className="text-muted-foreground">Shared copy · Separate from your local draft. Changes are kept in this tab; save a copy to keep them.</p> : null}
              {pendingSharedId ? <p role="status">Loading shared diagram...</p> : null}
              {loadError ? <p role="alert" className="break-words text-destructive">{loadError}</p> : null}
              {storageWarning ? <p role="alert" className="break-words text-destructive">{storageWarning}</p> : null}
            </div>
            {loadError && sharePath ? <button type="button" className="text-primary underline underline-offset-2" onClick={retrySharedLoad}>Retry</button> : null}
            {sharePath ? <button type="button" className="text-primary underline underline-offset-2" onClick={returnToLocalDraft}>Return to local draft</button> : null}
          </div>
        ) : null}
        code={code}
        mermaidConfig={mermaidConfig}
        onCopyShareLink={handleCopyShareLink}
        shareStatus={shareStatus}
      />
    </>
  );
}
