# Render performance baseline

## Repeat locally

Use the lockfile, Node 20+ and Playwright Chromium. Run separately from tests, builds and other CPU-intensive work. Port 4188 on loopback must be free.

```sh
npm ci
npx playwright install chromium
npm run bench:render
```

To compare FC2.2 without modifying this checkout, use a new sibling directory. Copy only the measuring scripts. The legacy option selects probes for the previous timer and promise tail.

```sh
git worktree add --detach ../fc22-bench 09e489c
cp scripts/bench-render.mjs scripts/render-metrics.mjs ../fc22-bench/scripts/
(cd ../fc22-bench && npm ci && node scripts/bench-render.mjs --fc22)
```

The script builds a temporary production SPA with a Vite transform, serves it locally and removes the build on exit. No Worker, bindings, remote services, application telemetry or production debug globals are required. Marks contain fixed event names only. Update the source probes when moving execution boundaries. Missing or unbalanced events can invalidate a run.

## Method

Debian 13 on AMD EPYC 9V74 (four CPU quota), Node 24.22.3, Vite 6.4.2, Mermaid 11.14.0, headless Chromium 147.0.7727.15. Each revision used three new browser contexts in one browser process. Each begins with the built-in umbrella flowchart, then exercises the same warm page in order. Cold refers to page/module state. OS caches may be warm. First use of a diagram type can load another chunk. Values are medians in milliseconds (three samples, six for invalid/recovery), except peak counts which are maxima. Phase medians need not sum to the total.

- Navigation starts at time origin. Preview ends at the image load event with export readiness checked separately. This does not measure physical paint. Text latency starts at the last input event. Config and initial requests use scheduler submission. File switch starts at file input.
- Debounce measures submission to timer callback including main thread delay. Wait covers callback to taking the valid job. Import measures dynamic import through resolution. Execution covers initialization and successful Mermaid render. Validation covers validateStaticSvg. The total includes React, source checks, image creation and browser overhead. Failed execution has no success timestamp.
- Requests count nonblank scheduled versions, starts count actual Mermaid executions. Skips are requests minus starts for these settled fixtures. Discards count completed stale renders. Pending counts enqueued jobs before take or unlink, including a transient enqueue on an idle queue. Active counts initialization through host cleanup. Times within a burst describe the last successful job.
- Flowcharts are linear chains of 6, 40 and 120 nodes. Sequence uses two messages and class uses one inheritance relation. Rapid adds 15 successive labels about 20 ms apart, sustained adds 40 about 80 ms apart. Metadata triggers four file saves. Two invalid/valid pairs test recovery. Eight consecutive Present/Minimal preset clicks use Playwright actionability checks, so intervals vary.
- Switch and backlog hold a completed 9-node render inside its slot for 1600 ms before stale checking. Switch imports an 8-node file. Backlog submits five chains (10–14 nodes) about 250 ms apart. The artificial delay is excluded from execution but included in queue occupancy and total latency. These stress results characterize cancellation and retention, not ordinary rendering speed.

## Measurements

Each pair reads FC2.2 (09e489c) → FC2.3. The cold import took 64.9 → 124.6 ms. Navigation to first valid image took 526.4 → 434.1 ms. Removing the fixed initial wait helped total latency even though import and first render took longer. Starting earlier overlaps other startup work. These samples do not establish why import slowed.

| Scenario | Debounce | Wait | Execute | Validate | Preview |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cold request | 200.4 → 24.0 | 0.2 → 0.3 | 99.8 → 118.8 | 4.2 → 4.5 | 402.1 → 293.4 |
| Flow 6 | 200.2 → 150.2 | 0.1 → 0.1 | 45.9 → 34.8 | 3.0 → 3.5 | 264.3 → 204.1 |
| Flow 40 | 200.2 → 150.2 | 0 → 0.1 | 144.8 → 137.5 | 10.3 → 10.5 | 375.4 → 312.1 |
| Flow 120 | 200.1 → 150.2 | 0.1 → 0.1 | 379.5 → 401.3 | 20.6 → 19.4 | 626.5 → 612.7 |
| Sequence | 200.3 → 150.2 | 0 → 0.1 | 42.0 → 43.4 | 1.8 → 2.3 | 254.1 → 204.3 |
| Class | 200.2 → 150.2 | 0.1 → 0 | 73.6 → 54.4 | 3.7 → 2.4 | 290.5 → 221.0 |
| Rapid | 200.2 → 150.3 | 0 → 0.1 | 35.6 → 36.7 | 2.7 → 3.3 | 248.2 → 200.2 |
| Sustained | 200.2 → 150.2 | 0 → 0.1 | 34.1 → 42.9 | 2.5 → 3.5 | 248.2 → 209.2 |
| Recovery | 200.3 → 150.2 | 0 → 0.1 | 31.4 → 30.8 | 3.2 → 2.7 | 248.8 → 193.7 |
| Switch with hold | 200.1 → 2.4 | 1370.5 → 1559.9 | 45.7 → 33.1 | 5.0 → 2.0 | 1644.3 → 1616.5 |
| Backlog with hold | 200.2 → 150.1 | 289.8 → 358.5 | 57.0 → 48.3 | 4.7 → 3.8 | 566.4 → 568.2 |
| Presets | 200.2 → 200.2 | 0 → 0 | 55.6 → 50.7 | 5.9 → 4.2 | 278.1 → 277.9 |

| Scenario | Requests | Starts | Skipped | Discarded | Peak waiting |
| --- | ---: | ---: | ---: | ---: | ---: |
| Each single chart, invalid or recovery | 1 | 1 | 0 | 0 | 1 |
| Rapid | 15 | 1 | 14 | 0 | 1 |
| Sustained | 40 | 1 | 39 | 0 | 1 |
| Four saves | 0 | 0 | 0 | 0 | 0 |
| Switch | 2 | 2 | 0 | 1 | 1 |
| Backlog | 6 | 2 | 4 | 1 | 5 → 1 |
| Presets | 8 | 1 → 2 | 7 → 6 | 0 | 1 |

Peak active was one on both revisions. Both recovered 6/6 times. The old implementation already skipped obsolete queued execution. Unlinking bounds retained work without speeding up a held slot. Earlier enqueuing shifts some debounce time into waiting. Shorter text debounce saved about 48 ms for rapid input with the same number of executions. Slower typing with pauses between 150 and 200 ms could cause more renders.

A preliminary 150 ms settings timer gave two starts per eight clicks (median). Retaining the original 200 ms still gave two in the final run. The preset scenario includes browser layout and click scheduling and cannot guarantee a single burst within the timer. Further tuning needs timestamped input distributions. There is no consistent improvement in Mermaid execution itself, particularly at 120 nodes.

## Follow-up

Keep deterministic scheduler, counter and browser assertions in CI. Run the instrumented benchmark manually because CPU contention, fonts, module caching and action timing affect the small samples. FC2.5 should track larger sample distributions, p95, main-thread long tasks and actual input cadence across devices before setting time budgets. Keep the same security gates and compare pending depth separately from elapsed time.
