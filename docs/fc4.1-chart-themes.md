# FC4.1 — Chart theme art directions

Baseline `a6dae77` (FC3.3, PR #16). The plan is in [implementation-plan.md](implementation-plan.md#fc41-plan--chart-theme-art-directions). This document is the theme specification. Results and measurements are recorded at the end.

## Scope

Chart-only. Four art-direction themes render diagrams; the app interface (editor, panels, menus, toolbar) is not restyled. The themes sit beside the five Mermaid themes in the existing Theme control of the Config tab and are stored and restored like the current `theme` field of the render configuration (drafts, local library, share links, publish).

Also in scope: export background (theme ground or transparent), a `prefers-reduced-motion` rule, and the interface tokens recorded below for a later pass.

## Themes

All four use Mermaid's `base` theme with the variables below, chart font size 14 px and edge labels 12 px. Fonts are system stacks only: web fonts cannot be embedded in exported SVG or PNG. When the user's Font Family setting is `inherit` the theme's stack is used; an explicit font name still wins.

CJK sans fallback (`CJK_SANS`): `"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif`.

### Editorial (编辑排版) — `editorial`

| | |
|---|---|
| Ground | `#ffffff` |
| Curve | `linear` |
| Font | `Georgia,"Songti SC","Noto Serif CJK SC",serif` |

Variables: `primaryColor #ffffff`; `primaryTextColor`, `primaryBorderColor`, `lineColor`, `textColor #111111`; `secondaryColor`, `noteBkgColor #f2f0eb`; `tertiaryColor`, `clusterBkg #f7f6f2`; `clusterBorder`, `noteBorderColor`, `actorLineColor #9a968c`; `edgeLabelBackground #ffffff`; `activationBkgColor #e8eefd`; `activationBorderColor #1d4ed8`.

Sequence (derived): `actorBkg #ffffff`, `actorBorder #111111`, `actorTextColor #111111`, `signalColor #111111`, `signalTextColor #111111`, `labelBoxBkgColor #f2f0eb`, `labelBoxBorderColor #9a968c`, `labelTextColor #111111`, `loopTextColor #111111`, `sequenceNumberColor #ffffff` (drawn on `signalColor`), `noteTextColor #111111`.

themeCSS:
```css
.node rect,.node path,.node circle{stroke-width:1.2px}
.node polygon{fill:#e8eefd;stroke:#1d4ed8;stroke-width:1.4px}
.edgeLabel{font-style:italic}
```

### Blueprint (蓝图) — `blueprint`, dark

| | |
|---|---|
| Ground | `#0b3d91` |
| Curve | `step` |
| Font | `ui-monospace,"SF Mono",Menlo,Consolas,` + `CJK_SANS` |

Variables: `darkMode true`; `background #0b3d91`; `primaryColor #0f4db0`; `primaryTextColor`, `textColor #f5f9ff`; `primaryBorderColor #cfe2ff`; `lineColor #e8f1ff`; `secondaryColor`, `tertiaryColor`, `clusterBkg`, `noteBkgColor #0d4499`; `clusterBorder`, `actorLineColor #9cc2ff`; `edgeLabelBackground #0b3d91`; `noteBorderColor`, `activationBorderColor #ffd166`.

Sequence (derived): `actorBkg #0f4db0`, `actorBorder #cfe2ff`, `actorTextColor #f5f9ff`, `signalColor #e8f1ff`, `signalTextColor #f5f9ff`, `labelBoxBkgColor #0d4499`, `labelBoxBorderColor #9cc2ff`, `labelTextColor #f5f9ff`, `loopTextColor #f5f9ff`, `sequenceNumberColor #0b3d91`, `noteTextColor #f5f9ff`, `activationBkgColor #0f4db0`.

themeCSS:
```css
.cluster rect{stroke-dasharray:6 4}
.node rect{stroke-width:1.5px}
.node polygon{fill:#0b3d91;stroke:#ffd166;stroke-width:1.6px}
.flowchart-link{stroke-width:1.4px}
```

### Botanical (植物) — `botanical`

| | |
|---|---|
| Ground | `#f4f7f1` |
| Curve | `basis` |
| Font | `"Avenir Next","Segoe UI",system-ui,` + `CJK_SANS` |

Variables: `background #f4f7f1`; `primaryColor #e3eedc`; `primaryTextColor`, `textColor #1f3320`; `primaryBorderColor #4f7a4a`; `lineColor #6b8f5e`; `secondaryColor`, `noteBkgColor #f6e7d6`; `tertiaryColor #eef3ea`; `clusterBkg #eaf1e5`; `clusterBorder`, `actorLineColor #a9c19e`; `noteBorderColor #c9a27e`; `noteTextColor #3b2a1a`; `activationBkgColor #f6e3ea`; `activationBorderColor #b0476c`.

Sequence (derived): `actorBkg #e3eedc`, `actorBorder #4f7a4a`, `actorTextColor #1f3320`, `signalColor #4f7a4a` (darker than `lineColor` so the white sequence numbers on it reach 4.5:1), `signalTextColor #1f3320`, `labelBoxBkgColor #f6e7d6`, `labelBoxBorderColor #c9a27e`, `labelTextColor #3b2a1a`, `loopTextColor #1f3320`, `sequenceNumberColor #ffffff`, `edgeLabelBackground #f4f7f1`.

themeCSS:
```css
.node rect,.cluster rect,.actor{rx:10px;ry:10px}
.node polygon{fill:#f6e3ea;stroke:#b0476c;stroke-width:1.4px}
.flowchart-link{stroke-width:1.6px}
```

### Midnight (午夜) — `midnight`, dark

| | |
|---|---|
| Ground | `#0e1116` |
| Curve | `monotoneX` |
| Font | `system-ui,"Segoe UI",` + `CJK_SANS` |

Variables: `darkMode true`; `background #0e1116`; `primaryColor`, `actorBkg #1a2030`; `primaryTextColor`, `textColor #e6eaf2`; `primaryBorderColor`, `actorBorder #5f719a` (raised from the mockup's `#3b4a6b`, which was 1.84:1 on the node, after the PR #17 review); `lineColor`, `signalColor #8a97b3`; `secondaryColor`, `tertiaryColor #151a26`; `clusterBkg #131826`; `clusterBorder #2c3650`; `noteBkgColor`, `activationBkgColor #1e2a3f`; `noteBorderColor`, `activationBorderColor #7dd3fc`.

Sequence (derived): `actorTextColor #e6eaf2`, `actorLineColor #5f719a`, `signalTextColor #e6eaf2`, `labelBoxBkgColor #1e2a3f`, `labelBoxBorderColor #7dd3fc`, `labelTextColor #e6eaf2`, `loopTextColor #e6eaf2`, `sequenceNumberColor #0e1116`, `noteTextColor #e6eaf2`, `edgeLabelBackground #0e1116`.

themeCSS: none.

### Shared settings

- Every art theme sets `fontSize: '14px'`, `titleColor` = `textColor`, and adds `.edgeLabel,.edgeLabel p,.edgeLabel span{font-size:12px}` to its themeCSS.
- `flowchart.curve` is the theme's curve. The five Mermaid themes keep Mermaid's defaults (curve `basis`, 16 px), unchanged from today.
- `theme`, `themeVariables`, `themeCSS`, `fontFamily` and `flowchart` stay in Mermaid's `secure` list, and the source gate still rejects directives, so a document cannot change them.

### Contrast

Text must reach at least 4.5:1 (WCAG AA, normal text) against the surface it sits on. `tests/unit/chart-themes.test.ts` checks, per art theme:

| Text | Surfaces |
|---|---|
| `primaryTextColor` | `primaryColor`, `secondaryColor`, `tertiaryColor`, decision fill from themeCSS |
| `textColor` | ground, `clusterBkg`, `edgeLabelBackground` |
| `noteTextColor` | `noteBkgColor` |
| `actorTextColor` | `actorBkg` |
| `signalTextColor`, `loopTextColor` | ground |
| `labelTextColor` | `labelBoxBkgColor` |
| `sequenceNumberColor` | `signalColor` |

Node outlines are shapes, so `primaryBorderColor` and `actorBorder` must reach 3:1 (WCAG 1.4.11) against the node fill and the ground; the same test checks this. Cluster borders and lifelines are decorative separators and stay as in the mockup.

## Ground colors and export

Every theme has a ground, the color the chart is designed on:

| Theme | Ground |
|---|---|
| default, neutral, forest, base | `#ffffff` |
| dark | `#333333` (Mermaid's dark `background`) |
| editorial / blueprint / botanical / midnight | as above |

- **Preview.** The preview image is drawn on its ground, so dark themes stay readable on the light app canvas (and light themes on the dark one). This is the chart's own surface, not an app restyle.
- **Export.** SVG and PNG exports are painted on the ground by default. An **Export → Transparent background** checkbox in the Config tab (moved to the viewer's Export menu in [FC4.3](fc4.3-export-menu.md)) leaves the background transparent (the behaviour before FC4.1). The choice is a global preference stored in `localStorage` as `flowcanvas.export.v1` (`{ v: 1, transparent }`), read and written only through `utils/persistence.ts`.
- **Safety boundary (FC1.3).** The ground is added by `withSvgGround(svg, color)` in `utils/mermaid-security.ts`: it accepts only a `#rrggbb` color, inserts one `<rect>` with an inline fill as the first child of the root, covering the `viewBox` and overhanging it by its own width and height on every side (so letterbox bands in a viewer or a rounded PNG canvas are painted; the root clips the rest), serializes, and passes the result through `validateStaticSvg` again. Only that re-validated string is downloaded or rasterized. Rendering is unchanged: Mermaid output still goes through the same validation, and the preview keeps showing the validated image without the ground baked in.
- **SVG** export stays synchronous with the click. **PNG** export re-renders with HTML labels off as before, adds the ground to that SVG the same way, fills the whole canvas with the ground color, then draws the image on it. The canvas fill is what guarantees opaque edges: before the PR #17 review fix, the canvas was rounded to whole pixels and the edge rows stayed partly transparent (fully so in WebKit).

## Lazy loading

The four themes' variables and CSS live in `config/chart-themes.ts`, a chunk loaded by `utils/mermaid-render.ts` only when an art theme is rendered. The entry keeps only the option list (names, labels, descriptions) and ground colors in `config/mermaid-config.ts`, which the Worker also uses to validate public writes.

## Reduced motion

`src/index.css` gains a `@media (prefers-reduced-motion: reduce)` rule that sets animation and transition durations to ~0 and disables smooth scrolling for every element. The preview zoom animations from `react-zoom-pan-pinch` are JavaScript-driven and are not covered; recorded as a follow-up. *(FC4.4: zoom now honors reduced motion, and the `0.01ms` duration, which started transitions and made Mermaid measure too early, became `0s`; see [fc4.4-polish-zoom-pwa.md](fc4.4-polish-zoom-pwa.md).)*

## Interface tokens (recorded, not applied)

For the later interface pass. Nothing in this PR uses them.

- **Spacing scale:** 4, 8, 12, 16, 24, 32, 48, 64 px.
- **Radius tiers (proposal, not decided; to be settled in the follow-up):**
  - `sm` 6 px — chips, small controls, inputs;
  - `md` 10 px — buttons, menu items, list rows;
  - `lg` 16 px — cards, panels, popovers;
  - `xl` 24 px — sheets, floating toolbars;
  - `full` — pills and round icon buttons.
- **Motion:** 120 ms (hover, press, small state changes), 200 ms (menus, popovers, tab changes), 320 ms (sheets, panels, full-screen transitions); all `ease-out`. Under `prefers-reduced-motion: reduce` all become instant.

## Follow-up: interface polish (later FC4.1 work, not in this PR)

*Done in [FC4.4](fc4.4-polish-zoom-pwa.md#2-interface-polish), with the final radius values.*

- **Editor:** gutter and line-number contrast, selection and search-match colors, error line marker, spacing from the scale.
- **Preview canvas:** canvas background vs. chart ground, control-group radius and spacing, zoom animation honoring reduced motion.
- **Settings (Config tab):** theme picker with swatches/thumbnails of each art direction, grouping of Mermaid vs. art themes, export section layout.
- **Empty states:** "Ready to render", empty local library, gallery with no results.
- **Mobile:** sheet radius and motion tokens, top-bar spacing, safe-area insets.
- Apply the spacing, radius and motion tokens above across the app.

## Results

Measured on one host (Intel Xeon @ 2.30 GHz, 4 vCPUs, Node 22.23.5, headless Chromium 158.0.8127.88), baseline `a6dae77` in a separate worktree, one run after the other.

### Checks

| Check | Result |
|---|---|
| `npm run lint` | Pass. |
| `npm run test:unit` | 131 pass, including `chart-themes.test.ts` (contrast, mapping, storage) and `export-settings.test.ts`. |
| `npm run build:check` | Pass, entry 179.72 KiB gzip of the 220 KiB budget. |
| End-to-end, Chromium | Full suite passes (111 tests, Vite dev server, the preinstalled Chromium 158 through a local config because the pinned Playwright expects another build), including `chart-themes.spec.ts` (7 tests, also run 3× in a row without a failure). |
| End-to-end, Firefox and WebKit | **Not run.** Only Chromium is installed in this environment; CI runs the `@download` tests (three new ones here) on both engines. |
| `bench:typing` 1× and 4× | Unchanged within noise (table below). |

**PR #17 review fixes.** CI failed the default PNG test on all three engines: the top-left pixel of the Midnight PNG was partly transparent (alpha 253 in Chromium, 216 in Firefox, 2 in WebKit), because the canvas is rounded to whole pixels and the ground covered only the `viewBox`. This host's Chromium did not reproduce it. Fixes: the canvas is filled with the ground before drawing, the ground `<rect>` overhangs the `viewBox`, and the test now checks all four corners and the middle of each edge. The Midnight node border was raised to `#5f719a` (3.34:1 on the node, 3.89:1 on the ground), and a unit test checks node borders at 3:1. Entry +0.04 KiB from the fixes.

One existing test changed in intent: `render-security.spec.ts` checked that the downloaded SVG is byte-identical to the preview. It now checks that the default export is the preview plus exactly one ground `<rect>` (compared through the same parser and serializer, because re-validation reorders namespace attributes), and that the transparent export is still byte-identical.

### Bundle

| | Entry (gzip) |
|---|---|
| `a6dae77` (FC3.3) | 178.47 KiB |
| FC4.1 | 179.72 KiB (**+1.25 KiB**) |

The four themes' variables and CSS are a separate chunk (`chart-themes-*.js`, 4.0 KB raw, 1.23 KiB gzip) that is fetched only when an art theme is rendered; lazy loading keeps about as much out of the entry as was added to it. The entry growth is the theme options and grounds, `withSvgGround`, the export preference store and the Export section of the Config tab. The ≤ 1 KiB target in the plan was missed by 0.25 KiB; nothing was cut to meet it.

### bench:typing

3 rounds, 54 keys per row, baseline → FC4.1. The benchmark uses the default theme, so it measures the unchanged typing path. The rows that differ have render times close to a threshold (the 150 ms start window at 4× for 10 nodes, `PAUSE_AT` 2000 ms for 120 nodes at 4× and 500 nodes at 1×), where runs on the same revision also vary.

| Nodes | 1× render p50 | 1× starts | 1× key delay p95 | 1× blocked | 1× paused | 4× render p50 | 4× starts | 4× key delay p95 | 4× blocked | 4× paused |
|---|---|---|---|---|---|---|---|---|---|---|
| 10 | 59.2 → 46.5 | 6 → 6 | 1.9 → 0.9 | 0 → 0 | 0 → 0 | 251 → 251 | 6 → 5 | 205 → 198 | 15 → 11 | 0 → 0 |
| 40 | 182 → 154 | 6 → 6 | 131 → 71 | 3 → 0 | 0 → 0 | 684 → 771 | 1 → 1 | 3.4 → 4.0 | 0 → 0 | 0 → 0 |
| 120 | 475 → 440 | 1 → 1 | 1.1 → 1.3 | 0 → 0 | 0 → 0 | 1852 → 1951 | 1 → 1 | 4.2 → 4.4 | 0 → 0 | 3 → 2 |
| 250 | 936 → 817 | 1 → 1 | 1.7 → 1.4 | 0 → 0 | 0 → 0 | 4107 → 3996 | 1 → 1 | 5.6 → 5.9 | 0 → 0 | 3 → 3 |
| 500 | 2047 → 1737 | 1 → 1 | 1.3 → 1.2 | 0 → 0 | 3 → 1 | 9132 → 9074 | 1 → 1 | 6.8 → 6.1 | 0 → 0 | 3 → 3 |

### Visual check

Each art theme was rendered with a flowchart (subgraph, decision, cylinder, circle, labelled edges, Chinese labels) and a sequence diagram (autonumber, activation, note, loop) in headless Chromium on Linux. Curves, dashed Blueprint clusters, rounded Botanical shapes, italic Editorial edge labels and the 12 px edge labels appear as specified. On Linux none of Blueprint's monospace fonts (`ui-monospace`, SF Mono, Menlo, Consolas) is installed, so it falls back to the CJK sans stack; that is the approved stack working as written, not a defect.

## Not tested

- Real devices (phones, tablets, high-DPI displays) and screen readers.
- Firefox and WebKit end-to-end runs (not installed here; CI covers the `@download` tests).
- Rendering of the font stacks on macOS and Windows. Only Linux was checked, where Blueprint's monospace fonts are missing.
- Opening exported SVGs in non-browser tools (Inkscape, Illustrator, Figma); the ground is a plain `<rect>` so it should survive.
