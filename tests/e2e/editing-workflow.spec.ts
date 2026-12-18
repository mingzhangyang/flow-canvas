import { readFile } from 'node:fs/promises';
import { test, type Locator, type Page } from '@playwright/test';
import { editor, expect, fillEditor, primaryModifier } from './editor-helpers';

// FC3.3: saved split width, restored view, quick insert, view shortcuts,
// full-screen preview and mobile editing. Cases that type, insert or use the
// new shortcuts are tagged @editor, so Firefox and WebKit run them too.

const DRAFT = 'flowcanvas.draft.v2';
const VIEW = 'flowcanvas.view.v1';
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), DRAFT);
const view = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), VIEW);
const svgButton = (page: Page) => page.getByRole('button', { name: 'Download as SVG' });
const image = (page: Page) => page.getByTestId('diagram-image');
const base = 'flowchart TD\n    A[Start] --> B[End]';

/** The preview's zoom, read from the transformed content. */
const scale = (page: Page) => image(page).locator('xpath=../..')
  .evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).a);

/** The scale once zoom and fit animations have settled. */
async function settledScale(page: Page) {
  let last = Number.NaN;
  await expect.poll(async () => {
    const previous = last;
    await page.waitForTimeout(150);
    last = await scale(page);
    return Math.abs(last - previous) < 0.001;
  }, { timeout: 10_000 }).toBe(true);
  return last;
}

const panelWidths = (page: Page) => page.evaluate(() => {
  const [left, right] = [...document.querySelectorAll('[data-slot=resizable-panel]')].map((el) => el.getBoundingClientRect().width);
  return { left, right, share: (left / (left + right)) * 100 };
});

/** The desktop menu; the mobile sheet stays in the DOM, hidden by CSS. */
async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).click();
  return page.getByTestId('desktop-menu');
}

async function openInsert(scope: Locator) {
  await scope.getByRole('button', { name: 'Insert' }).click();
}

