# FC3.3 — Editing workflow and mobile

Baseline `ad56eb7` (FC3.2, PR #15). The plan is in [implementation-plan.md](implementation-plan.md#fc33-plan--editing-workflow-and-mobile). This document records what was built and measured, and where the result differs from the plan.

## What changed

- **View state** (`domain/view-state.ts`, stored by `utils/persistence.ts` as `flowcanvas.view.v1`):
  - `{ split, sideTab, zoom, mobileView }`. Each field is validated on its own.
  - `hooks/useViewState.ts` keeps it outside React state. Split, tab and mobile view are written when they change. Zoom is written at most every 250 ms, and on `pagehide`.
- **Split.** The panels now have ids and percentage sizes (`minSize="20%"`, `maxSize="80%"`). Before, `defaultSize={35}` and `minSize={20}` were pixels in `react-resizable-panels` 4, so the editor could be dragged down to 20 px. `onLayoutChanged` saves the editor's share when a drag ends. The saved share is the `defaultLayout` on the next visit.
- **Zoom mode** (`MermaidViewer`):
  - Fit is today's behavior: fit after each new image and after a resize.
  - Zoom buttons, Alt shortcuts, wheel, pinch and dragging make the zoom manual. New images and resizes then keep the transform.
  - Fit (button or Alt+0) returns to fit mode.
  - A saved scale is applied to the first image after mount, centered. The pan position is not saved.
  - A different document (New, Open, an example, a starter, a library or shared diagram) returns to fit mode; edits of the same document keep the manual zoom.
- **Editor commands** (`editor/commands.ts`, DOM-free):
  - `run`/`bind` channel. With no editor mounted, the app shows the code (Editor tab; Code view on phones), and the latest command waits until the editor binds.
  - `applyEdit(buffer, edit)`: commit typed text, apply the edit, commit the edit.
  - CodeMirror: the edit is dispatched as a user edit (`userEvent: 'input.paste'`) with `isolateHistory.of('full')`, so it is its own undo step. The lineage and undo history stay. `undo`/`redo` are CodeMirror's commands.
  - Fallback textarea: edits select the range and use `document.execCommand('insertText')` (or `'delete'`), so they enter the browser's undo history; `setRangeText` only where `execCommand` is unavailable. `document.execCommand('undo'|'redo')` for undo and redo.
- **Snippets** (`editor/snippets.ts`, DOM-free):
  - 8 starters (flowchart, sequence, class, state, entity relationship, Gantt, pie, mindmap), 1–6 syntax entries per kind, plus Comment for every kind.
  - `detectDiagramKind`, `planInsertion` and `planStarter` are pure. `snippetCommand` and `starterCommand` build the editor commands.
  - The module is a separate 2.2 KiB (gzip) chunk. `editor/snippet-loader.ts` imports it when a menu opens.
- **Menu.**
  - Tools → **Insert** (a disclosure like Examples) lists "Syntax · {kind}" and "New diagram".
  - A starter on a blank editor fills it in place (one undo step). Otherwise it opens as a new, untitled document, like Examples: the discard prompt appears when there are unsaved changes, and the file name and local-library identity are not kept, so Save to Local cannot overwrite the earlier diagram.
  - The mobile sheet has an **Edit** section first, with Undo and Redo. Both close the sheet.
  - An insert focuses the editor. The mobile sheet no longer moves focus back to the menu button after a command.
- **Mobile.**
  - The editor wraps lines below `md` (`EditorView.lineWrapping`, set at mount).
  - The viewport meta has `interactive-widget=resizes-content`.
  - The Code/Preview buttons and the menu button are 36 px tall (they were 28 px and 32 px).
  - In the Code view, the Preview button shows a red dot and is named "Preview, has an error" when the preview has failed.
- **Shortcuts** (`AppLayout` with `utils/view-shortcuts.ts`, matched by `event.code`, Alt without Ctrl, Meta or Shift):
  - Scope: never in other text fields (Config, Font Family, the publish and library forms) and never while the desktop menu or mobile sheet is open. In the editor a shortcut applies only when `event.key` is the plain key (`=`, `-`, `0`, `p`, `Enter`); macOS Option produces another character (`≠`, `–`, `º`, `π`), so Option typing reaches the editor unchanged.
  - `Alt+=` / `Alt+-` zoom in and out, and `Alt+0` fits. Numpad keys work too.
  - `Alt+P` switches view. On phones it switches between Code and Preview. On desktop it moves focus between the editor and the preview, a `region` named "Diagram preview" with `tabIndex=-1`, so the Tab order is unchanged.
  - `Alt+Enter` toggles full screen, and `Escape` leaves it.
  - The viewer buttons carry `aria-keyshortcuts` and show the key in their titles.
- **Full screen.**
  - A button in the viewer's zoom group.
  - The app renders only the preview, `fixed inset-0`, with the same controls. The editor unmounts and keeps its text and undo history, as it does on the mobile switch.
  - The page also asks for browser full screen where the Fullscreen API is available. If the browser leaves full screen, so does the app. A rejected request is ignored.
  - Focus moves to the full-screen toggle on entering and leaving, so the keyboard is not left on an unmounted element.
- **Tests and docs:**
  - New: `tests/e2e/editing-workflow.spec.ts` (11 tests) and the unit tests `view-state`, `snippets`, `editor-commands` and `view-shortcuts`.
  - CI uploads `test-results/` when an end-to-end job fails.
  - The architecture test adds three rules: the Fullscreen API is used only in `AppLayout`, snippets and commands stay DOM- and CodeMirror-free, and only the loader imports the snippet chunk. `useViewState` is added to the allowed persistence importers.
  - README feature and shortcut list updated.

## Differences from the plan

- **Command shape.** The plan named `insert` and `starter` commands. They became one `edit` command that carries its plan function, built by `snippetCommand`/`starterCommand`. The editor calls it on its text as it is after the flush. This let the snippet data move out of the entry bundle without the editor importing it.
- **Snippet data is lazy-loaded.** The plan had it in the entry ("the menu lists it"). In the entry, the build was +5.05 KiB. As a separate chunk it is loaded when the desktop menu or mobile sheet opens. Insert shows "Loading…" until then, and a retry message if the chunk fails.
- **The view-state type and parser live in `domain/view-state.ts`.** The viewer and layout need its bounds, and importing `utils/persistence.ts` from them would have widened the persistence boundary that the architecture test guards.
- **Alt+P in full screen** leaves full screen (not listed in the plan).
- **Insert from another tab** inserts at the cursor the editor had before it unmounted. The editor keeps its selection across a remount (FC3.1 follow-up). So in the "Insert from the Config tab" case the comment lands after the last line, not after the header.
- **Starters** (changed in review). The plan replaced the current document in place and kept its file name; undo was the safety net. That lost the text after a reload and let the next Save to Local overwrite the library copy. A starter now opens as a new document behind the discard prompt, except on a blank editor.
- **Shortcut scope** (changed in review). The plan intercepted the Alt keys everywhere. They are now limited as described under Shortcuts.
- **Full-screen test on Firefox.** Headless Firefox really enters browser full screen, so the window grows (1280 → 1366 wide). The test compares the preview with `window.innerWidth`/`innerHeight` instead of the viewport size. The open-menu check blurs the menu button first: Firefox activates a focused button on Alt+Enter, which closed the menu through its own toggle (full screen correctly stayed off).
- **WebKit manual zoom (test timing, not a code bug).** Instrumented CI runs showed that headless WebKit can go 300–600 ms without a frame after a click. The test's "settled" check (two equal samples 150 ms apart) read the scale between the first and second Zoom in (7.33); the second click's animation then finished during the next render and reached the 10× cap. The app never changed a manual zoom on render. The same stall made the Fit check read 10 before the fit animation began. The test now waits for each click's zoom to start and treats the scale as settled only after one second without change.
- **Fallback undo test on WebKit.** Playwright's WebKit reports `navigator.platform` as `MacIntel` on Linux, so the test pressed Meta+Z, which a native Linux textarea ignores. It now presses `ControlOrMeta+Z` (the host's key). In CI, Ctrl+Z, `execCommand('undo')` and the app's flow all undid the insert on WebKit.
- **Five existing end-to-end tests** left the page on the Local tab and then reloaded or opened another page. They now expect the Local tab to be restored and click Editor (`library-revision.spec.ts`: `openShared`, the revisionless snapshot, the second tab; `draft-recovery.spec.ts`: the recovered library identity). Their intent is unchanged; the restored tab is the new behavior.

