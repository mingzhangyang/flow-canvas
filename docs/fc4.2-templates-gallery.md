# FC4.2 — Templates and gallery upgrade

Plan: [implementation-plan.md](implementation-plan.md#fc42-plan--templates-and-gallery-upgrade). Baseline `481ac62` (FC4.1, PR #17).

## What changed

### Template library

- `src/templates/library.ts`: twelve templates across ten diagram types — the eight core types (flowchart ×2, sequence ×2, class, state, entity relationship, Gantt, **system architecture** (`architecture-beta`), **user journey**) plus pie and mindmap. Each is a realistic diagram (support triage, CI/CD pipeline, OAuth PKCE sign-in, payment retries, order domain model, order lifecycle, SaaS billing schema, product launch, web platform architecture, onboarding journey, cloud spend, product strategy). No template sets colors; they follow the document's theme.
- The data is a lazy chunk (`templates/loader.ts`, 4.27 KiB gzip), loaded when the menu opens.
- **Templates** in the menu (desktop and mobile sheet) replaces **Examples** and **Insert → New diagram**. Templates are grouped by type. Insert now lists syntax only.
- A template always opens as a new untitled document (`untitled.mmd`, no library link) with the current render settings, and the editor gets focus. The discard prompt appears only when the current document has unsaved changes.
- `DiagramKind` gains `architecture` and `journey`, with detection and snippets, so Insert → Syntax works after those templates open.
- `src/examples.ts` is gone; the first-visit diagram is `src/default-diagram.ts`.

### Thumbnails

- `utils/thumbnails.ts`: a service that admits at most 2 requests at once, yields a macrotask between renders, and keeps an LRU of 48 validated results (failures included) keyed by code and normalized settings. Nothing is stored.
- `utils/render-queue.ts`: background jobs start only when no foreground job is waiting. Thumbnails are background; the editor preview and exports are foreground, so they wait for at most the thumbnail already running.
- `components/DiagramThumbnail.tsx`: an `IntersectionObserver` (200 px margin) requests the thumbnail near the viewport and aborts it when the card leaves before it starts. The image is `<img alt="">` from an object URL of the validated SVG (revoked on change and unmount), on the theme's `chartGround`, fading in. States: pending, ready, "Preview unavailable" (parse or policy failure), "Open to preview" (no code in the list). A failure that is not a parse or policy error (a chunk that failed to load, a dropped connection, a cancelled render) is not cached and is retried after 1, 3 and 9 s while the card stays near the viewport; the card shows the placeholder meanwhile and "Preview unavailable" only after the last retry. Scrolling the card away and back starts over. A chunk that failed to download can only recover where the browser fetches a failed dynamic import again (see Not tested). Parse errors (`MermaidParseError`, `UnknownDiagramError`, jison errors with `hash`, "Parse error…" messages) and FC1.3 policy errors are cached as failed (PR #18 review, P3).
- The path is the preview's: `renderMermaid` → `prepareMermaidSource` → strict config → `validateStaticSvg` → inert image. Art themes load their lazy style chunk as before.

### Galleries

- `GET /api/gallery` summaries gain `config` (only when canonical) and `code` (only when ≤ 8,000 characters). `previewCode` stays. New `sort=updated|created|name` parameter (name is `lower(title)` A→Z, ties by id); anything else is a 400. The SQL was checked against SQLite (`node:sqlite`) with the migration schema.
- `domain/gallery-view.ts`: sort, tag filter and tag collection (DOM-free). The name sort uses the same key as the Worker: ASCII letters folded to lower case (SQLite's `lower()` without ICU, as in D1), compared by Unicode code point (= SQLite's UTF-8 byte order), ties by id. Both galleries therefore list names in one order. Chinese titles come after Latin ones and sort by code point, which follows the Unicode radical-stroke layout rather than pinyin; accented Latin letters sort after `z`; numbers compare digit by digit (`gamma 10` before `gamma 9`) (PR #18 review, P3).
- `migrations/0002_gallery_sort_indexes.sql`: indexes `(visibility, created_at DESC, id DESC)` and `(visibility, lower(title), id)`, so the Newest and Name sorts read a page in index order. `EXPLAIN QUERY PLAN` in SQLite shows a covering-index search with no temporary sort for both (PR #18 review, P3).
- Shared `GalleryCard` and `GalleryFilters`. The search row of each gallery gains **Sort** and **Tag** selects; tags on cards toggle the filter. No new toolbar.
- Public gallery: **Use copy** (primary), **Open** (formerly Load: the shared copy at `/d/:id`), copy-link icon. Sort and tag go to the API; the tag list holds tags seen in loaded pages plus the active one. The page is now a lazy route chunk (3.38 KiB gzip).
- Local library: **Open** (formerly Load: linked, Update Local writes back), **Use copy**, copy-code and delete icons. Filtering and sorting are in memory over all items. Thumbnails use the same 8,000-character limit as the public list (`THUMBNAIL_CODE_MAX` in `utils/mermaid-source.ts`, shared by the Worker and `thumbnailSource()`); a larger item shows "Open to preview" and never reaches Mermaid (PR #18 review, P2).
- **Use copy** opens a new document with the item's code and settings, file name `<title>-copy.mmd`, no library link, behind the discard prompt. From the public gallery it opens in the local draft, after the autosave-failure check.

### Other

- Gantt charts are laid out at a width that adapts to the chart (`utils/gantt-width.ts`, passed as `gantt.useWidth`). Before FC4.2 every Gantt chart was laid out at Mermaid's 300 px floor, because the offscreen render host has no width; axis ticks collided and labels overlapped. The width is enough for ten axis ticks in the chart's own `axisFormat` (default `%Y-%m-%d`) or two of its longest task labels side by side, whichever is wider, plus Mermaid's 150 px side padding, kept within 300–1200 px. The product launch template comes out at about 660 px; a chart with the default axis format at 920 px; a chart with a short axis format such as `%d` at 400 px. A fixed 1200 px (the first version of this PR) was dropped after review because it widened every existing chart by the same amount (PR #18 review, P3). The SVG still scales to fit the preview; exports keep the SVG's own size. Other diagram types are unaffected.

## Behavior changes

1. **Examples** and **Insert → New diagram** are replaced by **Templates**. The old five examples and eight starters are gone; their types are all covered by new templates.
2. A template in a blank document no longer fills it in place (FC3.3). It opens a new document, so a blank document linked to a library item no longer keeps that link. A blank but dirty document now prompts.
3. A template focuses the editor after opening (examples did not).
4. Gallery and library cards show a rendered thumbnail instead of the first 280 characters of code. The public card no longer shows the item id.
5. **Load** is renamed **Open** in both galleries; Copy (local) and Copy Link (public) and Delete are icon buttons with accessible names (`Copy code of …`, `Copy link to …`, `Delete …`).
6. Gantt previews and exports are wider than the old 300 px layout, by as much as the chart needs (see Other): typically 400–920 px, at most 1200 px. Existing Gantt documents keep their content but get a readable axis.
7. `/gallery` loads its page code on first visit (a lazy chunk), with a blank background for that moment.
8. The name sort is ASCII case-insensitive code-point order in both galleries (it was locale-aware with natural numbers in the Local library). See `domain/gallery-view.ts` above.
9. A thumbnail that failed for a transient reason is retried instead of showing "Preview unavailable" until reload.

## Results

Host: the implementation container (Linux, Chromium 158 headless).

| Check | Result |
| --- | --- |
| `npm run lint` | pass |
| `npm run test:unit` | 150 tests pass (new: templates, thumbnails, gallery view, render-queue priority, Worker sort and thumbnail fields, architecture rules) |
| `npm run build:check` | pass. Entry **179.86 KiB gzip vs 179.72 KiB (+0.14 KiB)** after the review fix (179.80 before it), target ≤ 1.5 KiB |
| Chromium end-to-end | **117/117 pass** after the review fix (116/116 before it) (2 workers, no retries, nothing skipped). At 4 workers one timing test (`large-diagram` Mod-Enter start within 120 ms) failed; it fails on `481ac62` under the same load too, and passes alone 3/3 on the branch |
| Firefox, WebKit end-to-end | not run: only Chromium is installed here. Left to CI |

New end-to-end spec `tests/e2e/templates-gallery.spec.ts`: every template opens as a new document and renders without an error; local thumbnails on each art-theme ground, sort and tag filter; local Use copy is unlinked and prompts over unsaved work; public thumbnails render only near the viewport, one Mermaid render at a time, an unsafe item shows "Preview unavailable" and loads nothing external, an item without code shows "Open to preview", sort and tag reach the API; public Use copy opens a new local document. `editing-workflow.spec.ts` replaces the starter test with a template test (prompt, cancel, new untitled document, clean blank document without prompt). Specs that named Examples, Load, Delete or read code from cards were updated; `library-revision.spec.ts` now reads the stored record instead of card text.

### `bench:typing` (3 rounds, one host)

Starts and blocked keys are unchanged within noise. The typing path is untouched; the render queue change only reorders background jobs, which do not exist while the editor is in use.

| nodes | 1× base starts / blocked | 1× branch starts / blocked | 4× base starts / blocked | 4× branch starts / blocked |
| --- | --- | --- | --- | --- |
| 10 | 6 / 0 | 6 / 0 | 6 / 15 | 6 / 12 |
| 40 | 6 / 1 | 6 / 0 | 1 / 0 | 1 / 0 |
| 120 | 1 / 0 | 1 / 0 | 1 / 0 | 1 / 0 |
| 250 | 1 / 0 | 1 / 0 | 1 / 0 | 1 / 0 |
| 500 | 1 / 0 | 1 / 0 | 1 / 0 | 1 / 0 |

## Not tested

- Firefox and WebKit (browsers not installed in this environment).
- The Worker against a real D1 / Wrangler instance (`tests/integration/worker.mjs` needs Wrangler); the list SQL was run against SQLite instead.
- Real devices, touch scrolling of thumbnails, and screen readers.
- Very large public galleries (thousands of rows) on real D1; the new indexes were checked with `EXPLAIN QUERY PLAN` in local SQLite only.
- A Mermaid or theme chunk that failed to download. The retry runs, but some browsers keep a failed dynamic import for the rest of the page's life (CI's Chromium 147 did; Chromium 158, Firefox and WebKit fetched it again), so there the thumbnail ends as "Preview unavailable" until reload. The retry E2E therefore injects a non-parse failure in the SVG check rather than a failed chunk.
- Thumbnail behavior on slow CPUs beyond the unit tests of admission and the 4× typing bench.
