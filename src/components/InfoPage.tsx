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
    description: `Effective date: ${EFFECTIVE_DATE}. This policy explains how FlowCanvas handles diagram content, browser storage, share links, and public gallery submissions.`,
    sections: [
      {
        title: 'Summary',
        body: [
          'FlowCanvas is designed to work mostly in your browser. Editor drafts, local-library diagrams, render settings, filenames, and theme preferences can be stored locally so the app can restore your workspace.',
          'Publishing to the gallery is different: gallery entries are stored on the server and are public. Do not publish sensitive, confidential, regulated, proprietary, or personal information.',
        ],
      },
      {
        title: 'Information stored in your browser',
        body: [
          'FlowCanvas may use browser local storage to save your current Mermaid code, render configuration, filename state, unsaved-change state, and interface preferences such as theme.',
          'FlowCanvas may use browser IndexedDB to store diagrams you explicitly save to the local library, including title, description, tags, Mermaid source code, render settings, and timestamps.',
          'This local data stays in the browser profile where it was created. Clearing site data, using a private browsing session, or switching browsers may remove or hide that local data.',
          'Opening and saving local files happens through browser file APIs. Opened files are not uploaded unless you explicitly publish their content to the gallery.',
        ],
      },
      {
        title: 'Information stored when you publish',
        body: [
          'When you publish to the public gallery, FlowCanvas stores the diagram title, optional description, tags, Mermaid source code, render settings, generated identifier, and creation/update timestamps.',
          'Gallery entries are intentionally public. They can be viewed through gallery browsing, loaded into the editor by other users, and shared through permanent /d/:id links.',
          'Do not rely on obscurity of a gallery identifier for privacy. Anyone with a gallery link can access the published diagram.',
        ],
      },
      {
        title: 'Share links and encoded URLs',
        body: [
          'Editor share links encode diagram code and render settings into the URL itself. Anyone who receives, logs, forwards, or can inspect that URL can read the encoded diagram content.',
          'URLs may be stored by browsers, proxies, hosting logs, analytics tools, chat tools, or other software outside FlowCanvas control. Avoid using share links for private or sensitive diagrams.',
          'Permanent gallery links do not encode the full diagram in the URL, but they point to public server-side gallery records.',
        ],
      },
      {
        title: 'How information is used',
        body: [
          'Local browser data is used to restore editor state and preferences. Gallery data is used to store, display, search, load, and share public diagrams.',
          'FlowCanvas does not currently provide user accounts, targeted advertising, payment processing, or an external AI API integration for MVP functionality.',
          'Operational infrastructure may process request metadata such as IP address, user agent, timestamps, routes, and error details as part of hosting, security, debugging, abuse prevention, and availability monitoring.',
        ],
      },
      {
        title: 'Service providers and disclosure',
        body: [
          'The deployed app serves static assets and API requests through its hosting provider and stores public gallery entries in the configured database.',
          'Public gallery content is disclosed publicly by design. Operational metadata may be processed by infrastructure providers that host, secure, or operate the app.',
          'FlowCanvas may disclose information if required to comply with law, protect the service, respond to abuse, or enforce these policies.',
        ],
      },
      {
        title: 'Retention and deletion',
        body: [
          'Local browser data remains until you clear it, overwrite it, use browser controls to remove it, or the browser removes it.',
          'Public gallery entries may remain available indefinitely unless removed by a maintainer or by future deletion tooling.',
          'The current MVP does not include self-service deletion for public gallery entries. If deletion is needed, contact the project maintainer through the channel where this app is distributed and include the relevant gallery link or identifier.',
        ],
      },
      {
        title: 'Security',
        body: [
          'FlowCanvas applies practical safeguards such as input limits and server-side validation, but no web service or browser storage mechanism can be guaranteed secure.',
          'Because public gallery submissions and encoded share links can expose diagram content, the safest approach is to avoid entering or publishing sensitive information.',
          'Keep your own backups of important diagrams. Browser storage and public gallery storage are not a substitute for a controlled backup system.',
        ],
      },
      {
        title: 'Children and sensitive data',
        body: [
          'FlowCanvas is not directed to children and should not be used to publish information about children.',
          'Do not publish sensitive personal data, credentials, secrets, regulated health or financial information, export-controlled information, or confidential business information.',
        ],
      },
      {
        title: 'Changes to this policy',
        body: [
          'This policy may be updated as FlowCanvas adds features such as accounts, moderation, private diagrams, deletion workflows, analytics, or integrations.',
          'The effective date will be updated when material changes are made. Continued use of the app after changes means the updated policy applies.',
          'This policy is intended to document current product behavior and should be reviewed by qualified counsel before commercial, regulated, or production use.',
        ],
      },
    ],
  },
  terms: {
    eyebrow: 'Terms of Use',
    title: 'Terms of Use',
    description: `Effective date: ${EFFECTIVE_DATE}. These terms govern use of FlowCanvas, including the editor, share links, exports, and public gallery.`,
    sections: [
      {
        title: 'Acceptance',
        body: [
          'By using FlowCanvas, you agree to these terms. If you do not agree, do not use the app or publish content to the gallery.',
          'FlowCanvas may change over time. Features may be added, changed, limited, or removed without notice.',
        ],
      },
      {
        title: 'Permitted use',
        body: [
          'You may use FlowCanvas to write Mermaid diagrams, preview rendered output, change render settings, import and export files, create share links, and publish diagrams to the public gallery.',
          'You are responsible for your use of the app and for complying with applicable laws, workplace rules, confidentiality obligations, and third-party rights.',
          'You should keep independent backups of important diagrams. FlowCanvas is not a records-management, compliance, or backup service.',
        ],
      },
      {
        title: 'Public gallery content',
        body: [
          'Gallery submissions are public. Do not publish content that is confidential, personal, regulated, infringing, malicious, illegal, misleading, abusive, or otherwise inappropriate for public distribution.',
          'You represent that you have the rights and permissions needed to publish any diagram, title, description, tag, or related content you submit.',
          'Gallery entries may be browsed, searched, copied, loaded into the editor, linked, indexed, cached, or otherwise accessed by others.',
        ],
      },
      {
        title: 'License you grant',
        body: [
          'You retain any rights you have in content you create. FlowCanvas does not claim ownership of your diagrams.',
          'By publishing to the gallery, you grant FlowCanvas a worldwide, non-exclusive, royalty-free license to host, store, reproduce, display, distribute, make available, and technically modify the submitted content as needed to operate and improve the gallery.',
          'Because the gallery is public, other users may view, copy, load, adapt, or export published diagrams. Do not publish content unless you are comfortable with that public use.',
        ],
      },
      {
        title: 'Prohibited activity',
        body: [
          'Do not attempt to disrupt, overload, scrape abusively, reverse engineer protected parts of, bypass limits on, or interfere with FlowCanvas or its infrastructure.',
          'Do not upload harmful code, credential material, secrets, spam, deceptive content, unlawful content, or content that infringes intellectual property, privacy, publicity, or other rights.',
          'Do not use FlowCanvas to create or distribute content that facilitates abuse, fraud, malware, harassment, or other harmful activity.',
        ],
      },
      {
        title: 'Moderation and removal',
        body: [
          'FlowCanvas may remove, hide, limit, or disable gallery content at any time, including content that appears to violate these terms or creates operational, legal, security, or safety concerns.',
          'The current MVP does not provide user accounts, ownership verification, private publishing, or self-service deletion. Requests about public entries should include the relevant gallery link or identifier.',
        ],
      },
      {
        title: 'Third-party technology',
        body: [
          'FlowCanvas relies on third-party open-source libraries and hosting infrastructure. Those components may have their own licenses, behavior, limitations, and availability constraints.',
          'Mermaid rendering behavior is provided by the Mermaid library and may change as dependencies are updated.',
        ],
      },
      {
        title: 'No guarantees',
        body: [
          'FlowCanvas is provided as-is and as-available. The app may contain bugs, produce incorrect renders or exports, lose data, be unavailable, or change behavior over time.',
          'To the maximum extent permitted by law, FlowCanvas disclaims warranties of merchantability, fitness for a particular purpose, non-infringement, availability, accuracy, and reliability.',
          'You are responsible for reviewing diagrams, exports, and published content before relying on or distributing them.',
        ],
      },
      {
        title: 'Limitation of liability',
        body: [
          'To the maximum extent permitted by law, FlowCanvas and its maintainers will not be liable for indirect, incidental, special, consequential, exemplary, or punitive damages, or for lost data, lost profits, business interruption, or unauthorized access.',
          'Your sole remedy for dissatisfaction with FlowCanvas is to stop using the app.',
        ],
      },
      {
        title: 'Changes to these terms',
        body: [
          'These terms may be updated as FlowCanvas evolves. The effective date will be updated when material changes are made.',
          'Continued use after changes means you accept the updated terms.',
          'These terms are intended as practical project terms and should be reviewed by qualified counsel before commercial, regulated, or production use.',
        ],
      },
    ],
  },
};

