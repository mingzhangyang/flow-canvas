import { readFile } from 'node:fs/promises';
import { test, type Page } from '@playwright/test';
import {
  chooseExport, editor, expect, expectExportReady, exportItem, exportMenu, exportTrigger, fillEditor, openExportMenu,
  transparentSwitch,
} from './editor-helpers';

// FC4.3: one Export menu button in the viewer's bottom-right controls holds
// Download SVG, Download PNG, Share image… (FC4.5), the transparent-background
// switch and Copy link.

const EXPORT_KEY = 'flowcanvas.export.v1';
const controls = (page: Page) => page.locator('[aria-label="Viewer controls"]');
const items = (page: Page) => exportMenu(page).locator('[role^="menuitem"]');
const focusedLabel = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.label ?? document.activeElement?.textContent ?? '');

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as typeof window & { __copiedText?: string };
    g.__copiedText = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { g.__copiedText = text; } },
      configurable: true,
    });
    // FC4.4: no system share sheet unless a test adds one, so the item list
    // is the same in every engine (WebKit and Windows Chrome have one).
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });
});

test('the controls are the four zoom icons and one Export icon button', async ({ page }) => {
  await page.goto('/');
  await expectExportReady(page);
  const buttons = controls(page).getByRole('button');
  // FC4.4: icons only, top to bottom; every button is named and titled.
  await expect(buttons).toHaveText(['', '', '', '', '']);
  expect(await buttons.evaluateAll((list) => list.map((button) => button.getAttribute('aria-label'))))
    .toEqual(['Zoom in', 'Zoom out', 'Fit diagram to view', 'Full screen preview', 'Export']);
  for (const button of await buttons.all()) await expect(button).toHaveAttribute('title', /./);
  for (const gone of ['Copy share link', 'Download as SVG', 'Download as PNG']) {
    await expect(page.getByRole('button', { name: gone })).toHaveCount(0);
  }
  const trigger = exportTrigger(page);
  await expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).not.toHaveAttribute('aria-controls');

  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const menu = exportMenu(page);
  await expect(menu).toBeVisible();
  await expect(trigger).toHaveAttribute('aria-controls', (await menu.getAttribute('id'))!);
  // The menu is named by its button, and Publish stays in the side menu.
  await expect(items(page)).toHaveText([/^Download SVG/, /^Download PNG/, /^Share image…/, /^Transparent background/, /^Copy link/]);
  await expect(menu.getByText(/Publish/)).toHaveCount(0);
  await expect(exportItem(page, 'Copy link')).toHaveAttribute('aria-keyshortcuts', /^(Control|Meta)\+Shift\+C$/);
  await expect(transparentSwitch(page)).toHaveAccessibleDescription(/background color/);
  await expect(menu.getByRole('separator')).toHaveCount(1);
});

