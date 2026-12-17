# FC2.5 follow-up — Cross-engine downloads and keystroke baseline

Baseline `226148c` (FC2.5, PR #10). This follow-up covers two items left open by FC2.5:
- The PR #10 review asked whether revoking the object URL right after the download click is safe in Firefox and WebKit.
- FC2.5 finding 2 (per-keystroke re-rendering) had no baseline yet. FC3.1 needs one to compare against when the editor moves to CodeMirror 6.

No application code changes.

## Downloads in Firefox and WebKit

`utils/download.ts` creates an object URL, clicks a temporary anchor, and revokes the URL in a `finally` block in the same task. That is safe only if the engine has already taken the blob when `click()` returns.

### What runs

- Every end-to-end test that triggers or checks a download (Save, Save As, SVG, PNG, and the failure and cancellation paths) carries the `@download` tag. That is 20 existing tests plus one new one.
- `playwright.config.ts` adds `firefox` (Desktop Firefox) and `webkit` (Desktop Safari) projects with `grep: /@download/`. Chromium still runs every test.
- CI keeps the existing job on Chromium (`--project=chromium`). A new `download-e2e` job runs a `firefox`/`webkit` matrix with `fail-fast: false`, so one engine's failure does not cancel the other.

New spec: `tests/e2e/download-revoke.spec.ts` saves a 120-node source and downloads its SVG and PNG. For each download it checks that:
1. The browser reports no failure.
2. The anchor click used a `blob:` URL, and that URL was already revoked when the click's task ended (checked in a microtask queued after `click()`).
3. The file is complete:
   - The `.mmd` file matches the source byte for byte.
   - The SVG ends with `</svg>` and contains the first and last node labels.
   - The PNG has its signature and final `IEND` chunk, and decodes to the size given in its IHDR.
4. Afterwards only the preview image holds an object URL, and no temporary anchor or render host remains.

Negative control: when `download.ts` was changed temporarily to revoke the URL *before* the click, the new spec failed in both Firefox and WebKit because no download event arrived. The change was then reverted.

### Results

Playwright 1.59.1 with Firefox 148.0.2 (build 1511) and WebKit build 2272. The browsers were extracted from the official `mcr.microsoft.com/playwright:v1.59.1-noble` image, because the Playwright download host is not reachable from this environment. CI installs them with `npx playwright install --with-deps`.

| Run | Result |
| --- | --- |
| Firefox + WebKit, `@download` tests | 42/42 passed (21 per engine) |
| All three projects together with `CI=1` (retries allowed) | 111/111 passed (69 Chromium + 21 + 21), none retried or flaky |
| One-off: the **whole** suite on Firefox and WebKit, before tagging | 136/136 passed |

Revoking immediately after the click is safe in all three engines: every download arrived complete. CI runs only the tagged subset on Firefox and WebKit. The full suite took 6.7 minutes on the two engines here, against 2.6 minutes for the subset.

## Per-keystroke cost (baseline for FC3.1)

### Method

```sh
npm run bench:keystroke -- --rounds 10
npm run bench:keystroke -- --rounds 5 --throttle 4
```

`scripts/bench-keystroke.mjs` builds a temporary production SPA, as `bench:render` does, with two changes:
- `react-dom/client` resolves to `react-dom/profiling`.
- Three `<Profiler>` boundaries wrap the whole app, `EditorPanel` and `MermaidViewer`.

The probes fail the run if the source they patch moves.

Each round opens a fresh 1280×800 page. For each document (linear flowcharts of 6, 40 and 120 nodes), it waits for the preview, then puts the caret at the end on a new line. It then types `%% typing benchmark k` (20 keys, one `keyboard.type` per key) with 80 ms between keys. That interval is below the 150 ms text debounce, so Mermaid does not run during the burst. A keystroke owns the React commits until the next key or for 100 ms, whichever ends first, so the render after the last key is never counted.

| Column | Meaning |
| --- | --- |
| handler | `input` capture listener → `window` bubble listener. React's controlled-input update and its synchronous commits happen inside this span. |
| frame | Input event timestamp → first task after the next animation frame. This approximates "visible in the next frame", including the wait for vsync. |
| app / editor / viewer | React `actualDuration` summed over the keystroke's commits, per Profiler. |
| first / second | `actualDuration` of the app's first and second commit. |
| share | First commit's `actualDuration / baseDuration`. A value of 1.0 means no component bailed out, so the whole tree rendered. |
| commits | Commits per keystroke (max) and synchronous commits within the event (min). |

Host: Intel Xeon @ 2.10 GHz with 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88, React 19.2.5. FC2.5 used a 2.3 GHz Xeon host, so these absolute times are not a regression comparison against FC2.5. Rerun both revisions on one host when comparing with FC3.1.

The Event Timing API is not reported. Headless Chromium gave about 160 ms for every key whatever the work, so it does not describe the page.

### Results: unthrottled (10 rounds × 20 keys = 200 keystrokes per row; ms)

| Document | handler p50 | handler p95 | frame p50 | frame p95 | app p50 | app p95 | first p50 | second p50 | editor p50 | editor p95 | viewer p50 | viewer p95 | share | commits | long tasks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Flow 6 | 3.2 | 5.4 | 26.5 | 45.7 | 1.8 | 2.9 | 1.4 | 0.4 | 0.7 | 1.3 | 0.5 | 0.9 | 1.0 | 2 (2 sync) | 0 |
| Flow 40 | 2.7 | 4.1 | 24.8 | 43.5 | 1.5 | 2.1 | 1.1 | 0.3 | 0.6 | 0.9 | 0.4 | 0.7 | 1.0 | 2 (2 sync) | 0 |
| Flow 120 | 2.8 | 3.9 | 24.6 | 51.0 | 1.4 | 2.2 | 1.1 | 0.3 | 0.5 | 0.9 | 0.4 | 0.7 | 1.0 | 2 (2 sync) | 0 |

### Results: 4× CPU throttling (5 rounds × 20 keys = 100 keystrokes per row; ms)

| Document | handler p50 | handler p95 | frame p50 | frame p95 | app p50 | app p95 | first p50 | second p50 | editor p50 | editor p95 | viewer p50 | viewer p95 | share | commits | long tasks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Flow 6 | 14.0 | 26.9 | 31.8 | 73.1 | 7.8 | 15.1 | 6.0 | 1.9 | 2.9 | 7.4 | 2.1 | 4.7 | 1.0 | 2 (2 sync) | 1 |
| Flow 40 | 12.2 | 18.0 | 33.2 | 80.9 | 6.2 | 9.0 | 4.8 | 1.5 | 2.3 | 3.8 | 1.6 | 3.0 | 1.0 | 2 (2 sync) | 0 |
| Flow 120 | 12.2 | 23.7 | 33.1 | 79.3 | 6.4 | 9.0 | 4.9 | 1.5 | 2.3 | 4.2 | 1.7 | 3.2 | 1.0 | 2 (2 sync) | 3 |

"Long tasks" is the total over all of a row's keystrokes, not a per-key figure.

### Findings

1. **Every keystroke re-renders the whole tree.** `share` is 1.0 in every row: in the first commit no component bails out. That includes the editor panel with its menus, tabs and local library panel, the layout, and the preview viewer. The cause is the structure FC2.5 named: `App` owns the draft, `editorPanel` is a new element on each render, and `AppLayout`/`MermaidViewer` take the whole `draft`.
2. **Each keystroke commits twice, both synchronously.** The second commit comes from `useMermaidRender`. Its layout effect submits the new document to the preview scheduler, which publishes the `pending` state through `setState`. React then re-renders `AppLayout`'s subtree before the event returns. The second commit is about a quarter of the cost of the first.
3. **Today the cost is small and does not grow with document length.** Unthrottled, the whole event takes about 3 ms (p95 ≤ 5.4 ms). At 4×, it takes about 12–14 ms (p95 18–27 ms), with 4 long tasks over 300 keystrokes. The 6-, 40- and 120-line documents cost the same, so the textarea's value update is not the limiting factor at these sizes. Most of the handler time sits outside React's render phase (app ≈ half of handler): event dispatch, the draft commit and `localStorage` persistence, and DOM commit work.
4. **This does not reproduce FC2.5's 5–18 long tasks for typing bursts.** The two benchmarks measure different things:
   - `bench:render` replaces the whole document with `fill()` on each edit and counts long tasks across the whole sample, including the final Mermaid render and image load.
   - This benchmark sends single keys and counts only each keystroke's own window.

   Use this benchmark for keystroke comparisons. Keep `bench:render` for render latency.

### For FC3.1

Run `bench:keystroke` on the CodeMirror 6 branch and on this baseline on the same host, unthrottled and at 4×. Compare handler, frame, and the editor/app Profiler durations. CodeMirror changes how input arrives:
- It edits its own DOM and reports changes through a transaction listener, not a controlled `<textarea>`.
- The `input` listener and the `aria-label` locator in this script will need updating.
- `share` and the commit count will show whether the React tree still re-renders per key.

Keep the method otherwise unchanged (keys, interval, documents, and the 100 ms ownership window) so the numbers stay comparable.
