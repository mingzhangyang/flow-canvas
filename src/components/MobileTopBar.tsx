import { LayoutPanelLeft, Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type MobileView = 'editor' | 'preview';

interface MobileTopBarProps {
  mobileView: MobileView;
  onMobileViewChange: (view: MobileView) => void;
  onOpenMenu: () => void;
}

export function MobileTopBar({ mobileView, onMobileViewChange, onOpenMenu }: MobileTopBarProps) {
  return (
    <div className="md:hidden flex items-center justify-between gap-2 border-b bg-background/90 px-4 py-2 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="flex items-center gap-2">
        <div className="rounded-md border border-primary/20 bg-primary/10 p-1.5 text-primary">
          <LayoutPanelLeft className="w-5 h-5 font-bold" />
        </div>
        <h1 className="font-semibold text-base tracking-tight">FlowCanvas</h1>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg border bg-muted/30 p-1" role="group" aria-label="Mobile view selector">
          <button
            type="button"
            onClick={() => onMobileViewChange('editor')}
            aria-pressed={mobileView === 'editor'}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${mobileView === 'editor' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'}`}
          >
            Code
          </button>
          <button
            type="button"
            onClick={() => onMobileViewChange('preview')}
            aria-pressed={mobileView === 'preview'}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${mobileView === 'preview' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'}`}
          >
            Preview
          </button>
        </div>
        <Button variant="outline" size="icon-sm" aria-label="Open menu" title="Menu" onClick={onOpenMenu}>
          <Menu className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
