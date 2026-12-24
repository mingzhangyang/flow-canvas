# FlowCanvas

FlowCanvas is a lightweight Mermaid editor with real-time preview.

## Features

- Live Mermaid syntax editing in a CodeMirror 6 editor (highlighting, undo history, search, line numbers), loaded on demand
- Instant rendered preview with syntax error feedback
- Zoom, pan, fit and full-screen preview. Each wheel notch, trackpad pinch movement or button press is a small, animated step around the pointer (buttons: ×1.25). A zoom you choose is kept while you edit; **Fit** returns to automatic fitting
- SVG and PNG export, painted on the chart theme's background by default, or transparent (Export menu → Transparent background)
- Share links: Copy link, or Share… through the system share sheet where the browser has one
- Share image: a PNG of the diagram in a social layout (Original, 3:4 for Xiaohongshu / 小红书, 4:5 for Instagram, 1:1, 9:16 for Stories) on the theme background, with an optional caption, sent through the system share sheet on iPhone, iPad, Mac Safari, Android and Windows (Export menu → Share image…). Copy image and Download PNG elsewhere. Made in the browser; nothing is uploaded
- Mermaid's themes plus four chart art directions: Editorial, Blueprint, Botanical and Midnight, picked from swatches (Config → Chart theme)
- Animations, transitions and the preview's zoom animation follow the system's reduced-motion setting
- The line a syntax error names is marked in the editor
- Installable app (PWA): add it to the home screen or install it from the browser. After one visit the editor opens and renders offline; drafts and the library stay in the browser. The gallery and publishing need a connection and are never served from a cache. When a new version is ready the app asks before reloading
- New/Open/Save/Save As Mermaid text files (`.mmd`, `.mermaid`, `.txt`)
- Autosave and restore from local storage
- Private diagram **Library** stored in this browser (IndexedDB); clearing site data removes it
- Share diagram state (code + render settings) through URL link copy
- Publish diagrams to a public D1-backed gallery (no login)
- Dedicated `/gallery` page to browse, search, filter by tag, sort (last updated, newest, name) and copy permanent `/d/:id` links. Every card shows a thumbnail rendered in your browser from the diagram's own code and theme; **Use copy** starts a new document from it, **Open** views the published original as a shared copy
- Static `/about`, `/privacy`, and `/terms` pages for product and policy information
- Responsive editor/preview layout for desktop and mobile
- **Templates** in the menu: twelve realistic diagrams across ten types (flowchart, sequence, class, state, entity relationship, Gantt, system architecture, user journey, pie, mindmap). A template always opens as a new untitled document; unsaved work is behind a prompt
- **Insert** in the menu: add common syntax for the current diagram type at the cursor (one undo step)
- The **Library** tab has the same thumbnails, tag filter and sort, plus **Use copy** (a new document unlinked from the saved item) next to **Open** (edit the saved item)
- The split width, side tab, preview zoom and mobile Code/Preview view are restored on the next visit
- Keyboard shortcuts (`Cmd/Ctrl+S`, `Cmd/Ctrl+Shift+S`, `Cmd/Ctrl+O`, `Cmd/Ctrl+N`, `Cmd/Ctrl+Shift+C`)
- Editor shortcuts: `Cmd/Ctrl+Z` undo, `Cmd/Ctrl+Shift+Z` or `Ctrl+Y` redo, `Cmd/Ctrl+/` toggle `%%` comment, `Tab`/`Shift+Tab` indent, `Cmd/Ctrl+F` search, `Cmd/Ctrl+Enter` render the preview now (it replaces CodeMirror's insert-blank-line on that key; `Enter` still inserts a line). Press `Esc` then `Tab` to move focus out of the editor. On macOS, use `Cmd` for app shortcuts while typing: inside the editor `Ctrl+N`, `Ctrl+O`, `Ctrl+F` and similar keys keep their native macOS text meaning (next line, split line, next character).
- View shortcuts: `Alt+=` / `Alt+-` zoom the preview in and out, `Alt+0` fits it, `Alt+P` switches between code and preview (on desktop it moves focus), `Alt+Enter` toggles full-screen preview and `Esc` leaves it. On macOS use `Option`; in the editor, Option keys that type a character (such as `≠` or `–`) keep typing. The shortcuts do not act in other text fields or while a menu is open. `Cmd/Ctrl` with `+`, `-` and `0` stay with the browser's page zoom.
- On phones, long lines wrap, the menu has **Undo** and **Redo**, and the Preview button is marked when the diagram has an error.
- Large diagrams: the preview waits for a pause about as long as the diagram takes to render (up to 1.5 s), so rendering does not interrupt typing. Diagrams that take 2 s or more to render pause live preview; press **Render now** or `Cmd/Ctrl+Enter` to update it.

## Prerequisites

- Node.js 20+
- npm

## Local Development

1. Install dependencies:
   `npm ci`
2. Start the dev server:
   `npm run dev`
3. Open `http://localhost:3000`

No external API key is required for current MVP functionality.

## Scripts

- `npm run dev`: start Vite dev server on port 3000
- `npm run lint`: TypeScript type-check (`tsc --noEmit`)
- `npm run build`: production build
- `npm run build:check`: production build + entry bundle budget validation + PWA check (manifest, icons, CSP, service-worker routes)
- `npm run preview`: preview built output
- `npm run test:unit`: unit tests (`node --test` with `tsx`)
- `npm run test:e2e`: Playwright end-to-end tests (all tests in Chromium; `@download` and `@editor` tests also in Firefox and WebKit)
- `npm run build && FLOW_CANVAS_E2E_PREVIEW=1 npm run test:e2e -- --project=chromium tests/e2e/pwa.spec.ts`: PWA tests against the production build (the service worker exists only there)
- `node scripts/generate-pwa-icons.mjs`: regenerate `public/icons/` from `public/logo.svg`
- `npm run bench:keystroke`: per-keystroke editor cost (see `docs/fc2.5-follow-up.md` and `docs/fc3.1-codemirror-editor.md`)
- `npm run bench:typing`: key delay while typing with pauses on large diagrams (baseline for FC3.2)
- `npm run clean`: remove `dist/`

## Cloudflare Worker + D1 Deployment

This project now includes:

- Worker API entry: `src/worker.ts`
- D1 migrations: `migrations/0001_diagrams.sql`, `migrations/0002_gallery_sort_indexes.sql` (gallery sort indexes)
- Wrangler config: `wrangler.jsonc`

### 1. Create D1 database

```bash
npx wrangler d1 create flow-canvas
```

Copy the returned `database_id` and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` in `wrangler.jsonc`.

### 2. Apply migrations

```bash
npx wrangler d1 migrations apply flow-canvas --local
npx wrangler d1 migrations apply flow-canvas --remote
```

### 3. Build and deploy

```bash
npm run build
npx wrangler deploy
```

The worker serves:

- SPA assets from `dist/`
- API under `/api/*`
- Permanent diagram links at `/d/:id` (handled by SPA + API fetch)

## End-to-End Testing Setup

Install the Playwright browsers once before running E2E locally:

`npx playwright install --with-deps chromium firefox webkit`

Chromium runs every test. Firefox and WebKit run only tests tagged `@download` (Save, Save As, SVG and PNG downloads) or `@editor` (the CodeMirror editor: typing, syncing, shortcuts, accessibility, theme and lazy loading). Pick one engine with `npm run test:e2e -- --project=chromium` (or `firefox`, `webkit`).

## Development Plan

Execution checklist and remaining backlog are tracked in:

- `docs/implementation-plan.md`

## Worker API and local verification

See [FC1.4 Worker API hardening](docs/fc1.4-worker-api-hardening.md) for the
public payload contract, local integration steps and deployment checks.
The Worker requires D1, ASSETS and both native rate limit bindings in
`wrangler.jsonc`. Confirm the account namespace IDs before deployment.
Publishing requires a matching Origin and uncompressed UTF-8 JSON.
Vite alone does not emulate D1 or the rate limit bindings.

Run `node --import tsx --test tests/unit/*.test.ts` for unit tests.