## Verification

| Check | Result |
| --- | --- |
| `npm run lint` | passed |
| Unit tests | 120/120 passed (97 before: 3 view-state, 10 snippet, 5 command, 3 shortcut-scope and 2 architecture tests are new) |
| `npm run build:check` | passed. Entry **178.47 KiB** gzip (baseline 174.74, **+3.73 KiB**; plan ≤ 3 KiB). Snippet chunk 2.2 KiB |
| E2E, Chromium, full suite | 104/104 passed (93 before + 11 new) |
| E2E, Firefox and WebKit | **Not run on this host**: the Playwright Firefox and WebKit builds could not be downloaded here (the network policy blocks `cdn.playwright.dev`). They run in CI on the PR (`download-e2e` job, `@download` and `@editor`); results are in the PR. |

**Negative controls** (each made temporarily, then reverted):

| Change | Result |
| --- | --- |
| No `isolateHistory` on inserts | "Insert adds syntax … as one undo step" failed (undo also removed the typed text) |
| Always fit after a render | "the side tab and preview zoom come back …" failed (manual zoom lost) |

## Measurements

### Bundle

The +3.31 KiB comes from (standalone minified gzip deltas): the zoom mode, full-screen button and controls in `MermaidViewer` (+0.66), shortcuts and full screen in `AppLayout` (+0.81), the Insert and Edit menu sections (+0.44), the view state (+0.7) and App wiring (+0.26). New icons (Undo2, Redo2, SquarePlus, Expand, Shrink) account for 0.41 KiB of the build total. The review fixes added 0.42 KiB more (shortcut scoping, starters as new documents, zoom reset per document, focus after full screen), for **+3.73 KiB**. The 0.73 KiB over the plan's target was not cut further: the remaining candidates were dropping icons or shortening accessible labels. The overrun is recorded in the plan.

