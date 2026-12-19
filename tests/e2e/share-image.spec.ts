import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test, type Page, type Route } from '@playwright/test';
import {
  chooseExport, editor, expect, expectExportReady, exportItem, exportTrigger, fillEditor, openExportMenu, setRenderSlowdown, slowRendering,
  takeProbe, waitForPreview,
} from './editor-helpers';

// FC4.5: Share image… makes a PNG in a social layout and hands it to the
// system share sheet (navigator.share with files), with Copy image and
// Download PNG as fallbacks. The share sheet and clipboard are stubs; each
// records what it was given, including whether the call came inside the
// click (navigator.userActivation.isActive at call time). Tagged @share so
// Firefox and WebKit (Safari's engine) run them too.

interface Shared {
  title?: string;
  count: number;
  name?: string;
  type?: string;
  size?: number;
  /** navigator.userActivation.isActive when share() was called; 'n/a' without the API. */
  active: boolean | 'n/a';
  /**
   * The event being dispatched when share() was called. 'click' proves the
   * call ran synchronously in the click: activation alone lasts seconds in
   * Chromium, so it would also pass after an await.
   */
  during: string;
  width: number;
  height: number;
  /** Alpha of the top-left pixel: 0 for a transparent PNG. */
  cornerAlpha: number;
  /** SHA-256 of the PNG bytes, to tell images apart. */
  hash: string;
}

type Probe = typeof window & {
  __shares: Shared[];
  __shareError: string;
  __clipboard: Array<Omit<Shared, 'count' | 'active' | 'during' | 'title' | 'name'>>;
  __holdDecode: () => void;
  __releaseDecode: () => void;
};

/** File sharing (iOS, Android, Windows) when `files`; no share sheet at all otherwise (desktop Firefox, Linux Chrome). */
async function stubPlatform(page: Page, { files }: { files: boolean }) {
  await page.addInitScript((canShareFiles) => {
    const g = window as Probe;
    g.__shares = [];
    g.__shareError = '';
    g.__clipboard = [];
    const measure = async (blob: Blob) => {
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d')!;
      context.drawImage(bitmap, 0, 0);
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
      const hash = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      return { type: blob.type, size: blob.size, width: bitmap.width, height: bitmap.height, cornerAlpha: context.getImageData(0, 0, 1, 1).data[3], hash };
    };
    if (canShareFiles) {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: (data?: ShareData) => Boolean(data?.files?.length || data?.url) });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async (data: ShareData) => {
          // Read before anything async: is this call still inside the click?
          const active = navigator.userActivation ? navigator.userActivation.isActive : 'n/a';
          const during = (window as { event?: Event }).event?.type ?? '';
          const file = data.files?.[0];
          const record: Shared = { title: data.title, count: data.files?.length ?? 0, name: file?.name, active, during, width: 0, height: 0, cornerAlpha: -1, hash: '' };
          if (file) Object.assign(record, await measure(file));
          g.__shares.push(record);
          if (active === false) throw new DOMException('no gesture', 'NotAllowedError');
          if (g.__shareError) throw new DOMException('stub', g.__shareError);
        },
      });
    } else {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
    }
    class StubClipboardItem {
      static supports(type: string) { return type === 'image/png'; }
      constructor(readonly items: Record<string, Blob | Promise<Blob>>) {}
    }
    Object.defineProperty(window, 'ClipboardItem', { configurable: true, value: StubClipboardItem });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {},
        write: async (items: StubClipboardItem[]) => {
          for (const item of items) g.__clipboard.push(await measure(await item.items['image/png']));
        },
      },
    });
    // Holds the PNG step (the export service decodes the SVG before drawing
    // it), so a test can click while the image is still being made.
    let gate: Promise<void> = Promise.resolve();
    g.__holdDecode = () => { gate = new Promise((resolve) => { g.__releaseDecode = resolve; }); };
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
      return gate.then(() => decode.call(this));
    };
  }, files);
}

const panel = (page: Page) => page.getByRole('dialog', { name: 'Share image' });
const shareButton = (page: Page) => panel(page).getByRole('button', { name: 'Share', exact: true });
const status = (page: Page) => panel(page).getByRole('status');
const notice = (page: Page) => panel(page).getByTestId('share-image-notice');
const shares = (page: Page) => page.evaluate(() => (window as Probe).__shares);
const clipboard = (page: Page) => page.evaluate(() => (window as Probe).__clipboard);

