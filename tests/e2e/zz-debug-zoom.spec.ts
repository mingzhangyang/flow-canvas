// TEMPORARY (FC3.3 review): find what changes the manual zoom on WebKit. Removed before merge.
import { test } from '@playwright/test';
import { editor, expect, fillEditor } from './editor-helpers';

test('ZOOMDEBUG manual zoom across a render @editor', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    const g = window as typeof window & { __zoomLog: string[] };
    g.__zoomLog = [];
    for (const type of ['keydown', 'click', 'dblclick', 'wheel', 'pointerdown', 'touchstart', 'gesturestart', 'focus']) {
      window.addEventListener(type, (e) => g.__zoomLog.push(`${performance.now().toFixed(0)} EVENT ${type} ${(e as KeyboardEvent).key ?? ''} ${(e.target as Element)?.tagName ?? ''} ${(e.target as Element)?.getAttribute?.('aria-label') ?? ''}`), true);
    }
  });
  const scale = () => page.getByTestId('diagram-image').locator('xpath=../..').evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a);
  const mark = (text: string) => page.evaluate((t) => (window as typeof window & { __zoomLog: string[] }).__zoomLog.push('--- ' + t), text);
  await page.goto('/');
  await fillEditor(editor(page), 'flowchart TD\n    A[Start] --> B[End]');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeEnabled();
  await page.waitForTimeout(1000);
  await mark('zoom clicks, scale ' + await scale());
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(1000);
  await mark('fill, scale ' + await scale());
  await fillEditor(editor(page), 'flowchart TD\n    A[Start] --> B[End]\n    B --> C[Again]');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeEnabled();
  await page.waitForTimeout(1500);
  await mark('fit, scale ' + await scale());
  await page.getByRole('button', { name: 'Fit diagram to view' }).click();
  await page.waitForTimeout(1500);
  await mark('end, scale ' + await scale());
  const log = await page.evaluate(() => (window as typeof window & { __zoomLog?: string[] }).__zoomLog ?? []);
  console.log('ZOOMDEBUG\n' + log.join('\n'));
});

test('ZOOMDEBUG textarea undo paths @editor', async ({ page }) => {
  await page.route('**/codemirror*', (route) => route.abort());
  await page.goto('/');
  const box = editor(page);
  await expect(box).toHaveJSProperty('tagName', 'TEXTAREA');
  const out: string[] = [];
  for (const how of ['Control+KeyZ', 'Meta+KeyZ', 'execCommand']) {
    await box.fill('one');
    await box.focus();
    const inserted = await box.evaluate((node: HTMLTextAreaElement) => {
      node.setSelectionRange(3, 3);
      return document.execCommand('insertText', false, ' two');
    });
    if (how === 'execCommand') await box.evaluate(() => document.execCommand('undo'));
    else await page.keyboard.press(how);
    out.push(`${how}: insertText=${inserted} value=${JSON.stringify(await box.inputValue())}`);
    // Typed text, for comparison.
    await box.fill('one');
    await box.press('End');
    await page.keyboard.type(' typed');
    if (how === 'execCommand') await box.evaluate(() => document.execCommand('undo'));
    else await page.keyboard.press(how);
    out.push(`${how} after typing: value=${JSON.stringify(await box.inputValue())}`);
  }
  console.log('ZOOMDEBUG textarea\n' + out.join('\n'));
});