test.describe('desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the split width survives a reload, and the editor keeps at least 20 %', async ({ page }) => {
    await page.goto('/');
    await expect(image(page)).toBeVisible();
    const before = await panelWidths(page);
    expect(before.share).toBeCloseTo(35, 0);
    const handle = page.locator('[data-slot=resizable-handle]');
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 220, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await view(page))?.split).toBeGreaterThan(45);
    const dragged = await panelWidths(page);
    expect(Math.abs((await view(page)).split - dragged.share)).toBeLessThan(1);

    await page.reload();
    await expect(image(page)).toBeVisible();
    expect(Math.abs((await panelWidths(page)).share - dragged.share)).toBeLessThan(1);

    const again = (await handle.boundingBox())!;
    await page.mouse.move(again.x + again.width / 2, again.y + again.height / 2);
    await page.mouse.down();
    await page.mouse.move(5, again.y + again.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => (await view(page))?.split).toBeLessThan(25);
    expect((await panelWidths(page)).share).toBeGreaterThanOrEqual(19.5);
    expect((await view(page)).split).toBeGreaterThanOrEqual(20);
  });

  test('the side tab and preview zoom come back after a reload; renders keep a manual zoom @editor', async ({ page }) => {
    await page.goto('/');
    await fillEditor(editor(page), base);
    await expect(svgButton(page)).toBeEnabled();
    const fitted = await settledScale(page);

    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const zoomed = await settledScale(page);
    expect(zoomed).toBeGreaterThan(fitted * 1.2);
    await expect.poll(async () => (await view(page))?.zoom).toBeCloseTo(zoomed, 2);

    // A new render keeps the manual zoom instead of fitting again.
    await fillEditor(editor(page), base + '\n    B --> C[Again]');
    await expect(svgButton(page)).toBeEnabled();
    await page.waitForTimeout(400);
    expect(await settledScale(page)).toBeCloseTo(zoomed, 2);

    await page.getByRole('tab', { name: 'Config' }).click();
    await expect.poll(async () => (await view(page))?.sideTab).toBe('config');
    await page.reload();
    await expect(page.getByRole('tab', { name: 'Config' })).toHaveAttribute('aria-selected', 'true');
    await expect(image(page)).toBeVisible();
    await expect.poll(() => scale(page)).toBeCloseTo(zoomed, 2);

    // Fit returns to fit mode, which is restored too.
    await page.getByRole('button', { name: 'Fit diagram to view' }).click();
    await expect.poll(async () => (await view(page))?.zoom).toBe('fit');
    const refitted = await settledScale(page);
    await page.reload();
    await expect(image(page)).toBeVisible();
    await expect.poll(() => scale(page)).toBeCloseTo(refitted, 2);
  });

  test('Insert adds syntax after the cursor line as one undo step, after the typed text is committed @editor', async ({ page }) => {
    await page.goto('/');
    const box = editor(page);
    await fillEditor(box, base);
    await expect.poll(async () => (await stored(page))?.code).toBe(base);
    const mod = await primaryModifier(page);
    await box.focus();
    await page.keyboard.press(`${mod}+End`);
    // Enter keeps the line's indentation.
    await page.keyboard.type('\nB --> C');
    // Insert straight away, inside the editor's sync delay.
    const menu = await openMenu(page);
    await openInsert(menu);
    await expect(menu.getByText('Syntax · Flowchart')).toBeVisible();
    await menu.getByRole('button', { name: 'Decision', exact: true }).click();
    await expect(box).toBeFocused();
    // The placeholder is selected, so typing replaces it.
    await page.keyboard.type('Ready?');
    const inserted = base + '\n    B --> C\n    Q1{Ready?}';
    await expect(box).toHaveEditorText(inserted);
    await expect.poll(async () => (await stored(page))?.code).toBe(inserted);

    // Undo removes the replacement typing, then the insert, and never the
    // keys typed before it.
    await page.keyboard.press(`${mod}+KeyZ`);
    await expect(box).toHaveEditorText(base + '\n    B --> C\n    Q1{Question?}');
    await page.keyboard.press(`${mod}+KeyZ`);
    await expect(box).toHaveEditorText(base + '\n    B --> C');
    await expect.poll(async () => (await stored(page))?.code).toBe(base + '\n    B --> C');
  });

  test('a starter replaces the text in the same document, and undo restores it @editor', async ({ page }) => {
    await page.goto('/');
    const box = editor(page);
    await fillEditor(box, base);
    await expect.poll(async () => (await stored(page))?.code).toBe(base);
    const fileName = (await stored(page)).currentFileName;
    const menu = await openMenu(page);
    await openInsert(menu);
    await expect(menu.getByText('Replaces the current text. Undo restores it.')).toBeVisible();
    await menu.getByRole('region', { name: 'New diagram' }).getByRole('button', { name: 'Sequence' }).click();
    await expect(page.getByText(/Started a sequence diagram/)).toBeVisible();
    await expect.poll(async () => (await stored(page))?.code).toMatch(/^sequenceDiagram\n/);
    expect((await stored(page)).currentFileName).toBe(fileName);
    await expect(svgButton(page)).toBeEnabled();
    // The syntax list follows the new diagram type.
    const again = await openMenu(page);
    await openInsert(again);
    await expect(again.getByText('Syntax · Sequence')).toBeVisible();
    await page.keyboard.press('Escape');
    await editor(page).focus();
    await page.keyboard.press(`${await primaryModifier(page)}+KeyZ`);
    await expect(box).toHaveEditorText(base);
    await expect.poll(async () => (await stored(page))?.code).toBe(base);
  });

  test('Insert from another side tab shows the editor and inserts there @editor', async ({ page }) => {
    await page.goto('/');
    await fillEditor(editor(page), base);
    await page.getByRole('tab', { name: 'Config' }).click();
    await expect(editor(page)).toHaveCount(0);
    const menu = await openMenu(page);
    await openInsert(menu);
    await menu.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Editor' })).toHaveAttribute('aria-selected', 'true');
    await expect(editor(page)).toBeFocused();
    // The editor comes back with its cursor where it was, at the end.
    await expect(editor(page)).toHaveEditorText(base + '\n    %% Note');
  });

  test('Alt shortcuts zoom, fit and switch focus without typing, and leave Ctrl/Cmd zoom to the browser @editor', async ({ page }) => {
    await page.goto('/');
    const box = editor(page);
    await fillEditor(box, base);
    await expect(svgButton(page)).toBeEnabled();
    const fitted = await settledScale(page);
    await box.focus();
    await page.keyboard.press('Alt+Equal');
    await expect.poll(() => scale(page)).toBeGreaterThan(fitted * 1.1);
    const zoomed = await settledScale(page);
    await page.keyboard.press('Alt+Minus');
    await expect.poll(() => scale(page)).toBeLessThan(zoomed * 0.9);
    await page.keyboard.press('Alt+Digit0');
    await expect.poll(async () => (await view(page))?.zoom).toBe('fit');
    expect(await settledScale(page)).toBeCloseTo(fitted, 2);
    // Nothing was typed into the editor (Option+= would type ≠ on macOS).
    await expect(box).toHaveEditorText(base);

    await page.keyboard.press('Alt+KeyP');
    await expect(page.getByRole('region', { name: 'Diagram preview' })).toBeFocused();
    await page.keyboard.press('Alt+KeyP');
    await expect(box).toBeFocused();

    // Registered after the app's listener, so it sees whether the app took the key.
    await page.evaluate(() => {
      const g = window as typeof window & { __zoomKey?: boolean };
      window.addEventListener('keydown', (event) => { if (event.code === 'Equal') g.__zoomKey = event.defaultPrevented; });
    });
    await page.keyboard.press(`${await primaryModifier(page)}+Equal`);
    expect(await page.evaluate(() => (window as typeof window & { __zoomKey?: boolean }).__zoomKey)).toBe(false);
  });

  test('full-screen preview fills the window, exports, and leaves the editor intact @editor @download', async ({ page }) => {
    await page.goto('/');
    const box = editor(page);
    await fillEditor(box, base);
    const mod = await primaryModifier(page);
    await box.focus();
    await page.keyboard.press(`${mod}+End`);
    await page.keyboard.type('\nB --> C[Full]');
    const typed = base + '\n    B --> C[Full]';

    await page.getByRole('button', { name: 'Full screen preview' }).click();
    const full = page.getByTestId('fullscreen-preview');
    await expect(full).toBeVisible();
    await expect(box).toHaveCount(0);
    const size = page.viewportSize()!;
    const rect = (await full.boundingBox())!;
    expect(rect.width).toBe(size.width);
    expect(rect.height).toBe(size.height);
    await expect(svgButton(page)).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), svgButton(page).click()]);
    expect(await readFile((await download.path())!, 'utf8')).toContain('<svg');
    expect((await stored(page)).code).toBe(typed);

    await page.keyboard.press('Escape');
    await expect(full).toHaveCount(0);
    await expect(box).toHaveEditorText(typed);
    await box.focus();
    await page.keyboard.press(`${mod}+KeyZ`);
    await expect(box).toHaveEditorText(base);

    await page.keyboard.press('Alt+Enter');
    await expect(full).toBeVisible();
    await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeVisible();
    await page.keyboard.press('Alt+Enter');
    await expect(full).toHaveCount(0);
    await page.getByRole('button', { name: 'Full screen preview' }).click();
    await page.getByRole('button', { name: 'Exit full screen' }).click();
    await expect(full).toHaveCount(0);
    await expect(editor(page)).toBeVisible();
  });
});

