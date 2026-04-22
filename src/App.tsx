import { useEffect, useState } from 'react';
import { type MermaidRenderConfig } from './MermaidViewer';
import { EXAMPLES } from './examples';
import { EditorPanel, type EditorTab } from './components/EditorPanel';
import { type MobileView } from './components/MobileTopBar';
import { AppLayout } from './components/AppLayout';
import { getInitialCode, getInitialMermaidConfig, persistCode, persistMermaidConfig } from './utils/persistence';
import { useEditorFileActions } from './hooks/useEditorFileActions';

export default function App() {
  const [code, setCode] = useState(() => getInitialCode(EXAMPLES[0].code));
  const [activeTab, setActiveTab] = useState<EditorTab>('code');
  const [isDark, setIsDark] = useState(false);
  const [mobileView, setMobileView] = useState<MobileView>('preview');
  const [mermaidConfig, setMermaidConfig] = useState<MermaidRenderConfig>(getInitialMermaidConfig);
  const {
    fileInputRef,
    shareStatus,
    handleNewFile,
    handleOpenFile,
    handleFileChange,
    handleSaveFile,
    handleCopyShareLink,
  } = useEditorFileActions({
    code,
    setCode,
    activateCodeTab: () => setActiveTab('code'),
    focusMobileEditor: () => setMobileView('editor'),
  });

  useEffect(() => {
    persistCode(code);
  }, [code]);

  useEffect(() => {
    persistMermaidConfig(mermaidConfig);
  }, [mermaidConfig]);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  };

  const handleExampleChange = (name: string) => {
    const example = EXAMPLES.find((item) => item.name === name);
    if (example) setCode(example.code);
  };

  const editorPanel = (
    <EditorPanel
      code={code}
      activeTab={activeTab}
      setActiveTab={setActiveTab}
      mermaidConfig={mermaidConfig}
      setMermaidConfig={setMermaidConfig}
      fileInputRef={fileInputRef}
      onFileChange={handleFileChange}
      onNewFile={handleNewFile}
      onOpenFile={handleOpenFile}
      onSaveFile={handleSaveFile}
      onCopyShareLink={handleCopyShareLink}
      shareStatus={shareStatus}
      examples={EXAMPLES}
      onExampleChange={handleExampleChange}
      isDark={isDark}
      onToggleTheme={toggleTheme}
      onCodeChange={setCode}
    />
  );

  return (
    <AppLayout
      mobileView={mobileView}
      onMobileViewChange={setMobileView}
      editorPanel={editorPanel}
      code={code}
      mermaidConfig={mermaidConfig}
    />
  );
}
