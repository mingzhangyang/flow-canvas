import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { Textarea } from '@/components/ui/textarea';
import { Button, buttonVariants } from '@/components/ui/button';
import { MermaidViewer, type MermaidRenderConfig } from './MermaidViewer';
import { EXAMPLES } from './examples';
import { Moon, Sun, LayoutPanelLeft, FilePlus2, FolderOpen, Save, Link2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const DEFAULT_MERMAID_CONFIG: MermaidRenderConfig = {
  theme: 'default',
  securityLevel: 'strict',
  fontFamily: 'inherit',
  htmlLabels: true,
};

const CODE_STORAGE_KEY = 'flowcanvas.code.v1';

function toBase64Url(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function getInitialCode() {
  if (typeof window === 'undefined') {
    return EXAMPLES[0].code;
  }

  const params = new URLSearchParams(window.location.search);
  const codeFromUrl = params.get('code');
  if (codeFromUrl) {
    try {
      return fromBase64Url(codeFromUrl);
    } catch {
      // Fall back to local storage/default when URL decoding fails.
    }
  }

  return localStorage.getItem(CODE_STORAGE_KEY) || EXAMPLES[0].code;
}

export default function App() {
  const [code, setCode] = useState(getInitialCode);
  const [activeTab, setActiveTab] = useState('code');
  const [isDark, setIsDark] = useState(false);
  const [mobileView, setMobileView] = useState<'editor' | 'preview'>('preview'); // Default to preview on mobile
  const [mermaidConfig, setMermaidConfig] = useState<MermaidRenderConfig>(DEFAULT_MERMAID_CONFIG);
  const [shareStatus, setShareStatus] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(CODE_STORAGE_KEY, code);
  }, [code]);

  const toggleTheme = () => {
    setIsDark(!isDark);
    if (!isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const handleExampleChange = (val: string) => {
    const example = EXAMPLES.find(e => e.name === val);
    if (example) setCode(example.code);
  };

  const handleNewFile = () => {
    if (code.trim() && !window.confirm('Clear the current diagram and start a new file?')) {
      return;
    }
    setCode('');
    setActiveTab('code');
  };

  const handleOpenFile = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const fileText = await file.text();
      setCode(fileText);
      setActiveTab('code');
      setMobileView('editor');
    } finally {
      event.target.value = '';
    }
  };

  const handleSaveFile = () => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `flowcanvas-${Date.now()}.mmd`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyShareLink = async () => {
    const encodedCode = toBase64Url(code);
    const url = `${window.location.origin}${window.location.pathname}?code=${encodedCode}`;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setShareStatus('Share link copied');
        return;
      }
      throw new Error('Clipboard unavailable');
    } catch {
      window.prompt('Copy this share link:', url);
      setShareStatus('Share link opened in prompt');
    }
  };

  useEffect(() => {
    if (!shareStatus) return;
    const timer = setTimeout(() => setShareStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [shareStatus]);

  const editorContent = (
    <>
      <div className="hidden md:flex items-center gap-3 px-4 py-3 border-b">
         <div className="bg-primary/10 text-primary p-2 rounded-lg">
           <LayoutPanelLeft className="w-5 h-5 font-bold" />
         </div>
         <h1 className="font-semibold text-lg tracking-tight">FlowCanvas</h1>
      </div>

       <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-grow flex flex-col min-h-0">
         <div className="flex items-center justify-between px-4 py-2 border-b bg-muted/20">
           <TabsList className="h-8 bg-transparent p-0 gap-4">
              <TabsTrigger value="code" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 h-8 font-medium">Editor</TabsTrigger>
              <TabsTrigger value="config" className="data-[state=active]:bg-transparent data-[state=active]:shadow-none data-[state=active]:border-b-2 data-[state=active]:border-primary rounded-none px-0 h-8 text-muted-foreground data-[state=active]:text-foreground font-medium">Config</TabsTrigger>
           </TabsList>
         </div>
         
         <TabsContent value="code" className="flex-grow m-0 p-0 h-full">
           <Textarea 
             value={code}
             onChange={(e) => setCode(e.target.value)}
             className="w-full h-full resize-none border-none rounded-none focus-visible:ring-0 font-mono text-base md:text-sm leading-relaxed p-4 bg-transparent code-editor-area whitespace-pre"
             spellCheck={false}
             placeholder="Enter Mermaid syntax here..."
           />
         </TabsContent>
         <TabsContent value="config" className="flex-grow m-0 p-4 overflow-auto">
            <div className="mx-auto w-full max-w-md space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Theme</label>
                <Select value={mermaidConfig.theme} onValueChange={(val) => setMermaidConfig((prev) => ({ ...prev, theme: val as MermaidRenderConfig['theme'] }))}>
                  <SelectTrigger className="w-full h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="default">Default</SelectItem>
                    <SelectItem value="neutral">Neutral</SelectItem>
                    <SelectItem value="dark">Dark</SelectItem>
                    <SelectItem value="forest">Forest</SelectItem>
                    <SelectItem value="base">Base</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Security Level</label>
                <Select value={mermaidConfig.securityLevel} onValueChange={(val) => setMermaidConfig((prev) => ({ ...prev, securityLevel: val as MermaidRenderConfig['securityLevel'] }))}>
                  <SelectTrigger className="w-full h-9 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="strict">Strict</SelectItem>
                    <SelectItem value="loose">Loose</SelectItem>
                    <SelectItem value="antiscript">Anti-script</SelectItem>
                    <SelectItem value="sandbox">Sandbox</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="font-family" className="text-xs font-medium text-muted-foreground">Font Family</label>
                <input
                  id="font-family"
                  value={mermaidConfig.fontFamily}
                  onChange={(e) => setMermaidConfig((prev) => ({ ...prev, fontFamily: e.target.value || 'inherit' }))}
                  className="h-9 w-full rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  placeholder="inherit"
                />
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={mermaidConfig.htmlLabels}
                  onChange={(e) => setMermaidConfig((prev) => ({ ...prev, htmlLabels: e.target.checked }))}
                  className="h-4 w-4 rounded border-input"
                />
                Use HTML labels in flowcharts
              </label>

              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMermaidConfig(DEFAULT_MERMAID_CONFIG)}
                >
                  Reset Config
                </Button>
              </div>
            </div>
         </TabsContent>
       </Tabs>

      <div className="p-4 border-t flex flex-col gap-4 bg-muted/10 md:pb-4 pb-8">
          <input
            ref={fileInputRef}
            type="file"
            accept=".mmd,.mermaid,.txt,text/plain"
            className="hidden"
            onChange={handleFileChange}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleNewFile}>
              <FilePlus2 className="h-3.5 w-3.5" />
              New
            </Button>
            <Button variant="outline" size="sm" onClick={handleOpenFile}>
              <FolderOpen className="h-3.5 w-3.5" />
              Open
            </Button>
            <Button variant="outline" size="sm" onClick={handleSaveFile}>
              <Save className="h-3.5 w-3.5" />
              Save
            </Button>
            <Button variant="outline" size="sm" onClick={handleCopyShareLink}>
              <Link2 className="h-3.5 w-3.5" />
              Share
            </Button>
          </div>

          {shareStatus ? (
            <div className="text-xs text-muted-foreground">{shareStatus}</div>
          ) : null}

          <Select onValueChange={handleExampleChange}>
            <SelectTrigger className="w-full h-9 text-sm">
              <SelectValue placeholder="Load Example..." />
            </SelectTrigger>
            <SelectContent>
                {EXAMPLES.map(ex => (
                  <SelectItem key={ex.name} value={ex.name}>{ex.name}</SelectItem>
                ))}
            </SelectContent>
          </Select>
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={toggleTheme}>
              {isDark ? <Sun className="w-4 h-4"/> : <Moon className="w-4 h-4" />}
            </Button>
            <a href="https://mermaid.js.org/intro/" target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Mermaid Docs
            </a>
          </div>
      </div>
    </>
  );

  return (
    <div className="flex flex-col h-[100dvh] overflow-hidden bg-background">
      {/* Mobile Top Bar */}
      <div className="md:hidden flex items-center justify-between px-4 py-2 border-b bg-card">
        <div className="flex items-center gap-2">
          <div className="bg-primary/10 text-primary p-1.5 rounded-md">
            <LayoutPanelLeft className="w-5 h-5 font-bold" />
          </div>
          <h1 className="font-semibold text-base tracking-tight">FlowCanvas</h1>
        </div>
        <div className="flex bg-muted p-1 rounded-lg">
            <button 
              onClick={() => setMobileView('editor')} 
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${mobileView === 'editor' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Code
            </button>
            <button 
              onClick={() => setMobileView('preview')} 
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${mobileView === 'preview' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
            >
              Preview
            </button>
        </div>
      </div>
      
      <div className="flex-grow flex overflow-hidden">
        {/* Desktop Split View */}
        <div className="hidden md:flex w-full h-full">
          <ResizablePanelGroup direction="horizontal">
            <ResizablePanel defaultSize={35} minSize={20} className="bg-card flex flex-col z-10 border-r">
               {editorContent}
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={65} className="bg-muted/10 relative min-h-0 overflow-hidden">
               <MermaidViewer code={code} config={mermaidConfig} />
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>

        {/* Mobile Tabbed View */}
        <div className="flex md:hidden w-full h-full">
            {mobileView === 'editor' ? (
               <div className="w-full h-full flex flex-col bg-card">
                 {editorContent}
               </div>
            ) : (
               <div className="w-full h-full bg-muted/10 relative min-h-0 overflow-hidden">
                 <MermaidViewer code={code} config={mermaidConfig} />
               </div>
            )}
        </div>
      </div>
    </div>
  );
}
