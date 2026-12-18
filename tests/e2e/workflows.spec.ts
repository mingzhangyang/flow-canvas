import { readFile } from 'node:fs/promises';
import { test, type Page } from '@playwright/test';
import { expect, fillEditor } from './editor-helpers';

// FC2.5: one continuous session crosses every FC2 boundary (document model,
// controllers, render scheduling and export) instead of testing each alone.
const KEY = 'flowcanvas.draft.v2';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as typeof window & { __copiedText?: string; __liveBlobUrls?: Set<string> };
    g.__copiedText = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { g.__copiedText = text; } },
      configurable: true,
    });
    // Account for every object URL the page creates and releases.
    const live = new Set<string>();
    g.__liveBlobUrls = live;
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); live.add(url); return url; };
    URL.revokeObjectURL = (url) => { live.delete(url); revoke(url); };
  });
});

const editor = (page: Page) => page.getByRole('textbox', { name: 'Mermaid code editor' });
const svgButton = (page: Page) => page.getByRole('button', { name: 'Download as SVG' });
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), KEY);
const flow = (label: string) => `flowchart TD\n${label}Start[${label} start] --> ${label}End[${label} end]`;

async function downloadText(page: Page, trigger: () => Promise<unknown>) {
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()]);
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) };
}

// Exactly the preview image may hold an object URL once work settles.
async function expectNoLeaks(page: Page) {
  await expect(page.locator('body > a[download], [data-flowcanvas-render-host]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() =>
    (window as typeof window & { __liveBlobUrls: Set<string> }).__liveBlobUrls.size)).toBeLessThanOrEqual(1);
}

test('one session crosses edit, recovery, save, share, library and export without crosstalk', { tag: '@download' }, async ({ page }) => {
  test.setTimeout(120_000);
  const answers: string[] = [];
  page.on('dialog', (dialog) => dialog.accept(answers.shift() ?? ''));

  await page.goto('/');
  await fillEditor(editor(page), flow('Alpha'));
  await expect(svgButton(page)).toBeEnabled();

  // Save downloads the bytes it marks as saved.
  const saved = await downloadText(page, () => page.keyboard.press('ControlOrMeta+KeyS'));
  expect(saved.name).toBe('untitled.mmd');
  expect(saved.bytes.toString()).toBe(flow('Alpha'));
  await expect.poll(async () => (await stored(page))?.isDirty).toBe(false);

  // A syntax error keeps the same-lineage image but cannot be exported.
  await fillEditor(editor(page), 'flowchart TD\nBroken[');
  await expect(page.getByTestId('preview-error')).toBeVisible();
  await expect(page.getByText('Showing last valid preview')).toBeVisible();
  await expect(svgButton(page)).toBeDisabled();
  await expect.poll(async () => (await stored(page))?.isDirty).toBe(true);

  await fillEditor(editor(page), flow('Beta'));
  await expect(page.getByTestId('preview-error')).toHaveCount(0);
  await expect(svgButton(page)).toBeEnabled();
  const svg = await downloadText(page, () => svgButton(page).click());
  expect(svg.bytes.toString()).toContain('Beta start');
  expect(svg.bytes.toString()).not.toContain('Alpha');

  // A share link opens a separate copy; editing it never touches the local draft.
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const shareUrl = await page.evaluate(() => (window as typeof window & { __copiedText: string }).__copiedText);
  expect(shareUrl).toContain('?state=');
  const localBefore = await page.evaluate((key) => localStorage.getItem(key), KEY);
  await page.goto(shareUrl);
  await expect(editor(page)).toHaveEditorText(flow('Beta'));
  await fillEditor(editor(page), flow('Gamma'));
  await expect(svgButton(page)).toBeEnabled();
  const shared = await downloadText(page, () => svgButton(page).click());
  expect(shared.bytes.toString()).toContain('Gamma start');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBe(localBefore);
  await page.getByRole('button', { name: 'Return to local draft' }).click();
  await expect(editor(page)).toHaveEditorText(flow('Beta'));
  await expect(svgButton(page)).toBeEnabled();

  // A library round trip restores the saved source and a fresh verified preview.
  answers.push('Journey', '', '');
  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Save Local' }).click();
  await expect(page.getByText('Journey').first()).toBeVisible();
  await page.getByRole('tab', { name: 'Editor' }).click();
  await fillEditor(editor(page), flow('Delta'));
  await expect(svgButton(page)).toBeEnabled();
  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('tab', { name: 'Editor' }).click();
  await expect(editor(page)).toHaveEditorText(flow('Beta'));
  await expect.poll(async () => (await stored(page))?.isDirty).toBe(false);

  // PNG uses a fresh strict render of the loaded document.
  await expect(svgButton(page)).toBeEnabled();
  const png = await downloadText(page, () => page.getByRole('button', { name: 'Download as PNG' }).click());
  expect(png.bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const after = await downloadText(page, () => svgButton(page).click());
  expect(after.bytes.toString()).toContain('Beta start');
  expect(after.bytes.toString()).not.toContain('Delta');

  await expectNoLeaks(page);
});

test('long mixed editing keeps one image URL and no temporary DOM', { tag: '@download' }, async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  for (let i = 0; i < 12; i++) {
    await fillEditor(editor(page), i % 3 === 2 ? `flowchart TD\nBad${i}[` : flow('Step' + i));
    if (i % 4 === 0) await expect(page.getByTestId('preview-error').or(svgButton(page))).toBeVisible();
  }
  await fillEditor(editor(page), flow('Final'));
  await expect(svgButton(page)).toBeEnabled();
  await expect(page.getByTestId('preview-error')).toHaveCount(0);
  const svg = await downloadText(page, () => svgButton(page).click());
  expect(svg.bytes.toString()).toContain('Final start');
  await expectNoLeaks(page);
});