async function openPanel(page: Page) {
  await chooseExport(page, 'Share image…');
  await expect(panel(page)).toBeVisible();
}

function pngSize(bytes: Buffer) {
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test('Share image… opens a labelled modal panel with layout radios; Escape returns to Export @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await expectExportReady(page);
  await openPanel(page);
  await expect(panel(page)).toHaveAccessibleDescription(/made on this device/);
  // A native modal dialog: the page behind it is inert.
  expect(await panel(page).evaluate((dialog) => (dialog as HTMLDialogElement).open && dialog.matches(':modal'))).toBe(true);
  const radios = panel(page).getByRole('radio');
  await expect(radios).toHaveCount(5);
  expect(await radios.evaluateAll((list) => list.map((radio) => radio.getAttribute('aria-label')))).toEqual([
    'Original, diagram ratio', '3:4, Xiaohongshu', '4:5, Instagram', '1:1, Square', '9:16, Stories',
  ]);
  // Focus starts on the chosen layout; arrow keys move between layouts.
  await expect(radios.first()).toBeFocused();
  await expect(radios.first()).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(radios.nth(1)).toBeChecked();
  await expect(status(page)).toHaveText('1080 × 1440 PNG');
  await expect(panel(page).getByRole('img', { name: /Preview of the image to share, 1080 by 1440 pixels/ })).toBeVisible();
  await expect(panel(page).getByRole('switch', { name: 'Caption' })).not.toBeChecked();
  await expect(panel(page).getByRole('switch', { name: /Made with FlowCanvas/ })).not.toBeChecked();

  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(exportTrigger(page)).toBeFocused();

  // The layout is remembered while the page is open, and the image is cached.
  await openPanel(page);
  await expect(panel(page).getByRole('radio', { name: /^3:4/ })).toBeChecked();
  await expect(status(page)).toHaveText('1080 × 1440 PNG');
  await panel(page).getByRole('button', { name: 'Close' }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(exportTrigger(page)).toBeFocused();
});

test('Share passes one PNG File of the layout size to the share sheet, inside the click @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await fillEditor(editor(page), '---\ntitle: Release plan\n---\nflowchart LR\nPlan --> Build --> Ship');
  await waitForPreview(page);
  await openPanel(page);

  for (const [layout, width, height, suffix] of [
    ['3:4', 1080, 1440, '3x4'], ['4:5', 1080, 1350, '4x5'], ['1:1', 1080, 1080, '1x1'], ['9:16', 1080, 1920, '9x16'],
  ] as const) {
    await panel(page).getByRole('radio', { name: new RegExp(`^${layout},`) }).check();
    await expect(status(page)).toHaveText(`${width} × ${height} PNG`);
    const before = (await shares(page)).length;
    await shareButton(page).click();
    await expect.poll(async () => (await shares(page)).length).toBe(before + 1);
    const shared = (await shares(page)).at(-1)!;
    expect(shared).toMatchObject({ count: 1, type: 'image/png', width, height, name: `flowcanvas-diagram-${suffix}.png`, during: 'click' });
    // Only the file: no title or text (iOS targets differ in how they treat it).
    expect(shared.title).toBeUndefined();
    expect(shared.cornerAlpha).toBe(255);
    if (shared.active !== 'n/a') expect(shared.active).toBe(true);
    await expect(notice(page)).toHaveText('Image shared.');
  }

  // Original keeps the diagram's ratio and is at least 1080 px wide.
  await panel(page).getByRole('radio', { name: /^Original,/ }).check();
  await expect(status(page)).not.toHaveText('1080 × 1920 PNG');
  await expect(status(page)).toHaveText(/^\d+ × \d+ PNG$/);
  const [, width, height] = /^(\d+) × (\d+)/.exec((await status(page).textContent())!)!.map(Number);
  expect(width).toBeGreaterThanOrEqual(1080);
  expect(width).toBeGreaterThan(height); // a left-to-right flow is wide
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).at(-1)?.name).toBe('flowcanvas-diagram-original.png');
  expect((await shares(page)).at(-1)).toMatchObject({ width, height });

  // A caption adds a line above the diagram.
  await panel(page).getByText('Caption', { exact: true }).click();
  await expect(panel(page).getByRole('textbox', { name: 'Caption text' })).toHaveValue('Release plan');
  await expect.poll(async () => Number(/× (\d+)/.exec((await status(page).textContent()) ?? '')?.[1])).toBeGreaterThan(height);
  const count = (await shares(page)).length;
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).length).toBe(count + 1);
  expect((await shares(page)).at(-1)!.height).toBeGreaterThan(height);
  expect((await shares(page)).at(-1)!.title).toBeUndefined();
});

