# FC2.4 — Diagram export service

## Ownership and lifetime

FC2.3 established a verified preview result and a shared Mermaid execution slot. The viewer still owned download anchors, image decoding, canvas allocation and encoding. An exception in the click path could leave an anchor behind. The original successful PNG test also accepted an export error.

- AppLayout passes the same immutable DiagramDocument used for preview to MermaidViewer. The viewer displays the current image or the same-lineage fallback, controls and feedback. Source file downloads remain in the document controller.
- useDiagramExport binds one AbortController to the current verified result. It handles PNG busy state and transient feedback. Replacement, editing, effective config changes and unmount invalidate the old signal. Metadata-only saves preserve the same result, even during encoding.
- currentResult accepts only ready state when both the request and result match the document lineage and contentVersion. Both the UI and the service use this check. A last-good image may be visible during errors or pending work and is never a download candidate.
- exportDiagram takes the document, preview state, format and caller-owned signal. It resolves true after initiating a download and false for an ineligible or stale request. Browser and renderer errors can reject. The hook suppresses all late feedback, including abort-related decode rejections. Initiating a download cannot establish that the user saved it to disk.

## Security and resources

The existing strict renderer and static validator remain the trust boundary. ValidatedSvg is a TypeScript brand applied only to serialized output after the HTML and XML checks. It travels through the shared queue and VerifiedPreview. A brand cannot verify external bytes at runtime. Never cast imported strings to it or deserialize a preview. External diagrams must enter through the normal source and configuration gates.

SVG uses the exact verified bytes of the current preview and starts the download in the click task. Re-parsing these bytes during export cost 21.1 ms for the 120-node sample in a preliminary build. Sharing the verified string avoids that duplicate pass.

PNG captures the code and normalized settings with HTML labels disabled, then requests a new validated SVG through the existing Mermaid queue. Cancellation unlinks waiting work and lets active Mermaid calls settle. During decoding it removes the image source. Canvas encoding snapshots pixels when toBlob is called. The service releases the decode URL and canvas backing store immediately after submission, including on synchronous errors. A late encoder callback cannot initiate a stale download. Temporary anchors and download URLs are cleaned up in finally even if clicking throws.

Preview and PNG share SVG dimension parsing (absolute or px values, then viewBox, then 1200 × 800 defaults). PNG checks dimensions before image decode and canvas allocation. The per-axis ceiling is 32,767 pixels. The area ceiling is 33,554,432 pixels, equivalent to 128 MiB for one four-byte RGBA bitmap. This is a guard on the requested canvas, not a total browser memory limit. Decoding and encoding require additional memory and devices can fail at smaller sizes. Oversized diagrams keep SVG available without silently reducing PNG resolution.

## Reproducing the export baseline

Run the following separately from dev servers, test suites and other builds. The benchmark builds production assets, serves loopback port 4189 and exercises Chromium downloads. It requires no Worker or external data.

```sh
npm ci
npx playwright install chromium
npm run bench:export
```

For a previous revision, copy scripts/bench-export.mjs into a clean detached worktree, install its lockfile, build there and run node scripts/bench-export.mjs. The benchmark uses linear flowcharts, one warmup then three measured downloads per format and size. Time spans the toolbar click to the download anchor click, including queueing, validation and encoding where applicable. Disk writes and preview rendering are excluded. Each download is read and checked before deletion. Pixel counts come from PNG headers.

Local comparison on Debian 13, Node 24.22.3 and Chromium 147.0.7727.15 with Mermaid 11.14.0. Values are medians in milliseconds.

| Nodes | SVG FC2.3 | SVG FC2.4 | PNG FC2.3 | PNG FC2.4 | PNG pixels |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 6 | 0.7 | 0.7 | 101.4 | 86.7 | 56,066 |
| 40 | 0.9 | 0.9 | 299.4 | 221.1 | 428,876 |
| 120 | 1.6 | 1.8 | 501.8 | 533.0 | 1,415,896 |

The two runs produced equal median byte counts at each size for both formats. The largest PNG took longer and smaller samples took less time. With three measurements and shared browser resources, these figures are a starting point for FC2.5. Avoid machine-dependent CI time thresholds. Follow up with wider diagrams, high-memory devices and constrained devices, cross-browser download behavior and larger sample distributions.

## Verification

Local install, type-check, 52 unit tests, 66 Chromium E2E cases and build:check passed. Entry gzip measured 172.25 KiB (+0.23 KiB from FC2.3, budget 220 KiB). Mermaid remains dynamically imported. The existing PNG success test now requires an actual download with PNG signature, positive dimensions and visible pixels. Other tests cover stale identity, edits during decode, replacement during encoding, metadata-only saves, error recovery and resource disposal.

The production security/export subset passed 13 applicable cases. The development-only validator also passed in the complete suite. An initial test attempted to fetch the preview Blob URL, which production CSP restricts. The corrected test compares the downloaded bytes directly with the original preview Blob in both modes. No CSP changes were required.
