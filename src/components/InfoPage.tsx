import { ArrowLeft, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type InfoPageKind = 'about' | 'privacy' | 'terms';

interface InfoPageProps {
  kind: InfoPageKind;
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigate: (path: '/' | '/gallery' | '/about' | '/privacy' | '/terms') => void;
}

const EFFECTIVE_DATE = 'April 24, 2026';

const PAGE_COPY: Record<InfoPageKind, {
  eyebrow: string;
  title: string;
  description: string;
  sections: Array<{ title: string; body: string[] }>;
}> = {
  about: {
    eyebrow: 'About FlowCanvas',
    title: 'A focused workspace for Mermaid diagrams.',
    description: 'FlowCanvas is a lightweight browser-based editor for writing, previewing, exporting, sharing, and browsing Mermaid diagrams.',
    sections: [
      {
        title: 'What it does',
        body: [
          'FlowCanvas provides a live Mermaid code editor, rendered preview, file import/export, share links, SVG and PNG export, render configuration, and a public gallery for reusable diagrams.',
          'The product is intentionally small: it focuses on fast diagram iteration rather than account management, team permissions, or heavyweight document storage.',
        ],
      },
      {
        title: 'How sharing works',
        body: [
          'Copying a share link stores diagram state directly in the URL so another browser can open the same code and render settings.',
          'Publishing to the gallery stores the diagram in the hosted database and creates a permanent public /d/:id link.',
        ],
      },
      {
        title: 'Current scope',
        body: [
          'FlowCanvas does not currently provide user accounts, private gallery entries, collaborative editing, or moderation workflows.',
          'Do not publish sensitive, confidential, regulated, or proprietary content to the public gallery.',
        ],
      },
    ],
  },
  privacy: {
    eyebrow: 'Privacy Policy',
    title: 'Privacy Policy',
    description: `Effective date: ${EFFECTIVE_DATE}. This policy explains what FlowCanvas stores and how the current app features use data.`,
    sections: [
      {
        title: 'Information you provide',
        body: [
          'Diagram code, render settings, filenames, and theme preferences may be stored locally in your browser so the editor can restore your workspace.',
          'If you publish to the public gallery, the diagram title, description, tags, Mermaid code, render settings, and timestamps are stored in the hosted database and are publicly accessible.',
        ],
      },
      {
        title: 'Share links',
        body: [
          'Editor share links encode diagram code and render settings into the URL. Anyone with that URL can read the encoded content.',
          'Permanent gallery links point to public gallery records. Do not use either sharing method for sensitive information.',
        ],
      },
      {
        title: 'Local browser storage',
        body: [
          'FlowCanvas uses browser local storage for autosave and preferences. Clearing site data in your browser removes this local data.',
          'Opening or saving local files happens through your browser. FlowCanvas does not upload opened files unless you explicitly publish the diagram to the gallery.',
        ],
      },
      {
        title: 'Third-party services',
        body: [
          'The deployed app serves static assets and API requests through its hosting provider and stores public gallery entries in the configured database.',
          'The current app does not require an external AI API key, user account, or payment information for MVP functionality.',
        ],
      },
      {
        title: 'Deletion and contact',
        body: [
          'The current MVP does not include self-service deletion for public gallery entries. If deletion is needed, contact the project maintainer through the channel where this app is distributed.',
          'This policy should be reviewed before production use in regulated or commercial environments.',
        ],
      },
    ],
  },
  terms: {
    eyebrow: 'Terms of Use',
    title: 'Terms of Use',
    description: `Effective date: ${EFFECTIVE_DATE}. These terms describe acceptable use of FlowCanvas and the public gallery.`,
    sections: [
      {
        title: 'Use of the service',
        body: [
          'You may use FlowCanvas to create, preview, export, share, and publish Mermaid diagrams.',
          'You are responsible for the content you enter, share, or publish, including ensuring you have the right to publish it.',
        ],
      },
      {
        title: 'Public gallery content',
        body: [
          'Gallery submissions are public. Do not publish confidential, personal, regulated, infringing, malicious, or illegal content.',
          'By publishing a diagram, you allow FlowCanvas to store, display, copy, and serve that gallery entry so other users can view and load it.',
        ],
      },
      {
        title: 'No guarantees',
        body: [
          'FlowCanvas is provided as-is. The app may contain bugs, data may be lost, and availability is not guaranteed.',
          'You should keep your own backups of important diagrams and verify exported output before relying on it.',
        ],
      },
      {
        title: 'Prohibited activity',
        body: [
          'Do not attempt to disrupt the service, abuse the gallery API, upload harmful content, bypass technical limits, or interfere with other users.',
          'Gallery entries that create operational, legal, or safety concerns may be removed by the maintainer.',
        ],
      },
      {
        title: 'Changes',
        body: [
          'These terms may be updated as FlowCanvas evolves. Continued use after changes means you accept the updated terms.',
          'These terms are a practical project policy and should be reviewed by qualified counsel before production commercial use.',
        ],
      },
    ],
  },
};

export function InfoPage({ kind, isDark, onToggleTheme, onNavigate }: InfoPageProps) {
  const page = PAGE_COPY[kind];

  return (
    <main className="relative isolate min-h-[100dvh] overflow-auto bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 z-0 bg-dot-pattern opacity-35" />
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(circle_at_20%_0%,var(--muted),transparent_34rem),linear-gradient(160deg,transparent,var(--muted))] opacity-60" />

      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/65">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => onNavigate('/')}>
            <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-9 rounded-lg border border-primary/20 object-cover" />
            <div className="min-w-0">
              <p className="text-sm font-semibold tracking-tight">FlowCanvas</p>
              <p className="truncate text-xs text-muted-foreground">{page.eyebrow}</p>
            </div>
          </button>

          <div className="flex items-center gap-2">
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

      <article className="relative z-10 mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12">
        <div className="mb-6">
          <p className="fc-pill mb-3 inline-flex border bg-background/80 text-muted-foreground">{page.eyebrow}</p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">{page.title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">{page.description}</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start">
          <nav className="fc-surface-soft sticky top-24 hidden p-3 text-sm lg:block" aria-label="Information pages">
            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/about')}>About</button>
            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/privacy')}>Privacy</button>
            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/terms')}>Terms</button>
            <button type="button" className="block w-full rounded-lg px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/gallery')}>Gallery</button>
          </nav>

          <div className="space-y-4">
            {page.sections.map((section) => (
              <section key={section.title} className="fc-surface bg-background/88 p-5 backdrop-blur">
                <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
                <div className="mt-3 space-y-3 text-sm leading-6 text-muted-foreground">
                  {section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </div>
              </section>
            ))}
          </div>
        </div>
      </article>
    </main>
  );
}
