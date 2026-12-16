# FC2.3 — Render scheduling

## Ownership

FC2.2 already lazy-loaded Mermaid, used a 200 ms trailing timer, checked cancellation before and after loading, and recovered the shared promise tail after rejection. A slow render could still retain a chain of obsolete closures. The component compared source and config references, so a previous document could supply a fallback image and an A → B → A edit could look ready too early.

- App passes the FC2.1 document through AppLayout. Controllers continue to own document and workspace changes. No new storage fields or controller effects are needed.
- AppLayout owns one useMermaidRender subscription across mobile panel and viewport changes. It projects state during render and submits committed documents in a layout effect. This closes the interval before effect cleanup when an old image or download could otherwise appear.
- utils/preview.ts owns the state union, injectable timer and renderer, and one cancellation signal per generation. The document key is (lineage, contentVersion). A fresh symbol separates imports, examples, restores, gallery and share copies even at version zero. Source and effective settings edits increment the version. Metadata changes keep the key. Config reconciliation preserves references for equivalent settings. Callers must use domain transitions.
- utils/render-queue.ts owns the single FIFO execution slot shared by preview and PNG. utils/mermaid-render.ts instantiates it once, loads Mermaid on demand and owns all temporary DOM. MermaidViewer owns image URLs, dimensions, transforms, controls and the existing download code.

## Scheduling and cleanup

A new version clears its predecessor's timer and aborts its signal. A waiting job removes itself from the shared Set and settles with null. This bounds waiting preview work to one per instance without dropping another preview's job. Once taken, a job detaches its waiting listener. Abort then invalidates only its result. The drain awaits settlement, including cleanup, on success and rejection. A hung Mermaid call still blocks the queue. Releasing the slot on timeout would permit conflicting global config changes.

Initial nonblank documents and replacements use a zero-delay timer so StrictMode cleanup can cancel speculative work. Editing within a lineage uses one trailing timer, 150 ms for text and the existing 200 ms for settings. Even the first keystroke after clearing is debounced. The [measurements](render-performance-baseline.md) show that preset clicks can span 150 ms. There is no maxWait. Uninterrupted typing can defer preview until a pause. Clearing commits empty immediately. Disposal aborts the generation and resets identity so a subsequent setup can resubmit it.

## State and trust boundary

| Phase | Display | Download |
| --- | --- | --- |
| empty | No image or error | Disabled |
| pending (timer, waiting or executing) | Last success in this lineage, if any | Disabled |
| failed | Current error plus same-lineage fallback | Disabled |
| ready | Current verified result | Enabled |

Obsolete fulfillment and rejection publish nothing. Every replacement projects away foreign images and errors before paint, including while a shared copy loads. A blank edit drops last-good history. A new failure cannot restore it. No cross-document cache is maintained.

The renderer checks source policy and builds a strict allowlisted config from captured inputs. It reinitializes Mermaid 11 per job because PNG and preview can change global label and theme settings. The dynamic import promise resets on rejection. Each unique hidden host is removed in finally. Only a current result passing validateStaticSvg may reach an image Blob or export. The viewer revokes replaced URLs and never mounts result markup inline. Worker, D1 and persistence policies are unchanged.

FC2.4 should accept only a ready VerifiedPreview (lineage, contentVersion, validated SVG), match it against the captured document and carry cancellation through encoding and download. Dimensions are derived from the SVG. PNG still needs a fresh strict, validated render with HTML labels disabled and the same execution slot. Changing the result or unmounting invalidates pending PNG downloads, even during canvas encoding.

## Verification

The existing CI wildcard includes the injected clock, deferred renderer, shared queue and counter tests. Browser regressions cover delayed success and failure, clearing, new files, example and share replacement, metadata saves, mobile transitions, host cleanup and late PNG encoding. Run the [benchmark](render-performance-baseline.md) separately for real Mermaid timings.

### Local results

Dependency installation, TypeScript, 48 unit tests and the production build passed. Entry gzip measured 172.02 KiB (+0.52 KiB from the recorded FC2.2 baseline, budget 220 KiB). The full Chromium rerun passed 61/61. During the initial run a same-URL navigation detached Publish Diagram before its click while benchmark files were being edited. This is consistent with a Vite reload, though its trigger was not proven. All 12 traced publish cases passed across four repeats. No assertion or timeout was relaxed.

The production CSP run passed all seven applicable render-security cases. The existing Vite source-import validator ran in the full development suite.
