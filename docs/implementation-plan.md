# FlowCanvas Implementation Plan (Execution Tracker)

Date: April 22, 2026

This document converts the review findings into an executable plan and tracks what has already been implemented.

## Stage 1 - Reliability and Data Safety

- [x] Prevent shared URL loads from overwriting local autosave on initial render.
- [x] Move sharing to versioned URL state payload (`?state=`) and include Mermaid render config.
- [x] Add unsaved-change prompts for `New`, `Open`, and example selection.
- [x] Keep initial-load persistence behavior explicit to avoid silent data loss.

## Stage 2 - Core UX and Accessibility

- [x] Persist UI theme and initialize from system preference when no saved preference exists.
- [x] Add explicit accessibility labels for icon-only controls in preview toolbar.
- [x] Add `aria-pressed` state for mobile editor/preview toggle buttons.
- [x] Improve syntax error readability by removing truncation and allowing scroll.
- [x] Surface export status/failure messages to users instead of console-only failure logging.

## Stage 3 - Testing and CI

- [x] Update E2E tests to align with current menu-based interactions.
- [x] Add E2E coverage for the "share link should not overwrite autosave" regression.
- [x] Run E2E in CI by installing Playwright Chromium dependencies.

## Stage 4 - Remaining Backlog

- [x] Implement true file identity tracking (`filename`, `dirty`, `last saved`) with "Save As".
- [x] Add keyboard shortcuts (`Cmd/Ctrl+S`, `Cmd/Ctrl+O`, `Cmd/Ctrl+N`, `Cmd/Ctrl+Shift+C`).
- [x] Improve mobile menu focus management with a full focus trap.
- [x] Lazy-load Mermaid rendering path and enforce bundle-size budget checks.
- [x] Expand E2E coverage for export flows and mobile-specific interactions.

## Stage FC1 - Reliability and security

