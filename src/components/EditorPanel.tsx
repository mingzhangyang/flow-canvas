import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react';
import {
  ChevronRight, CodeXml, FilePlus2, FolderOpen, Globe, Info, Library, Menu, Moon, Redo2, Save, Share2, SlidersHorizontal,
  SquarePlus, Sparkles, Sun, Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { type MermaidRenderConfig } from '../config/mermaid-config';
import { CodeEditor } from './CodeEditor';
import { ConfigPanel } from './ConfigPanel';
import { LocalGalleryPanel } from './LocalGalleryPanel';
import { type LocalDiagram } from '../utils/local-gallery';
import type { EditorSync } from '../hooks/workspace';
import type { EditorCommand, EditorCommands } from '../editor/commands';
import { loadSnippets } from '../editor/snippet-loader';
import { loadTemplates } from '../templates/loader';
import type { DiagramTemplate } from '../templates/library';

type SnippetModule = Awaited<ReturnType<typeof loadSnippets>>;
type TemplateModule = Awaited<ReturnType<typeof loadTemplates>>;

export type EditorTab = 'code' | 'config' | 'local';

interface EditorPanelProps {
  code: string;
  docKey: symbol;
  editorSync: EditorSync;
  editorCommands: EditorCommands;
  /** FC3.3: shows the code, then runs the command in the editor. */
  onEditorCommand: (command: EditorCommand) => void;
  /** FC4.2: opens a template as a new document (behind the discard prompt). */
  onOpenTemplate: (template: DiagramTemplate) => void;
  /** FC3.3: wrap long lines (small screens). */
  wrapEditor: boolean;
  activeTab: EditorTab;
  setActiveTab: Dispatch<SetStateAction<EditorTab>>;
  mermaidConfig: MermaidRenderConfig;
  setMermaidConfig: Dispatch<SetStateAction<MermaidRenderConfig>>;
  onNewFile: () => boolean;
  onOpenFile: () => boolean;
  onSaveFile: () => boolean;
  onSaveAsFile: () => boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onCodeChange: (value: string) => void;
  onPublishToGallery: () => Promise<void>;
  onOpenGalleryPage: () => void;
  onOpenInfoPage: (path: '/about' | '/privacy' | '/terms') => void;
  onLoadFromLocalLibrary: (diagram: LocalDiagram) => boolean;
  onReuseLocalDiagram: (diagram: LocalDiagram) => boolean;
  onSaveToLocalLibrary: () => Promise<LocalDiagram | null>;
  onSaveCopyToLocalLibrary: () => Promise<LocalDiagram | null>;
  onLocalDiagramDeleted: (id: string) => void;
  onGalleryStatusChange: (message: string) => void;
  galleryStatus: string;
  isPublishingToGallery: boolean;
  isMobileMenuOpen: boolean;
  onMobileMenuOpenChange: (open: boolean) => void;
  /** Told while the desktop menu is open; false again when it closes or unmounts. */
  onDesktopMenuOpenChange: (open: boolean) => void;
  currentFileName: string;
  currentLocalDiagramId: string | null;
  isDirty: boolean;
  lastSavedAt: number | null;
}

const PANEL_TABS = [
  { value: 'code', label: 'Editor', Icon: CodeXml },
  { value: 'config', label: 'Config', Icon: SlidersHorizontal },
  // 'local' is the stored side-tab value (domain/view-state.ts); only the label is Library.
  { value: 'local', label: 'Library', Icon: Library },
] as const satisfies readonly { value: EditorTab; label: string; Icon: unknown }[];

// Full bar height (44 px on phones, 40 px on desktop); the active tab is the
// foreground colour plus a 2 px line that sits on the bar's bottom border.
// The container steps follow the measured width of the three labels: 201 px at
// px-2.5, 279 px with icons at px-3. Measure again when a label changes.
const panelTabClass = [
  'h-full flex-none gap-1.5 rounded-none px-1.5 font-semibold text-muted-foreground @min-[13rem]/tabbar:px-2.5 @min-[17.75rem]/tabbar:px-3',
  'hover:text-foreground data-active:text-foreground',
  'focus-visible:rounded-fc-sm focus-visible:ring-inset',
  'after:rounded-full after:duration-[var(--fc-motion-base)]',
  'group-data-horizontal/tabs:after:inset-x-2 group-data-horizontal/tabs:after:bottom-[-1px]',
].join(' ');

/** Templates in library order, grouped by diagram type. */
function templateGroups(templates: readonly DiagramTemplate[]) {
  const groups = new Map<DiagramTemplate['kind'], DiagramTemplate[]>();
  for (const template of templates) groups.set(template.kind, [...(groups.get(template.kind) ?? []), template]);
  return [...groups];
}

export function EditorPanel({
  code,
  docKey,
  editorSync,
  editorCommands,
  onEditorCommand,
  onOpenTemplate,
  wrapEditor,
  activeTab,
  setActiveTab,
  mermaidConfig,
  setMermaidConfig,
  onNewFile,
  onOpenFile,
  onSaveFile,
  onSaveAsFile,
  isDark,
  onToggleTheme,
  onCodeChange,
  onPublishToGallery,
  onOpenGalleryPage,
  onOpenInfoPage,
  onLoadFromLocalLibrary,
  onReuseLocalDiagram,
  onSaveToLocalLibrary,
  onSaveCopyToLocalLibrary,
  onLocalDiagramDeleted,
  onGalleryStatusChange,
  galleryStatus,
  isPublishingToGallery,
  isMobileMenuOpen,
  onMobileMenuOpenChange,
  onDesktopMenuOpenChange,
  currentFileName,
  currentLocalDiagramId,
  isDirty,
  lastSavedAt,
}: EditorPanelProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isTemplatesOpen, setIsTemplatesOpen] = useState(false);
  const [isInsertOpen, setIsInsertOpen] = useState(false);
  // FC3.3: the snippet chunk loads when a menu opens, before Insert is expanded.
  const [snippets, setSnippets] = useState<SnippetModule | 'failed' | null>(null);
  // FC4.2: the template library is a chunk of its own, loaded the same way.
  const [templates, setTemplates] = useState<TemplateModule | 'failed' | null>(null);
  const anyMenuOpen = isMenuOpen || isMobileMenuOpen;
  // A failed load is retried the next time a menu opens.
  useEffect(() => {
    if (!anyMenuOpen) return;
    let active = true;
    loadSnippets().then((module) => { if (active) setSnippets(module); }, () => { if (active) setSnippets('failed'); });
    loadTemplates().then((module) => { if (active) setTemplates(module); }, () => { if (active) setTemplates('failed'); });
    return () => { active = false; };
  }, [anyMenuOpen]);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const mobileSheetRef = useRef<HTMLDivElement | null>(null);
  const previousFocusedElementRef = useRef<HTMLElement | null>(null);
  const lastSavedLabel = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : null;

  useEffect(() => {
    if (!isMenuOpen) return;
    onDesktopMenuOpenChange(true);
    return () => onDesktopMenuOpenChange(false);
  }, [isMenuOpen, onDesktopMenuOpenChange]);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
        setIsTemplatesOpen(false);
        setIsInsertOpen(false);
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
        setIsTemplatesOpen(false);
        setIsInsertOpen(false);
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
    setIsTemplatesOpen(false);
    setIsInsertOpen(false);
  };

  const closeMobileMenu = () => {
    onMobileMenuOpenChange(false);
    setIsTemplatesOpen(false);
    setIsInsertOpen(false);
  };

  // The command decides where focus goes (an insert focuses the editor), so
  // closing the mobile sheet must not move it back to the menu button.
  const runCommand = (command: EditorCommand, onDone: () => void) => {
    previousFocusedElementRef.current = null;
    onDone();
    onEditorCommand(command);
  };

  const loaded = snippets && snippets !== 'failed' ? snippets : null;
  const loadedTemplates = templates && templates !== 'failed' ? templates : null;
  const kind = loaded?.detectDiagramKind(code) ?? null;

  const renderMenuItems = (onDone: () => void, mobile = false) => {
    const rowClass = mobile
      ? 'w-full justify-start min-h-11 rounded-fc-md px-3 text-sm hover:bg-primary/10'
      : 'w-full justify-start rounded-fc-md hover:bg-primary/10';
    const tileClass = 'h-auto min-h-16 flex-col items-start justify-between rounded-fc-md border border-border/65 bg-background/58 p-3 text-left shadow-sm hover:border-primary/35 hover:bg-primary/10';
    const subRowClass = mobile ? 'w-full justify-start min-h-10 px-3 text-sm' : 'w-full justify-start';
    const sectionClass = 'space-y-2';
    const sectionLabelClass = 'px-1 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground/70';
    const iconClass = 'h-4 w-4 text-primary';
    const subLabelClass = 'px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80';

    return (
      <div className="flex flex-col gap-4">
        {mobile ? (
          <section className={sectionClass} aria-label="Edit actions">
            <p className={sectionLabelClass}>Edit</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="ghost" size="sm" className={tileClass} onClick={() => runCommand({ kind: 'undo' }, onDone)}>
                <Undo2 className={iconClass} />
                Undo
              </Button>
              <Button variant="ghost" size="sm" className={tileClass} onClick={() => runCommand({ kind: 'redo' }, onDone)}>
                <Redo2 className={iconClass} />
                Redo
              </Button>
            </div>
          </section>
        ) : null}
        <section className={sectionClass} aria-label="File actions">
          <p className={sectionLabelClass}>File</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onNewFile()) onDone(); }}>
              <FilePlus2 className={iconClass} />
              New
            </Button>
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onOpenFile()) onDone(); }}>
              <FolderOpen className={iconClass} />
              Open
            </Button>
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onSaveFile()) onDone(); }}>
              <Save className={iconClass} />
              Save
            </Button>
            <Button variant="ghost" size="sm" className={tileClass} onClick={() => { if (onSaveAsFile()) onDone(); }}>
              <Save className={iconClass} />
              Save As...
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
            <Globe className="h-4 w-4 text-primary" />
            Public Gallery
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className={rowClass}
            disabled={isPublishingToGallery}
            onClick={() => {
              // Close only the initiating menu, never a menu opened while publishing.
              onDone();
              void onPublishToGallery();
            }}
          >
            <Share2 className="h-4 w-4 text-primary" />
            {isPublishingToGallery ? 'Publishing...' : 'Publish Diagram'}
          </Button>
        </section>

        <section className={sectionClass} aria-label="Tools">
          <p className={sectionLabelClass}>Tools</p>
          <Button
            variant="ghost"
            size="sm"
            className={rowClass}
            aria-expanded={isInsertOpen}
            onClick={() => setIsInsertOpen((prev) => !prev)}
          >
            <SquarePlus className="h-4 w-4 text-primary" />
            Insert
            <ChevronRight className={`ml-auto h-3.5 w-3.5 transition-transform ${isInsertOpen ? 'rotate-90' : ''}`} />
          </Button>
          {isInsertOpen ? (
            <div className={`ml-3 space-y-1 border-l border-border/70 pl-2`}>
              {loaded ? (
                <>
                  <section aria-label={kind ? `${loaded.DIAGRAM_LABELS[kind]} syntax` : 'Syntax'}>
                    <p className={subLabelClass}>{kind ? `Syntax · ${loaded.DIAGRAM_LABELS[kind]}` : 'Syntax'}</p>
                    {loaded.snippetsFor(kind).map((snippet) => (
                      <Button
                        key={snippet.label}
                        variant="ghost"
                        size="sm"
                        className={subRowClass}
                        onClick={() => runCommand(loaded.snippetCommand(snippet), onDone)}
                      >
                        {snippet.label}
                      </Button>
                    ))}
                  </section>
                </>
              ) : (
                <p role="status" className="px-3 py-1 text-xs text-muted-foreground">
                  {snippets === 'failed' ? 'Insert could not be loaded. Check your connection and reopen the menu.' : 'Loading…'}
                </p>
              )}
            </div>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            className={rowClass}
            aria-expanded={isTemplatesOpen}
            onClick={() => setIsTemplatesOpen((prev) => !prev)}
          >
            <Sparkles className="h-4 w-4 text-primary" />
            Templates
            <ChevronRight className={`ml-auto h-3.5 w-3.5 transition-transform ${isTemplatesOpen ? 'rotate-90' : ''}`} />
          </Button>
          {isTemplatesOpen ? (
            <div className="ml-3 space-y-1 border-l border-border/70 pl-2">
              {loadedTemplates && loaded ? (
                <>
                  <p className="px-3 pb-1 text-[11px] text-muted-foreground">Each opens as a new document.</p>
                  {templateGroups(loadedTemplates.TEMPLATES).map(([group, items]) => (
                    <section key={group} aria-label={`${loaded.DIAGRAM_LABELS[group]} templates`}>
                      <p className={subLabelClass}>{loaded.DIAGRAM_LABELS[group]}</p>
                      {items.map((template) => (
                        <Button
                          key={template.id}
                          variant="ghost"
                          size="sm"
                          className={subRowClass}
                          onClick={() => {
                            previousFocusedElementRef.current = null;
                            onDone();
                            onOpenTemplate(template);
                          }}
                        >
                          {template.label}
                        </Button>
                      ))}
                    </section>
                  ))}
                </>
              ) : (
                <p role="status" className="px-3 py-1 text-xs text-muted-foreground">
                  {templates === 'failed' || snippets === 'failed' ? 'Templates could not be loaded. Check your connection and reopen the menu.' : 'Loading…'}
                </p>
              )}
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
      {/* No tint or blur of its own: the panel surface is the only layer. In a
          narrow panel the text truncates and the logo goes, never the menu
          button, and the menu opens to the right, over the preview. */}
      <div className="@container/header relative z-30 hidden md:flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-9 shrink-0 @max-[11.75rem]/header:hidden rounded-fc-md border border-primary/25 object-cover shadow-md shadow-primary/15" />
          <div className="min-w-0">
            <h1 className="truncate bg-gradient-to-r from-foreground to-primary bg-clip-text font-semibold text-lg tracking-tight text-transparent">FlowCanvas</h1>
            <p className="truncate text-xs text-muted-foreground" aria-live="polite">
              {currentFileName}
              {isDirty ? ' · Unsaved changes' : lastSavedLabel ? ` · Saved ${lastSavedLabel}` : ' · Draft kept in this browser'}
            </p>
          </div>
        </div>
        <div className="relative shrink-0" ref={menuRef}>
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
            <div data-testid="desktop-menu" data-menu-open="" className="absolute top-full right-0 @max-[18rem]/header:right-auto @max-[18rem]/header:left-0 z-50 mt-3 max-h-[calc(100dvh-6rem)] w-72 overflow-auto rounded-fc-lg border border-border/70 fc-menu-surface p-3 text-popover-foreground shadow-2xl shadow-foreground/12 ring-1 ring-foreground/8">
              {renderMenuItems(closeDesktopMenu)}
            </div>
          ) : null}
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(tab) => setActiveTab(tab as EditorTab)} className="flex-grow flex flex-col min-h-0 overflow-auto rounded-b-[inherit]">
        {/* Underline tabs straight on the panel surface: no tinted bar, no pill
            track, so the only pill-shaped switch is the Code / Preview one in
            the mobile top bar. The bar is a container so the icons drop out
            when the editor panel is narrow. */}
        <div className="@container/tabbar relative z-10 flex items-stretch border-b border-border/60 px-2">
          <TabsList variant="line" className="shrink-0 gap-0.5 p-0 group-data-horizontal/tabs:h-11 md:group-data-horizontal/tabs:h-10">
            {PANEL_TABS.map(({ value, label, Icon }) => (
              <TabsTrigger key={value} value={value} className={panelTabClass}>
                <Icon aria-hidden="true" className="hidden size-4 @min-[17.75rem]/tabbar:block" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {/* One line, so a long status cannot grow the tab bar and move the
              tabs under the pointer; the full text stays in the tooltip. */}
          {galleryStatus ? <p className="ml-auto min-w-0 self-center truncate pl-3 pr-2 text-[11px] text-muted-foreground" title={galleryStatus}>{galleryStatus}</p> : null}
        </div>

        <TabsContent value="code" className="flex-grow m-0 p-0 h-full min-h-0">
          <CodeEditor
            value={code}
            docKey={docKey}
            onCodeChange={onCodeChange}
            sync={editorSync}
            commands={editorCommands}
            wrap={wrapEditor}
          />
        </TabsContent>

        <TabsContent value="config" className="flex-grow m-0 p-4 overflow-auto">
          <ConfigPanel mermaidConfig={mermaidConfig} setMermaidConfig={setMermaidConfig} />
        </TabsContent>

        <TabsContent value="local" className="flex-grow m-0 p-4 overflow-auto">
          <LocalGalleryPanel
            currentLocalDiagramId={currentLocalDiagramId}
            onLoadDiagram={onLoadFromLocalLibrary}
            onReuseDiagram={onReuseLocalDiagram}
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
        className={`md:hidden fixed inset-0 z-30 bg-foreground/40 backdrop-blur-sm transition-opacity duration-[var(--fc-motion-slow)] ${
          isMobileMenuOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
        onClick={closeMobileMenu}
      />
      <div
        ref={mobileSheetRef}
        className={`md:hidden fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-auto rounded-t-fc-xl border border-border/70 fc-menu-surface text-popover-foreground pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-3 pb-[calc(env(safe-area-inset-bottom)+1rem)] shadow-2xl shadow-foreground/20 transition-[translate,opacity] duration-[var(--fc-motion-slow)] ease-[var(--fc-ease)] ${
          isMobileMenuOpen ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
        role="dialog"
        aria-modal="true"
        data-menu-open={isMobileMenuOpen ? '' : undefined}
        aria-label="Editor actions"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-muted-foreground/30" />
        {renderMenuItems(closeMobileMenu, true)}
      </div>
    </>
  );
}
