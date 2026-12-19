# FC4.5 — Share the diagram as an image

Baseline `81055bf` (FC4.4, PR #20). The plan is in [implementation-plan.md](implementation-plan.md#fc45-plan--share-the-diagram-as-an-image).

## Change

A **Share image…** item in the Export menu (under Download PNG) opens a panel that makes a PNG of the diagram for social apps and hands it to the system share sheet. From the sheet the user picks Xiaohongshu (小红书), Instagram, WeChat, Messages, Photos or anything else the device offers.

| Part | What it does |
|---|---|
| Layout | Original, 3:4, 4:5, 1:1, 9:16 (native radios, arrow keys move between them). |
| Preview | A thumbnail of the exact PNG and its size ("1080 × 1440 PNG"). |
| Caption | Off by default. When on, one line above the diagram, prefilled from the diagram's front-matter `title`, else the file name. |
| Mark | "Made with FlowCanvas", small and centered at the bottom. Off by default. |
| Share | Where the browser can share files. Enabled once the image is ready. |
| Copy image | Where the browser can write images to the clipboard. |
| Download PNG | Always. |

Where files can't be shared (desktop Firefox, Chrome on Linux), the Share button is not shown and the panel says: "This browser can't share files. Copy the image or download it, then post it from your device."

**Data safety.** Nothing is uploaded and no app API is used. Xiaohongshu and Instagram have no web API for posting on a user's behalf without server-side OAuth and an upload of the image, which conflicts with 数据安全. The PNG is made in the browser and leaves it only through the share sheet, clipboard or download the user chooses.

## Design decisions

### Prepare, then share

Browsers open the share sheet only while the click that asked for it is being handled (Safari is strict about this; Chromium keeps the activation for a few seconds). A PNG takes an asynchronous re-render and an image decode, so it can't be made inside the click. The panel prepares it ahead:

1. The image is made when the panel opens and again whenever the layout, caption or mark changes.
2. Images are cached by content version, theme, transparency, layout, caption and mark (`shareImageKey`), at most three, for the page's lifetime. The cache is cleared when another document is open. The expensive part, re-rendering the diagram without HTML labels, is shared by all layouts of one result, so switching layout only redraws the canvas.
3. **Share** calls `navigator.share({ files: [file], title })` synchronously in its click with the ready `File` (`utils/share-image.ts`, `shareFiles` is deliberately not `async`). Before the image is ready the button is `aria-disabled`, described as "Preparing image…", and a press says "Preparing image… Tap Share again when it's ready." and calls nothing.
4. A dismissed sheet (`AbortError`) does nothing. Any other refusal says "The share sheet didn't open. Copy or download the image instead."
5. **Copy image** gives `ClipboardItem` a Promise when the image is not ready yet, which keeps the click's permission in Safari while it resolves.
6. When the live preview is paused for a slow diagram (FC3.2), the panel does not start the work by itself: it shows **Prepare image**.
7. The caption follows typing after a 300 ms pause. While it waits, Share is not offered, so the image never differs from the field.

The Export menu fetches the panel's chunk when it opens, so the panel usually appears at once.

### Layouts

`utils/share-layout.ts` (pure, unit-tested). Every size is for a 1080 px wide image.

| Layout | Size | For |
|---|---|---|
| Original | Diagram ratio, at least 1080 px wide | Anywhere; keeps large diagrams readable |
| 3:4 | 1080 × 1440 | Xiaohongshu's portrait post |
| 4:5 | 1080 × 1350 | Instagram's tallest feed post (Instagram crops taller images) |
| 1:1 | 1080 × 1080 | Square posts, WeChat Moments, avatars |
| 9:16 | 1080 × 1920 | Stories, Reels covers |

- The whole diagram is scaled to fit inside 64 px padding on every side and centered; it is never cropped. Small diagrams are enlarged at most ×3, so a two-node chart doesn't become a cartoon.
- Caption (40 px, semibold) and mark (22 px, 62 % opacity) take bands above and below the diagram; the diagram is centered in what is left. Text is drawn with `fillText` on the canvas after the diagram, never added to the SVG, and is cut with an ellipsis if it is too wide. Its color is dark on light grounds and light on dark ones (Midnight, Dark).
- **Pixel cap.** At most 4096 px per side and 12 MP. iOS refuses canvases over about 16.7 MP; the cap leaves room. Only Original can reach it; then padding, text and diagram shrink together. Fixed layouts are 1.2–2.1 MP.
- **Too small.** In a fixed layout, if the diagram would be drawn below half size (Mermaid's 16 px text at under 8 px in a 1080 px image), the panel warns: "This diagram is large for this layout, so its text will be small. Original keeps it readable."
- **Grounds.** The fixed layouts are always painted on the theme's ground: social apps show transparent PNGs on black or white depending on the app and its theme. Original follows the menu's Transparent background preference, as Download PNG does.
- The layout is remembered while the page is open, not stored. The default is Original.
- File names carry the layout: `release-plan-3x4.png`, `flowcanvas-diagram-original.png` for untitled documents.

### Export safety (FC1.3) unchanged

`utils/diagram-export.ts` is still the only module that creates a canvas. It gains:

- `renderExportSvg`: the existing PNG path (re-render with HTML labels off, `withSvgGround`, re-validated), now also used by Download PNG.
- `rasterizeSvg(svg: ValidatedSvg, signal, ground, frame?)`: the existing encoder, with an optional frame that places the diagram on a larger canvas and a `decorate` callback for the caption and mark. Without a frame it does exactly what Download PNG did.

The panel can only pass `ValidatedSvg` to the rasterizer. Architecture tests check that the panel reaches Mermaid and the canvas only through the export service, that it never calls `getContext` or `new Image` itself, and that only `utils/share-image.ts` uses `ClipboardItem` or shares files.

### Interface

- A native modal `<dialog>`: the page behind is inert, Tab stays inside, it sits in the top layer (also over the full-screen preview), and Escape or a press on the backdrop closes it. Escape is handled by the panel, so in the app's full-screen view it closes the panel and not full screen. Focus starts on the chosen layout and returns to the Export button on close. The panel carries `data-menu-open`, so the Alt view shortcuts don't act behind it.
- Layout radios follow the Config panel's theme picker (native radios with a visual tile); the switches follow its HTML labels switch. The 3:4 tile says 小红书 (`lang="zh"`); its accessible name is "3:4, Xiaohongshu".
- On phones the panel is a sheet along the bottom with 24 px top corners and safe-area padding.
- The status line is a live region ("Preparing image…", "1080 × 1440 PNG"); notices ("Image shared.", "Image copied…") are announced politely.
- Reduced motion: the panel's entrance animation and spinner stop.
- Performance (FC4.4 WebKit lesson): no blurred shadow on large or zoomed elements (the panel has a small `shadow-lg`, the thumbnail a hairline ring), no backdrop blur, no universal descendant selectors. The only CSS added is one `.fc-checkerboard` class for transparent previews.

## Bundle

Entry chunk, gzip, measured by `scripts/check-bundle-budget.mjs`:

| Step | Entry |
|---|---|
| Baseline `81055bf` (FC4.4) | 149.35 KiB |
| FC4.5 (menu item, lazy loader, export service split) | **149.80 KiB** of 220 KiB (+0.45 KiB) |

The panel, layout maths and share helpers are a lazy chunk: `ShareImagePanel-*.js`, 16.4 KiB raw, 6.4 KiB gzip. It is precached by the service worker like the other chunks (76 files, 4.18 MiB).

## Tests

- **Unit** (`share-layout.test.ts`, 14; `share-image.test.ts`, 3): layout list; padding, centering, ratio and fill for every fixed layout and four diagram shapes; ×3 upscale limit; caption and mark bands; Original's minimum width; pixel cap (≤ 4096 px a side, ≤ 12 MP, everything scaled together); the too-small warning; bad input; cache keys differ for every input; the transparent rule; LRU eviction releases values; titles from front matter and file names (including 中文 names); file names; caption ink; `canShareFiles` needs `share` and `canShare({ files })`; `shareFiles` calls `share` before any `await` and maps `AbortError` to cancelled and everything else to unavailable; `copyImage` writes one `image/png` item, also with a Promise. Architecture: the panel is loaded only dynamically by the viewer; the layout and share helpers are imported only by the panel; the canvas stays in the export service; one module owns clipboard images and file sharing; the layout maths are DOM-free; the Export menu imports none of the share code.
- **End-to-end** (`share-image.spec.ts`, 8, stubbed `navigator.share`, `canShare`, `ClipboardItem` and `clipboard.write`): the panel is a labelled modal dialog with five named radios, arrow keys, Escape and Close returning focus to Export, and a remembered layout; Share passes exactly one `image/png` `File` of 1080×1440, 1080×1350, 1080×1080 and 1080×1920 (decoded in the stub), with the right name and title, called **during the click event** (the stub records `window.event`; a mutation that shares one task later fails the test) and with `userActivation.isActive`; Original is at least 1080 px wide; a caption grows the image and becomes the title; dismissing does nothing; a refusal shows the notice; before the image is ready Share is described as preparing and calls nothing, and Copy image hands the clipboard a Promise that resolves to the PNG; without file sharing there is no Share button and Copy image and Download PNG (1080×1080 PNG file, checked from its header) work; Original is transparent when the preference is on and 9:16 is painted; the menu item is disabled until the diagram renders; Escape in full screen closes only the panel; a paused live preview starts no render until Prepare image.
- **Existing specs.** `export-menu.spec.ts` now expects Share image… in the item list and keyboard order; everything else is unchanged.
- **Firefox and WebKit.** The new tests are tagged `@share`, and `playwright.config.ts` runs `@share` in Firefox and WebKit alongside `@download` and `@editor`. WebKit is Safari's engine, the main target.

## Checks

One host (4 vCPUs, headless Chromium through a local Playwright config, as in earlier stages).

| Check | Result |
|---|---|
| `npm run lint` | Pass. |
| `npm run test:unit` | 203 pass (184 on the baseline): 17 new in `share-layout` and `share-image`, 2 new architecture rules, and the Export menu rule extended. |
| `npm run build:check` | Pass: entry 149.80 KiB; PWA check passed (76 precached files). |
| End-to-end, Chromium, dev server | 156 pass, 5 skipped (the PWA tests), 1 failed: `large-diagram.spec.ts` "Mod-Enter renders now…" measured 125.9 ms against its 120 ms limit with 4 workers; it passes 3/3 alone, and the editor path is unchanged. New: `share-image.spec.ts` (8). |
| End-to-end, production preview | `pwa.spec.ts` 5 pass (76 precached files, including the new chunk); `share-image.spec.ts` 8 pass against the built lazy chunk (`FLOW_CANVAS_E2E_PREVIEW=1`). |
| `share-image.spec.ts` and `export-menu.spec.ts` under load | 63/63 (`--repeat-each 3 --workers 4`). |
| Firefox and WebKit | Not run locally (only Chromium is installed here); CI runs `@share`, `@download` and `@editor`. Results are in the PR. |

## Owner decisions (please confirm in the PR)

1. **Layout list and order**: Original, 3:4 (小红书), 4:5 (Instagram), 1:1, 9:16; default Original; remembered per page, not stored.
2. **"Made with FlowCanvas" mark**: off by default, small, bottom center.
3. **Caption**: off by default, prefilled from the front-matter title or file name.
4. **Grounds**: social layouts always painted; Original follows Transparent background.
5. **Menu placement**: Share image… sits under Download PNG; the FC4.4 link item keeps its label Share….

## What changes for existing users

- The Export menu has one more item, Share image…, under Download PNG. Keyboard order and type-ahead include it ("s" now reaches it before Share…).
- Download PNG is unchanged (same code path, now split into `renderExportSvg` and `rasterizeSvg`).

## Not tested

- **Real share sheets.** Sharing to Xiaohongshu, Instagram, WeChat or Photos on a real iPhone, iPad or Android phone; how each app treats the `title`, and whether it takes the PNG at full size. The browser side is covered with stubs only.
- **Real Safari user-activation rules.** The tests prove the call happens inside the click event; Safari's own check was not run on a device.
- **Screen readers** (VoiceOver, TalkBack, NVDA) on the panel, radios and live regions; only roles, names, descriptions and keyboard behavior are checked.
- **Real clipboards.** Copy image is stubbed; Chrome, Safari and Firefox's own permission prompts were not exercised.
- **iOS memory limits** with the largest Original images (up to 12 MP).
- Firefox and WebKit locally (CI only).
