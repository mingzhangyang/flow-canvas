import { expect, test, type Page } from '@playwright/test';

const invalidCode = 'flowchart TD\nA[Unclosed label';
const editorSelector = 'textarea[aria-label="Mermaid code editor"]';
const previewSelector = '.mermaid-wrapper img';

async function expectPreviewLabel(page: Page, label: string) {
  const image = page.locator(previewSelector);
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(async (node: HTMLImageElement) => {
    if (!node.complete || !node.naturalWidth) return '';
    try {
      const response = await fetch(node.src);
      const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
      return svg.documentElement.textContent ?? '';
    } catch { return ''; }
  })).toContain(label);
}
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
  await expectPreviewLabel(page, label);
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
    await expectPreviewLabel(page, previous);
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
  await expectPreviewLabel(page, 'Mobile valid');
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

// Intercept only the Vite-served render module in this test. The real renderer
// still runs, but its result (or rejection) is held before the hook can consume
// it. This exercises the post-await cancellation guards, not just the debounce.
for (const obsolete of [
  { code: 'flowchart TD\nA[Obsolete success] --> B[Valid]', outcome: 'success' },
  { code: invalidCode, outcome: 'error' },
]) {
  test(`ignores an obsolete in-flight render ${obsolete.outcome}`, async ({ page }) => {
    const marker = page.locator('html');
    await page.route(
      (url) => url.pathname === '/src/utils/mermaid-render.ts' && !url.searchParams.has('flowcanvas-real-render'),
      async (route) => {
        const realUrl = new URL(route.request().url());
        realUrl.searchParams.set('flowcanvas-real-render', '1');
        await route.fulfill({
          contentType: 'application/javascript',
          body: `
            import { renderMermaid as realRender } from ${JSON.stringify(realUrl.pathname + realUrl.search)};
            export async function renderMermaid(...args) {
              if (args[0] !== ${JSON.stringify(obsolete.code)} || args[2] !== 'svg') {
                return realRender(...args);
              }
              let outcome = 'success';
              try {
                return await realRender(...args);
              } catch (error) {
                outcome = 'error';
                throw error;
              } finally {
                await new Promise(resolve => {
                  document.addEventListener('flowcanvas:release-obsolete', resolve, { once: true });
                  document.documentElement.dataset.obsoleteRender = 'held-' + outcome;
                });
                // Allow the hook's promise continuation and React's commit to run.
                requestAnimationFrame(() => requestAnimationFrame(() => {
                  document.documentElement.dataset.obsoleteRender = 'released';
                }));
              }
            }
          `,
        });
      },
    );
    await page.goto('/');
    const editor = page.locator(editorSelector);
    await editor.fill('flowchart TD\nA[Before obsolete] --> B[Valid]');
    await expectValidPreview(page, 'Before obsolete');

    await editor.fill(obsolete.code);
    await expect(marker).toHaveAttribute('data-obsolete-render', `held-${obsolete.outcome}`);
    await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
    await expectCleanRender(page);

    await editor.fill('flowchart TD\nA[Newest after pending render] --> B[Valid]');
    await expectValidPreview(page, 'Newest after pending render');
    await page.evaluate(() => document.dispatchEvent(new Event('flowcanvas:release-obsolete')));
    await expect(marker).toHaveAttribute('data-obsolete-render', 'released');
    await expectValidPreview(page, 'Newest after pending render');
  });
}

test('mobile Preview opens a file with the keyboard shortcut', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const editor = page.locator(editorSelector);
  await expect(page.getByTestId('preview-viewport')).toBeVisible();
  await expect(editor).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(1);

  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('ControlOrMeta+o'),
  ]);
  const imported = 'flowchart TD\nA[Imported from Preview] --> B[Valid]';
  await chooser.setFiles({ name: 'mobile.mmd', mimeType: 'text/plain', buffer: Buffer.from(imported) });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveValue(imported);
  await expect(page.locator('input[type="file"]')).toHaveCount(1);
  await page.getByRole('group', { name: 'Mobile view selector' }).getByRole('button', { name: 'Preview' }).click();
  await expectValidPreview(page, 'Imported from Preview');
});
