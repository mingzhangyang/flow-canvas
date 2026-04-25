import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type MobileView = 'editor' | 'preview';

interface MobileTopBarProps {
  mobileView: MobileView;
  onMobileViewChange: (view: MobileView) => void;
  onOpenMenu: () => void;
}

export function MobileTopBar({ mobileView, onMobileViewChange, onOpenMenu }: MobileTopBarProps) {
  return (
    <div className="relative z-20 md:hidden flex items-center justify-between gap-2 border-b border-border/60 bg-background/68 px-4 py-2 backdrop-blur-xl supports-[backdrop-filter]:bg-background/55">
      <div className="flex items-center gap-2">
        <img src="/logo.png" alt="" aria-hidden="true" className="h-8 w-8 rounded-xl border border-primary/25 object-cover shadow-md shadow-primary/15" />
        <h1 className="bg-gradient-to-r from-foreground to-primary bg-clip-text font-semibold text-base tracking-tight text-transparent">FlowCanvas</h1>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex rounded-full border border-border/70 bg-muted/45 p-1 shadow-inner" role="group" aria-label="Mobile view selector">
          <button
            type="button"
            onClick={() => onMobileViewChange('editor')}
            aria-pressed={mobileView === 'editor'}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${mobileView === 'editor' ? 'bg-background/90 shadow-sm text-foreground' : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground'}`}
          >
            Code
          </button>
          <button
            type="button"
            onClick={() => onMobileViewChange('preview')}
            aria-pressed={mobileView === 'preview'}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${mobileView === 'preview' ? 'bg-background/90 shadow-sm text-foreground' : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground'}`}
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
