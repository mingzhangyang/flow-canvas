import { type ReactNode } from 'react';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { MermaidViewer, type MermaidRenderConfig } from '../MermaidViewer';
import { MobileTopBar, type MobileView } from './MobileTopBar';

interface AppLayoutProps {
  mobileView: MobileView;
  onMobileViewChange: (view: MobileView) => void;
  onOpenMobileMenu: () => void;
  editorPanel: ReactNode;
  code: string;
  mermaidConfig: MermaidRenderConfig;
  onCopyShareLink: () => void;
  shareStatus: string;
}

export function AppLayout({
  mobileView,
  onMobileViewChange,
  onOpenMobileMenu,
  editorPanel,
  code,
  mermaidConfig,
  onCopyShareLink,
  shareStatus,
}: AppLayoutProps) {
  return (
    <div className="flex flex-col h-[100dvh] overflow-hidden bg-background">
      <MobileTopBar
        mobileView={mobileView}
        onMobileViewChange={onMobileViewChange}
        onOpenMenu={onOpenMobileMenu}
      />

      <div className="flex-grow flex overflow-hidden">
        <div className="hidden md:flex w-full h-full">
          <ResizablePanelGroup direction="horizontal">
            <ResizablePanel defaultSize={35} minSize={20} className="bg-card flex flex-col z-10 border-r">
              {editorPanel}
            </ResizablePanel>
            <ResizableHandle withHandle />
            <ResizablePanel defaultSize={65} className="bg-muted/10 relative min-h-0 overflow-hidden">
              <MermaidViewer
                code={code}
                config={mermaidConfig}
                onCopyShareLink={onCopyShareLink}
                shareStatus={shareStatus}
              />
            </ResizablePanel>
          </ResizablePanelGroup>
        </div>

        <div className="flex md:hidden w-full h-full">
          {mobileView === 'editor' ? (
            <div className="w-full h-full flex flex-col bg-card">
              {editorPanel}
            </div>
          ) : (
            <div className="w-full h-full bg-muted/10 relative min-h-0 overflow-hidden">
              <MermaidViewer
                code={code}
                config={mermaidConfig}
                onCopyShareLink={onCopyShareLink}
                shareStatus={shareStatus}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