test.describe('small screens', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  const views = (page: Page) => page.getByRole('group', { name: 'Mobile view selector' });
  const sheet = (page: Page) => page.getByRole('dialog', { name: 'Editor actions' });

  test('the Code view comes back, lines wrap, targets are large and errors are marked @editor', async ({ page }) => {
    await page.goto('/');
    await expect(views(page).getByRole('button', { name: 'Preview' })).toHaveAttribute('aria-pressed', 'true');
    for (const name of ['Code', 'Preview']) {
      expect((await views(page).getByRole('button', { name }).boundingBox())!.height).toBeGreaterThanOrEqual(36);
    }
    expect((await page.getByRole('button', { name: 'Open menu' }).boundingBox())!.height).toBeGreaterThanOrEqual(36);
    await views(page).getByRole('button', { name: 'Code' }).click();
    await expect.poll(async () => (await view(page))?.mobileView).toBe('editor');
    await page.reload();
    await expect(views(page).getByRole('button', { name: 'Code' })).toHaveAttribute('aria-pressed', 'true');

    const box = editor(page);
    const long = 'flowchart TD\n    A[A label long enough to need more than one line on a phone screen] --> B';
    await fillEditor(box, long);
    await expect(page.locator('.cm-editor .cm-lineWrapping')).toHaveCount(1);
    const scroller = page.locator('.cm-scroller');
    expect(await scroller.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);

    await expect(page.getByTestId('preview-error-marker')).toHaveCount(0);
    await fillEditor(box, 'flowchart TD\n    A --> }}}');
    await expect(page.getByTestId('preview-error-marker')).toBeVisible();
    await expect(views(page).getByRole('button', { name: 'Preview, has an error' })).toBeVisible();
    await fillEditor(box, base);
    await expect(page.getByTestId('preview-error-marker')).toHaveCount(0);
  });

  test('Undo, Redo and Insert work from the sheet, and Alt+P switches views @editor', async ({ page }) => {
    await page.goto('/');
    await views(page).getByRole('button', { name: 'Code' }).click();
    const box = editor(page);
    await fillEditor(box, base);
    const mod = await primaryModifier(page);
    await box.focus();
    await page.keyboard.press(`${mod}+End`);
    await page.keyboard.type('\nB --> C');
    const typed = base + '\n    B --> C';

    await page.getByRole('button', { name: 'Open menu' }).click();
    await sheet(page).getByRole('button', { name: 'Undo' }).click();
    await expect(sheet(page)).toHaveClass(/translate-y-full/);
    await expect(box).toHaveEditorText(base);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await sheet(page).getByRole('button', { name: 'Redo' }).click();
    await expect(box).toHaveEditorText(typed);
    await expect.poll(async () => (await stored(page))?.code).toBe(typed);

    // From Preview, the menu opens on the code, and the insert lands in the editor.
    await views(page).getByRole('button', { name: 'Preview' }).click();
    await expect(box).toHaveCount(0);
    await page.getByRole('button', { name: 'Open menu' }).click();
    await openInsert(sheet(page));
    await sheet(page).getByRole('button', { name: 'Link with label' }).click();
    await expect(sheet(page)).toHaveClass(/translate-y-full/);
    await expect(box).toBeFocused();
    await expect(box).toHaveEditorText(typed + '\n    A -->|label| B');

    await page.keyboard.press('Alt+KeyP');
    await expect(views(page).getByRole('button', { name: 'Preview' })).toHaveAttribute('aria-pressed', 'true');
    await expect(box).toHaveCount(0);
    await page.keyboard.press('Alt+KeyP');
    await expect(views(page).getByRole('button', { name: 'Code' })).toHaveAttribute('aria-pressed', 'true');
  });
});
