import type { DiagramDocument } from '../domain/document';
import { useMermaidRender } from '../hooks/useMermaidRender';
import { type ReactNode, useSyncExternalStore } from 'react';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import { MermaidViewer } from '../MermaidViewer';
import { MobileTopBar, type MobileView } from './MobileTopBar';

const DESKTOP_QUERY = '(min-width: 48rem)';

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function isDesktopViewport() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

interface AppLayoutProps {
  mobileView: MobileView;
  onMobileViewChange: (view: MobileView) => void;
  onOpenMobileMenu: () => void;
  editorPanel: ReactNode;
  draftNotice?: ReactNode;
  draft: DiagramDocument;
  onCopyShareLink: () => void;
  shareStatus: string;
}

export function AppLayout({
  mobileView,
  onMobileViewChange,
  onOpenMobileMenu,
  editorPanel,
  draftNotice,
  draft,
  onCopyShareLink,
  shareStatus,
}: AppLayoutProps) {
  const isDesktop = useSyncExternalStore(subscribeDesktop, isDesktopViewport, () => true);
  const { code, mermaidConfig } = draft;
  const preview = useMermaidRender(draft);

  return (
    <div className="fc-app-glow relative flex h-[100dvh] flex-col overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-dot-pattern opacity-35" />
      <MobileTopBar
        mobileView={mobileView}
        onMobileViewChange={onMobileViewChange}
        onOpenMenu={onOpenMobileMenu}
      />

      {draftNotice}
      <div className="relative z-10 flex min-h-0 flex-grow overflow-hidden p-2 md:p-3">
        {isDesktop ? (
          <div className="flex w-full h-full">
            <ResizablePanelGroup direction="horizontal">
              <ResizablePanel defaultSize={35} minSize={20} className="fc-surface flex flex-col z-10 overflow-hidden">
                {editorPanel}
              </ResizablePanel>
              <ResizableHandle className="mx-2 rounded-full bg-transparent transition-colors hover:bg-primary/15" withHandle />
              <ResizablePanel defaultSize={65} className="fc-surface relative min-h-0 overflow-hidden">
                <MermaidViewer
                  code={code}
                  config={mermaidConfig}
                  preview={preview}
                  onCopyShareLink={onCopyShareLink}
                  shareStatus={shareStatus}
                />
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        ) : (
          <div className="flex w-full h-full">
            {mobileView === 'editor' ? (
              <div className="fc-surface w-full h-full flex flex-col overflow-hidden">
                {editorPanel}
              </div>
            ) : (
              <div className="fc-surface w-full h-full relative min-h-0 overflow-hidden">
                <MermaidViewer
                  code={code}
                  config={mermaidConfig}
                  preview={preview}
                  onCopyShareLink={onCopyShareLink}
                  shareStatus={shareStatus}
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
