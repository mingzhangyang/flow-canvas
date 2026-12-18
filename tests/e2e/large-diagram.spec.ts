import { readFile } from 'node:fs/promises';
import { test, type Page } from '@playwright/test';
import {
  editor, expect, fillEditor, primaryModifier, readEditorText, setRenderSlowdown, slowRendering, takeProbe, waitForPreview,
} from './editor-helpers';

// FC3.2: Mermaid renders in one main-thread task. These cases make it slow on
// purpose (slowRendering busy-waits in getBBox, 3 calls per node) and check
// that typing is not interrupted, that very slow diagrams pause live preview,
// and that cheap diagrams behave as before. Tagged @editor: all three engines.

const svgButton = (page: Page) => page.getByRole('button', { name: 'Download as SVG' });
const renderNow = (page: Page) => page.getByRole('button', { name: 'Render now' });
const paused = (page: Page) => page.getByTestId('preview-paused');
const flow = (n: number) => 'flowchart TD\n' + Array.from({ length: n - 1 }, (_, i) => `N${i}[Node ${i}] --> N${i + 1}[Node ${i + 1}]`).join('\n');
// 10 nodes call getBBox 30 times.
const doc = flow(10);
// About 600 ms of Mermaid execution: live, with a longer pause before rendering.
const SLOW = 20;
// About 2.4 s: live preview pauses.
const VERY_SLOW = 80;

async function open(page: Page, delay: number, source = doc) {
  await slowRendering(page, delay);
  await page.goto('/');
  await expect(svgButton(page)).toBeEnabled();
  await fillEditor(editor(page), source);
  await waitForPreview(page);
  await editor(page).focus();
  const mod = await primaryModifier(page);
  await page.keyboard.press(`${mod}+End`);
  await takeProbe(page);
  return mod;
}

/** Three keys 60 ms apart, then a 250 ms pause: shorter than a slow render, longer than 150 ms. */
async function typeWithPauses(page: Page, groups: number) {
  for (let group = 0; group < groups; group++) {
    for (const key of ['%', 'x', 'y']) {
      await page.keyboard.type(key);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(250);
  }
}

test('typing with short pauses on a slow diagram starts no render until typing stops @editor', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, SLOW);
  await page.keyboard.press('Enter');
  await takeProbe(page);
  await typeWithPauses(page, 4);
  const during = await takeProbe(page);
  // Before FC3.2 each pause started a render (4 here) and keys typed during it
  // waited for the whole render.
  expect(during.starts).toHaveLength(0);
  expect(during.keyDelays).toHaveLength(12);
  expect(during.keyDelays.filter((ms) => ms > 300)).toEqual([]);
  expect(during.keyDelays.filter((ms) => ms > 100).length).toBeLessThanOrEqual(1);
  await expect(svgButton(page)).toBeEnabled();
  const after = await takeProbe(page);
  expect(after.starts).toHaveLength(1);
  // The hint was on screen, and a frame had painted it, before Mermaid blocked.
  const [start] = after.starts;
  expect(start.hint).toBe('Rendering large diagram…');
  expect(start.hintOpacity).toBe('1');
  expect(start.hintSetAt).toBeGreaterThan(0);
  expect(start.lastFrameAt).toBeGreaterThan(start.hintSetAt);
});

test('a render due while the user types is skipped and runs once typing stops, even for unchanged text @editor', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, SLOW);
  // Changed text: pause long enough to sync, then type through the moment the render is due.
  await page.keyboard.type('\nN9 --> Kept');
  await page.waitForTimeout(170);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.type(i % 2 ? 'b' : 'a');
    await page.waitForTimeout(60);
  }
  expect((await takeProbe(page)).starts).toHaveLength(0);
  await expect(svgButton(page)).toBeEnabled();
  expect((await takeProbe(page)).starts).toHaveLength(1);

  // Unchanged text: sync, then keep typing and deleting past the due time, and
  // end with the synced text. Nothing new is submitted; the skipped render must
  // still run instead of leaving the preview pending.
  await page.keyboard.type('Z');
  await page.waitForTimeout(170);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.type('q');
    await page.waitForTimeout(50);
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(50);
  }
  await expect(svgButton(page)).toBeEnabled();
  const [download] = await Promise.all([page.waitForEvent('download'), svgButton(page).click()]);
  expect((await readFile(await download.path())).toString()).toContain('Kept' + 'ab'.repeat(6) + 'Z');
  expect(await readEditorText(editor(page))).toMatch(/Kept(ab){6}Z$/);
});

test('a very slow diagram pauses live preview; Render now renders the text on screen @editor @download', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, VERY_SLOW);
  await page.keyboard.type('\nN9 --> Fresh');
  await expect(paused(page)).toBeVisible();
  await expect(paused(page)).toContainText(/takes about \d+\.\d s to render/);
  await expect(svgButton(page)).toBeDisabled();
  await page.waitForTimeout(1500);
  expect((await takeProbe(page)).starts).toHaveLength(0);
  await expect(page.getByTestId('preview-progress')).toHaveCSS('opacity', '0');
  // Typed 20 ms before pressing Render now: it is included.
  await page.keyboard.type('Last');
  await page.waitForTimeout(20);
  await renderNow(page).click();
  await expect(svgButton(page)).toBeEnabled({ timeout: 30_000 });
  await expect(paused(page)).toHaveCount(0);
  const { starts } = await takeProbe(page);
  expect(starts).toHaveLength(1);
  // The hint was hidden while paused. Render now shows it, and Mermaid starts
  // only after a frame has painted it.
  expect(starts[0].hint).toBe('Rendering large diagram…');
  expect(starts[0].hintOpacity).toBe('1');
  expect(starts[0].lastFrameAt).toBeGreaterThan(starts[0].hintSetAt);
  const [download] = await Promise.all([page.waitForEvent('download'), svgButton(page).click()]);
  expect((await readFile(await download.path())).toString()).toContain('FreshLast');
});