### bench:typing

Same script, same host, one run after another (`ad56eb7` in a separate worktree). Host: Intel Xeon @ 2.30 GHz with 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88. 3 rounds, 54 keys per row. FC3.3 does not change the typing path, so the two should match within noise.

| Nodes | 1× render p50 | 1× starts | 1× key delay p95 | 1× blocked | 4× render p50 | 4× starts | 4× key delay p95 | 4× blocked | 4× paused |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 10 | 52.5 → 47.5 | 6 → 6 | 2.2 → 2.0 | 0 → 0 | 190 → 230 | 6 → 6 | 178 → 185 | 11 → 11 | 0 → 0 |
| 40 | 127 → 128 | 6 → 6 | 5.4 → 21.7 | 0 → 0 | 582 → 618 | 1 → 1 | 4.0 → 3.2 | 0 → 0 | 0 → 0 |
| 120 | 385 → 365 | 1 → 1 | 1.0 → 0.9 | 0 → 0 | 1,657 → 1,951 | 1 → 1 | 5.2 → 8.8 | 0 → 0 | 0/3 → 2/3 |
| 250 | 714 → 748 | 1 → 1 | 0.8 → 1.0 | 0 → 0 | 3,710 → 3,718 | 1 → 1 | 4.4 → 5.6 | 0 → 0 | 3/3 → 3/3 |
| 500 | 1,541 → 1,666 | 1 → 1 | 1.0 → 0.8 | 0 → 0 | 7,985 → 6,907 | 1 → 1 | 11.3 → 5.0 | 0 → 0 | 3/3 → 3/3 |

Starts and blocked keys are identical in every row. The 120-node row at 4× sits near the 2,000 ms pause threshold (FC3.2): its renders measured 1,657 ms on the baseline run and 1,951 ms on the branch run, so the branch run paused in 2 of 3 rounds. The renderer and scheduler are unchanged. The 1× key delay p95 for 40 nodes (5.4 → 21.7 ms) is one round's outlier; no key waited over 100 ms in either run.

## Against the acceptance criteria

| Criterion | Result |
| --- | --- |
| Lint, unit tests, `build:check`; entry growth ≤ 3 KiB | Lint, unit and build passed. **Entry +3.73 KiB: 0.73 KiB over** (see Bundle; recorded in the plan). |
| Full Chromium suite; Firefox and WebKit on `@download` and `@editor`; nothing skipped, retried or loosened | Chromium passed. **Firefox and WebKit were not run locally**; they are left to CI on the PR. Five existing tests were updated for the restored tab (see Differences). |
| `bench:typing` unchanged within noise | Met: starts and blocked keys identical in every row. |
| Results in this document and the PR; PR states that real-device and screen-reader testing were not done | Done. |

## Not done

- **No real-device testing.** Touch targets, line wrapping, `interactive-widget` and the sheet were checked only in Chromium's mobile emulation (390 × 844 with touch). iOS Safari ignores `interactive-widget`, and its full-screen support differs; neither was checked on a device.
- **No screen-reader testing.** The new names (`Preview, has an error`, `Diagram preview`, `Full screen preview` / `Exit full screen`), `aria-keyshortcuts` and the Insert disclosure were checked through Playwright's accessibility queries only.
- **Alt shortcuts on non-US layouts** were not checked on real keyboards; the scope rule (plain `event.key` in the editor) was checked with synthetic Mac Option events only.
