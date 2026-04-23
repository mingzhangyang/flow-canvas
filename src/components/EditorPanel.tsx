import { type ChangeEvent, type Dispatch, type RefObject, type SetStateAction, useEffect, useRef, useState } from 'react';
import { BookOpenText, FilePlus2, FolderOpen, LayoutPanelLeft, Link2, Menu, Moon, Save, Sparkles, Sun } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { type MermaidRenderConfig } from '../MermaidViewer';
import { ConfigPanel } from './ConfigPanel';

export type EditorTab = 'code' | 'config';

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
  onNewFile: () => void;
  onOpenFile: () => void;
  onSaveFile: () => void;
  onCopyShareLink: () => void;
  shareStatus: string;
  examples: readonly EditorExample[];
  onExampleChange: (name: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onCodeChange: (value: string) => void;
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
  onCopyShareLink,
  shareStatus,
  examples,
  onExampleChange,
  isDark,
  onToggleTheme,
  onCodeChange,
}: EditorPanelProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isMenuOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMenuOpen(false);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEscape);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isMenuOpen]);

  return (
    <>
      <div className="hidden md:flex items-center gap-3 px-4 py-3 border-b">
        <div className="bg-primary/10 text-primary p-2 rounded-lg">
          <LayoutPanelLeft className="w-5 h-5 font-bold" />
        </div>
        <h1 className="font-semibold text-lg tracking-tight">FlowCanvas</h1>
      </div>

      <Tabs value={activeTab} onValueChange={(tab) => setActiveTab(tab as EditorTab)} className="flex-grow flex flex-col min-h-0">
        <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/20">
          <TabsList className="h-8 bg-transparent p-0 gap-4">
            <TabsTrigger value="code" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 h-8 font-medium">Editor</TabsTrigger>
            <TabsTrigger value="config" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 h-8 text-muted-foreground data-[state=active]:text-foreground font-medium">Config</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="code" className="flex-grow m-0 p-0 h-full">
          <Textarea
            value={code}
            onChange={(e) => onCodeChange(e.target.value)}
            className="w-full h-full resize-none border-none rounded-none focus-visible:ring-0 font-mono text-base md:text-sm leading-relaxed p-4 bg-transparent code-editor-area whitespace-pre"
            spellCheck={false}
            placeholder="Enter Mermaid syntax here..."
          />
        </TabsContent>

        <TabsContent value="config" className="flex-grow m-0 p-4 overflow-auto">
          <ConfigPanel mermaidConfig={mermaidConfig} setMermaidConfig={setMermaidConfig} />
        </TabsContent>
      </Tabs>

      <div className="p-4 border-t flex flex-col gap-3 bg-muted/10 md:pb-4 pb-8">
        <input
          ref={fileInputRef}
          type="file"
          accept=".mmd,.mermaid,.txt,text/plain"
          className="hidden"
          onChange={onFileChange}
        />

        {shareStatus ? (
          <div className="text-xs text-muted-foreground">{shareStatus}</div>
        ) : null}

        <div className="flex justify-end relative" ref={menuRef}>
          <Button variant="outline" size="sm" onClick={() => setIsMenuOpen((prev) => !prev)}>
            <Menu className="h-3.5 w-3.5" />
            Menu
          </Button>

          {isMenuOpen ? (
            <div className="absolute bottom-full right-0 mb-2 w-64 rounded-lg border bg-popover p-2 shadow-lg z-20">
              <div className="flex flex-col gap-1">
                <Button variant="ghost" size="sm" className="justify-start" onClick={() => { onNewFile(); setIsMenuOpen(false); }}>
                  <FilePlus2 className="h-3.5 w-3.5" />
                  New
                </Button>
                <Button variant="ghost" size="sm" className="justify-start" onClick={() => { onOpenFile(); setIsMenuOpen(false); }}>
                  <FolderOpen className="h-3.5 w-3.5" />
                  Open
                </Button>
                <Button variant="ghost" size="sm" className="justify-start" onClick={() => { onSaveFile(); setIsMenuOpen(false); }}>
                  <Save className="h-3.5 w-3.5" />
                  Save
                </Button>
                <Button variant="ghost" size="sm" className="justify-start" onClick={() => { onCopyShareLink(); setIsMenuOpen(false); }}>
                  <Link2 className="h-3.5 w-3.5" />
                  Share
                </Button>
                <Button variant="ghost" size="sm" className="justify-start" onClick={() => { onToggleTheme(); setIsMenuOpen(false); }}>
                  {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {isDark ? 'Light Theme' : 'Dark Theme'}
                </Button>
                <a
                  href="https://mermaid.js.org/intro/"
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: 'ghost', size: 'sm', className: 'justify-start' })}
                  onClick={() => setIsMenuOpen(false)}
                >
                  <BookOpenText className="h-3.5 w-3.5" />
                  Mermaid Docs
                </a>
              </div>

              <div className="my-2 h-px bg-border" />

              <div className="text-xs text-muted-foreground px-2 pb-1">Examples</div>
              <div className="max-h-44 overflow-auto pr-1">
                {examples.map((example) => (
                  <Button
                    key={example.name}
                    variant="ghost"
                    size="sm"
                    className="w-full justify-start"
                    onClick={() => {
                      onExampleChange(example.name);
                      setIsMenuOpen(false);
                    }}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {example.name}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
