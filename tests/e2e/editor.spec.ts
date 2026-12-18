import { readFile } from 'node:fs/promises';
import { test, type Page } from '@playwright/test';
import { editor, expect, fillEditor, primaryModifier, readEditorText } from './editor-helpers';

// FC3.1: CodeMirror owns the text and syncs it to the document model after a
// pause. These cases check that every read still sees the text on screen, and
// that the editor is accessible, themed and usable on small screens. Tagged
// @editor so Firefox and WebKit run them too.

const KEY = 'flowcanvas.draft.v2';
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), KEY);
const svgButton = (page: Page) => page.getByRole('button', { name: 'Download as SVG' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript((key) => {
    const g = window as typeof window & { __copiedText?: string; __draftWrites?: number };
    g.__copiedText = '';
    g.__draftWrites = 0;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { g.__copiedText = text; } },
      configurable: true,
    });
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name: string, value: string) {
      if (name === key) g.__draftWrites! += 1;
      return setItem.call(this, name, value);
    };
  }, KEY);
});

/** Puts the caret at the end of a synced document on a new line. */
async function startTyping(page: Page, source: string) {
  await page.goto('/');
  await fillEditor(editor(page), source);
  await expect.poll(async () => (await stored(page))?.code).toBe(source);
  await expect(svgButton(page)).toBeEnabled();
  await editor(page).focus();
  const mod = await primaryModifier(page);
  await page.keyboard.press(`${mod}+End`);
  return mod;
}

const writes = (page: Page) => page.evaluate(() => (window as typeof window & { __draftWrites: number }).__draftWrites);
const base = 'flowchart TD\nA --> B';

test('a burst of keystrokes writes the draft once, after the pause @editor', async ({ page }) => {
  await startTyping(page, base);
  await page.evaluate(() => {
    const g = window as typeof window & { __draftWrites: number; __keyTimes: number[] };
    g.__draftWrites = 0;
    g.__keyTimes = [];
    document.addEventListener('keydown', () => g.__keyTimes.push(performance.now()), true);
  });
  const typed = '\nB --> Cx';
  await page.keyboard.type(typed, { delay: 30 });
  await expect.poll(async () => (await stored(page))?.code).toBe(base + typed);
  // Before FC3.1 every key wrote the draft (8 writes for this burst). Now only
  // a pause of EDIT_SYNC_DELAY (120 ms) syncs. Keys are sent 30 ms apart, but a
  // loaded machine can stretch a gap, so allow one write per gap that could
  // have let the timer fire (>= 100 ms), plus the final one.
  const { writes, gaps } = await page.evaluate(() => {
    const g = window as typeof window & { __draftWrites: number; __keyTimes: number[] };
    const times = g.__keyTimes;
    return { writes: g.__draftWrites, gaps: times.slice(1).filter((t, i) => t - times[i] >= 100).length };
  });
  expect(writes).toBeGreaterThanOrEqual(1);
  expect(writes).toBeLessThanOrEqual(1 + gaps);
  expect(writes).toBeLessThan(typed.length);
});

test('while text is unsynced the preview is pending and export is disabled @editor', async ({ page }) => {
  await startTyping(page, base);
  await page.keyboard.type('\nB --> Fresh');
  await expect(svgButton(page)).toBeDisabled();
  await expect(svgButton(page)).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), svgButton(page).click()]);
  expect((await readFile(await download.path())).toString()).toContain('Fresh');
});

test('Save right after typing downloads the last key @editor @download', async ({ page }) => {
  const mod = await startTyping(page, base);
  await page.keyboard.type('\nB --> Z');
  const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press(`${mod}+KeyS`)]);
  expect((await readFile(await download.path())).toString()).toBe(base + '\nB --> Z');
  expect(await stored(page)).toMatchObject({ code: base + '\nB --> Z', isDirty: false });
});

test('a browser reload right after typing keeps the text @editor', async ({ page, browserName }) => {
  // Known issue, Firefox only: Playwright's Firefox reload does not fire
  // beforeunload, and in about 1 of 10 runs it cut the pagehide handler off
  // part-way through synchronous code (traced in FC3.1). The page-initiated
  // reload test below runs on Firefox instead.
  test.skip(browserName === 'firefox', "Playwright's Firefox reload skips beforeunload and can cut pagehide short");
  await startTyping(page, base);
  await page.keyboard.type('\nB --> Kept');
  // Browser-initiated, like F5 or the toolbar button. beforeunload flushes the
  // last burst before unload starts; pagehide is the fallback.
  await page.reload();
  await expect(editor(page)).toHaveEditorText(base + '\nB --> Kept');
});

// location.reload() fires beforeunload in every engine, including Firefox.
test('a reload started by the page right after typing keeps the text @editor', async ({ page }) => {
  await startTyping(page, base);
  await page.keyboard.type('\nB --> Kept');
  await Promise.all([page.waitForEvent('load'), page.evaluate(() => location.reload())]);
  await expect(editor(page)).toHaveEditorText(base + '\nB --> Kept');
});

