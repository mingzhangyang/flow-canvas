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

test('ZOOMDEBUG app flow fallback undo @editor', async ({ page }) => {
  const base = 'flowchart TD\n    A[Start] --> B[End]';
  const out: string[] = [];
  for (const variant of ['ctrlz-refocus', 'ctrlz-no-refocus', 'exec-undo', 'no-menu-apply']) {
    await page.unrouteAll();
    await page.route('**/codemirror*', (route) => route.abort());
    await page.goto('/');
    const box = editor(page);
    await expect(box).toHaveJSProperty('tagName', 'TEXTAREA');
    await box.fill(base);
    await box.focus();
    await box.evaluate((node: HTMLTextAreaElement) => node.setSelectionRange(node.value.length, node.value.length));
    if (variant === 'no-menu-apply') {
      await box.evaluate((node: HTMLTextAreaElement) => {
        node.setSelectionRange(node.value.length, node.value.length);
        document.execCommand('insertText', false, '\n    %% Note');
        node.setSelectionRange(node.value.length - 4, node.value.length);
      });
      await page.waitForTimeout(500);
    } else {
      await page.getByRole('button', { name: 'Open menu' }).click();
      const menu = page.getByTestId('desktop-menu');
      await menu.getByRole('button', { name: 'Insert' }).click();
      await menu.getByRole('button', { name: 'Comment', exact: true }).click();
      await expect(box).toHaveValue(base + '\n    %% Note');
      await page.waitForTimeout(500);
    }
    const state = await page.evaluate(() => `active=${document.activeElement?.tagName} canUndo=${document.queryCommandEnabled('undo')}`);
    if (variant === 'ctrlz-refocus' || variant === 'no-menu-apply') { await box.focus(); await page.keyboard.press('Control+KeyZ'); }
    if (variant === 'ctrlz-no-refocus') await page.keyboard.press('Control+KeyZ');
    if (variant === 'exec-undo') await box.evaluate(() => document.execCommand('undo'));
    await page.waitForTimeout(300);
    out.push(`${variant}: ${state} -> ${JSON.stringify(await box.inputValue())}`);
  }
  console.log('ZOOMDEBUG appflow platform=' + await page.evaluate(() => navigator.platform) + '\n' + out.join('\n'));
});
