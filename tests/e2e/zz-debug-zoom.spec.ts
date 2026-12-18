// TEMPORARY (FC3.3 review): find what changes the manual zoom on WebKit. Removed before merge.
import { test } from '@playwright/test';
import { editor, expect, fillEditor } from './editor-helpers';

test('debug manual zoom across a render @editor', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(() => {
    const g = window as typeof window & { __log: string[] };
    g.__log = [];
    const desc = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, 'transform');
    g.__log.push('descriptor ' + (desc ? Object.keys(desc).join(',') : 'none'));
    if (desc?.set) {
      Object.defineProperty(CSSStyleDeclaration.prototype, 'transform', {
        ...desc,
        set(value: string) {
          if (/scale|matrix/.test(String(value))) {
            g.__log.push(`${performance.now().toFixed(0)} ${value} :: ${(new Error().stack || '').split('\n').slice(1, 9).join(' | ')}`);
          }
          desc.set!.call(this, value);
        },
      });
    }
    for (const type of ['keydown', 'click', 'dblclick', 'wheel', 'pointerdown', 'touchstart']) {
      window.addEventListener(type, (e) => g.__log.push(`${performance.now().toFixed(0)} EVENT ${type} ${(e as KeyboardEvent).key ?? ''} ${(e.target as Element)?.tagName}`), true);
    }
  });
  await page.goto('/');
  await fillEditor(editor(page), 'flowchart TD\n    A[Start] --> B[End]');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeEnabled();
  await page.waitForTimeout(1000);
  await page.evaluate(() => (window as typeof window & { __log: string[] }).__log.push('--- zoom clicks'));
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(1000);
  await page.evaluate(() => (window as typeof window & { __log: string[] }).__log.push('--- fill'));
  await fillEditor(editor(page), 'flowchart TD\n    A[Start] --> B[End]\n    B --> C[Again]');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeEnabled();
  await page.waitForTimeout(1500);
  const log = await page.evaluate(() => (window as typeof window & { __log: string[] }).__log);
  console.log('ZOOMDEBUG\n' + log.join('\n'));
});
