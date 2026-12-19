import { expect as baseExpect, type Locator, type Page } from '@playwright/test';

// FC3.1: the editor is CodeMirror 6, a `contenteditable` with role textbox.
// It has no `value`, so tests read the rendered lines instead.

export const EDITOR_LABEL = 'Mermaid code editor';

export function editor(page: Page) {
  return page.getByRole('textbox', { name: EDITOR_LABEL });
}

/**
 * The shortcut modifier the page itself uses: Meta on a Mac platform, else
 * Control. Playwright's ControlOrMeta follows the host OS instead, but the
 * WebKit project emulates a Mac (navigator.platform "MacIntel"), where
 * CodeMirror keeps Ctrl+N, Ctrl+F, Ctrl+O... as text navigation, like native
 * macOS text fields, and app shortcuts use Cmd.
 */
export async function primaryModifier(page: Page) {
  return page.evaluate(() => (/Mac|iPhone|iPad/.test(navigator.platform) ? 'Meta' : 'Control'));
}

/**
 * Replaces the whole text, as a user selecting all and typing would.
 * Playwright's fill() selects with a DOM range; in Firefox that sometimes
 * races CodeMirror restoring its own selection on focus, and the text is
 * inserted without replacing. Select-all through the editor's own shortcut
 * instead. The basic fallback editor is a textarea and uses fill().
 */
export async function fillEditor(target: Locator, text: string) {
  if (await target.evaluate((element) => element instanceof HTMLTextAreaElement)) {
    await target.fill(text);
    return;
  }
  const page = target.page();
  await target.focus();
  await page.keyboard.press(`${await primaryModifier(page)}+KeyA`);
  if (text) await page.keyboard.insertText(text);
  else await page.keyboard.press('Delete');
  // Long documents and very long lines are only partly rendered; check the rest.
  if (text.split('\n').length <= 30 && text.length <= 5000) await expect(target).toHaveEditorText(text);
}

/**
 * The editor's full text. CodeMirror renders only the lines near the
 * viewport; a `.cm-gap` means some lines are not in the DOM, so fail instead
 * of comparing part of the document. The basic fallback editor is a textarea.
 */
export function readEditorText(target: Locator) {
  return target.evaluate((element) => {
    if (element instanceof HTMLTextAreaElement) return element.value;
    const root = element.closest('.cm-editor');
    if (!root) throw new Error('not a CodeMirror editor');
    if (root.querySelector('.cm-gap')) throw new Error('the editor has unrendered lines; scroll or use a shorter document');
    return [...element.querySelectorAll(':scope > .cm-line')].map((line) => {
      const copy = line.cloneNode(true) as HTMLElement;
      copy.querySelectorAll('.cm-widgetBuffer, [contenteditable="false"]').forEach((node) => node.remove());
      return copy.textContent ?? '';
    }).join('\n');
  });
}

export const expect = baseExpect.extend({
  async toHaveEditorText(target: Locator, expected: string, options?: { timeout?: number }) {
    if (this.isNot) throw new Error('use toHaveEditorText with the expected text instead of .not');
    let actual: string | undefined;
    let pass = true;
    try {
      await baseExpect.poll(async () => (actual = await readEditorText(target)), options).toBe(expected);
    } catch {
      pass = false;
    }
    return {
      name: 'toHaveEditorText',
      pass,
      expected,
      actual,
      message: () => `${this.utils.matcherHint('toHaveEditorText', 'editor', 'text')}\n\n`
        + `Expected: ${this.utils.printExpected(expected)}\nReceived: ${this.utils.printReceived(actual)}`,
    };
  },
});

/**
 * FC3.2: makes Mermaid slow on purpose. Mermaid calls getBBox three times per
 * flowchart node while laying out labels; each call busy-waits `ms`, so a
 * render really blocks the main thread. Change it at any time with
 * setRenderSlowdown. Also counts render starts (the temporary render host
 * Mermaid lays out in) and how long each key waited for the main thread.
 */
