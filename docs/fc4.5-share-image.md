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
3. **Share** calls `navigator.share({ files: [file] })` synchronously in its click with the ready `File` (`utils/share-image.ts`, `shareFiles` is deliberately not `async`). Before the image is ready the button is `aria-disabled`, described as "Preparing image…", and a press says "Preparing image… Tap Share again when it's ready." and calls nothing. Only the file is passed, no `title` or text: iOS share targets differ in how they treat text next to a file (some save or post only the text), and that was not tried on devices (PR #22 review).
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
- **Too small.** If the diagram would be drawn below half size (Mermaid's 16 px text at under 8 px), the panel warns. This applies to a fixed layout that shrinks the diagram, and to an Original that the pixel cap shrank (a very wide diagram). It recommends Original only when Original would be readable ("This diagram is large for this layout, so its text will be small. Original keeps it readable."). Otherwise it says "This diagram is very large, so its text will be small in any image. Download the SVG for a sharp copy you can zoom into." (`smallTextAdvice`.)
- **Grounds.** The fixed layouts are always painted on the theme's ground: social apps show transparent PNGs on black or white depending on the app and its theme. Original follows the menu's Transparent background preference, as Download PNG does.
- The layout is remembered while the page is open, not stored. The default is Original.
- File names carry the layout. The document's name is used only when the caption is on, since the title is then on the image anyway: `client-roadmap-3x4.png`. With the caption off, or for untitled documents, the name is generic: `flowcanvas-diagram-3x4.png`. This way a private file name (a client, a code name) doesn't leave with the image. This was the owner's decision after the PR #22 review.

### Export safety (FC1.3) unchanged

`utils/diagram-export.ts` is still the only module that creates a canvas. It gains:

- `renderExportSvg`: the existing PNG path (re-render with HTML labels off, `withSvgGround`, re-validated), now also used by Download PNG.
- `rasterizeSvg(svg: ValidatedSvg, signal, ground, frame?)`: the existing encoder, with an optional frame that places the diagram on a larger canvas, plus the caption and mark as **plain text lines** (`RasterText`: text, position, size, weight 500/600, `#rrggbb` color, opacity). The lines are checked (`checkRasterText`) and drawn by the export service itself. Callers never get the 2D context, so nothing but validated SVG and these lines can reach the canvas (PR #22 review; an earlier version passed a `decorate(context)` callback). Without a frame `rasterizeSvg` does exactly what Download PNG did.

The panel can only pass `ValidatedSvg` to the rasterizer. Architecture tests check that `CanvasRenderingContext2D` and `getContext` appear only in the export service, that `RasterFrame` and `RasterText` have no function members, that the panel reaches Mermaid and the canvas only through the export service, that it never calls `getContext` or `new Image` itself, and that only `utils/share-image.ts` uses `ClipboardItem` or shares files.

### Interface

- A native modal `<dialog>`: the page behind is inert, Tab stays inside, it sits in the top layer (also over the full-screen preview), and Escape or a press on the backdrop closes it. Escape is handled by the panel, so in the app's full-screen view it closes the panel and not full screen. Focus starts on the chosen layout and returns to the Export button on close. The panel carries `data-menu-open`, so the Alt view shortcuts don't act behind it.
- Layout radios follow the Config panel's theme picker (native radios with a visual tile); the switches follow its HTML labels switch. The 3:4 tile says 小红书 (`lang="zh"`); its accessible name is "3:4, Xiaohongshu".
- On phones the panel is a sheet along the bottom with 24 px top corners and safe-area padding.
- The status line is a live region ("Preparing image…", "1080 × 1440 PNG"); notices ("Image shared.", "Image copied…") are announced politely.
- Reduced motion: the panel's entrance animation and spinner stop.
- Performance (FC4.4 WebKit lesson): no blurred shadow on large or zoomed elements (the panel has a small `shadow-lg`, the thumbnail a hairline ring), no backdrop blur, no universal descendant selectors. The only CSS added is one `.fc-checkerboard` class for transparent previews.

## PR #22 review fixes

Review `6421908434`.

- **P2: a panel chunk that failed to load blanked the app.** The panel was `React.lazy` inside `<Suspense>` with no error boundary. A failed chunk fetch (offline before the service worker is installed, or an old tab after a deploy removed its chunk) threw to the root, and React unmounted the whole app. `lazy` also remembered the failure until a reload. Now the viewer loads the chunk with the repo's retryable loader pattern (as `editor/snippet-loader.ts`): a failure is forgotten so the next attempt fetches again, and the panel opens only once the module is there. While loading, a status reads "Opening Share image…". On failure a message stays until dismissed: "Share image couldn't open. Check your connection and try again. Your diagram is safe.", with **Try again**. Firefox, Safari and older Chromium remember a failed module fetch until the page reloads, so a retry can't succeed there; after a second failure the message reads "Share image still couldn't open. Reload the page to load it again." with **Reload**. (The first CI run of the fix showed this: Try again worked in the local Chromium but not in Firefox or CI's Chromium.) The draft is saved as it is edited, and if autosave has failed the app's existing leave-page prompt still asks before the reload. A small error boundary around the panel also turns an error inside it into the same message. Drafts are unaffected: they are saved on every commit. An end-to-end test blocks the chunk and checks the message, that the editor, preview and menu still work with the draft intact, and that Try again fetches again. With the chunk still blocked it then checks the Reload message, unblocks the chunk, reloads, and checks that the draft is intact and the panel opens. The test behaves the same in every engine. It fails on the old code (the page goes blank), and passes against the production build too, where the chunk is a hashed file. A Try again that succeeds (engines that don't cache the failure) is not covered by a test. The gallery route had the same weakness; #23 fixed it the same way (`GalleryRoute.tsx`).
- **P3: Escape during IME composition closed the panel.** With pinyin or kana candidates open, Escape cancels the candidates. The panel now ignores Escape while composing: it checks `isComposing` and tracks `compositionstart`/`compositionend`, which also stops the dialog's own `cancel`. End-to-end test (fails without the fix).
- **P3: Copy or Download within 0.3 s of typing used the old caption.** Copy image and Download PNG now apply the typed caption at once and make that image; Share still waits for it. An end-to-end test compares image hashes: a copy made right after typing equals the settled image and differs from the old one, and a download right after typing matches too. It fails without the fix.
- **P3: a capped Original got no warning, while the warning recommended Original.** See *Too small* above. Unit tests.
- **P3: the rasterizer handed the panel a 2D context.** Replaced by plain text lines; see *Export safety* above. Unit and architecture tests.
- **P3: files with a title on iOS.** Share sends the file only, and this is listed under *Not tested*.
- **Owner decisions after the review:** the five defaults under *Owner decisions* stay as they are. The file name carries the document name only when the caption is on (see *Layouts*). Unit and end-to-end tests cover it: Share and Download, caption off and on. The end-to-end test fails if the name is always included.

## Bundle

Entry chunk, gzip, measured by `scripts/check-bundle-budget.mjs`:

| Step | Entry |
|---|---|
| Baseline `81055bf` (FC4.4) | 149.35 KiB |
| FC4.5 (menu item, lazy loader, export service split) | 149.80 KiB |
| After the PR #22 review (retryable loader, error boundary, failure message, text drawing moved into the export service) | 150.60 KiB of 220 KiB (+1.25 KiB over the baseline, within the plan's 1.5 KiB) |
| Updated onto main with #23 (gallery chunk recovery; main alone is 149.82 KiB) and the file-name decision | **150.97 KiB** of 220 KiB (+1.15 KiB over main) |

The panel, layout maths and share helpers are a lazy chunk: `ShareImagePanel-*.js`, 6.5 KiB gzip. It is precached by the service worker like the other chunks (76 files, 4.18 MiB).

## Tests

- **Unit** (`share-layout.test.ts`, 14; `share-image.test.ts`, 3): layout list; padding, centering, ratio and fill for every fixed layout and four diagram shapes; ×3 upscale limit; caption and mark bands; Original's minimum width; pixel cap (≤ 4096 px a side, ≤ 12 MP, everything scaled together); the too-small warning; bad input; cache keys differ for every input; the transparent rule; LRU eviction releases values; titles from front matter and file names (including 中文 names); file names; caption ink; `canShareFiles` needs `share` and `canShare({ files })`; `shareFiles` calls `share` before any `await` and maps `AbortError` to cancelled and everything else to unavailable; `copyImage` writes one `image/png` item, also with a Promise. Architecture: the panel is loaded only dynamically by the viewer; the layout and share helpers are imported only by the panel; the canvas stays in the export service; one module owns clipboard images and file sharing; the layout maths are DOM-free; the Export menu imports none of the share code.
- **End-to-end** (`share-image.spec.ts`, 11, stubbed `navigator.share`, `canShare`, `ClipboardItem` and `clipboard.write`): the panel is a labelled modal dialog with five named radios, arrow keys, Escape and Close returning focus to Export, and a remembered layout; Share passes exactly one `image/png` `File` of 1080×1440, 1080×1350, 1080×1080 and 1080×1920 (decoded in the stub), with the right name and no title, called **during the click event** (the stub records `window.event`; a mutation that shares one task later fails the test) and with `userActivation.isActive`; Original is at least 1080 px wide; a caption grows the image; Copy and Download right after typing a caption use the typed text (image hashes); Escape during IME composition keeps the panel; a chunk that fails to load leaves the app usable, and Try again then Reload keep the draft and open the panel; dismissing does nothing; a refusal shows the notice; before the image is ready Share is described as preparing and calls nothing, and Copy image hands the clipboard a Promise that resolves to the PNG; without file sharing there is no Share button and Copy image and Download PNG (1080×1080 PNG file, checked from its header) work; Original is transparent when the preference is on and 9:16 is painted; the menu item is disabled until the diagram renders; Escape in full screen closes only the panel; a paused live preview starts no render until Prepare image.
- **Existing specs.** `export-menu.spec.ts` now expects Share image… in the item list and keyboard order; everything else is unchanged.
- **Firefox and WebKit.** The new tests are tagged `@share`, and `playwright.config.ts` runs `@share` in Firefox and WebKit alongside `@download` and `@editor`. WebKit is Safari's engine, the main target.

## Checks

One host (4 vCPUs, headless Chromium through a local Playwright config, as in earlier stages).

| Check | Result |
|---|---|
| `npm run lint` | Pass. |
| `npm run test:unit` | 207 pass (184 on the baseline). After the review: the small-text advice, the capped-Original warning, the text-line checks, the file-only share, and two architecture rules (2D context ownership, data-only frame). |
| `npm run build:check` | Pass: entry 150.97 KiB on main with #23 (150.60 before); PWA check passed (76 precached files). |
| End-to-end, Chromium, dev server | After the review fixes: 159 pass, 5 skipped (the PWA tests), 1 failed: `large-diagram.spec.ts` "Mod-Enter renders now…" missed its 120 ms timing limit with 4 workers, as before the fixes; it passes alone and passed in CI, and the editor path is unchanged. New: `share-image.spec.ts` (11). |
| End-to-end, production preview | `pwa.spec.ts` 5 pass (76 precached files, including the new chunk); `share-image.spec.ts` 11 pass against the built, hashed chunk, including the load-failure retry (`FLOW_CANVAS_E2E_PREVIEW=1`). |
| `share-image.spec.ts` and `export-menu.spec.ts` under load | 63/63 (`--repeat-each 3 --workers 4`), before the review fixes. |
| Firefox and WebKit | Not run locally (only Chromium is installed here); CI runs `@share`, `@download` and `@editor`. Results are in the PR. |

## Owner decisions (confirmed after the PR #22 review)

1. **Layout list and order**: Original, 3:4 (小红书), 4:5 (Instagram), 1:1, 9:16; default Original; remembered per page, not stored.
2. **"Made with FlowCanvas" mark**: off by default, small, bottom center.
3. **Caption**: off by default, prefilled from the front-matter title or file name.
4. **Grounds**: social layouts always painted; Original follows Transparent background.
5. **Menu placement**: Share image… sits under Download PNG; the FC4.4 link item keeps its label Share….

## What changes for existing users

- The Export menu has one more item, Share image…, under Download PNG. Keyboard order and type-ahead include it ("s" now reaches it before Share…).
- Download PNG is unchanged (same code path, now split into `renderExportSvg` and `rasterizeSvg`).

## Not tested

- **Real share sheets.** Sharing to Xiaohongshu, Instagram, WeChat or Photos on a real iPhone, iPad or Android phone, and whether each app takes the PNG at full size. The browser side is covered with stubs only.
- **Files with a title on iOS.** Apps differ in how they handle a file shared together with a title or text: some save or post only the text, and Photos may refuse it. This was not tried on a device, so Share sends the file alone. Before adding a title back, try Xiaohongshu, WeChat and Photos on an iPhone.
- **Real Safari user-activation rules.** The tests prove the call happens inside the click event; Safari's own check was not run on a device.
- **Screen readers** (VoiceOver, TalkBack, NVDA) on the panel, radios and live regions; only roles, names, descriptions and keyboard behavior are checked.
- **Real clipboards.** Copy image is stubbed; Chrome, Safari and Firefox's own permission prompts were not exercised.
- **iOS memory limits** with the largest Original images (up to 12 MP).
- Firefox and WebKit locally (CI only).
