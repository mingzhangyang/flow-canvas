# FC4.3 — Export menu

Baseline `d7b4374` (FC4.2, PR #18).

## Change

The viewer's bottom-right controls had two groups: four zoom icons, and three text buttons (Share, SVG, PNG). On phones the row wrapped to two lines. The text buttons are now one **Export** menu button (`src/components/ExportMenu.tsx`):

> **Changed in [FC4.4](fc4.4-polish-zoom-pwa.md#2-interface-polish) (confirmed by the owner in the PR #20 review).** The controls are now one vertical pill in the corner; Export is an icon-only button (named and titled "Export") whose menu opens to the left of the pill, bottom-aligned; and a **Share…** item for the system share sheet appears above Copy link where the browser has one. The menu's items, keyboard behavior and export safety below are otherwise unchanged; the layout section describes the FC4.3 row.

| Item | Role | Notes |
|---|---|---|
| Download SVG | `menuitem` | Disabled without a verified result for the current text. |
| Download PNG | `menuitem` | Also disabled while a PNG export runs. The item shows "Exporting…" and a spinner, and the button is `aria-busy`. "Exporting…" is the item's description, not part of its name. |
| Transparent background | `menuitemcheckbox` | Drawn as a switch. Toggles in place; the menu stays open. |
| Copy link | `menuitem` | Shows its shortcut (⇧⌘C / Ctrl+Shift+C, `aria-keyshortcuts`). The shortcut is still App's and works with the menu open or closed. |

The four zoom icons are unchanged. Publish stays in the side menu.

**Single source for the preference.** The Transparent background checkbox and the Export section are removed from the Config tab. The stored preference (`flowcanvas.export.v1`), its store (`hooks/useExportSettings.ts`) and how export uses it are unchanged. A unit test checks that `ExportMenu` is the only view that reads or writes it.

**Export safety (FC1.3) unchanged.** The menu calls the same `download(format)` from `useDiagramExport`, which checks the verified result at click time, as the buttons did. `ExportMenu` imports `diagram-export` for its `ExportFormat` type only (checked in `architecture.test.ts`).

## Accessibility

WAI-ARIA menu button pattern, built by hand like the side menu:

- The button has `aria-haspopup="menu"`, `aria-expanded`, and `aria-controls` while open; the menu is `aria-labelledby` the button.
- Enter, Space or ArrowDown opens on the first item; ArrowUp opens on the last. Focus moves into the menu.
- ArrowUp/ArrowDown wrap, Home/End jump, a letter moves to the next item starting with it.
- Escape closes and returns focus to the button. Tab, or a press outside, closes it.
- In the app's full-screen view, the first Escape closes the menu only, and the next one leaves full screen. When the browser itself is in full screen (`requestFullscreen` succeeded, which the app asks for when it can), the browser usually takes Escape before the page sees it. It leaves full screen, the app follows, and the menu stays open over the normal layout. That is harmless, and the next Escape closes the menu. The E2E test covers the app's view only; headless Chromium doesn't enter browser full screen.
- Choosing a command closes the menu and returns focus to the button.
- Disabled downloads use `aria-disabled` and stay focusable, so they can be found. They are described by "Available once the diagram renders." (or "Exporting…" for PNG during an export). When a render changes what's allowed, focus is not lost.
- While open, the menu carries `data-menu-open`, so the Alt view shortcuts don't act behind it (as for the side menu).

## Layout

The controls no longer wrap (`flex-nowrap`). Below 360 px wide, the Export chevron is hidden and touch-sized zoom icons go from 40 px to 36 px, so the row fits at 320 px. The menu opens upward from the button, right-aligned, inside the preview, so it needs no positioning library. Its height and width are capped by the room above and left of the button inside the preview pane, measured when it opens and on resize. The pane hides what overflows it, so a viewport-based cap could clip the top of the menu in short windows (a phone in landscape). If the items don't fit, the menu scrolls. Items are at least 48 px tall on coarse pointers.

## Why not a menu library

Base UI's `Menu` (already a dependency, for `Select`) was tried first. It added 14.4 KiB gzip to the entry bundle. The hand-built menu adds 1.66 KiB on top of FC4.2 (180.33 → 181.99 KiB), net of the removed Config section.

## Tests

- New `tests/e2e/export-menu.spec.ts`: control contents, menu semantics, the keyboard model, downloads and focus return, Copy link (menu and shortcut), disabled-but-discoverable downloads, outside press and Alt shortcuts, Escape in full screen, and one-row layout plus menu bounds and touch-target size at 320×640, 390×844, 667×375 (phone layout, short), 844×390 (desktop layout, short) and 1280×800. At the short sizes the test also checks the menu stays inside the preview pane and that the last item scrolls into view. With the earlier viewport-based cap, the 667×375 case fails.
- `diagram-export.spec.ts` checks Download PNG's description while an export runs.
- Existing specs open the menu through helpers in `editor-helpers.ts` (`chooseExport`, `openExportMenu`, `expectDownloads`). Tests that only waited for the SVG button to become enabled, as a "render done" signal while focus stays in the editor, now wait for `data-can-export` on the Export button. That attribute mirrors the downloads' state. Tests that check what a user may do (`render-recovery`, `render-security`, `diagram-export`) open the menu and check the items.
- `render-recovery`'s "export readiness never flickers during save" observer now watches `data-can-export` on the button instead of `disabled` on the two buttons.
- `chart-themes` and `render-security` use the switch in the menu, and check that the Config tab no longer shows it.
