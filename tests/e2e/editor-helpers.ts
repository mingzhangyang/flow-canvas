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
