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
- [ ] Before public rollout, check namespace isolation, review legacy rows, and measure D1 reads and throttling under representative traffic.

## Stage FC2 - Document state and rendering architecture

- [x] FC2.1 — [Unify the document model and state transitions](fc2.1-document-model.md).
- [x] FC2.2 — [Extract document actions and workspace orchestration from App](fc2.2-controllers.md).
- [x] FC2.3 — [Refine render scheduling](fc2.3-render-scheduler.md) and [establish performance baselines](render-performance-baseline.md).
- [x] FC2.4 — [Extract the export service and retain the SVG trust boundary](fc2.4-export-service.md).
- [x] FC2.5 — [Verify architecture, behavior and performance across workflows](fc2.5-verification.md).
  - [x] Follow-up — [Firefox/WebKit download tests and per-keystroke baseline for FC3.1](fc2.5-follow-up.md).

## Stage FC3 - Editor

- [x] FC3.1 — [Replace the textarea with CodeMirror 6 and stop re-rendering the app on every keystroke](fc3.1-codemirror-editor.md). The plan below is kept as written; results and differences are in the linked document.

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
