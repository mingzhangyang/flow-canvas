import { test, type Page } from '@playwright/test';
import { editor, expect, fillEditor } from './editor-helpers';

// FC4.4: interface polish. Editor error line, empty states, the theme picker
// and the phone layout.

const DRAFT_KEY = 'flowcanvas.draft.v2';
const storedTheme = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null')?.mermaidConfig.theme, DRAFT_KEY);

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

  test('an empty local library offers to save the current diagram', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('diagram-image')).toBeVisible();
    await page.getByRole('tab', { name: 'Local' }).click();
    await expect(page.getByText('Local library is empty.')).toBeVisible();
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
});
