# FC3.2 — Keep typing responsive while large diagrams render

Baseline `d259de0` (FC3.1, PR #12). The plan is in [implementation-plan.md](implementation-plan.md#fc32-plan--keep-typing-responsive-while-large-diagrams-render). This document records what was built and measured, and where the result differs from the plan.

## What changed

- **Measuring.** `renderMermaid(code, config, kind, options)` takes `{ signal, shouldStart, onMeasured }`.
  - It times `mermaid.initialize` + `mermaid.render`. Queue wait and the chunk import are excluded.
  - It checks `shouldStart()` after the queue takes the job and Mermaid has loaded, immediately before Mermaid runs.
  - PNG export passes only `signal`, so it is never gated and never measured.
- **Scheduler** (`utils/preview.ts`, DOM-free, with injected clock, frame and task functions):
  - `cost` is the last successful preview render of the current lineage. A failure keeps it. A new lineage resets it to unknown and renders at once.
  - `renderDelay(cost, kind)` gives `max(30 or 200, clamp(cost, 150, 1500) − 120)` ms. Below 150 ms of cost this is today's 30 ms (text) and 200 ms (config).
  - Gate: a render due while the editor holds unsynced text is skipped, both when its timer fires and inside the renderer. `resume()`, called when the editor stops holding text, re-arms it. That includes the case where the synced text turned out unchanged and nothing new was submitted.
  - Pause: from 2000 ms of cost, edits and config changes schedule nothing until `renderNow()`. A render under 1500 ms resumes live preview. A new lineage starts live.
  - `renderNow()` renders the current request at once, ungated. It also covers a submit later in the same task, because the flush before it commits newer text that React hands over before the next task. The request ends with the task.
  - Expected costs of 500 ms or more wait one painted frame (`requestAnimationFrame`, then a task) before Mermaid runs.
  - `{ cost, paused, requested }` is published through a second callback, only when the rounded-to-100 ms cost, the mode or the request changes. FC3.1's zero commits per keystroke are unchanged.
- **Hook** (`useMermaidRender(doc, sync)`):
  - It supplies the DOM frame function and subscribes to the editor's pending flag for `resume()`.
  - It exposes `renderNow` (flush, then render) and answers `EditorSync.requestRender()`.
- **Editor:**
  - Mod-Enter calls `sync.requestRender()`, ahead of the default keymap. It replaces CodeMirror's `insertBlankLine` on that key; Enter still inserts a line.
  - The fallback textarea handles Ctrl/Cmd+Enter the same way.
- **Viewer:**
  - When paused and the preview is stale, a status bar reads "Live preview paused. This diagram takes about N s to render." with a **Render now** button (`aria-keyshortcuts`). The button reads "Rendering…" while the requested render runs.
  - When a render is expected to take 500 ms or more, the progress pill reads "Rendering large diagram…" (`role="status"`) and appears without the fade.
  - While paused, the pill is hidden until Render now.
- **Tests and tools:**
  - `tests/e2e/large-diagram.spec.ts` is new.
  - `tests/e2e/editor-helpers.ts` gains `slowRendering`, `setRenderSlowdown`, `takeProbe` and `waitForPreview`.
  - `download-revoke.spec.ts` (120 nodes) now uses `waitForPreview`.
  - `bench:typing` presses Render now for paused rows, reports them, and gains a 10-node row.
  - `bench:render` finds the editor by role. It had still looked for the FC2 `<textarea>`, so since FC3.1 it failed on `main` at its first edit.

## Calibration of the slowdown stub

Mermaid called `getBBox` exactly 3 times per flowchart node: 30, 120 and 360 calls for 10, 40 and 120 nodes, counted in one render each. `slowRendering(page, ms)` busy-waits `ms` in each call. With the 10-node test document, 20 ms gives about 600 ms of real main-thread blocking and 80 ms about 2.4 s. No production hook is involved.

## Verification

| Check | Result |
| --- | --- |
| `npm run lint` | passed |
| Unit tests | 96/96 passed (88 before; 7 new scheduler tests, 1 new architecture test, and the seeded test extended with typing, gate skips, resume, measured costs, pause and Render now) |
| `npm run build:check` | passed. Entry 174.62 KiB gzip (baseline 173.53, **+1.09 KiB**; the plan asked for ≤ 1 KiB) |
| E2E, all three projects together with `CI=1` | 170 passed, 1 flaky (see below) |
| `large-diagram.spec.ts` | Chromium 7/7, plus 21/21 with `--repeat-each=3`. Firefox 7/7. WebKit 7/7 |

**Negative controls** (each change made temporarily in `preview.ts`, then reverted):

| Change | Result |
| --- | --- |
| Fixed 150 ms delay | The short-pauses case failed (renders started while typing) |
| No gate | The gate case failed |
| No `resume()` | The unchanged-text case never left pending |
| Never pause | The paused case failed |
| No painted-frame wait | The Render now case failed in **Firefox and WebKit**: Mermaid started before any frame after the hint appeared. It passed in Chromium, which dispatches input at the start of a frame, so a frame callback follows the click anyway. The wait is needed; Chromium cannot show it. |

**Flaky test.** In the full `CI=1` run, WebKit's "exports SVG and PNG from preview controls" (`file-lifecycle.spec.ts`) failed once and passed on retry. After the PNG click, "PNG export started" did not appear within 10 s, while the PNG button was enabled. It did not reproduce in 16 repeats on this branch or in 16 repeats on `d259de0`, with 4 workers in WebKit each time. The export path (`useDiagramExport`, `diagram-export.ts`) changed only in how it passes `signal`. Nothing in this change republishes a result or aborts an export. It is recorded here and not explained.

## Measurements

Same script, same host, one run after another. `d259de0` ran in a separate worktree with this branch's `bench:typing`, which works unchanged there because nothing pauses. Host: Intel Xeon @ 2.10 GHz with 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88. Pattern: three keys 60 ms apart, then 250 ms; six times (18 keys); 3 rounds, 54 keys per row. "Starts" includes the final render; in paused rows that render was started with Render now.

### bench:typing, unthrottled

| Nodes | Render p50 (ms) | Starts | Key delay p95 (ms) | Keys > 100 ms | Paused |
| --- | --- | --- | --- | --- | --- |
| 10 | 86 → 64 | 6 → 6 | 1.1 → 1.8 | 0 → 0 | — |
| 40 | 183 → 163 | 6 → 6 | 94 → 36 | 1 → 0 | — |
| 120 | 520 → 447 | **6 → 1** | 434 → **1.1** | 15 → **0** | — |
| 250 | 1,021 → 871 | **6 → 1** | 1,066 → **1.1** | 15 → **0** | — |
| 500 | 2,388 → 2,085 | **6 → 1** | 2,139 → **1.4** | 28 → **0** | 3/3 |

### bench:typing, 4× CPU throttling

| Nodes | Render p50 (ms) | Starts | Key delay p95 (ms) | Keys > 100 ms | Paused |
| --- | --- | --- | --- | --- | --- |
| 10 | 331 → 280 | 6 → 3 | 239 → 176 | 15 → 5 | — |
| 40 | 951 → 800 | **6 → 1** | 891 → **3.9** | 15 → **0** | — |
| 120 | 2,497 → 2,278 | **6 → 1** | 2,451 → **5.1** | 29 → **0** | 3/3 |
| 250 | 5,403 → 4,475 | **5 → 1** | 5,058 → **4.6** | 27 → **0** | 3/3 |
| 500 | 12,736 → 10,104 | **4 → 1** | 11,344 → **8.0** | 32 → **0** | 3/3 |

Render times are lower on the branch in every row, by about the same share. The renderer is unchanged; the code only measures it. So this is variation between the two runs on a shared host, not a speed-up.

### Other benchmarks

- **`bench:keystroke`** (5 rounds, unthrottled, both revisions): app commit time per key is 0 on both. Handler p50 is 1.2–1.4 vs 1.4–1.5 ms, frame p50 26.6–27.8 vs 27.3–30.7 ms. After a burst there are 5 commits on both, with app time 3.0–3.9 vs 3.4–4.6 ms. Unchanged within noise.
- **`bench:render`** (3 rounds, both revisions, with the locator fix):
  - Small scenarios are unchanged, with a 30 ms debounce. Flow 6 preview is 221.5 → 223.7 ms; rapid, sustained, recovery, switch and backlog are within a few ms.
  - The large-diagram rows show the intended longer wait. Flow 120's debounce is 52 ms, following Flow 40's 171 ms render. Wide 60 waits 322 ms (after Flow 120's 442 ms), and its preview time goes 435 → 700 ms. The sequence diagram after it waits 115 ms.
  - Config presets started 3 renders per 8 clicks, against 2 on the baseline. FC2.3 and FC2.5 recorded 1–2 for this click-timing-dependent scenario.

## Against the acceptance criteria

| Criterion | Result |
| --- | --- |
| Lint, unit tests, `build:check`; entry growth ≤ 1 KiB | Lint, unit and build passed. **Entry +1.09 KiB: 0.09 KiB over.** The viewer copy was already shortened; going further would mean dropping the "Rendering…" state or compressing the scheduler code. |
| Full Chromium suite; Firefox and WebKit on `@download` and `@editor`; nothing skipped, retried or loosened | Passed. The one WebKit retry is described above and did not reproduce on either revision. |
| Rows with a cost of 150–2000 ms: starts = 1, ≤ 1/54 keys blocked | **Met for every row whose render took longer than the real pause** (120 and 250 nodes at 1×, 40 nodes at 4×): 1 start, 0/54 blocked. **Not met for 40 nodes at 1× (163 ms, 6 starts) or 10 nodes at 4× (280 ms, 3 starts, 5/54 blocked).** The benchmark's pause after the last key is 60 + 250 = 310 ms, not 250, so those renders are shorter than the pause and may start by design (decision 3). The plan's criterion assumed a 250 ms pause. Even so, 40 nodes at 1× has no blocked keys, and 10 nodes at 4× went from 15 to 5. |
| Paused rows: no render while typing, 0/54 blocked | Met: 500 nodes at 1×, and 120, 250 and 500 nodes at 4×. |
| 10-node row unchanged | Met unthrottled: 6 starts and 0 blocked on both revisions. |
| `bench:keystroke` unchanged | Met |
| `bench:render`: small scenarios unchanged; large ones show the longer debounce | Met |

## Notes

- **Larger previews arrive later on purpose.** Wide 60 now appears about 0.3 s later after typing stops, because its renders take about 0.3 s.
- **The first render of a new document is not predicted.** Opening a 500-node file on a slow device still blocks once before the paused mode applies (plan non-goal).
- **The thresholds are fixed constants** (`QUIET_MIN`, `QUIET_MAX`, `PAUSE_AT`, `RESUME_BELOW`, `HINT_AT`). Real-device data would be needed to tune them.
- **The paused bar was checked only in automated tests.** As with FC3.1, there was no screen-reader pass and no real mobile device check.