test('Back right after typing keeps the text in the workspace being left @editor', async ({ page }) => {
  const shared = 'graph LR\nShared --> Copy';
  const state = Buffer.from(JSON.stringify({ v: 2, code: shared, config: {} })).toString('base64url');
  await page.goto('/?state=' + state);
  const mod = await primaryModifier(page);
  await expect(editor(page)).toHaveEditorText(shared);
  // In-app navigation to the local draft, then the browser's Back button.
  await page.getByRole('button', { name: 'Return to local draft' }).click();
  await expect(page).toHaveURL(/\/$/);
  const local = await readEditorText(editor(page));
  await editor(page).focus();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.type('\n%% local note');
  await page.goBack();
  await expect(page).toHaveURL(/\?state=/);
  await expect(editor(page)).toHaveEditorText(shared);
  // The keystrokes went to the local draft, not to the shared copy. (Enter
  // re-indents, so compare the start and the typed line, not a concatenation.)
  const draft = (await stored(page))?.code as string;
  expect(draft.startsWith(local.trimEnd())).toBe(true);
  expect(draft.trimEnd().endsWith('%% local note')).toBe(true);
});

test('undo history survives switching side tabs @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  await page.keyboard.type('\nB --> Undoable');
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(editor(page)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await expect(editor(page)).toHaveEditorText(base + '\nB --> Undoable');
  await editor(page).focus();
  await page.keyboard.press(`${mod}+KeyZ`);
  await expect(editor(page)).toHaveEditorText(base);
  await expect.poll(async () => (await stored(page))?.code).toBe(base);
});

test('undo history survives switching side tabs after a template replaced the document @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Sign-in with OAuth (PKCE)' }).click();
  const example = await readEditorText(editor(page));
  expect(example).toContain('sequenceDiagram');
  await editor(page).focus();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.type('\n%% typed');
  // Enter keeps the line's indentation, so read the result back.
  const typed = await readEditorText(editor(page));
  expect(typed).toMatch(/\n\s*%% typed$/);
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(editor(page)).toHaveCount(0);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await expect(editor(page)).toHaveEditorText(typed);
  await editor(page).focus();
  await page.keyboard.press(`${mod}+KeyZ`);
  await expect(editor(page)).toHaveEditorText(example);
});

test('Mod-/ toggles a %% comment on the current line @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  await page.keyboard.press(`${mod}+Slash`);
  await expect(editor(page)).toHaveEditorText('flowchart TD\n%% A --> B');
  await page.keyboard.press(`${mod}+Slash`);
  await expect(editor(page)).toHaveEditorText(base);
});

test('opening a template replaces the text and its undo history @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  await page.keyboard.type('\nB --> Undoable');
  await page.keyboard.press(`${mod}+KeyZ`);
  await expect(editor(page)).toHaveEditorText(base);
  await page.keyboard.press(mod === 'Meta' ? 'Meta+Shift+KeyZ' : 'Control+KeyY');
  await expect(editor(page)).toHaveEditorText(base + '\nB --> Undoable');
  // Undo and redo are edits: they sync and render like typing.
  await expect.poll(async () => (await stored(page))?.code).toBe(base + '\nB --> Undoable');
  await expect(svgButton(page)).toBeEnabled();

  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Sign-in with OAuth (PKCE)' }).click();
  const example = await readEditorText(editor(page));
  expect(example).toContain('sequenceDiagram');
  await editor(page).focus();
  await page.keyboard.press(`${mod}+KeyZ`);
  await expect(editor(page)).toHaveEditorText(example);
});

test('Copy share link right after typing shares the last key @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  await page.keyboard.type('\nB --> Shared');
  await page.keyboard.press(`${mod}+Shift+KeyC`);
  await expect.poll(() => page.evaluate(() => (window as typeof window & { __copiedText: string }).__copiedText))
    .toContain('?state=');
  const url = new URL(await page.evaluate(() => (window as typeof window & { __copiedText: string }).__copiedText));
  const payload = JSON.parse(Buffer.from(url.searchParams.get('state')!, 'base64url').toString());
  expect(payload.code).toBe(base + '\nB --> Shared');
});

test('the editor is a labelled multi-line textbox that indents with Tab and can be left with Escape, Tab @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  const box = editor(page);
  await expect(box).toHaveAttribute('aria-multiline', 'true');
  await expect(box).toHaveAttribute('contenteditable', 'true');
  const hint = await box.getAttribute('aria-describedby');
  await expect(page.locator(`[id="${hint}"]`)).toContainText('Escape, then Tab');
  await expect(page.locator('.cm-editor.cm-focused')).toHaveCSS('box-shadow', /inset/);

  await page.keyboard.press(`${mod}+Home`);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(box).toHaveEditorText('flowchart TD\n  A --> B');
  await expect(box).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(box).toHaveEditorText(base);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(box).not.toBeFocused();
  await expect(box).toHaveEditorText(base);
});