test('Copy image and Download right after typing a caption use the typed text @share @download', async ({ page }) => {
  await stubPlatform(page, { files: false });
  await page.goto('/');
  await fillEditor(editor(page), '---\ntitle: Release plan\n---\nflowchart LR\nPlan --> Ship');
  await waitForPreview(page);
  await openPanel(page);
  await panel(page).getByText('Caption', { exact: true }).click();
  const field = panel(page).getByRole('textbox', { name: 'Caption text' });
  const copy = panel(page).getByRole('button', { name: 'Copy image' });
  await expect(status(page)).toHaveText(/^\d+ × \d+ PNG$/);
  await copy.click();
  await expect.poll(async () => (await clipboard(page)).length).toBe(1);

  // Within the 300 ms pause after typing: the typed caption is applied at once.
  await field.fill('Q3 release');
  await copy.click();
  await expect.poll(async () => (await clipboard(page)).length).toBe(2);
  // After the pause, the settled image is the same picture.
  await page.waitForTimeout(500);
  await expect(status(page)).toHaveText(/^\d+ × \d+ PNG$/);
  await copy.click();
  await expect.poll(async () => (await clipboard(page)).length).toBe(3);
  const [old, typed, settled] = (await clipboard(page)).map((image) => image.hash);
  expect(typed).not.toBe(old);
  expect(typed).toBe(settled);

  await field.fill('Q4 release');
  const [download] = await Promise.all([page.waitForEvent('download'), panel(page).getByRole('button', { name: 'Download PNG' }).click()]);
  const bytes = await readFile((await download.path())!);
  await page.waitForTimeout(500);
  await copy.click();
  await expect.poll(async () => (await clipboard(page)).length).toBe(4);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe((await clipboard(page))[3].hash);
  expect((await clipboard(page))[3].hash).not.toBe(settled);
});

test('Escape while an input method composes keeps the panel and the caption @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await expectExportReady(page);
  await openPanel(page);
  await panel(page).getByText('Caption', { exact: true }).click();
  const field = panel(page).getByRole('textbox', { name: 'Caption text' });
  await field.fill('流程');
  // Pinyin candidates are open: Escape cancels them, not the panel.
  await field.dispatchEvent('compositionstart', { data: '' });
  await page.keyboard.press('Escape');
  await field.evaluate((input) => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true })));
  await expect(panel(page)).toBeVisible();
  await expect(field).toHaveValue('流程');
  await field.dispatchEvent('compositionend', { data: '' });
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
});

test('if the panel cannot load, the app stays usable; Try again, then Reload, keeps the draft @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await fillEditor(editor(page), 'flowchart TD\nKeep --> Draft');
  await waitForPreview(page);
  // The panel's chunk can't be fetched (offline, or an old tab after a deploy).
  const block = (route: Route) => route.abort('internetdisconnected');
  await page.route(/ShareImagePanel/, block);
  await chooseExport(page, 'Share image…');
  const failed = page.getByTestId('share-image-failed');
  await expect(failed.getByRole('alert')).toHaveText(/Share image couldn't open\. Check your connection and try again\. Your diagram is safe\./);
  await expect(panel(page)).toHaveCount(0);
  // Not a blank page: the editor, preview and menu still work, and the draft is intact.
  await expect(editor(page)).toHaveEditorText('flowchart TD\nKeep --> Draft');
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  await openExportMenu(page);
  await page.keyboard.press('Escape');

  // Try again fetches it again (the loader forgets a failure). Still blocked:
  // the second failure offers Reload, because Firefox, Safari and older
  // Chromium remember a failed module fetch until the page reloads.
  await failed.getByRole('button', { name: 'Try again' }).click();
  await expect(failed.getByRole('alert')).toHaveText("Share image still couldn't open. Reload the page to load it again.");
  await page.unroute(/ShareImagePanel/, block);
  await failed.getByRole('button', { name: 'Reload' }).click();
  // The draft survives the reload, and the panel opens.
  await expect(editor(page)).toHaveEditorText('flowchart TD\nKeep --> Draft');
  await waitForPreview(page);
  await chooseExport(page, 'Share image…');
  await expect(panel(page)).toBeVisible();
  await expect(status(page)).toHaveText(/^\d+ × \d+ PNG$/);
  await expect(page.getByTestId('share-image-failed')).toHaveCount(0);
});