export function InfoPage({ kind, isDark, onToggleTheme, onNavigate }: InfoPageProps) {
  const page = PAGE_COPY[kind];
  const footerLinks: Array<{ label: string; path: '/' | '/gallery' | '/about' | '/privacy' | '/terms' }> = [
    { label: 'Editor', path: '/' },
    { label: 'Public Gallery', path: '/gallery' },
    { label: 'About', path: '/about' },
    { label: 'Privacy Policy', path: '/privacy' },
    { label: 'Terms', path: '/terms' },
  ];

  return (
    <main className="fc-app-glow relative isolate min-h-[100dvh] overflow-auto bg-background text-foreground">
      <div className="pointer-events-none fixed inset-0 z-0 bg-dot-pattern opacity-35" />
      <div className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(circle_at_20%_0%,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_34rem),radial-gradient(circle_at_86%_8%,color-mix(in_oklch,var(--accent)_24%,transparent),transparent_28rem)] opacity-80" />

      <header className="sticky top-0 z-20 border-b border-border/60 bg-background/72 backdrop-blur-xl supports-[backdrop-filter]:bg-background/58">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <button type="button" className="flex min-w-0 items-center gap-3 text-left" onClick={() => onNavigate('/')}>
            <img src="/logo.png" alt="" aria-hidden="true" className="h-9 w-9 rounded-fc-md border border-primary/25 object-cover shadow-md shadow-primary/15" />
            <div className="min-w-0">
              <p className="bg-gradient-to-r from-foreground to-primary bg-clip-text text-sm font-semibold tracking-tight text-transparent">FlowCanvas</p>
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
        <div className="fc-reveal mb-6">
          <p className="fc-pill mb-3 inline-flex border bg-background/80 text-muted-foreground">{page.eyebrow}</p>
          <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.045em] sm:text-6xl">{page.title}</h1>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-muted-foreground sm:text-base">{page.description}</p>
        </div>

        <div className="grid gap-4 lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start">
          <nav className="fc-surface-soft sticky top-24 hidden p-3 text-sm lg:block" aria-label="Information pages">
            <button type="button" className="block w-full rounded-fc-md px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/about')}>About</button>
            <button type="button" className="block w-full rounded-fc-md px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/privacy')}>Privacy</button>
            <button type="button" className="block w-full rounded-fc-md px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/terms')}>Terms</button>
            <button type="button" className="block w-full rounded-fc-md px-3 py-2 text-left hover:bg-primary/8" onClick={() => onNavigate('/gallery')}>Gallery</button>
          </nav>

          <div className="space-y-4">
            {page.sections.map((section) => (
              <section key={section.title} className="fc-surface bg-background/82 p-5 backdrop-blur transition-transform duration-200 hover:-translate-y-0.5">
                <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
                <div className="mt-3 space-y-3 text-sm leading-6 text-muted-foreground">
                  {section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                </div>
              </section>
            ))}
          </div>
        </div>
      </article>

      <footer className="relative z-10 border-t bg-background/70 backdrop-blur supports-[backdrop-filter]:bg-background/55">
        <div className="mx-auto grid max-w-5xl gap-5 px-4 py-6 sm:px-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
          <div>
            <div className="flex items-center gap-3">
              <img src="/logo.png" alt="" aria-hidden="true" className="h-8 w-8 rounded-fc-sm border border-primary/20 object-cover" />
              <div>
                <p className="text-sm font-semibold tracking-tight">FlowCanvas</p>
                <p className="text-xs text-muted-foreground">Mermaid editing, local diagrams, and public sharing.</p>
              </div>
            </div>
            <p className="mt-3 max-w-2xl text-xs leading-5 text-muted-foreground">
              Local library data stays in this browser. Public gallery submissions and /d/:id links are public by design.
            </p>
          </div>

          <nav className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground md:justify-end" aria-label="Footer navigation">
            {footerLinks.map((link) => (
              <button
                key={link.path}
                type="button"
                className={`hover:text-foreground ${getRouteFromPathForInfo(link.path) === kind ? 'font-medium text-foreground' : ''}`}
                onClick={() => onNavigate(link.path)}
              >
                {link.label}
              </button>
            ))}
          </nav>
        </div>
      </footer>
    </main>
  );
}

function getRouteFromPathForInfo(path: '/' | '/gallery' | '/about' | '/privacy' | '/terms') {
  if (path === '/about') return 'about';
  if (path === '/privacy') return 'privacy';
  if (path === '/terms') return 'terms';
  return null;
}
