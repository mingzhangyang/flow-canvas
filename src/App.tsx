import React, { useState } from 'react';
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from '@/components/ui/resizable';
import { Textarea } from '@/components/ui/textarea';
import { Button, buttonVariants } from '@/components/ui/button';
import { MermaidViewer } from './MermaidViewer';
import { EXAMPLES } from './examples';
import { Code2, Play, Download, Settings, Github, Moon, Sun, LayoutPanelLeft } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

export default function App() {
  const [code, setCode] = useState(EXAMPLES[0].code);
  const [activeTab, setActiveTab] = useState('code');
  const [isDark, setIsDark] = useState(false);
  const [mobileView, setMobileView] = useState<'editor' | 'preview'>('preview'); // Default to preview on mobile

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
         <TabsContent value="config" className="flex-grow m-0 p-4">
            <div className="text-sm text-muted-foreground">Configuration options coming soon.</div>
         </TabsContent>
       </Tabs>

      <div className="p-4 border-t flex flex-col gap-4 bg-muted/10 md:pb-4 pb-8">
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
            <ResizablePanel defaultSize={65} className="bg-muted/10 relative">
               <MermaidViewer code={code} />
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
               <div className="w-full h-full bg-muted/10 relative">
                 <MermaidViewer code={code} />
               </div>
            )}
        </div>
      </div>
    </div>
  );
}
