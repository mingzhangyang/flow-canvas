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
    <div className="fc-app-glow relative flex h-[100dvh] flex-col overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-dot-pattern opacity-35" />
      <MobileTopBar
        mobileView={mobileView}
        onMobileViewChange={onMobileViewChange}
        onOpenMenu={onOpenMobileMenu}
      />

      <div className="relative z-10 flex flex-grow overflow-hidden p-2 md:p-3">
        <div className="hidden md:flex w-full h-full">
          <ResizablePanelGroup direction="horizontal">
            <ResizablePanel defaultSize={35} minSize={20} className="fc-surface flex flex-col z-10 overflow-hidden">
              {editorPanel}
            </ResizablePanel>
            <ResizableHandle className="mx-2 rounded-full bg-transparent transition-colors hover:bg-primary/15" withHandle />
            <ResizablePanel defaultSize={65} className="fc-surface relative min-h-0 overflow-hidden">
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
            <div className="fc-surface w-full h-full flex flex-col overflow-hidden">
              {editorPanel}
            </div>
          ) : (
            <div className="fc-surface w-full h-full relative min-h-0 overflow-hidden">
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
