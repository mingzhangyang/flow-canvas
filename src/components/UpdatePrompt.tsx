import { useEffect, useState, useSyncExternalStore } from 'react';
import { RefreshCw, WifiOff, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { pwaStatus } from '../pwa/update-store';

// FC4.4: tells the user when a new version is ready (they choose when to
// reload, so typing is never interrupted) and, once, when the app can open
// offline. Rendered on every route.
export function UpdatePrompt() {
  const { needRefresh, updatedElsewhere, offlineReady, draftAtRisk } = useSyncExternalStore(pwaStatus.subscribe, pwaStatus.get, pwaStatus.get);
  // Later hides the prompt until something new happens (an update elsewhere).
  const [dismissed, setDismissed] = useState<'ready' | 'elsewhere' | null>(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!offlineReady) return;
    const timer = setTimeout(() => pwaStatus.set({ offlineReady: false }), 5000);
    return () => clearTimeout(timer);
  }, [offlineReady]);

  const kind = updatedElsewhere ? 'elsewhere' : needRefresh ? 'ready' : null;
  const showUpdate = kind !== null && dismissed !== kind;
  if (!showUpdate && !offlineReady) return null;

  return (
    // On phones the preview's controls are a column in the bottom-right
    // corner; the prompt keeps clear of it (5.5rem: the pane's inset, the
    // touch-sized column and a gap).
    <div className="pointer-events-none fixed left-[max(0.75rem,env(safe-area-inset-left))] right-[calc(env(safe-area-inset-right)+5.5rem)] bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] flex justify-start sm:right-auto sm:left-5 sm:bottom-5">
      {showUpdate ? (
        <section
          data-testid="update-prompt"
          aria-label="Update available"
          className="fc-reveal pointer-events-auto flex max-w-sm items-center gap-3 rounded-fc-lg border border-border/70 bg-popover/95 py-2 pl-3.5 pr-2 text-popover-foreground shadow-xl shadow-foreground/10 backdrop-blur-xl"
        >
          <RefreshCw aria-hidden="true" className="size-4 shrink-0 text-primary" />
          <p role="status" className="min-w-0 flex-1 text-xs leading-snug">
            <span className="font-semibold">
              {kind === 'elsewhere' ? 'FlowCanvas was updated in another window.' : 'A new version is ready.'}
            </span>{' '}
            <span className="text-muted-foreground">
              {draftAtRisk
                ? 'This browser couldn’t back up your draft: save a file before reloading.'
                : 'Your draft is kept.'}
            </span>
          </p>
          <Button
            size="sm"
            className="rounded-full"
            disabled={updating}
            onClick={() => {
              setUpdating(true);
              void pwaStatus.update();
            }}
          >
            {updating ? 'Reloading…' : draftAtRisk ? 'Reload anyway' : 'Reload'}
          </Button>
          <Button variant="ghost" size="icon-sm" className="rounded-full" aria-label="Later" title="Later" onClick={() => setDismissed(kind)}>
            <X className="size-4" />
          </Button>
        </section>
      ) : (
        <p
          role="status"
          data-testid="offline-ready"
          className="fc-pill fc-reveal pointer-events-auto flex items-center gap-1.5 text-xs text-muted-foreground shadow-lg"
        >
          <WifiOff aria-hidden="true" className="size-3.5 text-primary" />
          Ready to work offline
        </p>
      )}
    </div>
  );
}