test('keyboard: open, move, type ahead, toggle, Escape and Tab @editor', async ({ page }) => {
  await page.goto('/');
  await expectExportReady(page);
  const trigger = exportTrigger(page);
  await trigger.focus();

  await page.keyboard.press('Enter');
  await expect(exportMenu(page)).toBeVisible();
  await expect(exportItem(page, 'Download SVG')).toBeFocused();
  // Every item is in the roving order, top to bottom, wrapping at both ends.
  const order = ['Download SVG', 'Download PNG', 'Share image…', 'Transparent background', 'Copy link'];
  for (const label of [...order.slice(1), order[0]]) {
    await page.keyboard.press('ArrowDown');
    expect(await focusedLabel(page)).toBe(label);
  }
  await page.keyboard.press('ArrowUp');
  expect(await focusedLabel(page)).toBe('Copy link');
  await page.keyboard.press('Home');
  expect(await focusedLabel(page)).toBe('Download SVG');
  await page.keyboard.press('End');
  expect(await focusedLabel(page)).toBe('Copy link');
  // Type-ahead: the next item starting with the letter, cycling through matches.
  await page.keyboard.press('t');
  expect(await focusedLabel(page)).toBe('Transparent background');
  await page.keyboard.press('d');
  expect(await focusedLabel(page)).toBe('Download SVG');
  await page.keyboard.press('d');
  expect(await focusedLabel(page)).toBe('Download PNG');

  // The switch toggles in place, saves, and leaves the menu open.
  await transparentSwitch(page).focus();
  await page.keyboard.press('Space');
  await expect(transparentSwitch(page)).toHaveAttribute('aria-checked', 'true');
  await expect(transparentSwitch(page)).toBeFocused();
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), EXPORT_KEY)).toBe('{"v":1,"transparent":true}');
  await page.keyboard.press('Enter');
  await expect(transparentSwitch(page)).toHaveAttribute('aria-checked', 'false');

  // Escape closes and returns focus to the button.
  await page.keyboard.press('Escape');
  await expect(exportMenu(page)).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');

  // ArrowUp opens on the last item, ArrowDown on the first; Space opens too.
  await page.keyboard.press('ArrowUp');
  await expect(exportItem(page, 'Copy link')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await expect(exportItem(page, 'Download SVG')).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await expect(exportItem(page, 'Download SVG')).toBeFocused();

  // Tab leaves the menu and closes it.
  await page.keyboard.press('Tab');
  await expect(exportMenu(page)).toHaveCount(0);
});

test('choosing a download closes the menu, returns focus and downloads @download', async ({ page }) => {
  await page.goto('/');
  await expectExportReady(page);
  await exportTrigger(page).focus();
  await page.keyboard.press('Enter');
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
  expect(download.suggestedFilename()).toMatch(/\.svg$/);
  expect(await readFile((await download.path())!, 'utf8')).toContain('<svg');
  await expect(exportMenu(page)).toHaveCount(0);
  await expect(exportTrigger(page)).toBeFocused();
  await expect(page.getByText('SVG export started', { exact: true })).toBeVisible();

  const [png] = await Promise.all([page.waitForEvent('download'), chooseExport(page, 'Download PNG')]);
  expect(png.suggestedFilename()).toMatch(/\.png$/);
  await expect(page.getByText('PNG export started', { exact: true })).toBeVisible();
});

// FC4.4: Share… opens the system share sheet where there is one.
test('Share… hands the share link to the system share sheet, and copies it if the sheet is refused', async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as typeof window & { __shared?: ShareData[]; __shareError?: string };
    g.__shared = [];
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        if (!navigator.userActivation?.isActive) throw new DOMException('no gesture', 'NotAllowedError');
        g.__shared!.push(data);
        if (g.__shareError) throw new DOMException('refused', g.__shareError);
      },
    });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
  });
  const shared = () => page.evaluate(() => (window as typeof window & { __shared?: ShareData[] }).__shared ?? []);
  const copied = () => page.evaluate(() => (window as typeof window & { __copiedText?: string }).__copiedText);
  const setError = (name: string) => page.evaluate((value) => {
    (window as typeof window & { __shareError?: string }).__shareError = value;
  }, name);

  await page.goto('/');
  await fillEditor(editor(page), 'graph TD\nShare --> Sheet');
  await openExportMenu(page);
  await expect(items(page)).toHaveText([/^Download SVG/, /^Download PNG/, /^Share image…/, /^Transparent background/, /^Share…/, /^Copy link/]);
  await exportItem(page, 'Share…').click();
  await expect(exportMenu(page)).toHaveCount(0);
  await expect(exportTrigger(page)).toBeFocused();
  await expect.poll(async () => (await shared()).length).toBe(1);
  const [data] = await shared();
  expect(data.title).toBe('untitled.mmd');
  const state = new URL(data.url!).searchParams.get('state')!;
  expect(JSON.parse(Buffer.from(state, 'base64url').toString('utf8')).code).toBe('graph TD\nShare --> Sheet');
  expect(await copied()).toBe('');

  // Dismissing the sheet does nothing else.
  await setError('AbortError');
  await chooseExport(page, 'Share…');
  await expect.poll(async () => (await shared()).length).toBe(2);
  await page.waitForTimeout(200);
  expect(await copied()).toBe('');
  await expect(page.getByText('Share link copied')).toHaveCount(0);

  // A refused sheet falls back to copying the same link.
  await setError('NotAllowedError');
  await chooseExport(page, 'Share…');
  await expect(page.getByText('Share link copied').first()).toBeVisible();
  expect(await copied()).toBe(data.url);
});

