# FC1.3 — Mermaid rendering trust boundary

Baseline: `6d15f93286bfbcea2c47d218a4b2aedce679353b` (#2 merged).

## Threat model and decisions

All diagram text and configuration are treated as potentially untrusted, whether from a permanent link, URL state, local storage, file, library, or the editor. A local copy does not constitute a trust upgrade. This is intentionally stricter than maintaining a privileged local rendering mode. Older `loose`, `antiscript`, and `sandbox` settings are accepted as historical data, but normalized to `strict` before use. Only the supported theme, font family and HTML label settings reach the renderer. The Present preset no longer selects loose mode.

- The same render queue serves preview and PNG export. Before invoking Mermaid, the policy rejects embedded directives and arbitrary YAML configuration; simple title-only front matter is re-encoded. Common raw HTML and external-resource constructs are rejected, while plain labels, `<br>`, ordinary styles, state/class annotations and title metadata remain supported. Source text is never silently rewritten in storage. Errors use the existing preview error overlay, with both export buttons disabled until the current source renders successfully.
- Mermaid 11.14.0 is always initialized with strict security, error rendering suppressed, and additional secure configuration keys. Root `htmlLabels` is explicitly set; PNG uses plain SVG labels. The renderer's own sanitization is still part of the defense.
- The strict renderer's output must pass a static SVG validator (inert template parsing, restricted static element and attribute policy, local fragment references, no external hrefs, no external-resource CSS, XML serialization and second XML-tree validation). Preview uses a revocable Blob URL in an `img`, never `dangerouslySetInnerHTML`. SVG download uses that same checked output, PNG rerender passes the same checks. Hyperlinks are intentionally noninteractive. SVG image rendering cannot inherit the app's font; the default uses system-ui with fallback. Images, arbitrary raw HTML, embedded config, and unsupported SVG/CSS constructs can be blocked; advanced chart syntax may need compatibility work rather than silently weakening security.
- Production Vite build injects CSP into the HTML before scripts (same-origin scripts/network, local/blob/data images, local/data fonts, no object/frame/base/form targets). Vite dev/HMR does not use the production CSP. CSS inline styles are still necessary for Mermaid and the UI; same-origin resources are allowed. The production build and deployed CSP need a browser smoke check before release.

## Verification

With project dependencies installed:

```sh
node --import tsx --test tests/unit/draft-persistence.test.ts tests/unit/mermaid-security.test.ts
npm run lint
npm run build:check
npm run test:e2e
```

New tests cover normalized legacy configurations, font injection, locked render/PNG settings, configuration directives and front matter, active markup and resource syntax, real-browser SVG validation (including namespace/base reinterpretation), share isolation, and checked SVG download. Existing render recovery tests read the Blob's SVG text rather than checking an inline SVG node; assert the image actually decodes.

## Local verification result

- TypeScript syntax and transpilation: 10 changed/new TypeScript files passed; this is not a dependency-backed type check.
- Node unit tests: 14/14 passed (7 existing persistence tests and 7 new security tests).
- Real Chromium validator and Blob-image decoding: 13/13 isolated SVG fixtures passed, including normal HTML labels/local marker references, unsafe elements, CSS resources, XML base and namespace cases.
- Full app Playwright, production build and production CSP smoke checks were not run: npm registry resolution failed in this environment. Five new app-level Playwright tests are supplied for release verification.

## Follow-up review hardening

The source gate deliberately rejects all `@{...}` extended metadata, including ordinary shape metadata, until a safe structural subset is validated. It is not a YAML parser. Both render modes explicitly use the same 50,000-character ceiling as the source gate; re-encoded front matter is checked again. Workspace commits, local library reads/writes and gallery client publication normalize config; font editing uses temporary input until blur or Enter.

Run the request-count, oversized-source and legacy-library Playwright regressions against dev, then against the built app using `npm run build:check` and `FLOW_CANVAS_E2E_PREVIEW=1 npm run test:e2e -- tests/e2e/render-security.spec.ts`. The direct source-module validator test is dev-only. A production run requires installed dependencies and a free preview port. These follow-up application tests are not claimed to have passed.

## Limits / release gate

This is defense in depth, not a proof of XSS absence or a sandbox for arbitrary code. The Mermaid library still uses temporary DOM for measurements; strict mode and the production CSP are important, especially against resource requests before final output validation. The source gate is not a complete Mermaid/CSS parser. Remote-resource blocking in production must be verified with the actual built application; same-origin requests and library vulnerabilities remain possible. No Worker API, gallery schema, rate limit, or authentication changes are in this batch (FC1.4). No new packages are needed. A complete Mermaid browser compatibility matrix, real exports, mobile Safari/Firefox, and production CSP verification are pending whenever dependencies cannot be installed locally.
