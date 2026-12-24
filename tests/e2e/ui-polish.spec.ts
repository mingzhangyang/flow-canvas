import { test, type Locator, type Page } from '@playwright/test';
import { editor, expect, fillEditor } from './editor-helpers';

// FC4.4: interface polish. Editor error line, empty states, the theme picker
// and the phone layout.

const DRAFT_KEY = 'flowcanvas.draft.v2';
const storedTheme = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null')?.mermaidConfig.theme, DRAFT_KEY);

// Menus must be opaque so the content behind them does not show through.
// Paints the computed background color onto a canvas and reads its alpha back
// (the color is oklch, which the canvas parses like the page does).
const surfaceAlpha = (locator: Locator) => locator.evaluate((node) => {
  const context = document.createElement('canvas').getContext('2d')!;
  context.fillStyle = 'rgba(1, 2, 3, 0)';
  const before = context.fillStyle;
  context.fillStyle = getComputedStyle(node).backgroundColor;
  if (context.fillStyle === before) return -1;
  context.fillRect(0, 0, 1, 1);
  return context.getImageData(0, 0, 1, 1).data[3];
});
const openInTheme = async (page: Page, theme: 'light' | 'dark') => {
  await page.addInitScript((value) => localStorage.setItem('flowcanvas.theme.v1', value), theme);
  await page.goto('/');
  await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /\bdark\b/ : /^(?!.*\bdark\b)/);
};

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the editor marks the line a syntax error names, and clears it when fixed @editor', async ({ page }) => {
    await page.goto('/');
    await fillEditor(editor(page), 'flowchart TD\n  A --> B\n  B --> --> C');
    await expect(page.getByTestId('preview-error')).toContainText('Line 3');
    const marked = page.locator('.cm-line.cm-fc-error-line');
    await expect(marked).toHaveCount(1);
    await expect(marked).toHaveText('  B --> --> C');
    await expect(page.locator('.cm-gutterElement.cm-fc-error-gutter')).toHaveText('3');

    await fillEditor(editor(page), 'flowchart TD\n  A --> B\n  B --> C');
    await expect(page.getByTestId('preview-error')).toHaveCount(0);
    await expect(marked).toHaveCount(0);
  });

  test('the empty preview is centered in the pane and does not move with zoom @editor', async ({ page }) => {
    await page.goto('/');
    await fillEditor(editor(page), '');
    const empty = page.getByTestId('preview-empty');
    await expect(empty).toContainText('Ready to render');
    const before = await empty.boundingBox();
    const pane = (await page.getByTestId('preview-viewport').boundingBox())!;
    expect(Math.abs(before!.x + before!.width / 2 - (pane.x + pane.width / 2))).toBeLessThan(2);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.waitForTimeout(400);
    expect(await empty.boundingBox()).toEqual(before);
  });

  test('the theme picker is a radio group: arrow keys move through themes and apply them', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('diagram-image')).toBeVisible();
    await page.getByRole('tab', { name: 'Config' }).click();
    const editorial = page.getByRole('radio', { name: /^Editorial/ });
    await editorial.check();
    await expect.poll(() => storedTheme(page)).toBe('editorial');
    await editorial.focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: /^Blueprint/ })).toBeChecked();
    await expect.poll(() => storedTheme(page)).toBe('blueprint');
    await expect(page.getByTestId('diagram-image')).toHaveAttribute('data-ground', '#0b3d91');
    // Security is fixed to strict; there is no control to loosen it.
    await expect(page.getByRole('heading', { name: /Strict rendering/ })).toBeVisible();
    await expect(page.getByRole('combobox')).toHaveCount(0);
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`the editor menu is opaque in ${theme} mode`, async ({ page }) => {
      await openInTheme(page, theme);
      await page.getByRole('button', { name: 'Open menu' }).click();
      const menu = page.getByTestId('desktop-menu');
      await expect(menu).toBeVisible();
      expect(await surfaceAlpha(menu)).toBe(255);
    });
  }

  // Content widths of the tab bar on both sides of each container step: the
  // narrowest split at 1024 px, the text-only bar, and the bar with icons.
  for (const [width, split, icons] of [[1024, 20, false], [1280, 20, false], [1024, 30, false], [1280, 35, true]] as const) {
    test(`the panel tabs are not cut off at ${width} px with a ${split}% split`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript((value) => localStorage.setItem('flowcanvas.view.v1', value),
        JSON.stringify({ v: 1, split, sideTab: 'code', zoom: 'fit', mobileView: 'preview' }));
      await page.goto('/');
      const library = page.getByRole('tab', { name: 'Library' });
      await expect(library).toBeVisible();
      await expect(library.locator('svg')).toBeVisible({ visible: icons });
      await expect.poll(() => library.evaluate((tab) => {
        const bar = tab.closest('[role=tablist]')!.parentElement!;
        return bar.getBoundingClientRect().right - tab.getBoundingClientRect().right;
      })).toBeGreaterThanOrEqual(0);
    });
  }

  // The menu is wider than a narrow sidebar: it opens over the preview there,
  // across the resize handle.
  for (const [width, split] of [[768, 20], [1024, 20], [1280, 20], [1024, 30], [1280, 35]] as const) {
    test(`the menu opens in full from a ${split}% sidebar at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript((value) => localStorage.setItem('flowcanvas.view.v1', value),
        JSON.stringify({ v: 1, split, sideTab: 'code', zoom: 'fit', mobileView: 'preview' }));
      await page.goto('/');
      const trigger = page.getByRole('button', { name: 'Open menu' });
      const sidebar = (await page.locator('#editor').boundingBox())!;
      const button = (await trigger.boundingBox())!;
      expect(button.x + button.width).toBeLessThanOrEqual(sidebar.x + sidebar.width);
      await trigger.click();
      const menu = page.getByTestId('desktop-menu');
      await expect(menu).toBeVisible();
      // Every item is on top at both of its ends: not clipped, not under the preview or the handle.
      expect(await menu.evaluate((node) => [...node.querySelectorAll('button')].filter((item) => {
        const box = item.getBoundingClientRect();
        return [box.left + 4, box.right - 4].some((x) => !item.contains(document.elementFromPoint(x, box.top + box.height / 2)));
      }).map((item) => item.textContent))).toEqual([]);
    });
  }

  test('dragging on the menu where it covers the resize handle does not resize the sidebar', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('flowcanvas.view.v1',
      JSON.stringify({ v: 1, split: 20, sideTab: 'code', zoom: 'fit', mobileView: 'preview' })));
    await page.goto('/');
    const sidebarWidth = async () => Math.round((await page.locator('#editor').boundingBox())!.width);
    const handle = (await page.getByRole('separator').boundingBox())!;
    const x = handle.x + handle.width / 2;
    const drag = async (y: number) => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 80, y, { steps: 5 });
      await page.mouse.up();
    };
    const before = await sidebarWidth();
    await page.getByRole('button', { name: 'Open menu' }).click();
    const item = (await page.getByTestId('desktop-menu').getByRole('button', { name: 'Insert' }).boundingBox())!;
    expect(item.x).toBeLessThan(x);
    await drag(item.y + item.height / 2);
    expect(await sidebarWidth()).toBe(before);
    // Closed again, the handle works.
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('desktop-menu')).toHaveCount(0);
    await drag(600);
    await expect.poll(sidebarWidth).toBeGreaterThan(before + 60);
  });

  test('an empty library offers to save the current diagram', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('diagram-image')).toBeVisible();
    await page.getByRole('tab', { name: 'Library' }).click();
    await expect(page.getByText('Your library is empty.')).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept('From empty state'));
    await page.getByRole('button', { name: 'Save current diagram' }).click();
    await expect(page.getByRole('article', { name: 'From empty state' })).toBeVisible();
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the top bar, controls and menu sheet fit the screen and keep touch-sized targets', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('diagram-image')).toBeVisible();
    const controls = (await page.getByLabel('Viewer controls').boundingBox())!;
    expect(controls.x).toBeGreaterThanOrEqual(0);
    expect(controls.x + controls.width).toBeLessThanOrEqual(390);
    expect(controls.y + controls.height).toBeLessThanOrEqual(844);
    for (const name of ['Code', 'Preview', 'Open menu']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.height, name).toBeGreaterThanOrEqual(36);
    }
    await page.getByRole('button', { name: 'Open menu' }).click();
    const sheet = page.getByRole('dialog', { name: 'Editor actions' });
    await expect(sheet).toBeVisible();
    await expect.poll(async () => (await sheet.boundingBox())?.y ?? 0).toBeLessThan(844);
    const radius = await sheet.evaluate((node) => getComputedStyle(node).borderTopLeftRadius);
    expect(radius).toBe('24px');
  });

  test('the panel tabs are underline tabs with touch-sized targets, on the panel surface', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('group', { name: 'Mobile view selector' }).getByRole('button', { name: 'Code' }).click();
    const tabs = page.getByRole('tab');
    await expect(tabs).toHaveCount(3);
    const underline = (name: string) => page.getByRole('tab', { name }).evaluate((node) => {
      const after = getComputedStyle(node, '::after');
      return { opacity: after.opacity, height: after.height };
    });
    for (const name of ['Editor', 'Config', 'Library']) {
      const box = (await page.getByRole('tab', { name }).boundingBox())!;
      expect(box.height, name).toBeGreaterThanOrEqual(44);
      // The icons show at phone width; the accessible name stays the label.
      await expect(page.getByRole('tab', { name }).locator('svg')).toBeVisible();
    }
    await expect(page.getByRole('tab', { name: 'Editor' })).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => underline('Editor')).toEqual({ opacity: '1', height: '2px' });
    expect((await underline('Config')).opacity).toBe('0');
    await page.getByRole('tab', { name: 'Config' }).click();
    await expect.poll(async () => (await underline('Config')).opacity).toBe('1');
    // No tint, blur or pill track of its own: the panel surface is the only layer.
    const layers = await page.getByRole('tablist').evaluate((list) => {
      const bar = list.parentElement!;
      const style = (node: Element) => getComputedStyle(node);
      return {
        bar: style(bar).backgroundColor,
        blur: style(bar).backdropFilter || 'none',
        list: style(list).backgroundColor,
      };
    });
    expect(layers).toEqual({ bar: 'rgba(0, 0, 0, 0)', blur: 'none', list: 'rgba(0, 0, 0, 0)' });
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`the menu sheet is opaque in ${theme} mode`, async ({ page }) => {
      await openInTheme(page, theme);
      await page.getByRole('button', { name: 'Open menu' }).click();
      const sheet = page.getByRole('dialog', { name: 'Editor actions' });
      await expect(sheet).toBeVisible();
      expect(await surfaceAlpha(sheet)).toBe(255);
    });
  }

  // PR #20 review. The service worker exists only in production builds, so
  // these set the prompt's store directly (Vite serves the app's own module).
  test('the update prompt keeps clear of the preview controls and is honest about the draft', async ({ page }) => {
    const setStatus = (patch: Record<string, boolean>) => page.evaluate(async (value) => {
      const url = '/src/pwa/update-store.ts';
      const store = await import(/* @vite-ignore */ url);
      store.pwaStatus.set(value);
    }, patch);
    await page.goto('/');
    await page.getByRole('group', { name: 'Mobile view selector' }).getByRole('button', { name: 'Preview' }).click();
    await expect(page.getByTestId('diagram-image')).toBeVisible();
    await setStatus({ needRefresh: true });
    const prompt = page.getByTestId('update-prompt');
    await expect(prompt).toContainText('A new version is ready. Your draft is kept.');
    const box = (await prompt.boundingBox())!;
    const controls = (await page.getByLabel('Viewer controls').boundingBox())!;
    const overlaps = box.x < controls.x + controls.width && controls.x < box.x + box.width
      && box.y < controls.y + controls.height && controls.y < box.y + box.height;
    expect(overlaps).toBe(false);
    expect(box.x).toBeGreaterThanOrEqual(0);

    // Autosave fails: the draft is not kept, and the prompt says so.
    await page.getByRole('group', { name: 'Mobile view selector' }).getByRole('button', { name: 'Code' }).click();
    await page.evaluate((key) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        return original.call(this, name, value);
      };
    }, DRAFT_KEY);
    await fillEditor(editor(page), 'flowchart TD\n  Not --> Kept');
    await expect(page.getByRole('alert').filter({ hasText: 'Autosave failed' })).toBeVisible();
    await expect(prompt).toContainText('couldn’t back up your draft: save a file before reloading');
    await expect(prompt).not.toContainText('Your draft is kept');
    await expect(prompt.getByRole('button', { name: 'Reload anyway' })).toBeVisible();

    // Updated in another window: Reload anyway reloads this window without a
    // second "leave site?" question, because the user just answered it.
    await setStatus({ updatedElsewhere: true });
    await expect(prompt).toContainText('FlowCanvas was updated in another window.');
    const dialogs: string[] = [];
    page.on('dialog', (dialog) => { dialogs.push(dialog.type()); void dialog.dismiss(); });
    const reloaded = page.waitForEvent('load');
    await prompt.getByRole('button', { name: 'Reload anyway' }).click();
    await reloaded;
    expect(dialogs).toEqual([]);
  });
});