test('Copy link from the menu and from its shortcut', async ({ page }) => {
  await page.goto('/');
  await fillEditor(editor(page), 'graph TD\nMenu --> Link');
  await expectExportReady(page);
  await chooseExport(page, 'Copy link');
  await expect(page.getByText('Share link copied').first()).toBeVisible();
  await expect(exportTrigger(page)).toBeFocused();
  const copied = () => page.evaluate(() => (window as typeof window & { __copiedText?: string }).__copiedText ?? '');
  expect(await copied()).toContain('?state=');

  // The shortcut still works, with the menu open too.
  await page.evaluate(() => { (window as typeof window & { __copiedText?: string }).__copiedText = ''; });
  await openExportMenu(page);
  const mod = await page.evaluate(() => (/Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control'));
  await page.keyboard.press(`${mod}+Shift+KeyC`);
  await expect.poll(copied).toContain('?state=');
});

test('without a verified preview the downloads are disabled but discoverable', async ({ page }) => {
  await page.goto('/');
  await fillEditor(editor(page), 'flowchart TD\nA[Unclosed label');
  await expect(page.getByTestId('preview-error')).toBeVisible();
  await expectExportReady(page, false);
  await openExportMenu(page);
  for (const name of ['Download SVG', 'Download PNG'] as const) {
    const item = exportItem(page, name);
    await expect(item).toBeDisabled();
    await expect(item).toHaveAccessibleDescription('Available once the diagram renders.');
  }
  // Still focusable, so keyboard and screen-reader users find them.
  await expect(exportItem(page, 'Download SVG')).toBeFocused();
  let downloads = 0;
  page.on('download', () => { downloads += 1; });
  await exportItem(page, 'Download SVG').click({ force: true });
  await page.keyboard.press('Enter');
  await expect(exportMenu(page)).toBeVisible();
  await expect(exportItem(page, 'Copy link')).toBeEnabled();
  await expect(transparentSwitch(page)).toBeEnabled();
  await page.waitForTimeout(300);
  expect(downloads).toBe(0);

  // Fixing the text enables them in the open menu, without moving focus.
  await page.keyboard.press('Escape');
  await fillEditor(editor(page), 'flowchart TD\nA[Fixed] --> B');
  await expectExportReady(page);
  await openExportMenu(page);
  await expect(exportItem(page, 'Download SVG')).toBeEnabled();
  await expect(exportItem(page, 'Download SVG')).not.toHaveAttribute('aria-describedby');
});

test('a press outside closes the menu; an open menu holds the Alt view shortcuts', async ({ page }) => {
  await page.goto('/');
  await expectExportReady(page);
  await openExportMenu(page);
  // Alt+Enter would open full screen behind the menu.
  await page.keyboard.press('Alt+Enter');
  await expect(page.getByTestId('fullscreen-preview')).toHaveCount(0);
  await expect(exportMenu(page)).toBeVisible();
  await page.getByTestId('preview-viewport').click({ position: { x: 40, y: 40 } });
  await expect(exportMenu(page)).toHaveCount(0);
  await exportTrigger(page).click();
  await expect(exportMenu(page)).toBeVisible();
  await exportTrigger(page).click();
  await expect(exportMenu(page)).toHaveCount(0);
});

test('in full screen, Escape closes the menu first, then leaves full screen', async ({ page }) => {
  await page.goto('/');
  await expectExportReady(page);
  await page.getByRole('button', { name: 'Full screen preview' }).click();
  await expect(page.getByTestId('fullscreen-preview')).toBeVisible();
  await openExportMenu(page);
  // Drawn above the full-screen layer.
  const menuBox = (await exportMenu(page).boundingBox())!;
  const atCenter = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role="menu"]'),
    [menuBox.x + menuBox.width / 2, menuBox.y + menuBox.height / 2]);
  expect(atCenter).toBe(true);
  await page.keyboard.press('Escape');
  await expect(exportMenu(page)).toHaveCount(0);
  await expect(page.getByTestId('fullscreen-preview')).toBeVisible();
  await expect(exportTrigger(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('fullscreen-preview')).toHaveCount(0);
});

// Short windows: 844×390 (a large phone in landscape) gets the desktop layout;
// 667×375 (a small one) gets the phone layout, whose top bar leaves the preview
// less room than the window, where a window-based height cap clipped the menu.
for (const size of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
  test.describe(`at ${size.width}×${size.height}`, () => {
    const phone = size.width < 768;
    test.use({ viewport: size, hasTouch: phone, isMobile: phone });

    test('the controls are one column in the corner and the menu fits on screen', async ({ page }) => {
      await page.goto('/');
      if (phone) await page.getByRole('group', { name: 'Mobile view selector' }).getByRole('button', { name: 'Preview' }).click();
      await expectExportReady(page);
      const bar = controls(page);
      const layout = await bar.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const buttons = [...element.querySelectorAll('button')].map((button) => button.getBoundingClientRect());
        return {
          left: box.left,
          right: box.right,
          overflow: element.scrollWidth > element.clientWidth,
          // FC4.4: one column: every button's horizontal extent overlaps every other's.
          oneColumn: buttons.every((a) => buttons.every((b) => a.left < b.right && b.left < a.right)),
          width: box.width,
          buttons: buttons.length,
          minHeight: Math.min(...buttons.map((button) => button.height)),
        };
      });
      expect(layout.buttons).toBe(5);
      expect(layout.oneColumn).toBe(true);
      // Narrow: a pill no wider than one touch target and its padding.
      expect(layout.width).toBeLessThanOrEqual(phone ? 56 : 48);
      expect(layout.overflow).toBe(false);
      expect(layout.left).toBeGreaterThanOrEqual(0);
      expect(layout.right).toBeLessThanOrEqual(size.width);
      if (phone) expect(layout.minHeight).toBeGreaterThanOrEqual(36);

      if (phone) await exportTrigger(page).tap();
      else await exportTrigger(page).click();
      const menu = exportMenu(page);
      await expect(menu).toBeVisible();
      await page.waitForTimeout(250); // the open animation
      const box = (await menu.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
      // Not clipped by the preview pane, which hides what overflows it.
      const pane = (await page.locator('[data-export-menu-bounds]').boundingBox())!;
      expect(box.y).toBeGreaterThanOrEqual(pane.y);
      expect(box.x).toBeGreaterThanOrEqual(pane.x);
      expect(box.x + box.width).toBeLessThanOrEqual(pane.x + pane.width);
      // If it's too short for every item, it scrolls, and the last one is reachable.
      await page.keyboard.press('End');
      await expect(exportItem(page, 'Copy link')).toBeFocused();
      await expect(exportItem(page, 'Copy link')).toBeInViewport({ ratio: 1 });
      const last = (await exportItem(page, 'Copy link').boundingBox())!;
      expect(last.y).toBeGreaterThanOrEqual(box.y);
      expect(last.y + last.height).toBeLessThanOrEqual(box.y + box.height + 1);
      await page.keyboard.press('Home');
      // Touch-sized items on a phone.
      const heights = await items(page).evaluateAll((list) => list.map((item) => item.getBoundingClientRect().height));
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(phone ? 44 : 36);
      if (phone) {
        await transparentSwitch(page).tap();
        await expect(transparentSwitch(page)).toHaveAttribute('aria-checked', 'true');
        await exportItem(page, 'Copy link').tap();
        await expect(menu).toHaveCount(0);
        await expect(page.getByText('Share link copied').first()).toBeVisible();
      }
    });
  });
}
