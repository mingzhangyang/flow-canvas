# FC4.4 — Smooth zoom, interface polish, installable app

Baseline `f2fc32b` (FC4.3, PR #19). Three changes in one PR: the preview zoom bug, the interface polish deferred in [FC4.1](fc4.1-chart-themes.md#follow-up-interface-polish-later-fc41-work-not-in-this-pr), and a Progressive Web App. The plan is in [implementation-plan.md](implementation-plan.md#fc44-plan--smooth-zoom-interface-polish-installable-app).

## 1. Preview zoom

### Cause

The owner reported that zooming jumps from the minimum straight to the maximum. `react-zoom-pan-pinch` 4.0.3 zooms with the wheel **linearly**: `scale + step × 0.015 × |deltaY|` per event. One mouse-wheel notch is `deltaY` 100, so each notch adds or subtracts **1.5** to the scale, whatever the current scale is. From the fitted view (often 0.3–1.5), one notch in went 1.56 → 3.06, and one notch out from about 1.5 landed on the minimum, 0.1. Two notches cover most of the 0.1–4 range. Trackpads send many small events, so they felt fine, which is why it looked intermittent.

Two more problems came out while fixing it:

- **Lost button presses.** The library cannot cancel an animation frame it has already queued (`handleCancelAnimationFrame` cancels only numeric ids, and the animation is a function). A step started during the previous step's last frame was undone by that frame, so three quick presses sometimes zoomed twice.
- **Reduced motion broke rendering (FC4.1 regression).** FC4.1's reduced-motion rule set `transition-duration: 0.01ms`. With Tailwind's `transition-property: all` that *starts* a transition instead of skipping one. Mermaid measured its text (`getBBox`) before the nodes had moved, so diagrams came out with a huge viewBox (2109 × 2088 instead of 421 × 497 in the test diagram): a small chart floating in whitespace in the preview and in exports. Fit also read a stale transform.

### Fix

`src/utils/zoom.ts` holds the zoom maths, unit-tested; `MermaidViewer.tsx` applies it.

| Input | Before | After |
|---|---|---|
| Zoom in / out buttons, Alt+= / Alt+- | ×1.65 per press (library default `e^0.5`, 300 ms); quick presses could be lost | ×**1.25** per press around the center, 200 ms ease-out |
| Mouse wheel | ±1.5 per notch (linear) | ×`e^(−0.002 × px)` around the pointer: ≈ ×1.22 per 100 px notch, 120 ms ease-out. Line and page delta modes are converted to pixels (33 px, 800 px). |
| Trackpad pinch (Chrome, Firefox, Edge: ctrl + wheel under 50 px, pixel mode) | Same linear formula | ×`e^(−0.01 × px)`, applied at once, so it follows the fingers |
| Mouse wheel with Ctrl held (100 px, or lines/pages) | Same linear formula | Same as a plain notch: ≈ ×1.22, animated (fixed after the PR #20 review; it was taken as a pinch and doubled per notch) |
| Trackpad pinch (Safari: gesture events) | Not handled (page zoomed or nothing) | Scales with `event.scale` around the pointer |
| Touch pinch | Library | Library (it already scales in proportion to the fingers); unchanged |

- A single event never changes the scale by more than ×2, so a fast flick or a big `deltaY` cannot reach a limit at once. From the fitted view to the maximum now takes about 40 notches through many scales (end-to-end test).
- Steps that arrive while one is animating continue from where it is heading, so quick presses add up exactly (1.25³ after three presses).
- Zoom steps run our own small `requestAnimationFrame` tween instead of the library's. It interpolates the scale geometrically (each frame the same visual step) and moves the position with the scale, so the point under the pointer stays still on every frame. A pan, pinch or Fit stops it.
- The library's wheel zoom is turned off; our wheel listener is non-passive so the page does not scroll or browser-zoom while the pointer is over the preview.

### Reduced motion

`hooks/useReducedMotion.ts` reads `(prefers-reduced-motion: reduce)` (the only module allowed to; architecture test). With it on, button, wheel and Fit steps jump to the same end scales without frames in between, the library's double-click, alignment and velocity animations are 0 ms or off, and the CSS rule is now `transition-duration: 0s; transition-delay: 0s`. (An extra rule that switched off transitions on everything inside Mermaid's hidden render host was tried and removed: WebKit checks such a rule against every element on every style recalculation, and the `0s` fix alone is enough, as the end-to-end test shows.)

## 2. Interface polish

### Tokens (final values, confirmed by the owner)

FC4.1 proposed radius tiers; they are now Tailwind tokens, and the owner confirmed these values and assignments in the PR #20 review (`rounded-fc-sm` … `rounded-fc-full` in `src/index.css`). Values are unchanged; three assignments differ from the proposal (marked *).

| Token | Value | Used for |
|---|---|---|
| `fc-sm` | 6 px | Keyboard hints, theme swatches, badges, thumbnail frames, extra-small buttons |
| `fc-md` | 10 px | Buttons, inputs and selects*, menu items, list rows, tiles |
| `fc-lg` | 16 px | Cards, panels, popovers, menus, toasts |
| `fc-xl` | 24 px | Sheets and dialogs only (the mobile sheet's top corners) |
| `fc-full` | 9999 px | Pills, tag chips*, round icon buttons, the floating viewer toolbar* |

\* Adjustments: inputs moved from `sm` to `md` so a field and its button line up; tag chips and the floating toolbar are pills (`full`) rather than `sm` / `xl`, which read better at their heights.

Motion: `--fc-motion-fast` 120 ms (hover, press), `--fc-motion-base` 200 ms (menus, thumbnails), `--fc-motion-slow` 320 ms (sheets, reveal), easing `--fc-ease` `cubic-bezier(0.2, 0.8, 0.2, 1)` (an ease-out). The spacing scale from FC4.1 is the Tailwind scale already in use; nothing new was added for it.

### By area

- **Editor.** The line Mermaid's parse error names gets a soft red background, a 2 px bar and a marked gutter number (`editor/error-line.ts`, a CodeMirror state field; any edit clears it and the next failed render marks it again). The focus ring is quieter (1 px at 45 %). Header status reads "· Unsaved changes", "· Saved 3:14 PM" or "· Draft kept in this browser" instead of "Not saved".
- **Viewer controls (owner request in the PR #20 review; confirmed).** The bottom-right controls are one vertical pill in the corner instead of a row: Zoom in, Zoom out, Fit, Full screen, then Export as an icon only (still named and titled "Export" for screen readers and tooltips). Its menu opens to the left of the pill, bottom-aligned, and is capped by the room inside the preview as before. Measured in Chromium: 46 × 172 px with a mouse (the row was 268 × 54 px, so about 45 % less area) and 54 × 228 px with touch-sized buttons (was 308 × 62 px, about 35 % less). The bottom edge of the preview stays free. Status messages and the error panel along the bottom keep clear of it.
- **System share sheet (owner request in the PR #20 review; confirmed).** Where the browser has a share sheet (Web Share API: iOS and macOS Safari, Android, Chrome and Edge on Windows and ChromeOS), the Export menu gets a **Share…** item above Copy link. It passes the same link Copy link copies (`?state=` with the code and settings, built in the browser) and the file name as the title. The link is built synchronously, so the sheet opens inside the click, as browsers require. Dismissing the sheet does nothing; if the platform refuses the share for any other reason, the link is copied instead. Elsewhere (Firefox on desktop, Chrome on Linux) the item is not shown. Copy link and its shortcut stay. Sharing the diagram as an image file was left out: the PNG is made asynchronously, which loses the click in Safari, and the link keeps the diagram editable. (Added in [FC4.5](fc4.5-share-image.md): **Share image…** prepares the PNG before the click, so the sheet still opens inside it.) `utils/web-share.ts`, unit-tested; an end-to-end test stubs the API and checks the call happens inside the click.
- **Preview.** A hairline edge around the chart (a blurred sheet shadow was tried first; see Checks for why it went), a centered "Ready to render" empty state outside the zoom layer (zooming no longer moves or scales it), controls inset by the safe area in full screen.
- **Config panel.** The theme dropdown is a swatch picker: two groups (Mermaid 3 columns; Art directions 2 columns with large swatches), native radios, so arrow keys move between themes and screen readers announce "radio, 3 of 5". Presets show a mini swatch and `aria-pressed`. HTML labels is a switch. Security level was a one-option select; it is now a fixed "Strict rendering · Always on" row with the same description. The config string moved into a "Technical summary" disclosure. Base UI `Select` is no longer used anywhere, which removed 35.7 KiB gzip from the entry (see bundle).
- **Empty states.** One `EmptyState` component for the preview, an empty local library ("Save current diagram" action), no local search results ("Clear search and filters"), and the gallery (empty / no matches).
- **Buttons.** `components/ui/button.tsx` uses the tokens, transitions only color, border, shadow, opacity and translate at 120 ms, and no longer lifts on hover (the lift made rows of buttons jitter).
- **Mobile.** Sheet top radius 24 px, sheet and backdrop at 320 ms with the shared easing, safe-area padding on the top bar, sheet and main area (`viewport-fit=cover`), round menu button.

## 3. Installable app (PWA)

`vite-plugin-pwa` 2 (`pwa.config.ts`), Workbox `generateSW`.

- **Manifest** (`/manifest.webmanifest`): name "FlowCanvas — Mermaid Diagram Studio", short name "FlowCanvas", `id`/`start_url`/`scope` `/`, `display: standalone`, theme and background `#fdfaed`, icons 192, 512 and a 512 maskable (`public/icons/`, generated from the existing logo by `scripts/generate-pwa-icons.mjs`).
- **iOS and browser tags** in `index.html`: `apple-mobile-web-app-capable`, `apple-mobile-web-app-title` "FlowCanvas", status bar `default`, a 180 px opaque `apple-touch-icon`, `theme-color` for light (`#fdfaed`) and dark (`#000c16`) schemes; the app updates them when its own dark mode is toggled.
- **What is cached.** Precache only: the built HTML, JS (entry and every lazy chunk, including Mermaid's diagram types), CSS, fonts and icons — 75 files, 4.2 MiB. The service worker has **no runtime caching**: its only route is the navigation fallback to `/index.html`, which excludes `/api/*` and any path with a file extension. API and gallery responses always go to the network, so the worker cannot serve stale or another user's data. `scripts/check-pwa.mjs` (part of `build:check`) fails the build if a second route, an `/api` entry or an unconditional `skipWaiting` appears.
- **Offline.** After the first visit the app opens offline, renders diagrams (including lazy diagram types) and opens `/about` and other app routes. Gallery and publish need the network as before and show their existing errors.
- **Registration.** Production only, after `load`, through a lazy chunk (`pwa/register.ts`, the only module that may register; architecture test), so the entry does not carry Workbox.
- **Updates.** `registerType: 'prompt'`. A new version installs in the background and waits; a toast says "A new version is ready. Your draft is kept." with **Reload** and **Later**. Reload activates it and reloads (the draft is in `localStorage`, so nothing is lost). The app checks for an update every hour and when the tab becomes visible (at most every 5 minutes, only when online). Old caches are removed on activation. Later keeps the current version until the next visit after all tabs close. Only the window where Reload was chosen reloads; see the review fixes below for other windows and for a draft that could not be backed up.
- **CSP and export safety unchanged.** The CSP plugin and policy are untouched; there is no inline script (the check verifies both). Export still only uses re-validated SVG (FC1.3).

## PR #20 review fixes

Review `6421374542`.

- **P2: Reload updated every window.** Without an `onNeedReload` handler, vite-plugin-pwa reloads every window the new version takes control of. Windows on the same route share one draft key (`flowcanvas.draft.v2` for `/`), so a second window with different unsaved text could lose it to the last write. Now only the window where Reload was chosen reloads (`pwa/update-store.ts` remembers the choice). Other windows keep running the version they loaded and show "FlowCanvas was updated in another window." with Reload and Later; their Reload just reloads (the new worker is already active), and their own draft is flushed before it, as on any reload. A production end-to-end test opens two windows, chooses Reload in one, and checks that the other is the same document and offers to reload; it fails without the fix.
- **P3: Ctrl + mouse wheel doubled per notch.** Ctrl + wheel counts as a trackpad pinch only in pixel mode under 50 px per event (`isPinch` in `utils/zoom.ts`); a notch with Ctrl held (100 px, or lines or pages) zooms and animates like a plain notch. Unit and end-to-end tests.
- **P3: "Your draft is kept" was not always true.** When autosave fails (`workspace.volatile`), the prompt says "This browser couldn't back up your draft: save a file before reloading." and the button reads **Reload anyway**. Choosing it is the user's confirmation, so the lost-draft "leave site?" question no longer interrupts that reload (before, cancelling it left the page on the old version under the new worker). End-to-end test on the dev server.
- **P3: The prompt covered the Export button on phones.** On narrow screens the prompt is left-aligned and stops 5.5rem short of the right edge, clear of the vertical controls. End-to-end test that the two boxes do not overlap.
- **P3: Swatch colors were a hand-copied list.** `config/theme-swatches.ts` takes each ground from `chartGround`, and `tests/unit/theme-swatches.test.ts` checks every other color against `config/chart-themes.ts` (art themes) and Mermaid's computed theme variables (Mermaid's themes). The test found two copies that had already drifted: Forest's edges are black in Mermaid, not green, and Base's border and edges are `#eeddbb` and `#0b0b0b`. Those swatches are fixed. The colors are not imported at runtime because `chart-themes.ts` is a lazy chunk.
- **Recorded, not changed.** Old and new versions run side by side after a deploy (a user who chooses Later, or an installed app left open, keeps calling `/api` from the old version for days), so **the Worker API must stay backward compatible**, or the client must send a version the Worker can refuse with a clear message. The first-visit download (about 4.2 MiB, about 1.4 MiB over the wire by the review's estimate, also for someone who opens one share link) is the price of opening offline; precaching only the entry and common diagram types is a possible later change. **Confirmed by the owner, no change:** the radius tiers 6 / 10 / 16 / 24 / full (inputs at 10, floating toolbars full), and the vertical icon-only controls, the Export menu opening left, and Share….

## Bundle

Entry chunk, gzip, measured by `scripts/check-bundle-budget.mjs`:

| Step | Entry |
|---|---|
| Baseline `f2fc32b` (FC4.3) | 181.99 KiB |
| + zoom | 183.13 KiB |
| + PWA (update toast, registration hook) | 184.19 KiB |
| + interface polish (Base UI Select removed) | 148.51 KiB |
| With the zoom tween | 148.77 KiB |
| Final (vertical controls, Share…, review fixes) | **149.35 KiB** of 220 KiB |

Workbox runs in a 2 KiB lazy chunk and in `sw.js`, not in the entry.

## Checks

One host (4 vCPUs, headless Chromium 158 through a local Playwright config, as in earlier stages).

| Check | Result |
|---|---|
| `npm run lint` | Pass. |
| `npm run test:unit` | 183 pass: new `zoom.test.ts` (10), `pwa-config.test.ts` (5), `error-line.test.ts` (2), `web-share.test.ts` (2), `theme-swatches.test.ts` (3), and architecture rules for registration and the reduced-motion query. |
| `npm run build:check` | Pass: entry 149.35 KiB after the review fixes (148.77 before them); PWA check passed (75 precached files, 3 icons). |
| End-to-end, Chromium, dev server | 149 pass, 5 skipped (the PWA tests, which need a production build). New: `preview-zoom.spec.ts` (12), `ui-polish.spec.ts` (6). |
| `preview-zoom.spec.ts` under load | 88/88 (`--repeat-each 8 --workers 4`). On the baseline code 10 of its 11 tests fail; the touch-pinch test passes on both and stays as a guard. |
| End-to-end, PWA, production preview | 5 pass (the fifth: Reload updates only its own window) (`FLOW_CANVAS_E2E_PREVIEW=1`): manifest, icons, iOS tags and CSP; offline open with a lazy diagram type and `/about`; gallery API responses not cached; update prompt and reload to the new worker. Added to CI. |
| Firefox and WebKit | Not run locally (only Chromium installed); CI runs its usual subset. |
| WebKit speed (CI) | The first version put a 32 px blurred shadow under the preview image. The image sits in the zoomed layer, and WebKit paints that blur on the CPU at the zoomed size, so the CI WebKit suite took 1.73× as long as on `main` (Firefox 1.13×) and the longest test hit its 60 s limit. The shadow is now a blur-free hairline, which alone did not bring the time back (1.6×), so the render-host rule above was removed too. Runner speed varies a lot: two WebKit jobs on `main` took 10.8 and 16.1 minutes, and this test already took 55.9 s on `main` once, close to its 60 s limit. After both changes the WebKit job took 11.5 minutes and that test 39.8 s (37.8 s on `main`), with all three browsers green. |
| `bench:typing` | Not run; the typing path is unchanged apart from the error-line field, which only acts on a render result. |

## What changes for existing users

- **Zoom** steps evenly: wheel notches are small, buttons ×1.25 (was ×1.65), pinch follows the fingers. Anyone used to two-notch jumps will need more scrolling to cross the range.
- **Reduced motion** users get correctly sized diagrams again in the preview and exports (the FC4.1 regression), and zoom without animation.
- **Config panel** looks different: swatches instead of a theme dropdown, a fixed "Strict rendering" row instead of a one-option select, a collapsed technical summary. Stored settings are unchanged.
- **Wording**: header status ("Unsaved changes" / "Saved …" / "Draft kept in this browser"), new empty states.
- **Buttons** no longer lift on hover; corners follow the tokens.
- **First visit after deploy** installs a service worker and downloads about 4.2 MiB in the background (once per version, only changed files on updates thereafter). Later deploys show the update toast instead of applying on the next load; until a user reloads they keep the version they have.
- Browsers show the app as installable, color the address bar, and iOS "Add to Home Screen" opens it full screen with the FlowCanvas title and icon.
- A parse error now highlights its line in the editor.

## Not tested

- Installing on a real iPhone or iPad, and offline use there (iOS has its own storage limits and evicts unused service-worker caches after some weeks). Android install was also not tried on a device.
- Real trackpads and touch screens: wheel, ctrl-wheel, Safari gesture and touch pinch are simulated (synthetic events and CDP touch).
- Screen readers (VoiceOver, NVDA, TalkBack) on the radio picker, switch, update toast and empty states; only roles, names and keyboard behavior are checked in tests.
- Firefox and WebKit locally; `bench:typing`.
