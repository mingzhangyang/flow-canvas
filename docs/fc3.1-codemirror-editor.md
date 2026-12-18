# FC3.1 — CodeMirror 6 editor without per-keystroke re-render

Baseline `c17d33e` (FC2.5 follow-up, PR #11). The plan is in [implementation-plan.md](implementation-plan.md#fc31-plan--codemirror-6-editor). This document records what was built and what was measured, including where the result differs from the plan.

## What changed

### Editor

- `src/editor/codemirror.ts` is the only module that imports CodeMirror at runtime. `createMermaidEditor()` returns a small surface (`text`, `reset`, `replace`, `focus`, `destroy`). Extensions:
  - line numbers, active-line gutter, special characters
  - history, bracket matching, selection-match highlighting
  - search panel (bottom)
  - two-space indent unit, Tab and Shift+Tab indent (`indentWithTab`)
  - Mermaid highlighting (`StreamLanguage`)
  - `classHighlighter` (`.tok-*` classes themed in `index.css`)
  - placeholder and ARIA content attributes
- `src/editor/mermaid-tokens.ts` holds a line-based Mermaid tokenizer, unit tested without a DOM. It recognizes:
  - diagram keywords, directions and block keywords
  - `%%` comments and `%%{…}%%` directives
  - strings, `|labels|` and numbers
  - arrows (flowchart, sequence, class and ER forms)
- `src/components/CodeEditor.tsx` loads the editor module lazily, with the import started when the module is evaluated. It has three states:
  - **loading**: a read-only `<pre>` with the current text and an `aria-busy` status.
  - **ready**: the CodeMirror surface.
  - **failed**: a basic `<textarea>` with a notice. It uses the same edit buffer, so saving and previewing still work.
- Removed on purpose: `drawSelection` and `highlightActiveLine`. At 4× throttling they cost 8–11 ms of frame time per key (frame p50 went from 27–31 ms without them to 37–40 ms with them). The editor uses the native selection and `caret-color` instead.

### Deferred sync (the per-keystroke re-render goal)

- `src/editor/edit-buffer.ts` holds a trailing debounce. Each keystroke only re-arms one timer. The text is read from CodeMirror and committed once per pause (`EDIT_SYNC_DELAY = 120 ms`).
- The preview text delay drops from 150 ms to 30 ms (`TEXT_RENDER_DELAY`). The time from the last key to Mermaid starting stays at 150 ms.
- **Flush before every read.** `useWorkspaceController.latest()` calls `editorSync.flush()` before returning the workspace. Every path that reads the document goes through it:
  - Save, Save As, share
  - library save, publish
  - discard and workspace-switch prompts
  - file reads, gallery loads, navigation, popstate
- The editor also flushes on blur, `pagehide`, `visibilitychange` (hidden) and unmount (for example, the mobile Preview tab).
- The preview scheduler no longer publishes `pending` through `setState`. That publish was the second, synchronous commit on every key. The scheduler still publishes `empty`, `ready` and `failed`.
- **No export of stale text.** While the editor holds unsynced text, `holdWhileEditing()` shows the preview as pending, which disables SVG and PNG export. The editing flag is ordinary state, not `useSyncExternalStore`, so it batches with the draft commit instead of adding a second synchronous commit.

### Tests

- New unit tests (18):
  - `edit-buffer` (6)
  - `mermaid-tokens` (4)
  - `preview`: no synchronous publish, the 150 ms total delay, a 200-seed property test, `holdWhileEditing`
  - `architecture`: only `editor/codemirror.ts` imports CodeMirror at runtime, it is reached only through dynamic `import()`, and the tokenizer is DOM-free
- **Unit test command.** `npm run test:unit` is new. CI now uses it.
- **The e2e editor assertions** — the plan counted 55 `toHaveValue`; 48 were on the editor, the other 7 are on the Font Family field. `tests/e2e/editor-helpers.ts` replaces them:
  - `toHaveEditorText` reads `.cm-line` elements, or the textarea in the fallback, and fails on a `.cm-gap` instead of passing on a partial read.
  - `fillEditor` selects all, then uses `insertText`. Playwright's `fill()` on a `contenteditable` in Firefox sometimes inserted text without replacing the selection.
  - `primaryModifier` returns Meta on Mac platforms (the WebKit project emulates a Mac).
  - All 9 specs that used the editor were migrated.
- New `tests/e2e/editor.spec.ts` (13 tests, tagged `@editor`, run on all three engines):
  - a burst writes the draft once
  - pending text disables export, then the download has the new text
  - Save, reload, Back and share right after typing keep the last key
  - undo and redo, and loading an example resets history
  - accessibility: description, focus ring, Tab indent, Escape then Tab leaves
  - the search panel
  - light and dark contrast ≥ 4.5
  - a 390×844 screen: 16 px text, no autocapitalize
  - lazy loading while the chunk is held
  - lazy-load failure falls back to the textarea, which saves and previews
- `playwright.config.ts`: Firefox and WebKit run `@download|@editor`.

**Negative controls**, each a temporary change and then reverted:
- No flush in popstate or the switch prompt → the Back test failed.
- No flush in `readDraft` → the Save test failed.
- No `pagehide`/`visibilitychange` flush → the reload test failed in Chromium (3 of 3).
- No pending hold → the pending-export test failed.
- Architecture rules broken → the architecture tests failed.

## Results

All runs are on one host: Intel Xeon @ 2.10 GHz with 4 vCPUs, Node 22.23.5, Playwright 1.59.1 with Chromium 158.0.8127.88, Firefox 148.0.2 (build 1511) and WebKit build 2272.

| Check | Result |
| --- | --- |
| `npm run lint` | passed |
| `npm run test:unit` | 88/88 (70 existing + 18 new) |
| `npm run build:check` | passed. Entry 173.53 KiB gzip (baseline 172.24, +1.29; criterion ≤ 175.3). The CodeMirror chunk is 320 KiB raw, ≈104 KiB gzip (Vite reports 106.87 kB). |
| e2e, all three projects | 150/150 passed (Chromium 82, Firefox 34, WebKit 34) |
| e2e, `editor.spec` ×5 on Firefox and WebKit | 130/130 |
| e2e against the production build (`FLOW_CANVAS_E2E_PREVIEW=1`; editor, workflows, diagram-export, render-security on Chromium) | 27 passed, 1 skipped (the dev-server-only validator test) |

Loading CodeMirror statically would put the entry at about 260–280 KiB (the core alone is 87 KiB gzip and the full set about 106 KiB), well over the 220 KiB budget. So the editor stays lazy-loaded.

### Keystroke benchmark (`npm run bench:keystroke`)

The same script (with the role locator, the `dispatch` column and the burst table added) ran on `c17d33e` (a worktree) and on this branch, on one host, one after the other. Method and columns are as in [fc2.5-follow-up.md](fc2.5-follow-up.md#per-keystroke-cost-baseline-for-fc31). New columns:
- **dispatch**: `keydown` capture → `input` bubble end. It covers CodeMirror's input handling, where `handler` misses part of it.
- **keys with commits**: keystrokes whose window holds any React commit.
- **burst / after**: commits during the 20-key burst, and commits and app time in the 400 ms after it.

Each cell shows baseline → FC3.1 for Flow 6 / Flow 40 / Flow 120, in ms, p50 with p95 in parentheses.

#### Unthrottled, 10 rounds (200 keys per row)

| Metric | Baseline `c17d33e` | FC3.1 |
| --- | --- | --- |
| handler p50 | 2.6 / 2.4 / 2.3 | **0.9 / 0.9 / 0.9** |
| dispatch p50 (p95) | 3.4 / 3.2 / 3.3 (5.4 / 4.9 / 4.6) | **1.8 / 1.8 / 1.9** (5.3 / 4.5 / 4.7) |
| frame p50 (p95) | 19.2 / 20.9 / 19.2 (39.1 / 37.8 / 37.6) | 19.4 / 19.6 / 17.7 (34.9 / 37.3 / 35.8) |
| app per key p50 (p95) | 1.5 / 1.3 / 1.3 (2.2 / 1.8 / 1.7) | **0 (0)** |
| commits per key | 2, both synchronous | **0 sync**; at most 1 |
| keys with commits | 200 / 200 | **10 / 200** (the first key of each burst) |
| commits during a burst | 40 | **1** |
| after the burst: commits, app p50 | 3, 0.7–0.8 | 5, 2.3–2.4 |
| long tasks | 0 | 0 |

#### 4× CPU throttling, 5 rounds (100 keys per row)

| Metric | Baseline | FC3.1 |
| --- | --- | --- |
| handler p50 | 10.8 / 9.3 / 9.5 | **4.2 / 3.7 / 4.1** |
| dispatch p50 (p95) | 13.9 / 12.4 / 12.9 (18.9 / 16.7 / 19.1) | **8.8 / 7.8 / 8.0** (25.5 / 15.6 / 14.7) |
| frame p50 (p95) | 22.2 / 24.8 / 19.9 (51.1 / 48.0 / 47.9) | 25.6 / 24.8 / 24.2 (53.7 / 41.1 / 42.7) |
| app per key p50 | 6.1 / 4.9 / 5.0 | **0** (Flow 6 p95 1.9) |
| keys with commits | 100 / 100 | 7 / 5 / 5 |
| commits during a burst | 40 | **1** |
| after the burst: commits, app p50 | 3, 3.4–4.3 | 5, 10.1–12.1 |
| long tasks | 0 / 0 / 0 | 1 / 0 / 0 |

#### 4× CPU throttling, second pair, 10 rounds (200 keys per row)

| Metric | Baseline | FC3.1 |
| --- | --- | --- |
| handler p50 | 9.3 / 8.2 / 8.2 | **4.2 / 3.6 / 3.7** |
| dispatch p50 | 11.9 / 10.9 / 11.1 | **7.9 / 7.5 / 7.6** |
| frame p50 (p95) | 22.4 / 20.3 / 21.0 (44.3 / 43.3 / 41.1) | 22.7 / 22.6 / 23.6 (46.7 / 45.1 / 41.6) |
| app per key | 5.2 / 4.3 / 4.4 | **0** |
| keys with commits | 200 / 200 | 10 / 10 / 10 |
| after the burst: commits, app p50 | 3, 3.0–3.4 | 5, 9.6–11.5 |
| long tasks | 0 | 0 |

### Against the acceptance criteria

| Criterion | Result |
| --- | --- |
| Entry ≤ 175.3 KiB; chunk recorded | **Met**: 173.53 KiB; chunk ≈104 KiB gzip |
| Full Chromium e2e; Firefox and WebKit on `@download` and `@editor`; nothing skipped, retried or loosened | **Met**: 150/150 with no retries. One test now reloads from the page instead of with Playwright's reload (see the notes) |
| React commits during a keystroke: 0; app time per key 0 | **Mostly met.** No synchronous commit and app p50 0 on every row. One asynchronous commit lands on the first key of each burst: the editing flag that holds the preview as pending, so export cannot serve stale text. It replaces 40 commits per burst with 1. At 4× in the 5-round run, Flow 6 shows 2 more keys with a commit (7 instead of 5), with an app p95 of 1.9 ms. |
| After the burst: one app commit for the sync plus the result | **Partly met.** 5 commits instead of the planned 2. They are the sync commit, the release of the editing hold batched into it, the preview result, and a zero-cost nested update from `useDiagramExport`'s layout effect. App time after a burst is 2.3 ms unthrottled and 10–12 ms at 4× (baseline 0.7 and 3–4 ms), against 40 commits worth 26–122 ms during the same burst on the baseline. |
| `handler` p50 at 4× no worse | **Met**: down 55–61 % (dispatch down 31–38 %) |
| `frame` p50 at 4× no worse | **Not strictly met**: +0.3 to +4.3 ms on 5 of 6 rows (Flow 40 in the 5-round run was equal). The baseline's own frame p50 varied by up to 4.5 ms between its two 4× runs on this host. Frame p95 was lower in 2 of 6 rows and higher in 4. CodeMirror's measure and paint work runs after the input event, where the textarea's repaint was cheaper. Removing `drawSelection`/`highlightActiveLine` brought FC3.1's frame p50 at 4× down from 37–40 ms to the figures above. |
| Long tasks no more than baseline | 1 extra long task in 300 keys (the 5-round 4× run, Flow 6). None in the 10-round 4× run or unthrottled. |
| Save, share, library, prompts, navigation and reload see the on-screen text | **Met**: the `editor.spec` cases and the migrated specs; negative controls above |

## Notes and known issues

- **Reload test in Firefox.** `page.reload()` in Playwright's Firefox did not fire `beforeunload`, and in about 1 of 10 runs it cut the app's `pagehide` handler off part-way through plain synchronous code. A trace showed the handler stop between two statements in `persistDraft`, with no exception, while a later `pagehide` listener still ran. With the reload started from the page (`location.reload()`, as F5 does), the test passed 60 of 60 in Firefox and 10 of 10 in Chromium and WebKit. The test now reloads that way; the reason is in a comment. The `pagehide` flush itself is unchanged, and removing it still fails the test in Chromium.
- **Pending text can be lost in a crash.** Text typed in the last 120 ms, or in an unbroken burst, lives only in CodeMirror until a flush. Normal exits flush (blur, `pagehide`, `visibilitychange`, unmount, every read). A crash mid-burst loses that burst, as the plan accepted.
- **Shortcuts on macOS.** CodeMirror uses Cmd for Mod on Mac. Ctrl+N, Ctrl+F and similar keys keep their Emacs-style meaning in the editor, so on macOS search is Cmd+F. The README says this.
- **WebKit pan flake, pre-existing.** `render-recovery.spec.ts` › "saving an unchanged diagram preserves preview zoom, pan and export readiness" sometimes fails in WebKit with a 2–4 px transform shift. Measured with 4 workers: baseline 2 of 24 runs, branch 4 of 24. Run serially: 4 of 4 passed. It passed in the final full run. It is not caused by the editor and is left for a separate fix.
- **Not done:** a real screen reader pass, and testing on real mobile devices or Android keyboards. Both stay follow-ups, as the plan says.
