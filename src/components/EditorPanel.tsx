import { type ChangeEvent, type Dispatch, type RefObject, type SetStateAction, useEffect, useRef, useState } from 'react';
import { ChevronRight, FilePlus2, FolderOpen, Info, Library, Menu, Moon, Save, Share2, Sparkles, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { type MermaidRenderConfig } from '../MermaidViewer';
import { ConfigPanel } from './ConfigPanel';
import { LocalGalleryPanel } from './LocalGalleryPanel';
import { type LocalDiagram } from '../utils/local-gallery';

export type EditorTab = 'code' | 'config' | 'local';

interface EditorExample {
  name: string;
  code: string;
}

interface EditorPanelProps {
  code: string;
  activeTab: EditorTab;
  setActiveTab: Dispatch<SetStateAction<EditorTab>>;
  mermaidConfig: MermaidRenderConfig;
  setMermaidConfig: Dispatch<SetStateAction<MermaidRenderConfig>>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onNewFile: () => boolean;
  onOpenFile: () => boolean;
  onSaveFile: () => boolean;
  onSaveAsFile: () => boolean;
  examples: readonly EditorExample[];
  onExampleChange: (name: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onCodeChange: (value: string) => void;
  onPublishToGallery: () => Promise<void>;
  onOpenGalleryPage: () => void;
  onOpenInfoPage: (path: '/about' | '/privacy' | '/terms') => void;
  onLoadFromLocalLibrary: (diagram: LocalDiagram) => boolean;
  onSaveToLocalLibrary: () => Promise<LocalDiagram | null>;
  onSaveCopyToLocalLibrary: () => Promise<LocalDiagram | null>;
  onLocalDiagramDeleted: (id: string) => void;
  onGalleryStatusChange: (message: string) => void;
  galleryStatus: string;
  isPublishingToGallery: boolean;
  isMobileMenuOpen: boolean;
  onMobileMenuOpenChange: (open: boolean) => void;
  currentFileName: string;
  currentLocalDiagramId: string | null;
  isDirty: boolean;
  lastSavedAt: number | null;
}

export function EditorPanel({
  code,
  activeTab,
  setActiveTab,
  mermaidConfig,
  setMermaidConfig,
  fileInputRef,
  onFileChange,
  onNewFile,
  onOpenFile,
  onSaveFile,
  onSaveAsFile,
  examples,
  onExampleChange,
  isDark,
  onToggleTheme,
  onCodeChange,
  onPublishToGallery,
  onOpenGalleryPage,
  onOpenInfoPage,
  onLoadFromLocalLibrary,
  onSaveToLocalLibrary,
  onSaveCopyToLocalLibrary,
  onLocalDiagramDeleted,
  onGalleryStatusChange,
  galleryStatus,
  isPublishingToGallery,
  isMobileMenuOpen,
  onMobileMenuOpenChange,
  currentFileName,
  currentLocalDiagramId,
  isDirty,
  lastSavedAt,
}: EditorPanelProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isExamplesOpen, setIsExamplesOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const previousFocusedElementRef = useRef<HTMLElement | null>(null);
  const lastSavedLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : 'Not saved';

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
        setIsExamplesOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isMenuOpen]);

  useEffect(() => {
    if (!isMenuOpen && !isMobileMenuOpen) {
      return;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
        onMobileMenuOpenChange(false);
        setIsExamplesOpen(false);
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [isMenuOpen, isMobileMenuOpen, onMobileMenuOpenChange]);

  useEffect(() => {
    if (isMobileMenuOpen) {
      previousFocusedElementRef.current = document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

      const focusTimer = window.setTimeout(() => {
        const firstFocusable = mobileSheetRef.current?.querySelector<HTMLElement>('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        firstFocusable?.focus();
      }, 0);

      return () => window.clearTimeout(focusTimer);
    }

    previousFocusedElementRef.current?.focus();
    previousFocusedElementRef.current = null;
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (!isMobileMenuOpen) {
      return;
    }

    const handleTabTrap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') {
        return;
      }

      const focusableElements: HTMLElement[] = mobileSheetRef.current
        ? Array.from(
            mobileSheetRef.current.querySelectorAll<HTMLElement>(
              'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          )
        : [];

      if (focusableElements.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement as HTMLElement | null;
      const isInsideSheet = activeElement ? mobileSheetRef.current?.contains(activeElement) : false;

      if (event.shiftKey) {
        if (!isInsideSheet || activeElement === first) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (!isInsideSheet || activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleTabTrap);
    return () => window.removeEventListener('keydown', handleTabTrap);
  }, [isMobileMenuOpen]);

  const closeDesktopMenu = () => {
    setIsMenuOpen(false);
    setIsExamplesOpen(false);
  };

  const closeMobileMenu = () => {
    onMobileMenuOpenChange(false);
    setIsExamplesOpen(false);
  };

  const renderMenuItems = (onDone: () => void, mobile = false) => {
    const rowClass = mobile
      ? 'w-full justify-start min-h-11 rounded-xl px-3 text-sm hover:bg-primary/10'
      : 'w-full justify-start rounded-xl hover:bg-primary/10';
    const tileClass = mobile
      ? 'h-auto min-h-16 flex-col items-start justify-between rounded-2xl border border-border/65 bg-background/58 p-3 text-left shadow-sm hover:border-primary/35 hover:bg-primary/10'
      : 'h-auto min-h-16 flex-col items-start justify-between rounded-2xl border border-border/65 bg-background/58 p-3 text-left shadow-sm hover:border-primary/35 hover:bg-primary/10';
    const subRowClass = mobile ? 'w-full justify-start min-h-10 px-3 text-sm' : 'w-full justify-start';
    const groupClass = mobile ? 'flex flex-col gap-4' : 'flex flex-col gap-4';
    const sectionClass = 'space-y-2';
    const sectionLabelClass = 'px-1 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70';
    const iconClass = 'h-4 w-4 text-primary';

    return (
      <div className={groupClass}>
        <section className={sectionClass} aria-label="File actions">
          <p className={sectionLabelClass}>File</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onNewFile()) onDone(); }}>
              <FilePlus2 className={iconClass} />
              <span>New</span>
            </Button>
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onOpenFile()) onDone(); }}>
              <FolderOpen className={iconClass} />
              <span>Open</span>
            </Button>
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onSaveFile()) onDone(); }}>
              <Save className={iconClass} />
              <span>Save</span>
            </Button>
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onSaveAsFile()) onDone(); }}>
              <Save className={iconClass} />
              <span>Save As...</span>
            </Button>
          </div>
        </section>

        <section className={sectionClass} aria-label="Gallery actions">
          <p className={sectionLabelClass}>Gallery</p>
          <Button
            variant="ghost"
            size="sm"
            className={rowClass}
            onClick={() => {
              onOpenGalleryPage();
              onDone();
            }}
          >
            <Library className="h-4 w-4 text-primary" />
            Public Gallery
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={rowClass}
            disabled={isPublishingToGallery}
            onClick={async () => {
              await onPublishToGallery();
              onDone();
            }}
          >
            <Share2 className="h-4 w-4 text-primary" />
            {isPublishingToGallery ? 'Publishing...' : 'Publish Diagram'}
          </Button>
        </section>

        <section className={sectionClass} aria-label="Tools">
          <p className={sectionLabelClass}>Tools</p>
          <Button variant="ghost" size="sm" className={rowClass} onClick={() => setIsExamplesOpen((prev) => !prev)}>
            <Sparkles className="h-4 w-4 text-primary" />
            Examples
            <ChevronRight className={`ml-auto h-3.5 w-3.5 transition-transform ${isExamplesOpen ? 'rotate-90' : ''}`} />
          </Button>
          {isExamplesOpen ? (
            <div className={`ml-3 border-l border-border/70 pl-2 ${mobile ? 'space-y-1' : ''}`}>
              {examples.map((example) => (
                <Button
                  key={example.name}
                  variant="ghost"
                  size="sm"
                  className={subRowClass}
                  onClick={() => {
                    onExampleChange(example.name);
                    onDone();
                  }}
                >
                  {example.name}
                </Button>
              ))}
            </div>
          ) : null}
          <Button variant="ghost" size="sm" className={rowClass} onClick={() => { onToggleTheme(); onDone(); }}>
            {isDark ? <Sun className="h-4 w-4 text-primary" /> : <Moon className="h-4 w-4 text-primary" />}
            {isDark ? 'Light Theme' : 'Dark Theme'}
          </Button>
          <Button variant="ghost" size="sm" className={rowClass} onClick={() => { onOpenInfoPage('/about'); onDone(); }}>
            <Info className="h-4 w-4 text-primary" />
            About
          </Button>
        </section>
      </div>
    );
  };

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept=".mmd,.mermaid,.txt,text/plain"
        className="hidden"
        onChange={onFileChange}
      />

      <div className="relative z-30 hidden md:flex items-center justify-between gap-3 border-b border-border/60 bg-background/62 px-4 py-3 backdrop-blur-xl supports-[backdrop-filter]:bg-background/55">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-9 rounded-xl border border-primary/25 object-cover shadow-md shadow-primary/15" />
          <div className="min-w-0">
            <h1 className="bg-gradient-to-r from-foreground to-primary bg-clip-text font-semibold text-lg tracking-tight text-transparent">FlowCanvas</h1>
            <p className="truncate text-xs text-muted-foreground" aria-live="polite">
              {currentFileName}
              {isDirty ? ' - Unsaved changes' : ` - Saved ${lastSavedLabel}`}
            </p>
          </div>
        </div>
        <div className="relative" ref={menuRef}>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Open menu"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            title="Menu"
            onClick={() => setIsMenuOpen((prev) => !prev)}
          >
            <Menu className="h-4 w-4" />
          </Button>
          {isMenuOpen ? (
            <div className="absolute top-full right-0 z-50 mt-3 max-h-[calc(100dvh-6rem)] w-72 overflow-auto rounded-3xl border border-border/70 bg-popover/92 p-3 shadow-2xl shadow-foreground/12 ring-1 ring-foreground/8 backdrop-blur-xl supports-[backdrop-filter]:bg-popover/82">
              {renderMenuItems(closeDesktopMenu)}
            </div>
          ) : null}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(tab) => setActiveTab(tab as EditorTab)} className="flex-grow flex flex-col min-h-0">
        <div className="relative z-10 flex items-center justify-between border-b border-border/60 bg-background/42 px-4 py-2 backdrop-blur-xl">
          <TabsList className="h-9 gap-1 rounded-full border border-border/70 bg-muted/40 p-1 shadow-inner">
            <TabsTrigger value="code" className="h-7 rounded-full px-3 font-semibold data-active:bg-background/85 data-active:shadow-sm">Editor</TabsTrigger>
            <TabsTrigger value="config" className="h-7 rounded-full px-3 font-semibold text-muted-foreground data-active:bg-background/85 data-active:text-foreground data-active:shadow-sm">Config</TabsTrigger>
            <TabsTrigger value="local" className="h-7 rounded-full px-3 font-semibold text-muted-foreground data-active:bg-background/85 data-active:text-foreground data-active:shadow-sm">Local</TabsTrigger>
          </TabsList>
          {galleryStatus ? <p className="text-[11px] text-muted-foreground">{galleryStatus}</p> : null}
        </div>

        <TabsContent value="code" className="flex-grow m-0 p-0 h-full">
          <Textarea
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
              className="code-editor-area h-full w-full resize-none rounded-none border-none bg-background/20 p-5 font-mono text-base leading-relaxed shadow-inner focus-visible:ring-0 md:text-sm whitespace-pre"
              spellCheck={false}
              id="mermaid-editor"
              aria-label="Mermaid code editor"
              placeholder="Enter Mermaid syntax here..."
            />
          </TabsContent>

        <TabsContent value="config" className="flex-grow m-0 p-4 overflow-auto">
          <ConfigPanel mermaidConfig={mermaidConfig} setMermaidConfig={setMermaidConfig} />
        </TabsContent>

        <TabsContent value="local" className="flex-grow m-0 p-4 overflow-auto">
          <LocalGalleryPanel
            currentLocalDiagramId={currentLocalDiagramId}
            onLoadDiagram={onLoadFromLocalLibrary}
            onSaveCurrent={onSaveToLocalLibrary}
            onDuplicateCurrent={onSaveCopyToLocalLibrary}
            onLocalDiagramDeleted={onLocalDiagramDeleted}
            onStatusChange={onGalleryStatusChange}
          />
        </TabsContent>
      </Tabs>

      <button
        type="button"
        aria-label="Close menu"
        className={`md:hidden fixed inset-0 z-30 bg-foreground/40 backdrop-blur-sm transition-opacity duration-200 ${
          isMobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={closeMobileMenu}
      />
      <div
        ref={mobileSheetRef}
        className={`md:hidden fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-auto rounded-t-[2rem] border border-border/70 bg-popover/94 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-2xl shadow-foreground/20 backdrop-blur-xl supports-[backdrop-filter]:bg-popover/84 transition-transform transition-opacity duration-250 ease-out ${
          isMobileMenuOpen ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Editor actions"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        {renderMenuItems(closeMobileMenu, true)}
      </div>
    </>
  );
}