test('a dismissed sheet does nothing; a refused one says so @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await expectExportReady(page);
  await openPanel(page);
  await expect(status(page)).toHaveText(/PNG$/);

  await page.evaluate(() => { (window as Probe).__shareError = 'AbortError'; });
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).length).toBe(1);
  await page.waitForTimeout(200);
  await expect(notice(page)).toHaveText('');
  await expect(panel(page)).toBeVisible();

  await page.evaluate(() => { (window as Probe).__shareError = 'NotAllowedError'; });
  await shareButton(page).click();
  await expect(notice(page)).toHaveText(/share sheet didn't open/);
  await expect(panel(page)).toBeVisible();
});

test('Share waits for the image: before it is ready it says so and calls nothing @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await expectExportReady(page);
  await page.evaluate(() => (window as Probe).__holdDecode());
  await openPanel(page);
  await expect(status(page)).toHaveText('Preparing image…');
  await expect(shareButton(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(shareButton(page)).toHaveAccessibleDescription('Preparing image…');
  // aria-disabled, not disabled: still focusable and clickable, so it can say why.
  await shareButton(page).click({ force: true });
  await expect(notice(page)).toHaveText(/Preparing image… Tap Share again/);
  await page.waitForTimeout(200);
  expect(await shares(page)).toHaveLength(0);

  // Copy image during preparation hands the clipboard a Promise, kept by the click.
  await panel(page).getByRole('button', { name: 'Copy image' }).click();
  await page.waitForTimeout(100);
  expect(await clipboard(page)).toHaveLength(0);
  await page.evaluate(() => (window as Probe).__releaseDecode());
  await expect(status(page)).toHaveText(/^\d+ × \d+ PNG$/);
  await expect.poll(async () => (await clipboard(page)).length).toBe(1);
  expect((await clipboard(page))[0]).toMatchObject({ type: 'image/png' });
  await expect(shareButton(page)).not.toHaveAttribute('aria-disabled');
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).length).toBe(1);
});

test('the file carries the document name only when the caption is on @share @download', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await expectExportReady(page);
  await page.locator('input[type=file]').setInputFiles({ name: 'client-roadmap.mmd', mimeType: 'text/plain', buffer: Buffer.from('flowchart LR\nPlan --> Ship') });
  await expect(page.getByText(/client-roadmap\.mmd/).first()).toBeVisible();
  await waitForPreview(page);
  await openPanel(page);
  await panel(page).getByRole('radio', { name: /^3:4,/ }).check();
  await expect(status(page)).toHaveText('1080 × 1440 PNG');

  // Caption off: a generic name, so a private file name doesn't travel with the image.
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).at(-1)?.name).toBe('flowcanvas-diagram-3x4.png');
  const [generic] = await Promise.all([page.waitForEvent('download'), panel(page).getByRole('button', { name: 'Download PNG' }).click()]);
  expect(generic.suggestedFilename()).toBe('flowcanvas-diagram-3x4.png');

  // Caption on: the title is on the image anyway, so the name may follow it.
  await panel(page).getByText('Caption', { exact: true }).click();
  await expect(panel(page).getByRole('textbox', { name: 'Caption text' })).toHaveValue('Client roadmap');
  await expect.poll(async () => {
    await shareButton(page).click({ force: true });
    return (await shares(page)).at(-1)?.name;
  }).toBe('client-roadmap-3x4.png');
  const [named] = await Promise.all([page.waitForEvent('download'), panel(page).getByRole('button', { name: 'Download PNG' }).click()]);
  expect(named.suggestedFilename()).toBe('client-roadmap-3x4.png');
});

