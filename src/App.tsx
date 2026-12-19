import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { DEFAULT_DIAGRAM } from './default-diagram';
import { EditorPanel, type EditorTab } from './components/EditorPanel';
import { type MobileView } from './components/MobileTopBar';
import { AppLayout, useIsDesktop } from './components/AppLayout';
import { createEditorCommands, type EditorCommand } from './editor/commands';
import { useViewState } from './hooks/useViewState';
import { InfoPage } from './components/InfoPage';
import { useDocumentController } from './hooks/useDocumentController';
import { useWorkspaceController } from './hooks/useWorkspaceController';
import { getInitialDarkMode, persistDarkMode } from './utils/persistence';

// FC4.2: the public gallery is a route chunk of its own.
const GalleryPage = lazy(() => import('./components/GalleryPage').then((module) => ({ default: module.GalleryPage })));

export default function App() {
  // FC3.3: the side tab and mobile view come back from the last visit.
  const viewStore = useViewState();
  const [activeTab, setActiveTab] = useState<EditorTab>(viewStore.initial.sideTab);
  const [isDark, setIsDark] = useState(() => getInitialDarkMode());
  const [mobileView, setMobileView] = useState<MobileView>(viewStore.initial.mobileView);
  const [editorCommands] = useState(createEditorCommands);
  const isDesktop = useIsDesktop();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [galleryStatus, setGalleryStatus] = useState('');

  const activateCodeTab = useCallback(() => setActiveTab('code'), []);
  const focusMobileEditor = useCallback(() => setMobileView('editor'), []);
  const closeMenu = useCallback(() => setIsMobileMenuOpen(false), []);
  const feedback = { activateCodeTab, focusMobileEditor, reportStatus: setGalleryStatus };
  const {
    route, workspace, documentActions, navigateToGallery, navigateToPath,
    handleLoadFromGallery, handleReuseFromGallery, retrySharedLoad, returnToLocalDraft, editorSync,
  } = useWorkspaceController({ ...feedback, defaultCode: DEFAULT_DIAGRAM, closeMenu });
  const { draft, sharePath, pendingSharedId, storageWarning, loadError } = workspace;
  const { code, lineage, mermaidConfig, isDirty, currentFileName, currentLocalDiagramId, lastSavedAt } = draft;
  const {
    fileInputRef,
    shareStatus,
    handleNewFile,
    handleOpenFile,
    handleFileChange,
    handleSaveFile,
    handleSaveAsFile,
    handleCopyShareLink,
    handleShareLink,
    handleOpenTemplate, handleReuseDiagram, handleCodeChange, handleMermaidConfigChange, handleLoadFromLocalLibrary,
    handleSaveToLocalLibrary, handleLocalDiagramDeleted, handlePublishToGallery, isPublishingToGallery,
  } = useDocumentController(documentActions, feedback);

  useEffect(() => viewStore.save({ sideTab: activeTab }), [viewStore, activeTab]);
  useEffect(() => viewStore.save({ mobileView }), [viewStore, mobileView]);

  // FC3.3: menus and shortcuts reach the editor through one channel. The code
  // is shown first; when the editor is not mounted yet, the command waits for it.
  const handleEditorCommand = useCallback((command: EditorCommand) => {
    setActiveTab('code');
    if (!isDesktop) setMobileView('editor');
    editorCommands.run(command);
  }, [isDesktop, editorCommands]);
  const focusCode = useCallback(() => handleEditorCommand({ kind: 'focus' }), [handleEditorCommand]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    persistDarkMode(isDark);
    // FC4.4: the browser and installed-app title bar follow the app's own
    // theme, which can differ from the system's (index.html's media queries).
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      meta.content = isDark ? '#000c16' : '#fdfaed';
    });
  }, [isDark]);

  useEffect(() => {
    if (!galleryStatus) return;
    const timer = setTimeout(() => setGalleryStatus(''), 3500);
    return () => clearTimeout(timer);
  }, [galleryStatus]);

  const toggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleOpenMobileMenu = () => {
    if (mobileView !== 'editor') {
      setMobileView('editor');
    }
    setIsMobileMenuOpen(true);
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

  const editorPanel = (
    <EditorPanel
      code={code}
      docKey={lineage}
      editorSync={editorSync}
      editorCommands={editorCommands}
      onEditorCommand={handleEditorCommand}
      onOpenTemplate={(template) => { if (handleOpenTemplate(template.label, template.code)) focusCode(); }}
      wrapEditor={!isDesktop}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      mermaidConfig={mermaidConfig}
      setMermaidConfig={handleMermaidConfigChange}
      onNewFile={handleNewFile}
      onOpenFile={handleOpenFile}
      onSaveFile={handleSaveFile}
      onSaveAsFile={handleSaveAsFile}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onCodeChange={handleCodeChange}
      onPublishToGallery={handlePublishToGallery}
      onOpenGalleryPage={navigateToGallery}
      onOpenInfoPage={navigateToPath}
      onLoadFromLocalLibrary={handleLoadFromLocalLibrary}
      onReuseLocalDiagram={handleReuseDiagram}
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
      <Suspense fallback={<main className="min-h-[100dvh] bg-background" aria-busy="true" />}>
        <GalleryPage
          isDark={isDark}
          status={galleryStatus}
          onToggleTheme={toggleTheme}
          onNavigate={navigateToPath}
          onLoadDiagram={handleLoadFromGallery}
          onReuseDiagram={handleReuseFromGallery}
          onStatusChange={setGalleryStatus}
        />
      </Suspense>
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
        draft={draft}
        editorSync={editorSync}
        onCopyShareLink={handleCopyShareLink}
        onShareLink={handleShareLink}
        shareStatus={shareStatus}
        viewStore={viewStore}
        onFocusCode={focusCode}
      />
    </>
  );
}
