import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';
import { type MermaidRenderConfig } from './MermaidViewer';
import { EXAMPLES } from './examples';
import { EditorPanel, type EditorTab } from './components/EditorPanel';
import { type MobileView } from './components/MobileTopBar';
import { AppLayout } from './components/AppLayout';
import { GalleryPage } from './components/GalleryPage';
import { InfoPage, type InfoPageKind } from './components/InfoPage';
import { getInitialAppState, getInitialDarkMode, persistCode, persistDarkMode, persistMermaidConfig } from './utils/persistence';
import { DEFAULT_DIAGRAM_FILE_NAME, useEditorFileActions } from './hooks/useEditorFileActions';
import { DEFAULT_MERMAID_CONFIG, isMermaidSecurityLevel, isMermaidTheme } from './config/mermaid-config';
import { getGalleryDiagram, publishDiagramToGallery, type GalleryDiagramDetail } from './api/gallery';
import { getLocalDiagram, saveLocalDiagram, type LocalDiagram } from './utils/local-gallery';

type AppRoute = 'editor' | 'gallery' | InfoPageKind;

function getRouteFromPath(pathname: string): AppRoute {
  if (pathname === '/gallery') return 'gallery';
  if (pathname === '/about') return 'about';
  if (pathname === '/privacy') return 'privacy';
  if (pathname === '/terms') return 'terms';
  return 'editor';
}

function isSameMermaidConfig(a: MermaidRenderConfig, b: MermaidRenderConfig) {
  return (
    a.theme === b.theme
    && a.securityLevel === b.securityLevel
    && a.fontFamily === b.fontFamily
    && a.htmlLabels === b.htmlLabels
  );
}

