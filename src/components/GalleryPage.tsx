import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GalleryPanel } from './GalleryPanel';
import { type GalleryDiagramDetail } from '../api/gallery';

interface GalleryPageProps {
  isDark: boolean;
  status: string;
  onToggleTheme: () => void;
  onNavigate: (path: '/' | '/gallery' | '/about' | '/privacy' | '/terms') => void;
  onLoadDiagram: (diagram: GalleryDiagramDetail) => boolean;
  onReuseDiagram: (diagram: GalleryDiagramDetail) => boolean;
  onStatusChange: (message: string) => void;
}

export function GalleryPage({
  isDark,
  status,
  onToggleTheme,
  onNavigate,
  onLoadDiagram,
  onReuseDiagram,
  onStatusChange,
}: GalleryPageProps) {
  return (
    <main className="fc-app-glow relative min-h-[100dvh] isolate overflow-auto bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 z-0 bg-dot-pattern opacity-45" />
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(circle_at_top_left,color-mix(in_oklch,var(--primary)_20%,transparent),transparent_34rem),radial-gradient(circle_at_85%_12%,color-mix(in_oklch,var(--accent)_26%,transparent),transparent_30rem)] opacity-80" />

      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/72 backdrop-blur-xl supports-[backdrop-filter]:bg-background/58">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => onNavigate('/')}>
            <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-9 rounded-fc-md border border-primary/25 object-cover shadow-md shadow-primary/15" />
            <div className="min-w-0">
              <p className="bg-gradient-to-r from-foreground to-primary bg-clip-text text-sm font-semibold tracking-tight text-transparent">FlowCanvas</p>
              <p className="truncate text-xs text-muted-foreground">Public diagram gallery</p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            {status ? <p className="hidden text-xs text-muted-foreground sm:block" role="status">{status}</p> : null}
            <nav className="hidden items-center gap-1 md:flex" aria-label="Site pages">
              <Button variant="ghost" size="sm" onClick={() => onNavigate('/about')}>About</Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('/privacy')}>Privacy</Button>
              <Button variant="ghost" size="sm" onClick={() => onNavigate('/terms')}>Terms</Button>
            </nav>
            <Button variant="outline" size="sm" onClick={onToggleTheme}>
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {isDark ? 'Light' : 'Dark'}
            </Button>
            <Button size="sm" onClick={() => onNavigate('/')}>
              <ArrowLeft className="h-3.5 w-3.5" />
              Editor
            </Button>
          </div>
        </div>
      </header>

      {status ? <p className="px-4 pt-3 text-center text-xs text-muted-foreground sm:hidden" role="status">{status}</p> : null}

      <section className="relative z-10 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="fc-reveal mb-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-end">
          <div>
            <p className="fc-pill mb-3 inline-flex border bg-background/80 text-muted-foreground">Community diagrams</p>
            <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.045em] sm:text-6xl">Browse reusable Mermaid diagrams.</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
              Search, filter by tag, and start a new document from any diagram with Use copy.
            </p>
          </div>
          <div className="fc-surface-soft fc-brand-wash p-4 text-sm text-muted-foreground">
            Gallery entries are public and stored in D1. Use copy and Open both leave the published original untouched.
          </div>
        </div>

        <GalleryPanel
          variant="page"
          onLoadDiagram={onLoadDiagram}
          onReuseDiagram={onReuseDiagram}
          onStatusChange={onStatusChange}
        />

        <footer className="mt-8 flex flex-wrap justify-center gap-3 text-xs text-muted-foreground">
          <button type="button" className="hover:text-foreground" onClick={() => onNavigate('/about')}>About</button>
          <button type="button" className="hover:text-foreground" onClick={() => onNavigate('/privacy')}>Privacy Policy</button>
          <button type="button" className="hover:text-foreground" onClick={() => onNavigate('/terms')}>Terms</button>
        </footer>
      </section>
    </main>
  );
}