test('without file sharing: no Share button; Copy image and Download PNG work @share @download', async ({ page }) => {
  await stubPlatform(page, { files: false });
  await page.goto('/');
  await expectExportReady(page);
  await openPanel(page);
  await expect(shareButton(page)).toHaveCount(0);
  await expect(panel(page)).toContainText("This browser can't share files.");
  await panel(page).getByRole('radio', { name: /^1:1,/ }).check();
  await expect(status(page)).toHaveText('1080 × 1080 PNG');

  await panel(page).getByRole('button', { name: 'Copy image' }).click();
  await expect.poll(async () => (await clipboard(page)).length).toBe(1);
  expect((await clipboard(page))[0]).toMatchObject({ type: 'image/png', width: 1080, height: 1080 });
  await expect(notice(page)).toHaveText(/Image copied/);

  const [download] = await Promise.all([page.waitForEvent('download'), panel(page).getByRole('button', { name: 'Download PNG' }).click()]);
  expect(download.suggestedFilename()).toBe('flowcanvas-diagram-1x1.png');
  expect(pngSize(await readFile((await download.path())!))).toEqual({ width: 1080, height: 1080 });
  await expect(notice(page)).toHaveText('PNG download started.');
});

test('Original follows Transparent background; social layouts are always painted @share', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.addInitScript(() => localStorage.setItem('flowcanvas.export.v1', '{"v":1,"transparent":true}'));
  await page.goto('/');
  await expectExportReady(page);
  await openPanel(page);
  await expect(status(page)).toHaveText(/PNG$/);
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).length).toBe(1);
  expect((await shares(page))[0].cornerAlpha).toBe(0);
  await panel(page).getByRole('radio', { name: /^9:16,/ }).check();
  await expect(status(page)).toHaveText('1080 × 1920 PNG');
  await shareButton(page).click();
  await expect.poll(async () => (await shares(page)).length).toBe(2);
  expect((await shares(page))[1].cornerAlpha).toBe(255);
});

test('the menu item is disabled until the diagram renders, and Escape in full screen closes only the panel', async ({ page }) => {
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await fillEditor(editor(page), 'flowchart TD\nA -->');
  await expectExportReady(page, false);
  await openExportMenu(page);
  await expect(exportItem(page, 'Share image…')).toBeDisabled();
  await expect(exportItem(page, 'Share image…')).toHaveAccessibleDescription('Available once the diagram renders.');
  await exportItem(page, 'Share image…').click({ force: true });
  await expect(panel(page)).toHaveCount(0);
  await page.keyboard.press('Escape');

  await fillEditor(editor(page), 'flowchart TD\nA --> B');
  await waitForPreview(page);
  await page.getByRole('button', { name: 'Full screen preview' }).click();
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
  await openPanel(page);
  await page.keyboard.press('Escape');
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
});

test('a paused live preview does not start the image by itself @share', async ({ page }) => {
  test.setTimeout(120_000);
  await slowRendering(page, 0);
  await stubPlatform(page, { files: true });
  await page.goto('/');
  await expectExportReady(page);
  // About 2.4 s per render: live preview pauses (FC3.2).
  await setRenderSlowdown(page, 80);
  await fillEditor(editor(page), 'flowchart TD\n' + Array.from({ length: 9 }, (_, i) => `N${i} --> N${i + 1}`).join('\n'));
  await waitForPreview(page);
  await fillEditor(editor(page), 'flowchart TD\n' + Array.from({ length: 9 }, (_, i) => `N${i} --> N${i + 1}`).join('\n') + '\nN9 --> Z');
  await expect(page.getByTestId('preview-paused')).toBeVisible();
  await waitForPreview(page); // presses Render now
  await setRenderSlowdown(page, 0);
  await takeProbe(page);

  await openPanel(page);
  await expect(status(page)).toHaveText(/slow to render/);
  await page.waitForTimeout(500);
  expect((await takeProbe(page)).starts).toHaveLength(0);
  await panel(page).getByRole('button', { name: 'Prepare image' }).click();
  await expect(status(page)).toHaveText(/^\d+ × \d+ PNG$/);
  expect((await takeProbe(page)).starts).toHaveLength(1);
});
