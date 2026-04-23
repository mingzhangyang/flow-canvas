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
    <div className="md:hidden flex items-center justify-between px-4 py-2 border-b bg-card">
      <div className="flex items-center gap-2">
        <div className="bg-primary/10 text-primary p-1.5 rounded-md">
          <LayoutPanelLeft className="w-5 h-5 font-bold" />
        </div>
        <h1 className="font-semibold text-base tracking-tight">FlowCanvas</h1>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex bg-muted p-1 rounded-lg" role="group" aria-label="Mobile view selector">
          <button
            type="button"
            onClick={() => onMobileViewChange('editor')}
            aria-pressed={mobileView === 'editor'}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${mobileView === 'editor' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            Code
          </button>
          <button
            type="button"
            onClick={() => onMobileViewChange('preview')}
            aria-pressed={mobileView === 'preview'}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${mobileView === 'preview' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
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