test('Ctrl+F opens the editor search panel @editor', async ({ page }) => {
  const mod = await startTyping(page, base);
  await page.keyboard.press(`${mod}+KeyF`);
  const panel = page.locator('.cm-search');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('textbox').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

// Resolves any CSS color (including oklch) to sRGB through a canvas pixel.
async function contrast(page: Page, selector: string) {
  return page.evaluate((query) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const rgb = (color: string) => {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = '#000';
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
    };
    const luminance = (channels: number[]) => {
      const [r, g, b] = channels.map((value) => {
        const c = value / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const background = rgb(getComputedStyle(document.documentElement).getPropertyValue('--background'));
    return [...document.querySelectorAll<HTMLElement>(query)].map((node) => {
      const [a, b] = [luminance(rgb(getComputedStyle(node).color)), luminance(background)].sort((x, y) => y - x);
      return { token: node.className, text: node.textContent, ratio: (a + 0.05) / (b + 0.05) };
    });
  }, selector);
}

test('token colors follow the theme without remounting the editor and keep 4.5:1 contrast @editor', async ({ page }) => {
  // FC1.3 rejects %%{init}%% directives, so `meta` is covered by the unit tests.
  const source = 'flowchart LR\n%% note\nA -->|yes| B["label"]\nlinkStyle 0 stroke:red';
  await startTyping(page, source);
  const keyword = page.locator('.cm-content .tok-keyword').first();
  await expect(keyword).toHaveText('flowchart');
  const light = await keyword.evaluate((node) => getComputedStyle(node).color);
  const root = await page.locator('.cm-editor').elementHandle();
  for (const result of await contrast(page, '.cm-content [class*="tok-"]')) {
    expect(result.ratio, `light ${result.token} "${result.text}"`).toBeGreaterThanOrEqual(4.5);
  }

  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'Dark Theme' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect.poll(() => keyword.evaluate((node) => getComputedStyle(node).color)).not.toBe(light);
  expect(await root!.evaluate((node) => node.isConnected)).toBe(true);
  for (const result of await contrast(page, '.cm-content [class*="tok-"]')) {
    expect(result.ratio, `dark ${result.token} "${result.text}"`).toBeGreaterThanOrEqual(4.5);
  }
});

test.describe('small screens', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the editor avoids zoom and autocorrect, and Preview shows what was just typed @editor', async ({ page }) => {
    await page.goto('/');
    const mod = await primaryModifier(page);
    const views = page.getByRole('group', { name: 'Mobile view selector' });
    await views.getByRole('button', { name: 'Code' }).click();
    const box = editor(page);
    await expect(box).toBeVisible();
    await expect(page.locator('.cm-editor')).toHaveCSS('font-size', '16px');
    // Firefox reports CodeMirror's value as "none", the same as "off".
    await expect(box).toHaveAttribute('autocapitalize', /^(off|none)$/);
    await expect(box).toHaveAttribute('autocorrect', 'off');
    await expect(box).toHaveAttribute('spellcheck', 'false');
    await fillEditor(box, base);
    await box.focus();
    await page.keyboard.press(`${mod}+End`);
    await page.keyboard.type('\nB --> Mobile');
    await views.getByRole('button', { name: 'Preview' }).click();
    await expect(box).toHaveCount(0);
    await expect(svgButton(page)).toBeEnabled();
    expect((await stored(page))?.code).toBe(base + '\nB --> Mobile');
    // Coming back restores the same editor state, undo history included.
    await views.getByRole('button', { name: 'Code' }).click();
    await expect(box).toHaveEditorText(base + '\nB --> Mobile');
    await box.focus();
    await page.keyboard.press(`${mod}+KeyZ`);
    await expect(box).toHaveEditorText(base);
  });
});

test.describe('lazy loading', () => {
  const chunk = '**/codemirror*';

  test('the code is shown read-only until the editor arrives @editor', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route(chunk, async (route) => {
      await held;
      await route.continue();
    });
    // Firefox and WebKit hold the load event while the chunk is held.
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const loading = page.locator('[aria-busy="true"]');
    await expect(loading).toContainText('graph TD');
    await expect(page.getByRole('status').filter({ hasText: 'Loading editor' })).toHaveCount(1);
    await expect(editor(page)).toHaveCount(0);
    const shown = await loading.locator('pre').textContent();
    release();
    await expect(editor(page)).toBeVisible();
    await expect(editor(page)).toHaveEditorText(shown!);
  });

  test('if the editor cannot load, a basic editor still edits, saves and previews @editor @download', async ({ page }) => {
    await page.route(chunk, (route) => route.abort());
    await page.goto('/');
    const mod = await primaryModifier(page);
    await expect(page.getByText('The full editor could not be loaded')).toBeVisible();
    const box = editor(page);
    await expect(box).toHaveJSProperty('tagName', 'TEXTAREA');
    await fillEditor(box, 'graph TD\nBasic --> Editor');
    const [download] = await Promise.all([page.waitForEvent('download'), page.keyboard.press(`${mod}+KeyS`)]);
    expect((await readFile(await download.path())).toString()).toBe('graph TD\nBasic --> Editor');
    await expect(svgButton(page)).toBeEnabled();
    await page.reload();
    await expect(box).toHaveEditorText('graph TD\nBasic --> Editor');
  });
});
