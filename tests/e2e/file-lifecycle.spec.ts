import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as typeof window & { __copiedText?: string };
    g.__copiedText = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          g.__copiedText = text;
        },
      },
      configurable: true,
    });
  });
});

test('supports autosave/new/open/save/share flows', async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('textarea[placeholder="Enter Mermaid syntax here..."]').first();
  await expect(editor).toBeVisible();

  const source = 'graph TD\nA[Start] --> B[Done]';
  await editor.fill(source);
  await expect
    .poll(async () => page.evaluate(() => localStorage.getItem('flowcanvas.code.v1')))
    .toBe(source);

  await page.reload();
  await expect(editor).toHaveValue(source);

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/^flowcanvas-\d+\.mmd$/);

  await page.locator('input[type="file"]').setInputFiles({
    name: 'import.mmd',
    mimeType: 'text/plain',
    buffer: Buffer.from('graph LR\nX --> Y'),
  });
  await expect(editor).toHaveValue('graph LR\nX --> Y');

  await page.getByRole('button', { name: 'Share' }).click();
  await expect(page.getByText('Share link copied').first()).toBeVisible();

  const copied = await page.evaluate(() => {
    const g = window as typeof window & { __copiedText?: string };
    return g.__copiedText || '';
  });
  expect(copied).toContain('?code=');

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'New' }).click();
  await expect(editor).toHaveValue('');
});
