# FC2.5 — Cross-workflow verification

Baseline `f3b46c8` (FC2.4, PR #9). FC2.5 checks that the FC2.1–FC2.4 boundaries hold together across complete workflows. It also records performance with larger samples and on a constrained CPU. It adds no features, storage fields, Worker routes or security policy changes.

## Architecture

`tests/unit/architecture.test.ts` turns the ownership tables from earlier phases into static checks. It reads `src` and fails when a module reaches past its boundary:

| Capability | Only owner |
| --- | --- |
| Mermaid import and the shared render queue instance | `utils/mermaid-render.ts` |
| `ValidatedSvg` brand cast and `innerHTML` (inert template) | `utils/mermaid-security.ts` |
| Download anchors | `utils/download.ts` |
| Export canvas | `utils/diagram-export.ts` |
| Web Storage / IndexedDB | `utils/persistence.ts` / `utils/local-gallery.ts` |
| History writes | `hooks/useWorkspaceController.ts` |
| `useMermaidRender` subscription | `components/AppLayout.tsx` |

The test also checks these rules:
- The dependency graph counts static, re-exported, side-effect and dynamic imports. A dynamic import must use a string literal.
- Download links are detected whether created with `createElement('a')`, a `.download` assignment or JSX `<a download>`.
- No module uses inline HTML injection.
- The import graph has no cycles.
- `domain/` and `config/` import only `config/`, with no React, DOM or fetch.
- Worker and server code share only the config and source-policy modules with the client.
- Only four modules import persistence: `App.tsx` (theme preference), `hooks/workspace.ts` (types only), `hooks/useWorkspaceController.ts` (drafts and share loading) and `hooks/useEditorFileActions.ts` (`buildShareUrl`).
- The viewer neither renders nor downloads by itself.

A deliberately planted `localStorage` call in `utils/preview.ts` failed the Web Storage rule as expected. These checks are static: they catch drift, not runtime misuse.

### Corrections found during review

- **Source downloads could leak.** FC2.4 gave diagram export a `finally` cleanup, but Save and Save As kept a separate helper without one: if the browser threw on `click`, the anchor and object URL stayed behind. Both paths now use `utils/download.ts`. Unit tests cover cleanup after a successful click and after a throwing one.
- **Save now uses a single snapshot.** Save previously downloaded the rendered `code` and then marked `readDraft()` as saved. Within one synchronous handler these were always the same, but nothing enforced that. Save, Save As and Copy share link now read the latest draft once. The bytes handed to the browser are the same document that `fileDownloaded` marks clean. Behavior is unchanged.

## Behavior

`tests/e2e/workflows.spec.ts` runs one browser session through every FC2 boundary in order:
1. Edit, then Save with Ctrl+S. The downloaded bytes match, and the draft is marked clean.
2. Introduce a syntax error. The same-lineage fallback is shown and export is disabled.
3. Recover. The SVG download contains only the new labels.
4. Copy a share link, open it, and edit and export the shared copy. The local draft's stored bytes are unchanged.
5. Return to the local draft.
6. Save to the local library, edit, then load the saved copy back. The draft is clean again.
7. Export PNG. The fresh strict render is a valid PNG.
8. Export SVG again. The file holds the restored document, not the discarded edit.

A second case alternates 13 valid and invalid edits and then exports. Both cases count object URLs through `URL.createObjectURL`/`revokeObjectURL` wrappers. At rest only the preview image may hold a URL. There must be no `a[download]` or render host. Removing `revokeObjectURL` from the download helper made both cases fail (two and four live URLs).

### Flaky test

`mobile Preview opens a file with the keyboard shortcut` failed in 2–6 of 15 parallel repeats on both the baseline and this branch. Instrumentation showed the app behaved correctly every time: the keydown handler ran and called `input.click()` with active user activation. The cause was in the test harness. Playwright enables file-chooser interception asynchronously after `waitForEvent('filechooser')` subscribes, and a fast shortcut could outrun it. The test now subscribes before navigation. It then passed 45 of 45 repeats. No assertion or timeout changed.

## Performance

### Method

The benchmarks gained options:
- `bench:render` takes `--rounds N` and `--throttle N` (DevTools CPU throttling). It also records long tasks (main-thread tasks over 50 ms, from the Long Tasks API) per sample. It drains queued entries with `takeRecords()` instead of waiting on a timer.
- `bench:render` adds a 60-child fan-out (`wide60`) and prints a p50/p95 table.
- `bench:export` takes `--samples N`, adds a 61-node fan-out and reports p95. Each fresh page makes one uncounted warmup download, then at most four measured ones.
- `CHROMIUM_PATH` selects a preinstalled browser when it differs from the lockfile's build.

p95 is nearest-rank. Below 20 samples it is the maximum. Percentiles use only finite samples, indexed by the filtered count.

```sh
npm run bench:render -- --rounds 10
npm run bench:render -- --rounds 5 --throttle 4
npm run bench:export -- --samples 10
```

Host: Intel Xeon @ 2.3 GHz with 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88, Mermaid 11.14.0. Earlier baselines used an AMD EPYC host and Chromium 147. Absolute times across the two hosts are not a regression comparison. Use them as the reference for future runs on this host.

### Render (10 rounds, unthrottled; milliseconds)

| Scenario | Preview p50 | Preview p95 | Execute p50 | Execute p95 | Longest task p95 | FC2.3 preview p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold request | 207.7 | 239.7 | 98.9 | 112.4 | 71 | 293.4 |
| Flow 6 | 203.5 | 221.9 | 38.1 | 52.4 | 0 | 204.1 |
| Flow 40 | 329.5 | 370.6 | 156.6 | 185.7 | 187 | 312.1 |
| Flow 120 | 538.8 | 679.8 | 338.9 | 457.7 | 477 | 612.7 |
| Wide 60 | 413.7 | 455.1 | 218.2 | 267.3 | 256 | — |
| Sequence | 200.5 | 213.1 | 33.4 | 51.9 | 0 | 204.3 |
| Class | 204.1 | 223.0 | 45.1 | 52.7 | 0 | 221.0 |
| Rapid (15 edits) | 191.6 | 207.4 | 29.4 | 39.9 | 0 | 200.2 |
| Sustained (40 edits) | 190.6 | 208.3 | 28.6 | 42.1 | 0 | 209.2 |
| Recovery | 191.7 | 208.3 | 29.6 | 34.5 | 0 | 193.7 |
| Switch with hold | 1638.0 | 1653.8 | 37.3 | 45.7 | 0 | 1616.5 |
| Backlog with hold | 576.7 | 594.4 | 45.2 | 64.1 | 70 | 568.2 |
| Presets (8 clicks) | 265.4 | 298.0 | 47.8 | 75.9 | 81 | 277.9 |

Navigation to the first valid image took 310.8 ms (median). Scheduler counts match FC2.3: one start for rapid and sustained bursts, one discard each for switch and backlog, and at most one waiting and one active job. Presets took one or two starts per eight clicks (median 1.5), as in FC2.3. All 20 invalid/recovery pairs recovered.

### Render with 4× CPU throttling (5 rounds)

| Scenario | Preview p50 | Preview p95 | Execute p50 | Longest task p95 | Starts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold (navigation 978.3) | 651.8 | 814.7 | 320.7 | 295 | 1 |
| Flow 6 | 367.5 | 480.9 | 147.3 | 192 | 1 |
| Flow 40 | 882.9 | 908.4 | 603.9 | 626 | 1 |
| Flow 120 | 1969.0 | 2795.0 | 1563.0 | 2434 | 1 |
| Wide 60 | 1186.1 | 1251.3 | 853.4 | 936 | 1 |
| Rapid (15 edits) | 377.9 | 470.5 | 150.2 | 221 | 1 |
| Sustained (40 edits) | 343.4 | 394.0 | 128.8 | 135 | 1 |
| Presets (8 clicks) | 531.6 | 581.7 | 227.4 | 353 | 7 |

Throttled runs vary more between runs than unthrottled ones. An earlier five-round run, made before the review fixes, recorded 13–18 long tasks at p95 for the typing bursts. This run recorded 5–10.

### Export (10 samples, each page's warmup excluded; milliseconds)

| Diagram | SVG p50 | SVG p95 | PNG p50 | PNG p95 | PNG pixels |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chain 6 | 0.6 | 0.9 | 65.5 | 72.1 | 55,468 |
| Chain 40 | 0.8 | 1.1 | 183.6 | 214.5 | 428,328 |
| Chain 120 | 1.1 | 1.5 | 425.3 | 455.9 | 1,376,090 |
| Wide 61 | 0.8 | 1.1 | 295.7 | 364.5 | 1,437,806 |

Byte counts at each size are consistent with FC2.4. The first version of this benchmark rotated pages but excluded only the very first download, so each new page's first download counted as a sample. It reported a 120-node PNG p95 of 634.2 ms. Excluding a warmup on every page lowered it to 455.9 ms.

### Findings

1. **Mermaid execution is one synchronous long task.** The longest task follows execution time closely. Unthrottled it is about 0.5 s at p95 for 120 nodes. With 4× throttling it reaches about 0.6 s for 40 nodes and 2.4 s for 120. Input is blocked for that whole time. Debouncing stops bursts from repeating the cost, but a keystroke typed just after the timer fires waits for the full render. The queue cannot split this task. Mermaid needs DOM layout, so a Worker is not a direct option.
2. **Keystrokes have their own main-thread cost.** With 4× throttling, typing bursts produced 5–18 long tasks at p95 across two runs (up to about 500 ms), with only one Mermaid start. Unthrottled they produced none. The cost is React re-rendering for each edit (App, editor, layout and viewer), not rendering the diagram.
3. **Preset debounce depends on device speed.** On a slow CPU, consecutive preset clicks arrived more than 200 ms apart, so seven of eight started a render. Waiting stayed bounded at one job and each render reflected a deliberate click. This matches the FC2.3 note that further tuning needs real input timing.
4. **Browsers limit repeated downloads.** Chromium starts no more than ten downloads from one page in automation. The eleventh SVG click produced no download. `bench:export` now opens a fresh page every five downloads. Real users may see the browser's "multiple downloads" permission instead. The app reports that an export started, which is all it can know.
5. **Synthetic tests cannot measure real typing rhythm.** Playwright `fill` sends several input events per action, so the measured intervals reflect the automation, not typing. Measuring real rhythm needs field data, which FlowCanvas intentionally does not collect.

## Follow-up

- Keep machine-dependent time limits out of CI, as FC2.3 and FC2.4 recommended. Scheduler counts, leak accounting and the architecture rules are deterministic and run in CI.
- Profile per-keystroke rendering (Finding 2). Likely first steps: stabilize the `editorPanel` element and viewer props so an edit does not re-render unrelated trees.
- For large diagrams on slow devices (Finding 1), consider lengthening the text debounce for large documents, or showing a render-in-progress hint, before attempting more invasive changes.
- Still not covered: Firefox and WebKit download and render behavior, real mobile hardware, and the FC1 rollout check (namespace isolation, legacy rows, D1 reads and throttling under representative traffic).

## Verification

Dependency installation, TypeScript, 70 unit tests (52 existing plus 18 new) and `build:check` passed. Entry gzip measured 172.24 KiB (−0.01 KiB from FC2.4, budget 220 KiB). The complete Chromium run passed 68/68 cases, including 2 new ones, with no retries. One run before the flaky-test fix reported the shortcut case as flaky. Its targeted repeats are described above. Against the production build, the workflow, export and security specs passed 14 cases. The development-only validator case is skipped there, as before.