export async function slowRendering(page: Page, ms: number) {
  await page.addInitScript((initial) => {
    const g = window as typeof window & FC32Probe;
    g.__bboxDelay = initial;
    g.__renderStarts = [];
    g.__keyDelays = [];
    const getBBox = SVGGraphicsElement.prototype.getBBox;
    SVGGraphicsElement.prototype.getBBox = function (this: SVGGraphicsElement, ...args) {
      const end = performance.now() + g.__bboxDelay;
      while (performance.now() < end) { /* busy */ }
      return getBBox.apply(this, args);
    };
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.hasAttribute('data-flowcanvas-render-host')) {
            const pill = document.querySelector('[data-testid="preview-progress"]');
            g.__renderStarts.push({
              at: performance.now(),
              hint: pill?.textContent ?? '',
              hintOpacity: pill ? getComputedStyle(pill).opacity : '',
              hintSetAt: g.__hintSetAt,
              lastFrameAt: g.__lastFrameAt,
            });
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
    // When the large-render hint text appeared, and when a frame last ran.
    g.__hintSetAt = -1;
    g.__lastFrameAt = 0;
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid="preview-progress"]')?.textContent ?? '';
      if (text.includes('Rendering large diagram') && g.__hintSetAt < 0) g.__hintSetAt = performance.now();
      if (!text.includes('Rendering large diagram')) g.__hintSetAt = -1;
    }).observe(document, { childList: true, subtree: true, characterData: true });
    const frame = () => { g.__lastFrameAt = performance.now(); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    document.addEventListener('keydown', (event) => g.__keyDelays.push(performance.now() - event.timeStamp), true);
  }, ms);
}

export interface FC32Probe {
  __bboxDelay: number;
  __renderStarts: Array<{ at: number; hint: string; hintOpacity: string; hintSetAt: number; lastFrameAt: number }>;
  __keyDelays: number[];
  __hintSetAt: number;
  __lastFrameAt: number;
}

export function setRenderSlowdown(page: Page, ms: number) {
  return page.evaluate((value) => { (window as typeof window & FC32Probe).__bboxDelay = value; }, ms);
}

/** Render starts and key delays recorded since the last call. */
export function takeProbe(page: Page) {
  return page.evaluate(() => {
    const g = window as typeof window & FC32Probe;
    const result = { starts: g.__renderStarts.splice(0), keyDelays: g.__keyDelays.splice(0) };
    return result;
  });
}

/**
 * Waits until the preview can be exported. If live preview is paused for a
 * slow diagram (FC3.2), presses Render now, so a slow CI runner that crosses
 * the threshold changes the path, not the result.
 */
export async function waitForPreview(page: Page, timeout = 60_000) {
  const trigger = exportTrigger(page);
  const renderNow = page.getByRole('button', { name: 'Render now' });
  await baseExpect.poll(async () => {
    if (await renderNow.count() && await renderNow.isEnabled()) await renderNow.click().catch(() => {});
    return trigger.getAttribute('data-can-export');
  }, { timeout }).toBe('true');
}

// FC4.3: SVG, PNG, the transparent-background preference and Copy link are
// in the viewer's Export menu.

export type ExportItem = 'Download SVG' | 'Download PNG' | 'Share image…' | 'Share…' | 'Copy link';

export function exportTrigger(page: Page) {
  return page.getByRole('button', { name: 'Export', exact: true });
}

export function exportMenu(page: Page) {
  return page.getByRole('menu', { name: 'Export' });
}

export function exportItem(page: Page, name: ExportItem) {
  return exportMenu(page).getByRole('menuitem', { name, exact: true });
}

export function transparentSwitch(page: Page) {
  return exportMenu(page).getByRole('menuitemcheckbox', { name: 'Transparent background' });
}

/** Opens the Export menu, unless it is open already. */
export async function openExportMenu(page: Page) {
  if (!(await exportMenu(page).isVisible())) await exportTrigger(page).click();
  await baseExpect(exportMenu(page)).toBeVisible();
  return exportMenu(page);
}

/** Opens the Export menu and chooses an item, as a user would. */
export async function chooseExport(page: Page, name: ExportItem) {
  await openExportMenu(page);
  await exportItem(page, name).click();
}

/**
 * Waits for the downloads to be offered (or withheld) without opening the
 * menu, so focus stays where the test put it: the trigger mirrors the items'
 * state in data-can-export. expectDownloads checks the items themselves.
 */
export async function expectExportReady(page: Page, ready = true, options?: { timeout?: number }) {
  await baseExpect(exportTrigger(page)).toHaveAttribute('data-can-export', String(ready), options);
}

/** Opens the menu, checks both downloads, and closes it again with Escape. */
export async function expectDownloads(page: Page, enabled: boolean) {
  await openExportMenu(page);
  for (const name of ['Download SVG', 'Download PNG'] as const) {
    if (enabled) await baseExpect(exportItem(page, name)).toBeEnabled();
    else await baseExpect(exportItem(page, name)).toBeDisabled();
  }
  await page.keyboard.press('Escape');
  await baseExpect(exportMenu(page)).toHaveCount(0);
}