test('Mod-Enter renders now in both modes and Enter still inserts a line @editor', async ({ page }) => {
  test.setTimeout(120_000);
  const mod = await open(page, VERY_SLOW);
  await page.keyboard.type('\nN9 --> Keyed');
  await expect(paused(page)).toBeVisible();
  await page.keyboard.press(`${mod}+Enter`);
  await expect(svgButton(page)).toBeEnabled({ timeout: 30_000 });
  expect(await readEditorText(editor(page))).toBe(doc + '\nN9 --> Keyed');

  // A fast render resumes live preview; there, Mod-Enter renders at once
  // instead of 150 ms after the last key.
  await setRenderSlowdown(page, 0);
  await page.keyboard.type('X');
  await expect(paused(page)).toBeVisible();
  await page.keyboard.press(`${mod}+Enter`);
  await expect(svgButton(page)).toBeEnabled({ timeout: 30_000 });
  await expect(paused(page)).toHaveCount(0);
  await takeProbe(page);
  await page.evaluate(() => document.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') (window as typeof window & { __enterAt: number }).__enterAt = performance.now();
  }, true));
  await page.keyboard.type('Y');
  await page.keyboard.press(`${mod}+Enter`);
  await expect(svgButton(page)).toBeEnabled();
  const { starts } = await takeProbe(page);
  const enterAt = await page.evaluate(() => (window as typeof window & { __enterAt: number }).__enterAt);
  expect(starts).toHaveLength(1);
  expect(starts[0].at - enterAt).toBeLessThan(120);
  expect(await readEditorText(editor(page))).toBe(doc + '\nN9 --> KeyedXY');
  await page.keyboard.press('Enter');
  await expect(editor(page)).toHaveEditorText(doc + '\nN9 --> KeyedXY\n');
});

test('a fast render resumes live preview and a new document starts live @editor', async ({ page }) => {
  test.setTimeout(120_000);
  const mod = await open(page, VERY_SLOW);
  await page.keyboard.type('\nN9 --> Paused');
  await expect(paused(page)).toBeVisible();
  await setRenderSlowdown(page, 0);
  await renderNow(page).click();
  await expect(svgButton(page)).toBeEnabled();
  // Live again: the next edit renders without a click.
  await editor(page).focus();
  await page.keyboard.type('Live');
  await expect(svgButton(page)).toBeDisabled();
  await expect(svgButton(page)).toBeEnabled();
  await expect(paused(page)).toHaveCount(0);

  // Pause again, then load an example: it renders at once.
  await setRenderSlowdown(page, VERY_SLOW);
  await page.keyboard.type('Slow');
  await page.keyboard.press(`${mod}+Enter`);
  await expect(svgButton(page)).toBeEnabled({ timeout: 30_000 });
  await page.keyboard.type('Again');
  await expect(paused(page)).toBeVisible();
  await setRenderSlowdown(page, 0);
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'Templates' }).click();
  await page.getByRole('button', { name: 'Sign-in with OAuth (PKCE)' }).click();
  await expect(svgButton(page)).toBeEnabled();
  await expect(paused(page)).toHaveCount(0);
});

test('a cheap diagram still renders 150 ms after the last key, with no new UI @editor', async ({ page }) => {
  await open(page, 0, 'flowchart TD\nA --> B');
  await page.evaluate(() => {
    const g = window as typeof window & { __lastKey: number; __sawLarge: boolean };
    document.addEventListener('keydown', () => { g.__lastKey = performance.now(); }, true);
    g.__sawLarge = false;
    new MutationObserver(() => {
      if (document.body.textContent?.includes('Rendering large diagram')
        || document.querySelector('[data-testid="preview-paused"]')) g.__sawLarge = true;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await page.keyboard.type('\nB --> C');
  await expect(svgButton(page)).toBeEnabled();
  const { starts } = await takeProbe(page);
  expect(starts).toHaveLength(1);
  const { lastKey, sawLarge } = await page.evaluate(() => {
    const g = window as typeof window & { __lastKey: number; __sawLarge: boolean };
    return { lastKey: g.__lastKey, sawLarge: g.__sawLarge };
  });
  const wait = starts[0].at - lastKey;
  // 120 ms sync + 30 ms render delay; timers can only run late.
  expect(wait).toBeGreaterThanOrEqual(145);
  expect(wait).toBeLessThan(450);
  expect(sawLarge).toBe(false);
});

test.describe('small screens', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the paused bar and Render now work in the Preview tab @editor', async ({ page }) => {
    test.setTimeout(120_000);
    await slowRendering(page, VERY_SLOW);
    await page.goto('/');
    const views = page.getByRole('group', { name: 'Mobile view selector' });
    await views.getByRole('button', { name: 'Code' }).click();
    await fillEditor(editor(page), doc);
    await views.getByRole('button', { name: 'Preview' }).click();
    await waitForPreview(page);
    await views.getByRole('button', { name: 'Code' }).click();
    await editor(page).focus();
    await page.keyboard.press(`${await primaryModifier(page)}+End`);
    await page.keyboard.type('\nN9 --> Mobile');
    await views.getByRole('button', { name: 'Preview' }).click();
    await expect(paused(page)).toBeVisible();
    await renderNow(page).tap();
    await expect(svgButton(page)).toBeEnabled({ timeout: 30_000 });
    await expect(paused(page)).toHaveCount(0);
  });
});
