import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type MobileView = 'editor' | 'preview';

interface MobileTopBarProps {
  mobileView: MobileView;
  onMobileViewChange: (view: MobileView) => void;
  onOpenMenu: () => void;
  /** FC3.3: marks the Preview button while the Code view hides an error. */
  previewFailed: boolean;
}

const segmentClass = 'relative min-h-9 rounded-fc-full px-4 text-xs font-semibold transition-colors duration-[var(--fc-motion-fast)]';

export function MobileTopBar({ mobileView, onMobileViewChange, onOpenMenu, previewFailed }: MobileTopBarProps) {
  const showError = previewFailed && mobileView === 'editor';
  return (
    <div className="relative z-20 md:hidden flex items-center justify-between gap-2 border-b border-border/60 bg-background/68 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] backdrop-blur-xl supports-[backdrop-filter]:bg-background/55">
      <div className="flex items-center gap-2">
        <img src="/logo.png" alt="" aria-hidden="true" className="h-8 w-8 rounded-fc-md border border-primary/25 object-cover shadow-md shadow-primary/15" />
        <h1 className="bg-gradient-to-r from-foreground to-primary bg-clip-text font-semibold text-base tracking-tight text-transparent">FlowCanvas</h1>
      </div>
      <div className="flex items-center gap-2">
        <div className="flex rounded-full border border-border/70 bg-muted/45 p-1 shadow-inner" role="group" aria-label="Mobile view selector">
          <button
            type="button"
            onClick={() => onMobileViewChange('editor')}
            aria-pressed={mobileView === 'editor'}
            aria-keyshortcuts="Alt+P"
            className={`${segmentClass} ${mobileView === 'editor' ? 'bg-background/90 shadow-sm text-foreground' : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground'}`}
          >
            Code
          </button>
          <button
            type="button"
            onClick={() => onMobileViewChange('preview')}
            aria-pressed={mobileView === 'preview'}
            aria-keyshortcuts="Alt+P"
            aria-label={showError ? 'Preview, has an error' : undefined}
            className={`${segmentClass} ${mobileView === 'preview' ? 'bg-background/90 shadow-sm text-foreground' : 'text-muted-foreground hover:bg-primary/10 hover:text-foreground'}`}
          >
            Preview
            {showError ? (
              <span
                data-testid="preview-error-marker"
                aria-hidden="true"
                className="absolute top-1 right-1.5 h-2 w-2 rounded-full bg-destructive"
              />
            ) : null}
          </button>
        </div>
        <Button variant="outline" size="icon-lg" className="rounded-fc-full" aria-label="Open menu" title="Menu" onClick={onOpenMenu}>
          <Menu className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