function toSafeMermaidConfig(config: unknown): MermaidRenderConfig {
  const value = (config && typeof config === 'object') ? config as Partial<MermaidRenderConfig> : {};

  return {
    theme: isMermaidTheme(value.theme) ? value.theme : DEFAULT_MERMAID_CONFIG.theme,
    securityLevel: isMermaidSecurityLevel(value.securityLevel) ? value.securityLevel : DEFAULT_MERMAID_CONFIG.securityLevel,
    fontFamily: typeof value.fontFamily === 'string' && value.fontFamily.trim()
      ? value.fontFamily
      : DEFAULT_MERMAID_CONFIG.fontFamily,
    htmlLabels: typeof value.htmlLabels === 'boolean' ? value.htmlLabels : DEFAULT_MERMAID_CONFIG.htmlLabels,
  };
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
  const [initialAppState] = useState(() => getInitialAppState(EXAMPLES[0].code));
  const [route, setRoute] = useState<AppRoute>(() => getRouteFromPath(window.location.pathname));
  const [code, setCode] = useState(initialAppState.code);
  const [activeTab, setActiveTab] = useState<EditorTab>('code');
  const [isDark, setIsDark] = useState(() => getInitialDarkMode());
  const [mobileView, setMobileView] = useState<MobileView>('preview');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mermaidConfig, setMermaidConfig] = useState<MermaidRenderConfig>(initialAppState.mermaidConfig);
  const [isDirty, setIsDirty] = useState(false);
  const [currentFileName, setCurrentFileName] = useState(DEFAULT_DIAGRAM_FILE_NAME);
  const [currentLocalDiagramId, setCurrentLocalDiagramId] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [galleryStatus, setGalleryStatus] = useState('');
  const [isPublishingToGallery, setIsPublishingToGallery] = useState(false);
  const initialShareCodeRef = useRef(initialAppState.isFromShareLink ? initialAppState.code : null);
  const initialShareConfigRef = useRef(initialAppState.isFromShareLink ? { ...initialAppState.mermaidConfig } : null);
  const canPersistSharedCodeRef = useRef(!initialAppState.isFromShareLink);
  const canPersistSharedConfigRef = useRef(!initialAppState.isFromShareLink);

  const confirmDiscardChanges = (action: string) => {
    if (!isDirty) return true;
    return window.confirm(`Discard unsaved changes before ${action}?`);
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
    setCode,
    currentFileName,
    hasUnsavedChanges: isDirty,
    confirmDiscardChanges,
    markReset: (fileName) => {
      setCurrentFileName(fileName);
      setCurrentLocalDiagramId(null);
      setLastSavedAt(null);
      setIsDirty(false);
    },
    markSaved: (fileName) => {
      setCurrentFileName(fileName);
      setLastSavedAt(Date.now());
      setIsDirty(false);
    },
    activateCodeTab: () => setActiveTab('code'),
    focusMobileEditor: () => setMobileView('editor'),
  });

  useEffect(() => {
    if (!canPersistSharedCodeRef.current) {
      if (code === initialShareCodeRef.current) {
        return;
      }
      canPersistSharedCodeRef.current = true;
    }
    persistCode(code);
  }, [code]);

  useEffect(() => {
    if (!canPersistSharedConfigRef.current) {
      if (initialShareConfigRef.current && isSameMermaidConfig(mermaidConfig, initialShareConfigRef.current)) {
        return;
      }
      canPersistSharedConfigRef.current = true;
    }
    persistMermaidConfig(mermaidConfig);
  }, [mermaidConfig]);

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
    if (window.location.pathname !== path) {
      window.history.pushState(null, '', path);
    }
    setRoute(getRouteFromPath(path));
    setIsMobileMenuOpen(false);
  };

  const navigateToEditor = () => navigateToPath('/');
  const navigateToGallery = () => navigateToPath('/gallery');

  const handleExampleChange = (name: string) => {
    if (!confirmDiscardChanges(`loading the "${name}" example`)) {
      return;
    }
    const example = EXAMPLES.find((item) => item.name === name);
    if (example) {
      setCode(example.code);
      setCurrentFileName(DEFAULT_DIAGRAM_FILE_NAME);
      setCurrentLocalDiagramId(null);
      setLastSavedAt(null);
      setIsDirty(false);
    }
  };

  const handleCodeChange = (value: string) => {
    setCode(value);
    setIsDirty(true);
  };

  const handleMermaidConfigChange: Dispatch<SetStateAction<MermaidRenderConfig>> = (updater) => {
    setMermaidConfig((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      if (!isSameMermaidConfig(prev, next)) {
        setIsDirty(true);
      }
      return next;
    });
  };

  const handleOpenMobileMenu = () => {
    if (mobileView !== 'editor') {
      setMobileView('editor');
    }
    setIsMobileMenuOpen(true);
  };

  const applyLoadedGalleryDiagram = (diagram: GalleryDiagramDetail) => {
    setCode(diagram.code);
    setMermaidConfig(toSafeMermaidConfig(diagram.config));
    setCurrentFileName(titleToFileName(diagram.title));
    setCurrentLocalDiagramId(null);
    setLastSavedAt(null);
    setIsDirty(false);
    setActiveTab('code');
    setMobileView('editor');
  };

  const handleLoadFromGallery = (diagram: GalleryDiagramDetail) => {
    if (isDirty && !confirmDiscardChanges('loading a gallery diagram')) {
      return false;
    }
    applyLoadedGalleryDiagram(diagram);
    navigateToEditor();
    return true;
  };

  const applyLoadedLocalDiagram = (diagram: LocalDiagram) => {
    setCode(diagram.code);
    setMermaidConfig(toSafeMermaidConfig(diagram.config));
    setCurrentFileName(titleToFileName(diagram.title));
    setCurrentLocalDiagramId(diagram.id);
    setLastSavedAt(diagram.updatedAt);
    setIsDirty(false);
    setActiveTab('code');
    setMobileView('editor');
  };

  const handleLoadFromLocalLibrary = (diagram: LocalDiagram) => {
    if (isDirty && !confirmDiscardChanges('loading a local diagram')) {
      return false;
    }
    applyLoadedLocalDiagram(diagram);
    return true;
  };

  const getDefaultLocalTitle = () => currentFileName.replace(/\.[^.]+$/, '') || 'Untitled Diagram';

  const handleSaveToLocalLibrary = async (forceCopy = false) => {
    if (!code.trim()) {
      setGalleryStatus('Cannot save an empty diagram');
      return null;
    }

    const shouldUpdateCurrent = Boolean(currentLocalDiagramId && !forceCopy);
    let title = getDefaultLocalTitle();
    let description = '';
    let tags: string[] = [];

    if (shouldUpdateCurrent && currentLocalDiagramId) {
      try {
        const existing = await getLocalDiagram(currentLocalDiagramId);
        title = existing.title;
        description = existing.description;
        tags = existing.tags;
      } catch {
        // Fall back to current filename if the referenced local item was deleted.
      }
    } else {
      const titleInput = window.prompt('Local diagram title:', title);
      if (titleInput === null) return null;

      const descriptionInput = window.prompt('Description (optional):', '') ?? '';
      const tagsInput = window.prompt('Tags (comma separated, optional):', '') ?? '';

      title = titleInput.trim() || title;
      description = descriptionInput.trim();
      tags = tagsInput
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }

    const saved = await saveLocalDiagram({
      id: shouldUpdateCurrent ? currentLocalDiagramId ?? undefined : undefined,
      title,
      description,
      tags,
      code,
      config: mermaidConfig,
    });

    setCurrentLocalDiagramId(saved.id);
    setCurrentFileName(titleToFileName(saved.title));
    setLastSavedAt(saved.updatedAt);
    setIsDirty(false);
    return saved;
  };

  const handleLocalDiagramDeleted = (id: string) => {
    if (currentLocalDiagramId === id) {
      setCurrentLocalDiagramId(null);
      setLastSavedAt(null);
      setIsDirty(true);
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

    setIsPublishingToGallery(true);
    try {
      const result = await publishDiagramToGallery({
        title,
        description,
        tags,
        code,
        config: mermaidConfig,
      });

      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(result.shareUrl);
          setGalleryStatus('Published to gallery. Link copied');
        } else {
          throw new Error('Clipboard unavailable');
        }
      } catch {
        window.prompt('Diagram published. Copy this link:', result.shareUrl);
        setGalleryStatus('Published to gallery');
      }

      navigateToGallery();
    } catch (err: any) {
      setGalleryStatus(err?.message || 'Failed to publish');
    } finally {
      setIsPublishingToGallery(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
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
  }, [handleCopyShareLink, handleNewFile, handleOpenFile, handleSaveAsFile, handleSaveFile]);

  useEffect(() => {
    if (mobileView !== 'editor') {
      setIsMobileMenuOpen(false);
    }
  }, [mobileView]);

  useEffect(() => {
    const handlePopState = () => {
      setRoute(getRouteFromPath(window.location.pathname));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    const detailMatch = window.location.pathname.match(/^\/d\/([a-z0-9_-]{6,64})$/i);
    if (!detailMatch) return;

    setRoute('editor');
    const diagramId = detailMatch[1];
    let cancelled = false;
    setGalleryStatus('Loading shared diagram...');

    const loadSharedDiagram = async () => {
      try {
        const diagram = await getGalleryDiagram(diagramId);
        if (cancelled) return;
        applyLoadedGalleryDiagram(diagram);
        setGalleryStatus(`Loaded "${diagram.title}"`);
      } catch (err: any) {
        if (cancelled) return;
        setGalleryStatus(err?.message || 'Failed to load shared diagram');
      }
    };

    void loadSharedDiagram();

    return () => {
      cancelled = true;
    };
  }, []);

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
        code={code}
        mermaidConfig={mermaidConfig}
        onCopyShareLink={handleCopyShareLink}
        shareStatus={shareStatus}
      />
    </>
  );
}
