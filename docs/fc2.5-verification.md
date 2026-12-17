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
- No module uses inline HTML injection.
- The import graph has no cycles.
- `domain/` and `config/` import only `config/`, with no React, DOM or fetch.
- Worker and server code share only the config and source-policy modules with the client.
- Only App and the controllers import persistence.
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
- `bench:render` takes `--rounds N` and `--throttle N` (DevTools CPU throttling). It also records long tasks (main-thread tasks over 50 ms, from the Long Tasks API) per sample.
- `bench:render` adds a 60-child fan-out (`wide60`) and prints a p50/p95 table.
- `bench:export` takes `--samples N`, adds a 61-node fan-out and reports p95.
- `CHROMIUM_PATH` selects a preinstalled browser when it differs from the lockfile's build.

p95 is nearest-rank. Below 20 samples it is the maximum.

```sh
npm run bench:render -- --rounds 10
npm run bench:render -- --rounds 5 --throttle 4
npm run bench:export -- --samples 10
```

Host: Intel Xeon @ 2.3 GHz with 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88, Mermaid 11.14.0. Earlier baselines used an AMD EPYC host and Chromium 147. Absolute times across the two hosts are not a regression comparison. Use them as the reference for future runs on this host.

### Render (10 rounds, unthrottled; milliseconds)

| Scenario | Preview p50 | Preview p95 | Execute p50 | Execute p95 | Longest task p95 | FC2.3 preview p50 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cold request | 211.1 | 293.2 | 99.4 | 147.1 | 72 | 293.4 |
| Flow 6 | 200.6 | 215.3 | 36.8 | 48.0 | 0 | 204.1 |
| Flow 40 | 312.6 | 354.8 | 137.7 | 176.6 | 179 | 312.1 |
| Flow 120 | 578.8 | 812.5 | 373.2 | 586.7 | 609 | 612.7 |
| Wide 60 | 371.4 | 471.2 | 189.5 | 273.4 | 280 | — |
| Sequence | 202.6 | 207.3 | 34.8 | 42.8 | 0 | 204.3 |
| Class | 202.6 | 223.0 | 44.3 | 56.3 | 0 | 221.0 |
| Rapid (15 edits) | 192.3 | 206.6 | 28.8 | 36.6 | 0 | 200.2 |
| Sustained (40 edits) | 197.7 | 220.7 | 34.0 | 49.4 | 0 | 209.2 |
| Recovery | 192.0 | 205.4 | 31.3 | 39.1 | 0 | 193.7 |
| Switch with hold | 1638.3 | 1659.1 | 34.5 | 49.3 | 0 | 1616.5 |
| Backlog with hold | 581.4 | 601.9 | 48.9 | 67.6 | 66 | 568.2 |
| Presets (8 clicks) | 284.1 | 327.9 | 62.7 | 77.4 | 122 | 277.9 |

Navigation to the first valid image took 329.1 ms (median). Scheduler counts match FC2.3: one start for rapid and sustained bursts, one discard each for switch and backlog, and at most one waiting and one active job. Presets took one start per eight clicks (median), against two in FC2.3, within the noise noted there. All 20 invalid/recovery pairs recovered.

### Render with 4× CPU throttling (5 rounds)

| Scenario | Preview p50 | Preview p95 | Execute p50 | Longest task p95 | Starts |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold (navigation 1293.5) | 830.8 | 1297.1 | 383.4 | 487 | 1 |
| Flow 6 | 429.0 | 514.7 | 183.7 | 212 | 1 |
| Flow 40 | 949.8 | 1504.9 | 678.0 | 1138 | 1 |
| Flow 120 | 2107.4 | 2711.4 | 1651.8 | 2312 | 1 |
| Wide 60 | 1779.5 | 2167.8 | 1390.6 | 1805 | 1 |
| Rapid (15 edits) | 364.7 | 400.0 | 140.4 | 152 | 1 |
| Sustained (40 edits) | 379.5 | 529.4 | 153.0 | 496 | 1 |
| Presets (8 clicks) | 581.9 | 672.8 | 260.6 | 547 | 7 |

### Export (10 samples after one warmup; milliseconds)

| Diagram | SVG p50 | SVG p95 | PNG p50 | PNG p95 | PNG pixels |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chain 6 | 0.9 | 1.7 | 92.3 | 160.1 | 55,468 |
| Chain 40 | 1.0 | 2.4 | 251.1 | 311.1 | 428,328 |
| Chain 120 | 1.3 | 2.5 | 540.3 | 634.2 | 1,376,090 |
| Wide 61 | 1.2 | 1.6 | 369.9 | 474.6 | 1,437,806 |

Byte counts at each size are consistent with FC2.4.

### Findings

1. **Mermaid execution is one synchronous long task.** The longest task follows execution time closely. Unthrottled it is about 0.6 s at p95 for 120 nodes. With 4× throttling it reaches 1.1 s for 40 nodes and 2.3 s for 120. Input is blocked for that whole time. Debouncing stops bursts from repeating the cost, but a keystroke typed just after the timer fires waits for the full render. The queue cannot split this task. Mermaid needs DOM layout, so a Worker is not a direct option.
2. **Keystrokes have their own main-thread cost.** With 4× throttling, typing produced 13–18 long tasks per burst at p95 (up to about 500 ms) with only one Mermaid start. Unthrottled it produced none. The cost is React re-rendering for each edit (App, editor, layout and viewer), not rendering the diagram.
3. **Preset debounce depends on device speed.** On a slow CPU, consecutive preset clicks arrived more than 200 ms apart, so seven of eight started a render. Waiting stayed bounded at one job and each render reflected a deliberate click. This matches the FC2.3 note that further tuning needs real input timing.
4. **Browsers limit repeated downloads.** Chromium starts no more than ten downloads from one page in automation. The eleventh SVG click produced no download. `bench:export` now opens a fresh page every five downloads. Real users may see the browser's "multiple downloads" permission instead. The app reports that an export started, which is all it can know.
5. **Synthetic tests cannot measure real typing rhythm.** Playwright `fill` sends several input events per action, so the measured intervals reflect the automation, not typing. Measuring real rhythm needs field data, which FlowCanvas intentionally does not collect.

## Follow-up

- Keep machine-dependent time limits out of CI, as FC2.3 and FC2.4 recommended. Scheduler counts, leak accounting and the architecture rules are deterministic and run in CI.
- Profile per-keystroke rendering (Finding 2). Likely first steps: stabilize the `editorPanel` element and viewer props so an edit does not re-render unrelated trees.
- For large diagrams on slow devices (Finding 1), consider lengthening the text debounce for large documents, or showing a render-in-progress hint, before attempting more invasive changes.
- Still not covered: Firefox and WebKit download and render behavior, real mobile hardware, and the FC1 rollout check (namespace isolation, legacy rows, D1 reads and throttling under representative traffic).

## Verification

Dependency installation, TypeScript, 69 unit tests (52 existing plus 17 new) and `build:check` passed. Entry gzip measured 172.24 KiB (−0.01 KiB from FC2.4, budget 220 KiB). The complete Chromium run passed 68/68 cases, including 2 new ones, with no retries. One run before the flaky-test fix reported the shortcut case as flaky. Its targeted repeats are described above. Against the production build, the workflow, export and security specs passed 14 cases. The development-only validator case is skipped there, as before.
