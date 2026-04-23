import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';
import { type MermaidRenderConfig } from './MermaidViewer';
import { EXAMPLES } from './examples';
import { EditorPanel, type EditorTab } from './components/EditorPanel';
import { type MobileView } from './components/MobileTopBar';
import { AppLayout } from './components/AppLayout';
import { getInitialAppState, getInitialDarkMode, persistCode, persistDarkMode, persistMermaidConfig } from './utils/persistence';
import { DEFAULT_DIAGRAM_FILE_NAME, useEditorFileActions } from './hooks/useEditorFileActions';

function isSameMermaidConfig(a: MermaidRenderConfig, b: MermaidRenderConfig) {
  return (
    a.theme === b.theme
    && a.securityLevel === b.securityLevel
    && a.fontFamily === b.fontFamily
    && a.htmlLabels === b.htmlLabels
  );
}

export default function App() {
  const [initialAppState] = useState(() => getInitialAppState(EXAMPLES[0].code));
  const [code, setCode] = useState(initialAppState.code);
  const [activeTab, setActiveTab] = useState<EditorTab>('code');
  const [isDark, setIsDark] = useState(() => getInitialDarkMode());
  const [mobileView, setMobileView] = useState<MobileView>('preview');
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mermaidConfig, setMermaidConfig] = useState<MermaidRenderConfig>(initialAppState.mermaidConfig);
  const [isDirty, setIsDirty] = useState(false);
  const [currentFileName, setCurrentFileName] = useState(DEFAULT_DIAGRAM_FILE_NAME);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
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

  const toggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleExampleChange = (name: string) => {
    if (!confirmDiscardChanges(`loading the "${name}" example`)) {
      return;
    }
    const example = EXAMPLES.find((item) => item.name === name);
    if (example) {
      setCode(example.code);
      setCurrentFileName(DEFAULT_DIAGRAM_FILE_NAME);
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

  const editorPanel = (
    <EditorPanel
      code={code}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      mermaidConfig={mermaidConfig}
      setMermaidConfig={handleMermaidConfigChange}
      fileInputRef={fileInputRef}
      onFileChange={handleFileChange}
      onNewFile={handleNewFile}
      onOpenFile={handleOpenFile}
      onSaveFile={handleSaveFile}
      onSaveAsFile={handleSaveAsFile}
      examples={EXAMPLES}
      onExampleChange={handleExampleChange}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onCodeChange={handleCodeChange}
      isMobileMenuOpen={isMobileMenuOpen}
      onMobileMenuOpenChange={setIsMobileMenuOpen}
      currentFileName={currentFileName}
      isDirty={isDirty}
      lastSavedAt={lastSavedAt}
    />
  );

  return (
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
  );
}