- [x] FC1.1 — Recover from Mermaid render failures.
- [x] FC1.2 — [Protect local drafts and shared copies](fc1.2-draft-recovery.md).
- [x] FC1.3 — [Require strict rendering and validate exports](fc1.3-render-security.md).
- [x] FC1.4 — [Harden public Worker routes and D1 access](fc1.4-worker-api-hardening.md).
- [x] FC1.5 — [Confirm local transactions, preserve unsaved settings and guard navigation and search](fc1.5-persistence-navigation.md).
- [ ] Before public rollout, check namespace isolation, review legacy rows, and measure D1 reads and throttling under representative traffic. Tracked in [Before public launch](#before-public-launch).

## Stage FC2 - Document state and rendering architecture

- [x] FC2.1 — [Unify the document model and state transitions](fc2.1-document-model.md).
- [x] FC2.2 — [Extract document actions and workspace orchestration from App](fc2.2-controllers.md).
- [x] FC2.3 — [Refine render scheduling](fc2.3-render-scheduler.md) and [establish performance baselines](render-performance-baseline.md).
- [x] FC2.4 — [Extract the export service and retain the SVG trust boundary](fc2.4-export-service.md).
- [x] FC2.5 — [Verify architecture, behavior and performance across workflows](fc2.5-verification.md).
  - [x] Follow-up — [Firefox/WebKit download tests and per-keystroke baseline for FC3.1](fc2.5-follow-up.md).

## Stage FC3 - Editor

- [x] FC3.1 — [Replace the textarea with CodeMirror 6 and stop re-rendering the app on every keystroke](fc3.1-codemirror-editor.md). The plan below is kept as written; results and differences are in the linked document.
- [x] FC3.2 — [Keep typing responsive while large diagrams render](fc3.2-large-diagrams.md): adaptive render delay, start gate, paused preview for very slow diagrams, large-render hint. The [plan](#fc32-plan--keep-typing-responsive-while-large-diagrams-render) is kept as written; results and differences are in the linked document.
- [x] FC3.3 — [Editing workflow and mobile](fc3.3-editing-workflow.md): saved split width, mobile editing, quick insert, view shortcuts, full-screen preview and restored view. The [plan](#fc33-plan--editing-workflow-and-mobile) is kept as written; results and differences are in the linked document. Real-device and screen-reader testing remain open. The entry bundle ended at +3.73 KiB gzip, over the ≤ 3 KiB target; this was recorded and accepted in the PR #16 review (see the note under the plan's acceptance criteria).

## Stage FC4 - Visual design

- [x] FC4.1 — [Chart theme art directions](fc4.1-chart-themes.md): four chart-only themes (Editorial, Blueprint, Botanical, Midnight), export on the theme ground with a transparent option, reduced motion. The [plan](#fc41-plan--chart-theme-art-directions) is kept as written; results are in the linked document. Entry bundle +1.25 KiB gzip (178.47 → 179.72 KiB), over the ≤ 1 KiB target; see the note under the plan's acceptance criteria. Real-device and screen-reader testing remain open.
  - [x] Follow-up — interface polish (editor, preview canvas, settings, empty states, mobile) using the recorded spacing, radius and motion tokens. Done in FC4.4.
- [x] FC4.2 — [Templates and gallery upgrade](fc4.2-templates-gallery.md): a template library across ten diagram types that opens as new documents, rendered gallery thumbnails, tag filter, sort and one-click reuse. The [plan](#fc42-plan--templates-and-gallery-upgrade) is kept as written; results and differences are in the linked document. Entry bundle +0.14 KiB gzip (179.72 → 179.86 KiB, after the PR #18 review fix), within the ≤ 1.5 KiB target. Firefox/WebKit, real-device and screen-reader testing remain open.
- [x] FC4.3 — [Export menu](fc4.3-export-menu.md) (#19): the viewer's Share, SVG and PNG buttons become one hand-built Export menu (Download SVG, Download PNG, Transparent background, Copy link), so the controls fit on one row down to 320 px; the transparent-background preference moves there from the Config tab. Entry bundle +1.66 KiB gzip (180.33 → 181.99 KiB). Small enough that it had no plan section here; design and tests are in the linked document.
- [x] FC4.4 — [Smooth zoom, interface polish, installable app](fc4.4-polish-zoom-pwa.md): preview zoom steps evenly and animates (buttons ×1.25, wheel and pinch multiplicative around the pointer, own ease-out tween) and honors reduced motion; the FC4.1 interface follow-up with the radius and motion tokens; a PWA (manifest, iOS tags, precache-only service worker with no API caching, update prompt). The [plan](#fc44-plan--smooth-zoom-interface-polish-installable-app) is below; results are in the linked document. After the PR #20 review the viewer controls became a vertical icon-only pill with the Export menu opening left, and a Share… item uses the system share sheet; the owner confirmed these and the radius tiers 6 / 10 / 16 / 24 / full. Entry bundle 181.99 → 149.35 KiB gzip (−32.6 KiB, Base UI Select removed). Real iPhone install/offline, real trackpads and screen readers remain untested. Merged as #20.
- [x] FC4.5 — [Share the diagram as an image](fc4.5-share-image.md): a **Share image…** item in the Export menu opens a panel that makes a PNG in a social layout (Original, 3:4, 4:5, 1:1, 9:16) on the theme ground, with an optional caption and an off-by-default "Made with FlowCanvas" mark, and hands it to the system share sheet (Web Share API with files) so it can go to Xiaohongshu, Instagram or any other app. No server and no app APIs: the image never leaves the browser except through the sheet. Copy image and Download PNG where file sharing is unsupported. The [plan](#fc45-plan--share-the-diagram-as-an-image) is below; results are in the linked document. Entry bundle 149.82 → 150.97 KiB gzip (+1.15 KiB, within the ≤ 1.5 KiB target). Sharing on a real iPhone (including files with a title) remains untested. Merged as #22.

## Maintenance

- [x] Gallery route: retry a failed lazy chunk instead of blanking the app (#23).
- [x] Fix the WebKit flake in the preview pan-and-save test: the drag released mid-motion and started an inertia animation (#21).
- [x] Share one retryable loader and error boundary for lazy chunks (#24).
- [x] Fix WebKit timeouts in the library revision tests: the long tests are marked slow, the library status stays on one line so the tabs do not move, and the hidden progress spinner no longer animates (#25).

## Before public launch

Every planned stage through FC4.5 is merged, and no further stage is planned. These items are what remains before a public launch. Each one was recorded as open in the linked document; none of them is a known bug in the merged code.

### CI

- [ ] Confirm CI is green on `main` from `6a194ac` (#25) on. The push run for `51081e4` (FC4.5) never started, because GitHub refused the jobs over a failed account payment or spending limit; FC4.5 was tested in its PR and is included in the later runs.

### Worker API and D1 ([FC1.4](fc1.4-worker-api-hardening.md))

- [ ] Confirm Cloudflare native rate limits are available on the account, with distinct unused namespace IDs (14001 publish, 14002 read) and equivalent bindings in every deployed environment. A missing binding fails closed with 503.
- [ ] Check that only Cloudflare-controlled ingress reaches the Worker, so `CF-Connecting-IP` can be trusted and forwarding headers are never used.
- [ ] Audit legacy rows: a listing can show a legacy diagram that the detail check then refuses, because the listing does not inspect the full source and config.
- [ ] Under representative traffic, measure 429s, dependency errors and D1 rows read (search still scans public rows) before changing thresholds or adopting FTS, a tag table or cursor pagination. Check edge log retention.
- [ ] Keep the Worker API backward compatible, or add a client version the Worker can refuse with a clear message: after a deploy, old app versions keep running for days, for example an installed app left open or a user who chose Later on the update prompt ([FC4.4](fc4.4-polish-zoom-pwa.md)).

### Real devices and assistive technology

None of these can be done in the cloud environment where the stages were built; all are simulated or only checked by role, name and keyboard behavior in tests.

- [ ] Install on a real iPhone or iPad, and use it offline there (iOS has its own storage limits and evicts unused service-worker caches after some weeks). Also install on an Android device ([FC4.4](fc4.4-polish-zoom-pwa.md)).
- [ ] Share image through real share sheets on an iPhone, iPad and Android phone, to Xiaohongshu, Instagram, WeChat and Photos: whether each app takes the PNG at full size, and whether a file shared with a title still works (Share sends the file alone until this is tried). Also Safari's own user-activation check, real clipboard permission prompts for Copy image, and iOS memory with the largest Original images (up to 12 MP) ([FC4.5](fc4.5-share-image.md)).
- [ ] Real trackpads and touch screens: wheel, ctrl-wheel, Safari gestures and touch pinch on the preview ([FC4.4](fc4.4-polish-zoom-pwa.md)).
- [ ] Mobile editing on real phones and Android keyboards ([FC3.1](fc3.1-codemirror-editor.md), [FC3.3](fc3.3-editing-workflow.md)).
- [ ] Screen readers (VoiceOver, NVDA, TalkBack) on the editor, theme picker, switches, update toast, empty states, Export menu and Share image panel ([FC3.1](fc3.1-codemirror-editor.md), [FC3.3](fc3.3-editing-workflow.md), [FC4.1](fc4.1-chart-themes.md), [FC4.2](fc4.2-templates-gallery.md), [FC4.4](fc4.4-polish-zoom-pwa.md), [FC4.5](fc4.5-share-image.md)).

### Recorded trade-offs (decide whether to revisit)

- The first visit precaches about 4.2 MiB (about 1.4 MiB over the wire), also for someone who only opens one share link. Precaching only the entry and common diagram types is a possible later change ([FC4.4](fc4.4-polish-zoom-pwa.md)).
- FC3.3, FC4.1 and FC4.3 each went over their entry-bundle targets; these were accepted in review. The entry is 150.97 KiB gzip of the 220 KiB budget after FC4.5.

### FC3.1 plan — CodeMirror 6 editor

Baseline `c17d33e` (FC2.5 follow-up, PR #11). The per-keystroke numbers to beat are in [fc2.5-follow-up.md](fc2.5-follow-up.md#per-keystroke-cost-baseline-for-fc31).

#### Goals

1. Replace the controlled `<textarea>` with a CodeMirror 6 editor that has Mermaid highlighting, undo history, search, line numbers and comment toggling.
2. **Stop the whole-page re-render and the second commit on every keystroke.** CodeMirror owns the text. A keystroke updates CodeMirror's own DOM and does not touch React state. A short trailing timer then syncs the text once to the document model (`editCode` → `commitDraft`), which updates autosave, dirty state and the preview. The preview hook no longer publishes the `pending` state through `setState` from its layout effect. React already derives `pending` during render (`projectPreview`), so that publish only caused the second synchronous commit (FC2.5 follow-up, finding 2).
3. Keep every read of the document exact. Save, Save As, share links, the local library, publishing, discard prompts, navigation and reload must see the text that is on screen, even inside the sync delay.
4. Keep the entry bundle within budget. It is 172.24 KiB gzip now, against a 220 KiB budget.
5. Keep or improve accessibility, mobile editing, light/dark theming and keyboard shortcuts.

#### Scope and non-goals

In scope:
- Lazy-loaded CodeMirror 6 editor module, Mermaid stream highlighting, theme bound to the existing CSS variables.
- Edit buffer and flush points between the editor and the workspace controller.
- Preview scheduler change (no `pending` publish; the text delay moves into the edit buffer).
- End-to-end test helpers for a `contenteditable` editor, and migration of the 55 `toHaveValue` assertions. 48 of them are on the editor; the other 7 are on the Font Family field and stay as they are.
- `bench:keystroke` updated to measure both editors with the same method, and a before/after run on one host.

Not in scope:
- Autocomplete, inline Mermaid diagnostics or lint gutters, a Lezer grammar, formatting, Vim/Emacs keymaps, collaborative editing.
- Keeping the cursor, selection or undo history across reloads or document replacement.
- Memoizing the rest of the tree for the one commit that each pause still causes.
- Changing Mermaid render cost (FC2.5 finding 1), the config debounce, storage formats, Worker routes or the SVG trust boundary.

#### Design decisions

1. **CodeMirror owns the text; React gets it after a pause.** `src/editor/edit-buffer.ts` (DOM-free) keeps a thunk to read the editor text and one trailing timer (`EDIT_SYNC_DELAY = 120 ms`). A keystroke only re-arms the timer. It does not read the document, so the per-key cost does not grow with document length. When the timer fires, the buffer calls `onCodeChange(text)` once. There is no max wait, the same as FC2.3's preview debounce: continuous typing produces no commit and no Mermaid run until a pause.
2. **The preview's total delay stays at 150 ms.** The scheduler's text delay drops from 150 ms to 30 ms. Together with the 120 ms sync, the time from the last key to a Mermaid start is unchanged. Config edits keep 200 ms. Replacements keep 0 ms.
3. **Every read flushes first.** The workspace controller gets `bindPendingEdits(flush)`. A single `latest()` accessor flushes pending edits, then returns `workspaceRef.current`. It is used by `readDraft`, `commitDraft`, `confirmDiscardChanges`, the workspace-switch confirmation, `captureEditor` (at capture and at each check), `beginFileRead`, navigation, `popstate` and the share-load guard. So Ctrl+S 10 ms after a key saves that key. The editor also flushes on blur, `pagehide`, `visibilitychange` (hidden) and unmount. The buffer clears itself before committing, so a flush triggered from inside a commit is a no-op.
4. **External replacements reset the editor.** `CodeEditor` takes `value` and `docKey` (the document lineage). A new lineage (New, Open, example, library, gallery, share, return to local draft) replaces the editor state, which also clears undo history, so undo cannot bring back another document. A same-lineage value that differs from the editor while nothing is pending is applied as a change. When edits are pending, the editor's text is newer and wins.
5. **The preview publishes only `empty`, `ready` and `failed`.** `pending` is derived during render from the last published state, and the derived state matches what the scheduler holds internally. The exception is `empty`, which must be published because a blank edit drops the last-good image (FC2.3). A unit test replays random edit sequences and checks that the two always agree.
6. **Lazy loading is required.** Measured with esbuild (minified, gzip): state + view + commands = 87.2 KiB. The full set used here (with language and search) = 105.8 KiB. Static loading would put the entry near 278 KiB, over the 220 KiB budget. `components/CodeEditor.tsx` starts `import('../editor/codemirror')` when its module is evaluated, so the download overlaps the first render. Until it arrives, the code is shown read-only (`aria-busy`, "Loading editor…") and has no textbox role. If the import fails, a basic `<textarea>` that uses the same edit buffer takes over, with a visible notice. Target: entry growth ≤ 3 KiB.
7. **Theme by CSS variables.** `EditorView.theme` and the token classes (`classHighlighter` → `.tok-*`) use `--foreground`, `--primary`, `--muted-foreground` and similar variables. The `.dark` class switches the editor with no reconfiguration and no remount. Token colors must meet WCAG AA (4.5:1) on the editor surface in both themes.
8. **Accessibility.** The content element keeps role `textbox`, `aria-multiline`, `aria-label="Mermaid code editor"` and `id="mermaid-editor"`. A visually hidden description explains that Tab indents and that Escape then Tab moves focus on (CodeMirror's built-in tab-focus escape). The gutter stays `aria-hidden`. The editor has a visible focus ring. The search panel is CodeMirror's labelled panel.
9. **Mobile.** Font size is 16 px below the `md` breakpoint so iOS does not zoom (the textarea used `text-base md:text-sm`). `autocapitalize`, `autocorrect` and `spellcheck` are off. Switching to Preview unmounts the editor, and that flushes pending text first.
10. **Shortcuts.** App shortcuts (Mod-S, Shift-Mod-S, Mod-O, Mod-N, Shift-Mod-C) are not bound by CodeMirror and still bubble to the window listener. CodeMirror adds undo/redo (Mod-Z, Mod-Y, Shift-Mod-Z), Mod-/ (toggle `%%` comment), Tab/Shift-Tab (indent), Mod-F (search) and the default cursor keys. The README lists them.
11. **Ownership rules.** Runtime imports of `@codemirror/*` happen only in `editor/codemirror.ts`. `editor/mermaid-tokens.ts` may use type-only imports. `editor/codemirror.ts` is reached only through the dynamic import in `components/CodeEditor.tsx`. `editor/edit-buffer.ts` is DOM-free. `tests/unit/architecture.test.ts` checks all of these.
12. **Tests treat the editor as an editor.** `tests/e2e/editor-helpers.ts` provides `editor(page)` (a role locator), `fillEditor` (Playwright `fill` on the `contenteditable`, checked in all three engines) and an `expect` matcher, `toHaveEditorText(text)`. The matcher reads `.cm-line` elements, ignores widgets and placeholders, and fails if CodeMirror has left part of the document unrendered (`.cm-gap`), so it never compares a partial text. The basic-textarea fallback is read through `value`. Tests that read `localStorage` straight after typing poll, or flush with a blur.

#### Steps

1. Add `@codemirror/state`, `view`, `commands`, `language`, `search` and `@lezer/highlight`. Write `editor/mermaid-tokens.ts` and `editor/codemirror.ts` (extensions, theme, a11y attributes, mount/replace/destroy API). Measure the entry and editor chunks.
2. Write `editor/edit-buffer.ts`, add `bindPendingEdits` and `latest()` to the workspace controller, and make the publish path read through `readDraft()`.
3. Write `components/CodeEditor.tsx` (lazy load, loading and fallback states, buffer, flush events, external sync) and replace the `Textarea` in `EditorPanel`.
4. Make the preview scheduler publish only `empty`/`ready`/`failed`, and split the delay (30 ms render + 120 ms sync).
5. Add the theme tokens, mobile attributes and the README shortcut list.
6. Add the end-to-end helpers, migrate the existing specs, add `tests/e2e/editor.spec.ts` tagged `@editor`, and run `@editor` in Firefox and WebKit as well (Playwright config and CI matrix).
7. Update `bench:keystroke` so it measures either editor. Run it on `c17d33e` and on the branch on one host, unthrottled and at 4×. Record the results in `docs/fc3.1-codemirror-editor.md`.

#### Test cases

Unit (`node --import tsx --test tests/unit/*.test.ts`):
- Edit buffer: no commit before the delay; each edit re-arms the timer; one commit after a pause, holding the newest text; the text is read once per flush, not once per edit; `flush()` commits at once and cancels the timer; `flush()` with nothing pending does nothing; `discard()` drops pending text; a flush started from inside a commit does not commit twice.
- Preview scheduler: after `ready`, a same-lineage edit publishes nothing synchronously; a blank edit publishes `empty`, and the next edit has no fallback image; `ready`/`failed` are still published; over 200 seeded random sequences (edits, blanks, replacements, config edits, completions, failures), `projectPreview(lastPublished, doc)` equals the scheduler's internal state; the text delay is 30 ms; `EDIT_SYNC_DELAY` plus the text delay is 150 ms.
- Mermaid tokens: `%%` comments, `%%{init}%%` directives, diagram keywords at the start of a line, block keywords (`subgraph`/`end`/`participant`…), quoted strings, `|edge labels|`, arrows (`-->`, `-.->`, `==>`, `->>`, `--x`, `<-->`), numbers; unknown text stays unstyled.
- Architecture: the CodeMirror ownership rules (decision 11); no static importer of `editor/codemirror.ts`; the buffer and tokens are DOM-free.

End-to-end (`tests/e2e/editor.spec.ts`, `@editor`, run on Chromium, Firefox and WebKit):
1. A burst of 12 keys at 30 ms writes the draft to `localStorage` at most once, after the pause. Today it writes 12 times.
2. Typing, then Ctrl+S within 20 ms downloads a file that contains the last key (`@download`).
3. Typing, then reload within 20 ms restores the text (`pagehide` flush).
4. Typing in a shared copy, then Back within 20 ms keeps the text in the shared copy's tab storage and leaves the local draft unchanged.
5. Loading an example replaces the text, and undo does not bring back the previous document. Undo and redo inside one document update the preview.
6. Ctrl+Shift+C straight after typing copies a link that decodes to the typed text.
7. Accessibility: role `textbox` with name "Mermaid code editor", `aria-multiline="true"` and a description; Tab inserts indentation; Escape then Tab moves focus to the next control; a focus ring is visible.
8. Theme: a keyword's computed color differs between light and dark, the editor node is the same before and after the toggle, and the token/background contrast is ≥ 4.5:1 in both themes.
9. Mobile (Pixel-class viewport with touch): font size ≥ 16 px, `autocapitalize="off"`, and typing then tapping Preview renders the typed text.
10. Lazy loading: while the editor chunk is held, the read-only loading state shows the code and no textbox exists; after release the editor mounts with the same text. If the chunk fails, the fallback textarea edits, saves and previews.
11. Ctrl+F opens CodeMirror's search panel inside the editor.

Migrated specs: every existing case passes unchanged in intent, with `toHaveValue` on the editor replaced by `toHaveEditorText` and textarea selectors replaced by the role locator.

#### Acceptance criteria

- `npm run lint`, the unit tests and `npm run build:check` pass. Entry gzip ≤ 175.3 KiB (baseline + 3 KiB). The editor chunk size is recorded.
- Chromium passes the full end-to-end suite. Firefox and WebKit pass every `@download` and `@editor` test. Nothing is skipped, retried or loosened to get there.
- `npm run bench:keystroke` (10 rounds unthrottled and 5 rounds at 4×), run with the same script on `c17d33e` and on the branch on one host:
  - React commits during a keystroke: 0 (baseline: 2, both synchronous). `app`/`editor`/`viewer` Profiler time per key: 0.
  - After the burst: one app commit for the sync plus the preview result. Baseline: the result commit only, but 40 commits during the burst.
  - `handler` and `frame` p50 at 4× no worse than baseline. Long tasks inside keystroke windows no more than baseline.
  - Results recorded in `docs/fc3.1-codemirror-editor.md` and the PR.
- Save, Save As, share, library, publish, discard prompts, navigation and reload all see the on-screen text (cases 2–6).

#### Risks

- **Unsynced text when the tab is killed.** Pending text lives only in CodeMirror for up to 120 ms after the last key, or for the length of an unbroken typing burst. The flushes on blur, `pagehide`, `visibilitychange` and every read cover normal exits. A crash in the middle of a burst can lose that burst. Before FC3.1 each key was persisted. Accepted, and documented.
- **`contenteditable` differs between engines** (IME, autocorrect, Android keyboards, `fill` in tests). Mitigation: `@editor` runs on all three engines. CodeMirror handles composition itself. Real-device mobile testing stays a follow-up, as in FC2.5.
- **The lazy chunk can fail to load** (offline, or a stale deploy). Mitigation: the textarea fallback, covered by case 10.
- **The test matcher depends on CodeMirror's DOM** (`.cm-line`, `.cm-gap`). It fails loudly instead of passing on a partial read. Upgrades may need it updated.
- **Browser find (Ctrl+F) cannot see unrendered lines in long documents.** CodeMirror's search panel replaces it inside the editor.
- **Screen readers announce a `contenteditable` differently from a textarea.** Mitigation: CodeMirror's ARIA support, the explicit description and keyboard escape. Not yet checked with a real screen reader. That is a follow-up.
- **Benchmark comparability.** The two editors receive input differently. Both revisions run the same script on one host, and the per-key window and keys stay as in FC2.5.

### FC3.2 plan — Keep typing responsive while large diagrams render

Baseline `d259de0` (FC3.1, PR #12). This addresses FC2.5 finding 1: Mermaid renders in one long main-thread task, and a key typed while it runs waits until it ends.

#### Baseline

`npm run bench:typing` (`scripts/bench-typing.mjs`, added with this plan) types the way people do. It sends three keys 60 ms apart, then pauses 250 ms, six times (18 keys). The pause is longer than the 150 ms from last key to render start, so each pause can start a render. Flowcharts have labelled nodes (`N1[Node 1] --> N2[Node 2]`).

Columns:
- **render**: Mermaid execution of one settled render (initialize + render, between two marks added only to the benchmark build).
- **starts**: Mermaid executions caused by the pattern, including the final one. The ideal is 1.
- **key delay**: keydown event timestamp → keydown capture listener, so how long the key waited for the main thread.
- **blocked**: keys that waited more than 100 ms.

Host: Intel Xeon @ 2.10 GHz with 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88, Mermaid 11.14.0. 3 rounds, 54 keys per row; times in ms.

| Nodes (chars) | 1× render p50 | 1× starts | 1× key delay p95 / max | 1× blocked | 4× render p50 | 4× starts | 4× key delay p95 / max | 4× blocked |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 40 (1,144) | 198 | 6 | 39 / 43 | 0/54 | 1,004 | 6 | 822 / 906 | 15/54 |
| 120 (3,622) | 496 | 6 | 429 / 445 | 15/54 | 2,570 | 6 | 2,444 / 2,729 | 30/54 |
| 250 (8,042) | 978 | 6 | 907 / 923 | 15/54 | 5,131 | 5 | 4,771 / 5,416 | 27/54 |
| 500 (16,542) | 2,122 | 6 | 2,069 / 2,237 | 27/54 | 10,949 | 4 | 11,559 / 12,282 | 37/54 |

Every short pause starts a render that nobody asked to see yet. On a slow device even a 40-node diagram freezes typing for about a second, and a 500-node diagram for up to 12 seconds, again at every pause. The render itself cannot be split or moved off the main thread: Mermaid needs DOM layout, and an abort cannot interrupt a running task (FC2.5).

#### Goals

1. **A render starts only after the user has paused at least as long as the render will take.** On this host, typing with ordinary short pauses should start no render while the keys arrive, so no key is delayed by Mermaid.
2. **Diagrams that are too slow for live preview stop rendering automatically.** The user gets a clear "Render now" action instead of freezes several seconds long at every pause.
3. **A freeze that does happen is announced before it starts.** The page shows that a large diagram is rendering before the long task blocks painting.
4. **Small diagrams behave exactly as today:** 150 ms from last key to render start, and no new UI.
5. Keep every read exact (FC3.1). Export still requires a render of the current text, and no stale image can be exported.

#### Scope and non-goals

In scope:
- Measuring each preview render's Mermaid execution time.
- A render delay that adapts to that measured cost.
- A start gate that skips a render when the user is typing at the moment it would start.
- A paused-preview mode with a Render now button and shortcut.
- The large-render hint.
- `bench:typing`, and before/after runs on one host.

Not in scope:
- Making Mermaid faster: no `htmlLabels` change, no layout engine change, no worker, iframe or `OffscreenCanvas` rendering, no splitting of Mermaid's task.
- Predicting the cost of a document before its first render. Opening, loading or sharing a document still renders it once at once, as today.
- Changing the edit sync (120 ms), storage, the export path or the SVG trust boundary.
- A user setting to turn live preview off. Paused mode is automatic only.

#### Design decisions

1. **Measure the cost where it happens.**
   - `renderMermaid(code, config, kind, options)` takes an options object: `signal`, `shouldStart` and `onMeasured`.
   - It times `mermaid.initialize` + `mermaid.render` with `performance.now()`. Queue wait and the chunk import are excluded.
   - It reports the time through `onMeasured(ms)` after a successful render.
   - PNG export renders are not reported, because they use a different config and are not previews.
2. **The cost belongs to the document lineage.**
   - The scheduler keeps `cost`, the last successful preview render's execution time for the current lineage.
   - A failed render leaves `cost` unchanged, because syntax errors fail early and would understate it.
   - A new lineage (New, Open, example, library, gallery, share, return to local draft) resets `cost` to unknown and renders at once, as today.
3. **Adaptive quiet time.** The required pause from last key to render start is `quiet = clamp(cost, 150, 1500)` ms; an unknown cost counts as 150.
   - Text edits wait `max(30, quiet − EDIT_SYNC_DELAY)` after the sync.
   - Config edits wait `max(200, quiet − EDIT_SYNC_DELAY)`.
   - Below 150 ms of cost the delays are today's 30 ms and 200 ms, so small diagrams are unchanged.
   - Effect on this host: 120 nodes at 1× need a pause of about 0.5 s, and 40 nodes at 4× need about 1 s. The 250 ms pauses in the benchmark start no render until the typing stops.
4. **Start gate.** The scheduler gets the editor's `EditorSync` (`isPending`, `subscribe`) and passes `shouldStart: () => !isPending()` to the renderer.
   - The gate is checked after the queue takes the job and Mermaid has loaded, immediately before `mermaid.initialize`.
   - If the user is typing at that moment, the render is skipped: it returns `null` like a cancelled render, and the state stays `pending`.
   - Usually the next sync submits a newer document anyway. If that sync produces no change (typed, then deleted back to the same text), the scheduler re-arms the same request when `isPending` turns false. So the preview can never stay pending.
5. **Paused preview.** When `cost ≥ 2000` ms, the lineage switches to paused.
   - Edits and config changes update the document, autosave and dirty state, but schedule no render.
   - The viewer keeps the last image as the fallback (the existing pending style), disables export as it does for any stale preview, and shows a status bar: "Live preview paused · this diagram takes about N s to render · Render now".
   - Render now, or Mod-Enter in the editor, flushes pending edits and renders at once.
   - The mode returns to automatic when a successful render costs under 1500 ms. The gap between the two thresholds stops it from flip-flopping.
   - A new lineage starts automatic.
   - Effect on this host: 500 nodes at 1× and 120+ nodes at 4× are paused; everything else stays live.
6. **Announce long renders before they block.** When the expected cost (the lineage's `cost`) is at least 500 ms, the scheduler waits one painted frame (`requestAnimationFrame`, then a 0 ms timeout) before calling the renderer. The pending pill reads "Rendering large diagram…" with no fade-in, so it is on screen during the freeze. The wait goes through the injected `later`, so the scheduler stays DOM-free and unit-testable.
7. **One extra published value, published rarely.** The scheduler publishes `{ cost, paused }` through a second callback, and only when the rounded-to-100 ms cost or the mode changes. `useMermaidRender` returns it next to the preview state. FC3.1's zero commits per keystroke stays.
8. **Mod-Enter.**
   - It is bound in `editor/codemirror.ts` ahead of the default keymap, through a callback. This replaces CodeMirror's `insertBlankLine` on Mod-Enter; Enter still inserts a line.
   - It works in both modes. In automatic mode it renders the current text at once.
   - The README shortcut list gains it.
9. **Ownership.**
   - Timing lives in `utils/mermaid-render.ts`.
   - Delay, gate, mode and hint decisions live in `utils/preview.ts`, which stays DOM-free and has injected clock and frame functions.
   - UI lives in `MermaidViewer.tsx`.
   - The architecture rules stay as they are; the scheduler gains no DOM access.
10. **Tests make rendering slow on purpose.** End-to-end tests for this feature slow Mermaid down with an init script that wraps `SVGGraphicsElement.prototype.getBBox` (which Mermaid calls while laying out labels) in a busy-wait. That gives real, controllable main-thread blocking without production debug hooks. Step 1 confirms the call count per node, so the stub can be calibrated.

#### Steps

1. Add the `renderMermaid` options and timing. Calibrate the `getBBox` stub against the measured cost.
2. Add the scheduler's cost tracking, adaptive delays, start gate, resume on `isPending → false`, paused mode with hysteresis, the painted-frame wait, and the `{ cost, paused }` channel. Then wire `useMermaidRender` and `AppLayout` to `EditorSync`.
3. Add the viewer UI: paused status bar with Render now, the "Rendering large diagram…" pill state, and Mod-Enter in the editor. Update the README shortcuts.
4. Add a `waitForPreview(page)` e2e helper that renders when the preview is paused. Use it wherever a test waits for export readiness on a large diagram, so a slow CI runner that crosses a threshold changes the path, not the result.
5. Add `tests/e2e/large-diagram.spec.ts` (tagged `@editor`, so it also runs in Firefox and WebKit).
6. Update `bench:typing` to press Render now in paused rows and to report paused rows. Add a 10-node row. Run it on `d259de0` and on the branch on one host, unthrottled and at 4×. Rerun `bench:render` and `bench:keystroke` to show what changed and what did not. Record everything in `docs/fc3.2-large-diagrams.md`.

#### Test cases

Unit (`tests/unit/preview.test.ts`, injected clock and frame functions):
- Unknown or sub-150 ms cost: text delay 30 ms and config delay 200 ms (today's values).
- Cost 600 ms: text delay 480 ms. Cost 1400 ms: config delay 1280 ms. Cost 1800 ms: quiet capped at 1500 ms.
- A failed render does not change the cost. A new lineage resets it and renders with delay 0.
- The gate:
  - Typing pending at start: the renderer is never called, and the state stays pending.
  - The edit then syncs with the same text: one render follows when typing stops.
  - The edit syncs with new text: only the new text renders.
- Paused mode:
  - Entered at a 2000 ms cost.
  - While paused, edits and config changes schedule nothing.
  - `renderNow()` renders at once, flushing first.
  - A 1400 ms result returns to automatic; a 1700 ms result stays paused.
  - A new lineage starts automatic.
- The painted-frame wait runs only when the expected cost is at least 500 ms.
- `{ cost, paused }` is published only on a change. 50 edits at a constant cost publish nothing.
- The FC3.1 seeded random-sequence test still holds (`projectPreview(lastPublished, doc)` equals the scheduler's state), extended with gate skips, pause and resume.
- Architecture: `preview.ts` stays DOM-free; Mermaid is imported only in `mermaid-render.ts`.

End-to-end (`tests/e2e/large-diagram.spec.ts`; the slowdown comes from the `getBBox` stub):
1. With about 600 ms of cost, the 3-keys-and-250-ms pattern starts no render until typing stops. Then exactly one render starts, and no key waits more than 100 ms.
2. Typing continuously at the moment a render is due skips it. Typing a key and deleting it again still produces a ready preview, with no stuck pending state.
3. With a cost of at least 2000 ms, the status bar appears and export is disabled. Further edits start no render. Render now renders the on-screen text (including the last key typed 20 ms earlier), and then export downloads it (`@download`).
4. Mod-Enter renders in paused mode. In automatic mode it renders at once. Enter still inserts a line.
5. Removing the stub after a pause and rendering again returns to automatic. Loading an example starts automatic and renders at once.
6. With a cost of at least 500 ms, "Rendering large diagram…" is visible in a screenshot taken during the render (the pill is painted before the long task).
7. Small diagram (no stub): last key → render start is still 150 ms ± timer slack, and no status bar or large-render text appears.
8. Mobile: the paused bar and Render now work in the Preview tab.

Existing specs pass unchanged in intent. Waits on large diagrams go through `waitForPreview`.

#### Acceptance criteria

- `npm run lint`, the unit tests and `npm run build:check` pass, with entry growth ≤ 1 KiB gzip.
- Chromium passes the full end-to-end suite. Firefox and WebKit pass every `@download` and `@editor` test. Nothing is skipped, retried or loosened.
- `bench:typing`, run on `d259de0` and on the branch on one host (3 rounds, at 1× and 4×):
  - Rows whose cost is between 150 ms and 2000 ms: starts = 1, and at most 1 of 54 keys blocked over 100 ms. Today 120 nodes at 1× start 6 renders with 15/54 keys blocked, and 40 nodes at 4× start 6 with 15/54.
  - Paused rows: no render while typing, and 0/54 keys blocked.
  - The 10-node row: starts and key delays unchanged within noise.
- `bench:keystroke`: unchanged within noise (0 commits per keystroke).
- `bench:render`: small-diagram scenarios unchanged. The large-diagram scenarios show the longer, intended debounce.
- Results recorded in `docs/fc3.2-large-diagrams.md` and the PR.

#### Risks

- **Large previews arrive later.** With 1 s of cost the image appears about 1 s after the user stops typing, instead of 150 ms. That is intended: before, it arrived sooner but froze the keyboard. The pill shows a render is due.
- **Paused mode needs a click.** Users of large diagrams on slow devices must press Render now (or Mod-Enter) to see changes or export. The status bar says why and how long a render takes.
- **Device speed changes thresholds.** The same diagram can be live on a desktop and paused on a phone. That is the point, but CI runners are slower than development machines; mitigated by `waitForPreview`.
- **The first render of a new lineage is not predicted.** Opening a huge file still freezes once. Prediction is a follow-up.
- **Mod-Enter replaces CodeMirror's `insertBlankLine`.** It is documented in the README.
- **The `getBBox` stub depends on Mermaid internals.** If an upgrade stops calling `getBBox`, the calibration check in step 1 fails loudly rather than letting tests pass without blocking.
- **Benchmark comparability.** Timing depends on the host, so both revisions run on one host one after the other, as in FC3.1.

### FC3.3 plan — Editing workflow and mobile

Baseline `ad56eb7` (FC3.2, PR #15). Entry bundle 174.74 KiB gzip on this host.

#### Baseline

What `main` does today, item by item:

1. **Desktop split.** The handle between editor and preview can be dragged, but the width is lost on reload. The panels are also sized with numbers (`defaultSize={35}`, `minSize={20}`). In `react-resizable-panels` 4, numbers mean pixels, not percentages. The 35/65 start only looks right because the library normalizes the two defaults, and the editor can be dragged down to 20 px.
2. **Mobile editing.** Code and Preview are separate views. Switching keeps the undo history, selection and scroll (FC3.1 follow-up). Nothing else is tuned for phones:
   - long lines scroll sideways;
   - the on-screen keyboard can cover the bottom of the editor on Android, because the layout keeps its full height;
   - the Code/Preview buttons are about 28 px tall;
   - a syntax error is invisible while the Code view is open;
   - Android keyboards have no undo key, and there is no undo outside the keyboard.
3. **Quick insert.** There is none. The only source of ready-made text is Examples, which replaces the whole document with a new one (new lineage, discard prompt, undo history cleared).
4. **Shortcuts.** File, share, editor and Render now (Mod-Enter) shortcuts exist. Zoom in, zoom out, fit and switching between code and preview have none.
5. **Full-screen preview.** None.
6. **Restored view.** Reload restores the draft only. The split width, side tab (Editor/Config/Local), preview zoom and the mobile Code/Preview choice all reset. The viewer also re-fits after every render, so a manual zoom is lost at the next keystroke pause.

#### Goals

1. The desktop split width survives a reload, and the panels are sized in percentages with a usable minimum.
2. Editing on a phone needs no sideways scrolling. The keyboard does not cover the text on browsers that support it. Touch targets in the top bar are at least 36 px. An error is visible from the Code view. Undo and redo are reachable without a keyboard.
3. A user can start a diagram of a chosen type, and insert common syntax for the current diagram type, from the menu. Inserting edits the current document: it keeps the file name, library link and undo history, and one undo removes it. Text typed just before an insert is committed first and is never lost or merged into the insert.
4. Zoom in, zoom out, fit, switching between code and preview, and full-screen preview have shortcuts. They do not take over the browser's page zoom.
5. The preview can fill the window, and Escape, a button or the shortcut leaves it.
6. A reload restores the split width, side tab, preview zoom and mobile view.
7. No new toolbar. New actions go into the existing menu and mobile sheet, or into the viewer's existing control group. Typing stays as cheap as in FC3.1/FC3.2: no React commit per keystroke.

#### Scope and non-goals

In scope:
- A versioned view-state record in `localStorage`, read and written only through `utils/persistence.ts`.
- Percentage sizing for the split, saved when a drag ends.
- A zoom mode in the viewer: fit (today's behavior) or a manual scale that renders keep.
- Mobile: line wrapping, `interactive-widget=resizes-content`, larger top-bar targets, an error marker on the Preview button, and an Edit section (Undo, Redo) in the mobile sheet.
- Starters for 8 diagram types, context snippets for those types, and an Insert section in the menu and sheet.
- A command channel from the app to the mounted editor (insert, undo, redo, focus) that waits for the editor when it is not mounted.
- Shortcuts for zoom, fit, view switch and full screen, and full-screen preview.
- Unit and end-to-end tests, README shortcut list.

Not in scope:
- Autocomplete, snippet tab-stops beyond selecting one field, user-defined snippets.
- A symbol row above the phone keyboard (a toolbar; principle 7).
- Saving the preview pan position, the cursor or the editor scroll across reloads.
- Restoring full screen after a reload.
- Real-device and screen-reader testing (follow-up, as in FC3.1 and FC3.2).
- Changes to rendering, storage formats of documents, export or the Worker.

#### Design decisions

1. **One view-state record.** `flowcanvas.view.v1` in `localStorage`: `{ v: 1, split, sideTab, zoom, mobileView }`.
   - `split` is the editor's share of the width in percent, 20–80. `sideTab` is `code`, `config` or `local`. `zoom` is `"fit"` or a scale from 0.1 to 10. `mobileView` is `editor` or `preview`.
   - `parseViewState` checks each field on its own. A bad field falls back to its default (35, `code`, `fit`, `preview`) without discarding the others. Unknown versions and unreadable JSON give all defaults.
   - It is global, not per document or per tab: it describes the workspace. Shared copies use it too.
   - A failed write is ignored. View state is a convenience and never raises the autosave warning.
   - `hooks/useViewState.ts` reads it once, keeps the current value in a ref and writes on each change. Split, tab and mobile view change only on user actions. Zoom is written at most once per 250 ms. Nothing is written per keystroke.
2. **Split in percentages.** The panels get ids (`editor`, `preview`), `defaultLayout` from the saved split, and `minSize="20%"` on both. `onLayoutChanged`, which the library calls when a drag or keyboard resize ends, saves the editor's percentage. The full-screen and mobile layouts do not mount the group, so they never overwrite it.
3. **Zoom mode.** The viewer keeps `fit` or `manual`.
   - `fit` is today's behavior: fit after each new image and after a resize.
   - Any user zoom or pan (buttons, shortcuts, wheel, pinch, drag) switches to `manual`. In `manual`, new images and resizes keep the current transform, so a zoom survives typing.
   - Fit (button or shortcut) returns to `fit`.
   - The saved value is `"fit"` or the manual scale. On mount with a saved scale, the first image is centered at that scale instead of fitted. The pan position is not saved.
   - The viewer remounts on the mobile switch and on full screen; it reads the current mode from the view state each time, not the value from page load.
4. **Editor commands.** `editor/commands.ts` (DOM-free) holds a channel: `run(command)` and `bind(handler)`. Commands are `insert` (a snippet or starter), `undo`, `redo` and `focus`.
   - If no editor is bound (Config or Local tab, mobile Preview view, editor chunk still loading), the app first shows the code (Editor tab, mobile Code view) and the command waits. The editor runs it when it binds. Only the latest waiting command is kept.
   - `applyEdit(buffer, apply)` is the one way a command changes text: `buffer.flush()` (commit typed text), then the edit, then `buffer.flush()` again (commit the insert at once, so autosave and the preview do not wait for the sync delay).
   - In CodeMirror the insert is its own undo step (`isolateHistory`), so one undo removes it and never removes typed text with it. It is a user edit, not an external replacement, so the document lineage and undo history stay.
   - The basic fallback textarea supports insert through the same plan (`setRangeText`). Undo and redo there use `document.execCommand`, best effort.
5. **Snippets are data and pure functions.** `editor/snippets.ts` (DOM-free, no CodeMirror imports):
   - `STARTERS`: flowchart, sequence, class, state, entity–relationship, Gantt, pie and mindmap. Each is a small valid diagram.
   - `SNIPPETS[kind]`: 3–6 entries per kind (for example node, decision, link with label, subgraph, class style for flowcharts; message, reply, note, loop, alt for sequences). Each entry has `text` and the part to select after inserting, so typing replaces the placeholder. A comment snippet is offered for every kind.
   - `detectDiagramKind(code)` reads the first line that is not blank, a `%%` comment or front matter.
   - `planInsertion(doc, head, snippet)` returns `{ from, to, insert, selection }`. Snippets are whole lines. They go on a new line after the cursor's line, or replace the cursor's line when it is blank. Each line gets the indentation of the nearest content line, or 4 spaces (or the next line's indentation) below the diagram header. An empty document gets the snippet as is.
   - `planStarter(doc, starter)` replaces the whole text. With an empty document this is a plain insert. With content, it is one undoable edit in the same document. The Insert section says so, and a status message says Undo restores the text.
6. **Insert in the menu.** The Tools section of the menu and mobile sheet gains **Insert**, a disclosure like Examples. It lists "Syntax · {kind}" snippets for the detected kind, then "New diagram" starters. With no detected kind, only starters and the comment snippet are listed. Examples stay as they are: they open a new document. On the mobile sheet, focus goes to the editor after an insert, not back to the menu button.
7. **Mobile.**
   - Below `md`, the editor wraps lines (`EditorView.lineWrapping`). The editor already remounts across the breakpoint, so the option is set at mount.
   - The viewport meta gets `interactive-widget=resizes-content`, so Chrome on Android shrinks the layout above the keyboard. iOS ignores it; CodeMirror keeps the caret in view there.
   - The Code/Preview buttons and the menu button are at least 36 px tall.
   - When the Code view is open and the preview has failed, the Preview button shows a dot, and its accessible name gains ", has an error".
   - The mobile sheet gets an Edit section first: Undo and Redo. They are always enabled, because tracking undo depth would mean a React update per keystroke.
8. **Shortcuts.** Mod-plus/minus/0 stay with the browser's page zoom, which people with low vision rely on. The new shortcuts use Alt (Option on macOS), matched by physical key (`event.code`) so Option's character layer does not matter. Alt with Ctrl or Meta (AltGr) is ignored.
   - `Alt+=` zoom in, `Alt+-` zoom out, `Alt+0` fit (numpad keys too).
   - `Alt+P` switches view: on narrow screens between Code and Preview; on desktop it moves focus between the editor and the preview.
   - `Alt+Enter` toggles full-screen preview. `Escape` leaves it.
   - Alt with F, E, V, S, B, T or H is avoided, because browsers open menus with those keys. CodeMirror binds none of the chosen keys.
   - The listener lives in `AppLayout`, which exists only on the editor route. It skips events already handled (`defaultPrevented`), so the editor's own keys keep working. The viewer buttons get `aria-keyshortcuts` and the shortcut in their title.
9. **Full-screen preview.**
   - A button in the viewer's existing zoom group (Full screen / Exit full screen).
   - The app renders the preview alone, filling the window above everything else, with the same controls. The editor unmounts (its text is flushed and its undo history kept, as on the mobile switch). The preview remounts and fits or keeps the manual scale (decision 3).
   - Where the Fullscreen API is available, the page also asks the browser for full screen. If the browser leaves full screen (its own Escape or gesture), the app leaves it too. If the request fails, the app still fills the window.
   - The state is not saved.
10. **Ownership.** Web Storage stays in `utils/persistence.ts`. `editor/snippets.ts` and `editor/commands.ts` are DOM-free and do not import CodeMirror. `requestFullscreen`/`exitFullscreen` are used only in `components/AppLayout.tsx`. `tests/unit/architecture.test.ts` checks all of these.

#### Steps

1. View state: `parseViewState`, `loadViewState`, `persistViewState` in `utils/persistence.ts`; `hooks/useViewState.ts`; wire the side tab and mobile view in `App`, the split in `AppLayout` (percentages, ids, `onLayoutChanged`).
2. Zoom mode in `MermaidViewer`: fit/manual, restore on mount, write through the view state.
3. `editor/snippets.ts` and `editor/commands.ts` with unit tests. Bind the channel in `CodeEditor` (CodeMirror and fallback), add `insert`, `undo`, `redo` to `editor/codemirror.ts`.
4. Insert section in the menu and sheet; Edit section on mobile; app wiring to show the code before a command.
5. Mobile: line wrapping, viewport meta, target sizes, the Preview error marker.
6. Shortcuts and full-screen preview in `AppLayout` and `MermaidViewer`. README shortcut list.
7. End-to-end tests in `tests/e2e/workflow.spec.ts` (new), tagged `@editor` where they type or insert, so Firefox and WebKit run them too.
8. Run lint, unit, `build:check`, the three end-to-end projects and `bench:typing` (on `ad56eb7` and on the branch, one host). Record results in `docs/fc3.3-editing-workflow.md`.

#### Test cases

Unit:
- `parseViewState`: valid record; each bad field falls back alone; split outside 20–80 and zoom outside 0.1–10 are rejected; wrong version or bad JSON gives all defaults.
- `detectDiagramKind`: `graph`/`flowchart` with directions, `sequenceDiagram`, `classDiagram`(`-v2`), `stateDiagram`(`-v2`), `erDiagram`, `gantt`, `pie`, `mindmap`; leading blank lines, `%%` comments and title front matter are skipped; unknown text gives `null`.
- `planInsertion`: empty document; cursor on a content line (inserted after it with that line's indentation); cursor on a blank line (replaced); cursor on the header (4 spaces or the next line's indentation); multi-line snippet keeps its inner indentation; cursor in the middle of a line still inserts after the line; the selection covers the placeholder; CRLF-free output.
- `planStarter`: replaces the whole text; cursor at the end.
- Every starter is detected as its own kind, and every snippet of a kind, inserted into that kind's starter, passes `prepareMermaidSource`.
- Commands: a command run with no handler waits and runs once on bind; only the latest waits; `applyEdit` commits pending text before the edit and commits the edit after it; with nothing pending it commits only the edit.
- Architecture: the rules in decision 10.

End-to-end (Chromium; the `@editor` cases also in Firefox and WebKit):
1. Dragging the split handle and reloading keeps the width within 1 %. The editor cannot be dragged below 20 %.
2. Choosing the Config tab, zooming the preview in and reloading restores the Config tab and the zoom scale. Fit then reload restores fit. A new render after a manual zoom keeps the scale.
3. Mobile (Pixel-class, touch): Code view and reload restores Code view; long lines wrap; the top-bar buttons are at least 36 px tall; a syntax error puts the marker on Preview; Undo and Redo in the sheet undo and redo typed text.
4. Insert (`@editor`): in a flowchart, Insert → Node adds a line after the cursor line with the label selected; typing replaces the label; one undo removes only the insert. Typing then inserting at once keeps the typed text in the draft and the insert after it. A starter on a non-empty document replaces it, keeps the file name, and undo restores the text. Insert from the Config tab switches to the Editor tab and inserts. On mobile, Insert from the Preview view switches to Code and inserts.
5. Shortcuts (`@editor`): with the editor focused, Alt+= and Alt+- change the preview scale without typing a character; Alt+0 fits; Alt+P moves focus to the preview and back; on mobile Alt+P switches views; Ctrl/Cmd+= is not intercepted.
6. Full screen (`@editor`): the button and Alt+Enter show only the preview, filling the window; Escape, the button and Alt+Enter leave it; the editor text and undo history are intact afterwards; export works in full screen.

Existing specs pass unchanged in intent.

#### Acceptance criteria

- `npm run lint`, the unit tests and `npm run build:check` pass. Entry growth ≤ 3 KiB gzip (snippet data is in the entry because the menu lists it).
- Chromium passes the full end-to-end suite. Firefox and WebKit pass every `@download` and `@editor` test. Nothing is skipped, retried or loosened.
- `bench:typing` on `ad56eb7` and on the branch, one host, unthrottled and at 4×: starts and blocked keys unchanged within noise. The typing path is not changed by this work.
- Results recorded in `docs/fc3.3-editing-workflow.md` and the PR. The PR states that real-device and screen-reader testing were not done.

> **Recorded after review (PR #16).** The entry growth target was missed. The first version was +3.31 KiB (0.31 over). The review fixes (scoped shortcuts, starters as new documents, zoom reset per document, focus after full screen) brought it to **+3.73 KiB (178.47 vs 174.74 KiB gzip), 0.73 KiB over**. The overrun was kept rather than cutting icons or accessible labels; the 220 KiB budget is unaffected. The breakdown is in [fc3.3-editing-workflow.md](fc3.3-editing-workflow.md#bundle).

#### Risks

- **Alt shortcuts and keyboard layouts.** Matching physical keys avoids Option's character layer on macOS, but on some layouts `=` or `-` are elsewhere. Alt+P is a mnemonic only on QWERTY-like layouts. The buttons remain, and the README names the keys.
- **Alt+= / Alt+- in text.** On macOS, Option+= types `≠` and Option+- types `–`. With the editor focused these keys now zoom instead. Documented.
- **Starters replace text without a prompt.** They are one undo step and keep the document, and the menu says so. On Android, Undo is in the sheet.
- **Insert edits the current document only through the editor.** If the editor chunk never loads, the fallback textarea takes the insert. Undo there depends on the browser.
- **`interactive-widget` support varies.** Chrome on Android honors it; iOS Safari and Firefox do not yet. Where it is ignored, behavior is today's.
- **Browser full screen differs between engines.** The app's own full-window layout is the part that is tested; the Fullscreen API call is best effort and its failure is ignored.
- **Manual zoom now persists across renders.** A diagram that grows may extend past the view; Fit (button or Alt+0) brings it back. This is the trade for not losing the zoom at every pause.
- **No real-device or screen-reader pass.** Touch targets, wrapping and keyboard resizing are checked in emulation only.

### FC4.1 plan — Chart theme art directions

Baseline `a6dae77` (FC3.3, PR #16). The theme values come from the approved mockup and are listed in [fc4.1-chart-themes.md](fc4.1-chart-themes.md).

#### Baseline

- The Theme control offers Mermaid's five themes (`default`, `neutral`, `dark`, `forest`, `base`). There are no art-direction presets beyond Safe/Present/Minimal.
- The preview image is drawn straight on the app canvas. A dark Mermaid theme sits on the light canvas, and a light theme on the dark one.
- SVG and PNG exports have a transparent background. There are no export options.
- No `prefers-reduced-motion` handling; `fc-reveal`, spinners and Tailwind transitions always run.

#### Goals

1. Four chart themes — Editorial, Blueprint, Botanical, Midnight — selectable in the existing Theme control, stored and restored like today's theme (drafts, library, share links, publish, Worker validation).
2. Chart-only: no change to the app interface's colors, spacing or components.
3. Text in each theme reaches 4.5:1 against nodes and ground, checked by a unit test.
4. Exports are painted on the theme's ground by default; a persisted "Transparent background" option turns that off. The FC1.3 boundary holds: only re-validated SVG is downloaded or rasterized.
5. `prefers-reduced-motion: reduce` turns off app animations and transitions.
6. The theme definitions do not bloat the entry chunk (target ≤ 1 KiB gzip growth).

#### Scope and non-goals

In scope: theme definitions and their Mermaid config mapping; preview ground; export ground and option; reduced-motion CSS; unit and end-to-end tests; the interface tokens written down in the spec.

Not in scope: restyling the app UI (recorded as a follow-up); web fonts; per-document custom colors; theme thumbnails in the picker; JavaScript-driven zoom animations under reduced motion.

#### Design decisions

1. **One theme field.** The new values extend `MermaidRenderConfig['theme']` (`ChartTheme`). `THEME_OPTIONS` lists them after Mermaid's themes, so `normalizeRenderConfig`, `isPublicConfig` and the Worker accept them with no format change. Older clients normalize an unknown theme to `default`.
2. **Mapped to Mermaid `base`.** `createSecureMermaidConfig` maps an art theme to `theme: 'base'`, its `themeVariables`, `themeCSS` and `flowchart.curve`. The theme font applies when the font setting is `inherit`. Mermaid themes produce exactly today's config.
3. **Lazy definitions.** `config/chart-themes.ts` holds the variables and CSS and is imported dynamically by `utils/mermaid-render.ts` only for art themes. Ground colors and labels stay in `config/mermaid-config.ts`.
4. **Ground.** `chartGround(theme)` gives each theme's ground. The verified preview records the theme it was rendered with, and the viewer paints the image's ground from it.
5. **Export.** `withSvgGround(svg, color)` (in `utils/mermaid-security.ts`) inserts a `viewBox`-sized `<rect>` and re-runs `validateStaticSvg`. SVG export applies it synchronously; PNG export applies it to the re-rendered SVG before rasterizing. With "Transparent background" on, neither applies it.
6. **Export preference.** `flowcanvas.export.v1` `{ v: 1, transparent }`, parsed field by field in `domain/export-settings.ts`, read and written only by `utils/persistence.ts` (through `hooks/useExportSettings.ts`). The checkbox lives in an Export section of the Config tab.
7. **Reduced motion** is a global CSS rule in `index.css`.

#### Steps

1. Spec and this plan.
2. `config/chart-themes.ts`, theme options and grounds, `createSecureMermaidConfig` mapping, lazy load in `renderMermaid`.
3. Contrast unit test and config-mapping tests.
4. `withSvgGround`, export option, preference storage, viewer ground.
5. Reduced-motion rule.
6. End-to-end tests: choose each art theme and reload; export SVG with ground and transparent; PNG export with an art theme.
7. Run lint, unit, `build:check`, end-to-end, `bench:typing`; record entry size.

#### Test cases

Unit:
- Every art theme: all contrast pairs in the spec ≥ 4.5:1.
- `createSecureMermaidConfig`: art theme → `base` with its variables, CSS, curve and font; explicit font wins; Mermaid themes unchanged (no `themeCSS`).
- `normalizeRenderConfig`/`isPublicConfig` accept the new themes and still reject unknown ones.
- `parseExportSettings`: defaults, valid record, bad field, bad JSON, wrong version.
- Architecture: chart-themes is loaded only dynamically from `utils/mermaid-render.ts`.

End-to-end (Chromium):
- Each art theme can be chosen, renders, and is restored after reload.
- SVG export has the ground `<rect>` by default and none with Transparent background; the option survives reload.
- PNG export works with a dark art theme, and its corner pixel is the ground (and transparent with the option).

#### Acceptance criteria

- Lint, unit tests and `build:check` pass; entry growth ≤ 1 KiB gzip, recorded here and in the spec.
- Chromium passes the full end-to-end suite; Firefox and WebKit pass the `@download` and `@editor` tests.
- `bench:typing` unchanged within noise (the typing path is untouched).
- The PR states that real-device and screen-reader testing were not done.

> **Recorded after implementation.** Entry bundle **178.47 → 179.72 KiB gzip (+1.25 KiB)**, 0.25 KiB over the target. The theme styles themselves are lazy (a 1.23 KiB gzip chunk loaded only for art themes); the growth is the option list and grounds, `withSvgGround`, the export preference and the Export section. Nothing was cut to meet the target; the 220 KiB budget is unaffected. Firefox and WebKit end-to-end runs were not possible in the implementation environment (only Chromium installed) and are left to CI. The PR #17 review fixes (opaque PNG edges, Midnight node border at 3:1) added 0.04 KiB.

#### Risks

- **Mermaid internals.** Selectors in themeCSS (`.node polygon`, `.flowchart-link`, `.actor`) follow Mermaid 11's markup; an upgrade may rename them. The themes still render, with Mermaid's defaults.
- **CSS geometry properties.** `rx`/`ry` in CSS (Botanical) work in Chromium, Firefox and WebKit, but non-browser SVG tools may ignore them and draw square corners.
- **Fonts differ by platform.** System stacks fall back differently on Linux, macOS and Windows; label sizes are measured at render time, so layout stays consistent per machine but not across machines.
- **Preview ground on Mermaid themes.** The preview of `dark` now sits on `#333333` and light themes on white; this is a visible change for existing users, intended so the preview matches the export.

### FC4.2 plan — Templates and gallery upgrade

Baseline `481ac62` (FC4.1, PR #17). Entry bundle 179.72 KiB gzip on this host.

#### Baseline

1. **Templates.** Two overlapping sources of ready-made text:
   - **Examples** (menu, Tools): 5 short diagrams (flowchart, sequence, class, state, Gantt) in `src/examples.ts`, which is in the entry bundle. Choosing one replaces the draft with a new document behind the discard prompt.
   - **Insert → New diagram** (FC3.3): 8 starters of 3–6 lines (flowchart, sequence, class, state, ER, Gantt, pie, mindmap) in the lazy snippet chunk. With text, a starter opens as a new document; in a blank document it fills the text in place.
   - There are no system architecture or user journey templates, and none of the existing ones looks like a real diagram.
2. **Gallery cards.** The public gallery (`/gallery`) and the Local library tab show the first 280 characters of the code in a `<pre>`. Nothing is rendered.
3. **Public gallery API.** `GET /api/gallery` returns summaries without the render configuration and with code cut at 280 characters, sorted by `updated_at` only. The Worker already accepts `tag`, but no client sends it.
4. **Filter and sort.** Search by text only, in both galleries. The local list is always newest first.
5. **Reuse.** Public **Load** opens the item as a tab-local shared copy at `/d/:id`. Local **Load** opens the item linked to its library record, so **Update Local** writes back to it. Neither offers "start a new document from this".

#### Goals

1. A template library of realistic diagrams for ten types: the eight core types (flowchart, sequence, class, state, entity–relationship, Gantt, **system architecture**, **user journey**) plus pie and mindmap, which the starters already cover and which are kept. One menu entry, **Templates**, replaces Examples and Insert → New diagram.
2. A template always opens as a new untitled document (`untitled.mmd`, no library link) and never changes the current one. The discard prompt appears only when the current document has unsaved changes (FC3.3 behavior for documents with text).
3. Every gallery card (public and local) shows a thumbnail rendered in the browser from the diagram's own code and theme, including the four FC4.1 chart themes. No generated SVG is stored anywhere.
4. Thumbnails render lazily (only cards near the viewport), with bounded concurrency, behind the editor's preview, and through the FC1.3 path (`prepareMermaidSource` → strict config → `validateStaticSvg` → inert `<img>`).
5. Opening a gallery shows the cards at once; thumbnails fill in afterwards. Typing cost is unchanged.
6. Both galleries can be filtered by tag and sorted by last updated, created and name.
7. Every card offers one-click reuse: **Use copy** opens the diagram as a new document, unlinked from its source.
8. No new toolbar. Filter and sort share the existing search row; templates live in the menu.

#### Scope and non-goals

In scope: template data and menu; snippet support for the two new types; thumbnail renderer, cache and card component; background priority in the render queue; public list API fields and `sort` parameter; tag filter, sort and reuse in both galleries; unit and end-to-end tests; README.

Not in scope:
- Stored or server-generated thumbnails (decided: render in the browser).
- Thumbnails for public items whose code is longer than 8,000 characters (the list omits their code; the card says "Open to preview").
- Persisting the chosen sort or tag across reloads.
- A template picker with previews, user-defined templates, template search.
- Editing titles, descriptions or tags of library items.
- A D1 index for `created_at` (the gallery is small; recorded as a risk).
- Real-device and screen-reader testing (as in FC3 and FC4.1).

#### Design decisions

1. **Template data is a lazy chunk.** `src/templates/library.ts` (DOM-free) exports `TEMPLATES: { id, kind, label, title, code }[]`. It is loaded by `templates/loader.ts` when the menu opens, like the FC3.3 snippets. The entry keeps only the first-visit default diagram (`src/default-diagram.ts`); `src/examples.ts` is removed.
2. **Ten types, twelve templates.** Flowchart ×2 (support escalation, release pipeline), sequence (OAuth sign-in with PKCE), class (order domain model), state (order lifecycle), ER (SaaS billing schema), Gantt (product launch), system architecture (`architecture-beta`: web platform with edge, services and data tiers), user journey (first-week onboarding), pie (cloud spend), mindmap (product strategy), and a second sequence (payment with retries). Each is 20–60 lines, uses the type's main features, and passes `prepareMermaidSource` and Mermaid's parser (unit and end-to-end).
3. **One way to open a template.** `handleOpenTemplate(template)` in `useDocumentController`: `confirmDiscardChanges` (prompts only when dirty), then `commitDraft(openDocument(code, currentConfig))`. The FC3.3 in-place path for blank documents (`planStarter`, `starterCommand`) is removed: a blank document linked to a library record would otherwise keep that link and could be written back over it. Behavior change: a blank but dirty document now prompts.
4. **Snippets for the new types.** `DiagramKind` gains `journey` and `architecture`, with detection (`journey`, `architecture-beta`) and 3–4 snippets each, so Insert → Syntax keeps working after a template opens.
5. **Render queue priority.** `createRenderQueue` accepts `{ background: true }`. A background job starts only when no foreground job is waiting; a running job is never interrupted. The editor preview and exports are foreground, so they wait for at most one thumbnail.
6. **Thumbnail service.** `utils/thumbnails.ts`:
   - `requestThumbnail(source, signal)` with `source = { key, code, config }`. It calls `renderMermaid(code, config, 'svg', { signal, background: true })` and returns `{ svg, theme }` or a failure.
   - At most **2** requests are admitted at once (waiting in the queue or rendering); the rest wait in FIFO order and are dropped if their signal aborts first. After each render the service yields one macrotask before admitting the next, so input events run between renders.
   - An LRU cache of 48 results, keyed by code and normalized config (so identical content shares a render, and an edited item gets a new key). Failures are cached too, so a broken diagram is not re-rendered while the gallery is open. The cache holds validated strings only; no object URLs.
7. **Thumbnail component.** `components/DiagramThumbnail.tsx`:
   - An `IntersectionObserver` (200 px margin) requests the thumbnail when the card is near the viewport; leaving before the render starts aborts it.
   - The image is `<img alt="">` from an object URL of the validated SVG (the viewer's path), revoked on change and unmount, on the theme's `chartGround`, `object-contain` in a 16:10 frame.
   - States: placeholder (soft skeleton), image, "Preview unavailable" (render failed), "Open to preview" (no code in the summary). The card title remains the accessible name; the image is decorative.
8. **Public list API.** Summaries gain `config` (normalized; omitted if invalid) and `code` (full source when ≤ 8,000 characters, else omitted). `previewCode` stays for older clients. `GET /api/gallery` accepts `sort=updated|created|name` (default `updated`; `name` is case-insensitive A→Z, ties by id). Unknown values are rejected like other bad parameters. Tag filtering uses the existing `tag` parameter.
9. **Filter and sort.** `domain/gallery-view.ts` (DOM-free): `GallerySort`, `sortDiagrams`, `filterByTag`, `collectTags`. The search row of each gallery gains a **Sort** select and a **Tag** select (All tags + tags seen). Tags on cards are buttons that set the filter. The local library filters and sorts in memory over all items; the public gallery passes `tag` and `sort` to the API and lists the tags seen in loaded pages plus the active one.
10. **Reuse.** **Use copy** on a card fetches the full item and opens it as a new document: code and render settings from the item, file name from its title, no library link, clean. The discard prompt guards unsaved work. From the public gallery it opens in the local draft (not a `/d/:id` shared copy), after the usual autosave-failure check. The existing **Open** (formerly Load) keeps its meaning in both galleries.
11. **Bundle.** Templates and thumbnails stay out of the entry where possible: templates are a lazy chunk; the public gallery page becomes a lazy route chunk (`React.lazy`), which also takes its share of the new card code out of the entry. Target below.
12. **Ownership.** `tests/unit/architecture.test.ts` adds: the template library is imported only dynamically from `templates/loader.ts`; `domain/gallery-view.ts` and `templates/library.ts` are DOM-free; `IntersectionObserver` is used only in `components/DiagramThumbnail.tsx`; thumbnails reach Mermaid only through `utils/mermaid-render.ts`.

#### Steps

1. This plan (separate commit).
2. Render queue background priority; thumbnail service; unit tests.
3. Template library, loader, snippet kinds; remove Examples and starters; menu **Templates**; unit tests (every template detected, valid source).
4. Worker list fields and `sort`; API client; unit tests.
5. `gallery-view` helpers; `DiagramThumbnail`; card and filter row in both galleries; reuse handlers; lazy gallery route.
6. End-to-end tests; update specs that used Examples or starters.
7. Run lint, unit, `build:check`, Chromium end-to-end, `bench:typing` (baseline and branch on one host). Record results in `docs/fc4.2-templates-gallery.md` and the PR.

#### Test cases

Unit:
- Render queue: a foreground job queued behind waiting background jobs runs first; a running job is not interrupted; aborting a waiting background job resolves null.
- Thumbnails: at most 2 admitted at once; an aborted waiting request never renders; same key renders once (cache); failures are cached; LRU evicts the oldest.
- Templates: unique ids; ten kinds covered, including `architecture` and `journey`; each `detectDiagramKind` matches its kind; each passes `prepareMermaidSource`; each has at least 15 lines.
- Snippets: detection of `journey` and `architecture-beta`; each new snippet inserted into its template passes `prepareMermaidSource`.
- `gallery-view`: sort by updated, created and name (case-insensitive, stable ties); tag filter; tag collection sorted and unique.
- Worker: `sort` accepted and rejected; list SQL orders accordingly; summaries carry `config` and `code` only within the limit; invalid config omitted.
- Architecture rules in decision 12.

End-to-end (Chromium):
1. Templates menu lists every type; choosing system architecture on a dirty document prompts; cancel keeps the document; accept opens `untitled.mmd`, unlinked, rendered. Every template renders without a preview error.
2. Local library: three saved items with different themes (one per art theme) show rendered thumbnails on their theme grounds; no `<pre>` code. Sort by name and created reorders; tag select and tag chip filter.
3. Local **Use copy** opens an unlinked untitled-derived copy; **Update Local** afterwards prompts for a new title instead of writing to the source.
4. Public gallery (mocked API): thumbnails render only for cards in view (requests counted after scrolling); sort and tag are sent to the API; an item without code shows "Open to preview"; a malicious item (raw HTML) shows "Preview unavailable" and loads no external resource; **Use copy** opens a new local document at `/`.
5. Typing while the Local tab's thumbnails are rendering is not part of the flow (the editor is hidden); instead: opening the gallery with 40 items admits at most 2 thumbnail renders at a time.

Existing specs pass, updated only where they named Examples, starters or "Load".

#### Acceptance criteria

- `npm run lint`, unit tests and `npm run build:check` pass. **Entry growth ≤ 1.5 KiB gzip** against 179.72 KiB; template data is not in the entry.
- Chromium passes the full end-to-end suite. Firefox and WebKit `@download`/`@editor` runs are left to CI if their browsers are not installed here (as in FC4.1).
- `bench:typing` on `481ac62` and the branch, one host, unthrottled and 4×: starts and blocked keys unchanged within noise.
- Results recorded in `docs/fc4.2-templates-gallery.md` and the PR, including what was not tested.

#### Risks

- **`architecture-beta` is a beta diagram type.** Its syntax may change in a Mermaid upgrade, and FC4.1's theme CSS targets flowchart selectors, so art themes style it only through theme variables. The template is covered by an end-to-end render check, so an upgrade that breaks it fails CI.
- **Rendering cost.** A large public item still blocks the main thread for its render; thumbnails run only while a gallery is open, one at a time, behind the editor's preview, and only for code ≤ 8,000 characters from the server.
- **List payload.** Up to 24 × 8,000 characters per public page (~190 KB worst case, typically far less).
- **Sorting by `created_at` without an index** scans the public rows; fine at current size, an index is a later migration.
- **Blank documents now prompt** when they are dirty (decision 3).
- **Tag list in the public gallery** shows only tags seen in loaded pages.

> **Recorded after implementation.** Entry bundle **179.72 → 179.80 KiB gzip (+0.08 KiB)**: the gallery page became a lazy route chunk and the old examples left the entry, which offsets the card, filter and thumbnail code. Differences from the plan: Insert's "New diagram" section was removed in favor of Templates (decision 1 implied it); templates also focus the editor; Gantt charts got a layout width because the Gantt template was unreadable at the offscreen host's width (first a fixed 1200 px; after the PR #18 review an adaptive width of 300–1200 px from the chart's axis format and labels). After the review, migration `0002` adds indexes for the Newest and Name sorts (the risk recorded below is closed), the Local library's name order matches the Worker's `lower(title)` order, and transient thumbnail failures are retried. Details in [fc4.2-templates-gallery.md](fc4.2-templates-gallery.md).
>
> **PR #18 review (P2).** Local library thumbnails now use the public list's 8,000-character limit; larger items show "Open to preview" instead of rendering. Entry 179.86 KiB gzip (+0.06 KiB for the fix).

### FC4.4 plan — Smooth zoom, interface polish, installable app

Baseline `f2fc32b` (FC4.3, PR #19). Results, the final token values and what was not tested are in [fc4.4-polish-zoom-pwa.md](fc4.4-polish-zoom-pwa.md).

#### Baseline

- Wheel zoom is linear in `react-zoom-pan-pinch` (±1.5 scale per 100 px notch): one or two notches go from the fitted view to a limit. Zoom buttons step ×1.65 and can lose quick presses. Safari's trackpad pinch (gesture events) is not handled.
- The zoom animations are JavaScript and ignore `prefers-reduced-motion`; FC4.1's CSS rule (`0.01ms`) starts transitions, which makes Mermaid measure too early under reduced motion.
- The FC4.1 radius and motion tokens are recorded but unused; the interface follow-up (editor, preview, settings, empty states, mobile) is open.
- No manifest or service worker; only an `apple-touch-icon`. The app needs the network to open.

#### Goals

1. Zoom steps evenly with buttons, wheel, trackpad and pinch, animates smoothly, and never jumps to a limit in one event.
2. Zoom jumps without animation under reduced motion; reduced motion no longer changes render results.
3. The FC4.1 follow-up done with the tokens, keeping 数据安全、专业易用、极致审美 and the art directions; final radius values listed for the owner (confirmed in the PR #20 review).
4. Installable PWA that opens offline after one visit, with an update prompt; API and gallery responses never cached by the service worker; CSP and FC1.3 export checks unchanged.
5. Entry stays well inside the 220 KiB budget; Workbox not in the entry.

#### Scope and non-goals

In scope: zoom maths and input handling, reduced-motion hook and CSS fix, token adoption, Config theme picker, error-line marker, empty states, mobile safe areas, manifest, icons, iOS tags, service worker, registration, update toast, build checks, tests and docs.

Not in scope: offline gallery or publish; push notifications or background sync; new themes or layout changes beyond the follow-up list; replacing `react-zoom-pan-pinch` (pan and touch pinch stay with it).

#### Design decisions

1. **Multiplicative zoom** (`utils/zoom.ts`): button ×1.25, wheel `e^(−0.002·px)`, pinch `e^(−0.01·px)`, at most ×2 per event, always around the pointer or center. Steps during an animation continue from its target.
2. **Own tween for zoom steps**: the library's animation cannot cancel an already-queued frame, so a new step can be undone; a small rAF tween with geometric scale keeps the anchor fixed.
3. **Reduced motion** read by one hook (`useSyncExternalStore`); 0 ms durations for JS animations; CSS `0s`; the Mermaid render host never transitions.
4. **Tokens as Tailwind theme values** (`rounded-fc-*`, `--fc-motion-*`) so components use them directly.
5. **Theme picker of native radios**: keyboard and screen-reader semantics for free, and Base UI Select leaves the entry.
6. **`vite-plugin-pwa` `generateSW`, prompt updates, precache only**: no runtime caching at all; the navigation fallback excludes `/api/` and file paths; registration in a lazy chunk in production only; a build check enforces this.

#### Steps

1. Reproduce and fix zoom; unit and end-to-end tests that fail on the baseline.
2. Reduced-motion hook and CSS fix, with a render-size test.
3. Tokens, then each follow-up area; adjust existing specs only where wording or controls changed.
4. Manifest, icons, tags, service worker, registration, update toast, `check-pwa.mjs` in `build:check`, PWA end-to-end tests against the production preview (also in CI).
5. Lint, unit, `build:check`, end-to-end (dev and preview); record the entry size and results.

#### Test cases

Unit: zoom maths (step, clamp, wheel delta modes, cap, anchor, tween), PWA config (no runtime caching, `/api` denied, prompt updates), error-line parsing, architecture rules (registration only in `pwa/register.ts` and loaded lazily from `main.tsx`; the reduced-motion query only in its hook).

End-to-end: one wheel notch is a small step both ways; 40 notches to the maximum through many scales; wheel and buttons animate; quick presses add up; ctrl-wheel pinch; Safari gesture events; touch pinch; reduced motion steps without frames, Fit jumps, diagrams measured as without it. Interface: error line marker, empty preview fixed under zoom, radio picker with arrow keys, empty local library action, phone layout. PWA (production preview): manifest, icons, iOS tags and CSP; offline open with a lazy diagram type and `/about`; gallery API not cached; update prompt and reload.

#### Acceptance criteria

- Lint, unit, `build:check` (bundle budget and PWA check) and the Chromium end-to-end suites pass.
- The new zoom tests fail on the baseline and pass on the branch, also under parallel load.
- Entry below 220 KiB gzip and not larger than the baseline by more than 3 KiB.
- The PR lists the radius values for confirmation, what changes for existing users, and what was not tested.

#### Risks

- **Service worker mistakes are sticky.** A bad worker can keep serving old files. Mitigated by prompt updates, `cleanupOutdatedCaches`, hourly and on-focus update checks, a precache-only worker, and the build check. If needed, deploying a worker that unregisters itself is the escape hatch.
- **First-visit download** of about 4.2 MiB (all Mermaid diagram chunks), in the background after load.
- **iOS** evicts caches of rarely used home-screen apps and has no install prompt; not testable here.
- **Zoom feel** depends on devices; rates are constants in one file and easy to tune.

> **Recorded after implementation.** Entry **181.99 → 148.77 KiB gzip**. Differences from the plan: the custom tween (decision 2) was added after the first version, when a parallel stress run showed lost presses with the library's animation; the FC4.1 reduced-motion bug turned out to affect render sizes, not only motion, and is fixed here.

### FC4.5 plan — Share the diagram as an image

Baseline `81055bf` (FC4.4, PR #20). Results, sizes and what was not tested are in [fc4.5-share-image.md](fc4.5-share-image.md).

#### Baseline

- The Export menu downloads SVG and PNG and shares a **link** through the system share sheet (FC4.4). Posting a diagram to Xiaohongshu (小红书) or Instagram means downloading a PNG, finding it in Files or Photos, and cropping it to the app's ratio by hand; Instagram crops anything outside 4:5 to 1.91:1.
- FC4.4 left image sharing out: the PNG is made asynchronously, and Safari opens the share sheet only inside the click that asked for it.
- PNG export re-renders with HTML labels off, paints the theme ground with `withSvgGround` (re-validated) and rasterizes in `utils/diagram-export.ts`, the only module that creates a canvas.

#### Goals

1. Share a PNG of the diagram to any app the system share sheet offers, on iPhone, iPad, Mac Safari, Android and Windows Chrome/Edge, in one tap once the image is ready.
2. Social layouts that the apps don't crop, with the whole diagram centered on the theme ground and even padding.
3. Data safety unchanged: no server, no OAuth, no app SDK, nothing uploaded by FlowCanvas; only re-validated SVG is rasterized (FC1.3).
4. Useful where file sharing is missing (desktop Firefox, Chrome on Linux): Copy image and Download PNG in the same panel.
5. Entry bundle stays well inside 220 KiB: the panel, layout and compositing code is a lazy chunk.

#### Scope and non-goals

In scope: the panel, layout maths, compositing on the canvas, caption and mark, cache, share/copy/download outcomes, menu item, architecture rules, unit and end-to-end tests, docs.

Not in scope: Xiaohongshu or Instagram APIs or deep links (they need server-side OAuth and an upload of the user's diagram, which conflicts with 数据安全); multi-image posts or carousels; cropping or splitting a large diagram into several images; video; persisting the layout choice across visits.

#### Design decisions

1. **Web Share API with files.** `navigator.share({ files: [File(png)], title })`, guarded by `navigator.canShare({ files })`. The receiving app is the user's choice in the sheet.
2. **Prepare, then share.** The PNG is made when the panel opens or the layout changes, and cached by content version, theme, transparency, layout, caption and mark. The Share button calls `navigator.share` synchronously in its click with the ready `File`, so Safari keeps the user activation. While the image is not ready, Share says "Preparing image…" and does nothing; the user taps again. When the live preview is paused (FC3.2, slow diagrams) the panel does not start the work by itself; the user presses Prepare. A dismissed sheet (`AbortError`) does nothing.
3. **Layouts.** Original (the diagram's ratio, at least 1080 px wide), 3:4 1080×1440 (Xiaohongshu), 4:5 1080×1350 (Instagram feed), 1:1 1080×1080, 9:16 1080×1920 (Stories). The diagram is scaled to fit inside even padding and never cropped; small diagrams are enlarged at most ×3. Canvas size is capped at 4096 px per side and 12 MP (iOS refuses canvases over about 16.7 MP). A warning appears when the text would be drawn at less than half size.
4. **One canvas owner.** `utils/diagram-export.ts` gains `renderExportSvg` (the existing re-render and re-validated ground) and a `frame` option for rasterizing into a larger canvas; the lazy chunk computes the frame and draws the caption and mark with `fillText` on the canvas, never into the SVG.
5. **Grounds.** Social layouts are always painted on the theme ground (a transparent PNG turns black or white unpredictably in social apps); Original follows the Transparent background preference.
6. **Caption and mark.** An optional caption (from the diagram's front-matter `title`, else the file name), off by default; a small "Made with FlowCanvas" mark, off by default. Both are owner decisions, listed in the PR.
7. **UI.** A native modal `<dialog>` (focus trap, inert page, Escape), layouts as native radios, a thumbnail, and Share / Copy image / Download PNG. `ClipboardItem` gets a Promise when the image is not ready, which Safari accepts inside the click. Reduced motion respected; no blurred shadows on large elements and no universal descendant selectors (FC4.4 WebKit lesson).

#### Steps

1. Plan (this section).
2. Pure layout, naming and cache modules with unit tests.
3. Export service: `renderExportSvg` and the frame option; PNG download unchanged.
4. Share helpers (`canShareFiles`, `shareFiles`, `copyImage`) with unit tests.
5. Lazy panel and the menu item; update existing menu tests for the new item.
6. End-to-end tests with stubbed `navigator.share` / `canShare` / clipboard; architecture rules.
7. Lint, unit, `build:check`, end-to-end; docs and README; CI on all three browsers.

#### Test cases

Unit: layout maths (padding, scale, centering, upscale limit, pixel cap, too-small warning, caption and mark bands), file names and titles, cache keys and eviction, share outcomes (shared, cancelled, unavailable, refused files), architecture rules (canvas still owned by the export service, the panel loaded only dynamically).

End-to-end: the panel opens from the menu and is a labelled modal dialog; layouts are radios; the stubbed `share` receives one `image/png` `File` with the layout's pixel size, inside the click (`navigator.userActivation.isActive`); dismissing does nothing; Share before ready does nothing and says so; without file sharing, Copy image writes `image/png` and Download PNG downloads; Escape returns focus to Export; the existing export-menu tests pass with the new item.

#### Acceptance criteria

- Lint, unit, `build:check` and the Chromium end-to-end suite pass; Firefox and WebKit pass in CI.
- Entry bundle below 220 KiB gzip and no more than 1.5 KiB above the baseline.
- The PR lists the layout list and the mark default for the owner, and what was not tested (real share sheets into Xiaohongshu and Instagram, screen readers).

#### Risks

- **Share targets differ.** Some apps ignore `title`, and a few accept only one image or only photos from the library; untestable here. Download PNG is always there.
- **Activation rules change.** If a browser shortens the activation window, the prepare-then-share split still holds because nothing async runs before `share`.
- **Memory on phones.** A 9:16 PNG is about 2 MP; the cap keeps Original below 12 MP, and the cache keeps at most three images.

> **Recorded after implementation.** Entry **149.35 → 149.80 KiB gzip (+0.45 KiB)**; the panel is a 6.4 KiB gzip lazy chunk. Differences from the plan: the caption follows typing after a 300 ms pause (and Share waits for it), so typing doesn't redraw the image per key; Share's "inside the click" is proved by the event being dispatched when the stub is called, because Chromium keeps `userActivation.isActive` for seconds; the new end-to-end tests carry a new `@share` tag that Firefox and WebKit run. Details in [fc4.5-share-image.md](fc4.5-share-image.md).
>
> **PR #22 review.** The panel chunk loads through a retryable loader with an error boundary and a Try again message, then Reload, because Firefox, Safari and older Chromium remember a failed module fetch (a failed load no longer blanks the app); Escape is ignored during IME composition; Copy and Download apply a just-typed caption; a capped Original warns too, and Original is recommended only when it would be readable; the rasterizer takes text lines as data instead of handing out a 2D context; Share sends the file without a title. Entry 150.60 KiB gzip (+1.25 KiB over the baseline). Details in [fc4.5-share-image.md](fc4.5-share-image.md#pr-22-review-fixes).
>
> **Owner decisions.** The five defaults stay. The PNG file name carries the document name only when the caption is on; otherwise it is `flowcanvas-diagram-<layout>.png`. The branch was updated with #23 (gallery chunk recovery), and Firefox and WebKit run both `@share` and `@recovery`.
