import { expect, test, type Page } from '@playwright/test';

const invalidCode = 'flowchart TD\nA[Unclosed label';
const editorSelector = 'textarea[aria-label="Mermaid code editor"]';
const previewSelector = '.mermaid-wrapper svg';
const temporarySelector = '[data-flowcanvas-render-host], [id^="dmermaid-svg-"], [id^="imermaid-svg-"], [id^="dmermaid-png-"], [id^="imermaid-png-"]';

function errorPanel(page: Page) {
  return page.getByTestId('preview-error');
}

async function expectCleanRender(page: Page) {
  await expect(page.locator(temporarySelector)).toHaveCount(0);
  // No library-owned error SVG may escape into the document body.
  await expect(page.locator('body > svg[id^="mermaid-"], body > div[id^="dmermaid-"], body > iframe[id^="imermaid-"]')).toHaveCount(0);
}

async function expectValidPreview(page: Page, label: string) {
  await expect(page.locator(previewSelector)).toContainText(label);
  await expect(errorPanel(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeEnabled();
  await expectCleanRender(page);
}

test('recovers repeatedly from syntax errors without leaking Mermaid elements', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  const editor = page.locator(editorSelector);
  const panel = errorPanel(page);
  await editor.fill('flowchart TD\nA[Initial] --> B[Valid]');
  await expectValidPreview(page, 'Initial');

  let previous = 'Initial';
  for (let i = 0; i < 20; i += 1) {
    await editor.fill(invalidCode);
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Showing last valid preview');
    await expect(page.locator(previewSelector)).toContainText(previous);
    await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeDisabled();
    await expectCleanRender(page);

    if (i === 0) {
      await expect(page.getByTestId('preview-viewport').getByTestId('preview-error')).toHaveCount(0);
      await panel.getByText('Details', { exact: true }).click();
      await expect(panel.locator('pre')).toBeVisible();
      const before = await panel.boundingBox();
      await page.getByRole('button', { name: 'Zoom in' }).click();
      await expect.poll(async () => (await panel.boundingBox())?.y).toBe(before?.y);
    }

    previous = `Recovered ${i}`;
    await editor.fill(`flowchart TD\nA[${previous}] --> B[Valid]`);
    await expectValidPreview(page, previous);
  }
});

test('rapid edits and clearing the editor do not leave obsolete errors', async ({ page }) => {
  await page.goto('/');
  const editor = page.locator(editorSelector);
  await editor.fill(invalidCode);
  await expect(errorPanel(page)).toBeVisible();
  await editor.fill('flowchart TD\nA[Transient] -->');
  await editor.fill('flowchart TD\nA[Newest] --> B[Valid]');
  await expectValidPreview(page, 'Newest');

  await editor.fill(invalidCode);
  await expect(errorPanel(page)).toBeVisible();
  await editor.fill('');
  await expect(errorPanel(page)).toHaveCount(0);
  await expect(page.locator(previewSelector)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
  await expectCleanRender(page);

  await editor.fill('flowchart TD\nA[After clearing] --> B[Valid]');
  await expectValidPreview(page, 'After clearing');
});

test('mobile preview retains the last valid diagram through code and preview switches', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const view = page.getByRole('group', { name: 'Mobile view selector' });
  const editor = page.locator(editorSelector);
  await view.getByRole('button', { name: 'Code' }).click();
  await editor.fill('flowchart TD\nA[Mobile valid] --> B[Ready]');
  await view.getByRole('button', { name: 'Preview' }).click();
  await expectValidPreview(page, 'Mobile valid');

  await view.getByRole('button', { name: 'Code' }).click();
  await editor.fill(invalidCode);
  await view.getByRole('button', { name: 'Preview' }).click();
  await expect(errorPanel(page)).toBeVisible();
  await expect(page.locator(previewSelector)).toContainText('Mobile valid');
  const panel = await errorPanel(page).boundingBox();
  const viewport = await page.getByTestId('preview-viewport').boundingBox();
  expect(panel).not.toBeNull();
  expect(viewport).not.toBeNull();
  expect(panel!.x).toBeGreaterThanOrEqual(viewport!.x);
  expect(panel!.y).toBeGreaterThanOrEqual(viewport!.y);
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(viewport!.x + viewport!.width + 1);
  expect(panel!.y + panel!.height).toBeLessThanOrEqual(viewport!.y + viewport!.height + 1);
  await expectCleanRender(page);

  await view.getByRole('button', { name: 'Code' }).click();
  await editor.fill('flowchart TD\nA[Mobile recovered] --> B[Ready]');
  await view.getByRole('button', { name: 'Preview' }).click();
  await expectValidPreview(page, 'Mobile recovered');
  await page.setViewportSize({ width: 1200, height: 800 });
  await expectValidPreview(page, 'Mobile recovered');
  await expect(page.locator(previewSelector)).toHaveCount(1);
});

test('PNG export failure leaves no temporary elements or preview error', async ({ page }) => {
  await page.goto('/');
  const editor = page.locator(editorSelector);
  await editor.fill('flowchart TD\nA[PNG source] --> B[Ready]');
  await expectValidPreview(page, 'PNG source');
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = () => { throw new Error('Forced PNG encoding failure'); };
  });
  await page.getByRole('button', { name: 'Download as PNG' }).click();
  await expect(page.getByText('PNG export failed', { exact: true })).toBeVisible();
  await expectValidPreview(page, 'PNG source');
  await editor.fill('flowchart TD\nA[Still rendering] --> B[Ready]');
  await expectValidPreview(page, 'Still rendering');
});
