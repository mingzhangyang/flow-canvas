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

/**
 * The scale once zoom and fit animations have settled: unchanged for a full
 * second. Headless WebKit in CI can go 300–600 ms without a frame after a
 * click, so a shorter quiet window can read the scale before an animation
 * has started.
 */
async function settledScale(page: Page) {
  const samples: number[] = [];
  await expect.poll(async () => {
    await page.waitForTimeout(200);
    samples.push(await scale(page));
    const recent = samples.slice(-6);
    return recent.length === 6 && Math.max(...recent) - Math.min(...recent) < 0.001;
  }, { timeout: 15_000 }).toBe(true);
  return samples[samples.length - 1];
}

/** Clicks Zoom in and waits until the preview has zoomed in. */
async function clickZoomIn(page: Page) {
  const before = await settledScale(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(() => scale(page)).toBeGreaterThan(before * 1.05);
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

    await clickZoomIn(page);
    await clickZoomIn(page);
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

  // FC4.2: templates replaced starters. A template always opens as a new
  // document, also from a blank one, so a library link is never reused.
  test('a template opens as a new document behind the discard prompt, also from a blank document @editor', async ({ page }) => {
    await page.goto('/');
    // A dirty document linked to a library copy, as after Save to Local and more edits.
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
      v: 2, code: 'flowchart TD\n    A[Kept] --> B', mermaidConfig: { theme: 'default', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true },
      currentFileName: 'research.mmd', currentLocalDiagramId: 'local-123', localDiagramRevision: 5, lastSavedAt: 5,
      isDirty: true, configDirty: false,
    })), DRAFT);
    await page.reload();
    const box = editor(page);
    await expect(box).toHaveEditorText('flowchart TD\n    A[Kept] --> B');

    // Cancelling the prompt changes nothing.
    const prompts: string[] = [];
    page.once('dialog', (dialog) => { prompts.push(dialog.message()); return dialog.dismiss(); });
    let menu = await openMenu(page);
    await menu.getByRole('button', { name: 'Templates' }).click();
    await expect(menu.getByText('Each opens as a new document.')).toBeVisible();
    await menu.getByRole('region', { name: 'System architecture templates' }).getByRole('button', { name: 'Web platform architecture' }).click();
    await expect.poll(() => prompts).toEqual(['Discard unsaved changes before opening the "Web platform architecture" template?']);
    await expect(box).toHaveEditorText('flowchart TD\n    A[Kept] --> B');
    expect(await stored(page)).toMatchObject({ currentFileName: 'research.mmd', currentLocalDiagramId: 'local-123' });

    // Accepting opens a new document: no file name or library identity carries over.
    page.once('dialog', (dialog) => dialog.accept());
    menu = await openMenu(page);
    await menu.getByRole('button', { name: 'Templates' }).click();
    await menu.getByRole('button', { name: 'Web platform architecture' }).click();
    await expect.poll(async () => (await stored(page))?.code).toMatch(/^architecture-beta\n/);
    expect(await stored(page)).toMatchObject({ currentFileName: 'untitled.mmd', currentLocalDiagramId: null, localDiagramRevision: null, isDirty: false });
    await expect(svgButton(page)).toBeEnabled();
    await expect(page.getByTestId('preview-error')).toHaveCount(0);
    // The syntax list follows the new diagram type.
    menu = await openMenu(page);
    await openInsert(menu);
    await expect(menu.getByText('Syntax · System architecture')).toBeVisible();
    await expect(menu.getByRole('region', { name: 'New diagram' })).toHaveCount(0);

    // A blank, clean document opens a template with no prompt, as a new document.
    await page.keyboard.press('Escape');
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
      v: 2, code: '', mermaidConfig: { theme: 'midnight', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true },
      currentFileName: 'linked.mmd', currentLocalDiagramId: 'local-456', localDiagramRevision: 9, lastSavedAt: 9,
      isDirty: false, configDirty: false,
    })), DRAFT);
    await page.reload();
    page.once('dialog', () => { throw new Error('no prompt expected for a clean blank document'); });
    menu = await openMenu(page);
    await menu.getByRole('button', { name: 'Templates' }).click();
    await menu.getByRole('button', { name: 'First-week onboarding' }).click();
    await expect.poll(async () => (await stored(page))?.code).toMatch(/^journey\n/);
    // Render settings stay; the library link does not.
    expect(await stored(page)).toMatchObject({
      currentFileName: 'untitled.mmd', currentLocalDiagramId: null, mermaidConfig: { theme: 'midnight' },
    });
    await expect(box).toBeFocused();
    page.removeAllListeners('dialog');
  });

  test('a manual zoom does not carry over to another document @editor', async ({ page }) => {
    await page.goto('/');
    await fillEditor(editor(page), base);
    await expect(svgButton(page)).toBeEnabled();
    await clickZoomIn(page);
    await expect.poll(async () => typeof (await view(page))?.zoom).toBe('number');
    page.once('dialog', (dialog) => dialog.accept());
    const menu = await openMenu(page);
    await menu.getByRole('button', { name: 'Templates' }).click();
    await menu.getByRole('button', { name: 'Sign-in with OAuth (PKCE)' }).click();
    await expect.poll(async () => (await view(page))?.zoom).toBe('fit');
    await expect(svgButton(page)).toBeEnabled();
    const fitted = await settledScale(page);
    // Fit mode is in effect: a resize fits again.
    await page.setViewportSize({ width: 1100, height: 760 });
    await expect.poll(() => scale(page)).not.toBeCloseTo(fitted, 2);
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

  test('the basic fallback editor takes inserts into the browser undo history @editor', async ({ page }) => {
    await page.route('**/codemirror*', (route) => route.abort());
    await page.goto('/');
    const box = editor(page);
    await expect(box).toHaveJSProperty('tagName', 'TEXTAREA');
    await fillEditor(box, base);
    await box.focus();
    await box.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(node.value.length, node.value.length));
    const menu = await openMenu(page);
    await openInsert(menu);
    await menu.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(box).toHaveEditorText(base + '\n    %% Note');
    await expect.poll(async () => (await stored(page))?.code).toBe(base + '\n    %% Note');
    await box.focus();
    // A native textarea's undo key follows the host OS, not navigator.platform
    // (WebKit on Linux reports a Mac platform but undoes with Ctrl+Z).
    await page.keyboard.press('ControlOrMeta+KeyZ');
    await expect(box).toHaveEditorText(base);
    await expect.poll(async () => (await stored(page))?.code).toBe(base);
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

    // macOS: Option+P types π in the editor; that key is left for typing.
    const optionKey = (selector: string, init: { code: string; key: string }) => page.evaluate(([css, code, key]) => {
      const event = new KeyboardEvent('keydown', { code, key, altKey: true, bubbles: true, cancelable: true });
      document.querySelector(css)!.dispatchEvent(event);
      return event.defaultPrevented;
    }, [selector, init.code, init.key] as const);
    expect(await optionKey('.cm-content', { code: 'KeyP', key: 'π' })).toBe(false);
    expect(await optionKey('.cm-content', { code: 'Equal', key: '≠' })).toBe(false);

    // Other text fields keep every key.
    await page.getByRole('tab', { name: 'Config' }).click();
    const font = page.getByLabel('Font Family');
    await font.focus();
    const before = await settledScale(page);
    await page.keyboard.press('Alt+Equal');
    await page.waitForTimeout(400);
    expect(await scale(page)).toBeCloseTo(before, 3);
    // (Enter commits the field, which may re-render; full screen must not open.)
    await page.keyboard.press('Alt+Enter');
    await page.waitForTimeout(200);
    await expect(page.getByTestId('fullscreen-preview')).toHaveCount(0);

    // An open menu blocks them: Alt+Enter must not act behind it.
    await openMenu(page);
    // Firefox activates a focused button on Alt+Enter, which would close the
    // menu through its own toggle; send the key to the page instead.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('Alt+Enter');
    await page.waitForTimeout(200);
    await expect(page.getByTestId('fullscreen-preview')).toHaveCount(0);
    await expect(page.getByTestId('desktop-menu')).toBeVisible();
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
    // Focus stays on the toggle, not <body>.
    await expect(page.getByRole('button', { name: 'Exit full screen' })).toBeFocused();
    // Where the browser grants real full screen (headless Firefox does), the
    // window grows to the screen, so compare with the window, not the viewport.
    await expect.poll(async () => {
      const rect = (await full.boundingBox())!;
      const size = await page.evaluate(() => [window.innerWidth, window.innerHeight]);
      return [rect.width, rect.height].join('x') === size.join('x');
    }).toBe(true);
    await expect(svgButton(page)).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), svgButton(page).click()]);
    expect(await readFile((await download.path())!, 'utf8')).toContain('<svg');
    expect((await stored(page)).code).toBe(typed);

    await page.keyboard.press('Escape');
    await expect(full).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Full screen preview' })).toBeFocused();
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
