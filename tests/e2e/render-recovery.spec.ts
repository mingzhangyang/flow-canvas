import { test, type Page } from '@playwright/test';
import { expect, editor as codeEditor, fillEditor } from './editor-helpers';

const invalidCode = 'flowchart TD\nA[Unclosed label';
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
  const editor = codeEditor(page);
  const panel = errorPanel(page);
  await fillEditor(editor, 'flowchart TD\nA[Initial] --> B[Valid]');
  await expectValidPreview(page, 'Initial');

  let previous = 'Initial';
  for (let i = 0; i < 20; i += 1) {
    await fillEditor(editor, invalidCode);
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
    await fillEditor(editor, `flowchart TD\nA[${previous}] --> B[Valid]`);
    await expectValidPreview(page, previous);
  }
});

test('saving an unchanged diagram preserves preview zoom, pan and export readiness', { tag: '@download' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const editor = codeEditor(page);
  const source = 'flowchart TD\nA[Save without rerender] --> B[Ready]';
  await fillEditor(editor, source);
  await expectValidPreview(page, 'Save without rerender');

  const image = page.locator(previewSelector);
  const content = image.locator('xpath=../..');
  const svgButton = page.getByRole('button', { name: 'Download as SVG' });
  const pngButton = page.getByRole('button', { name: 'Download as PNG' });
  const transform = () => content.evaluate(node => getComputedStyle(node).transform);
  // Initial auto-fit/resize and zoom animations need to settle before measuring.
  await page.waitForTimeout(600);
  const fitted = await transform();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect.poll(transform).not.toBe(fitted);
  await page.waitForTimeout(400);
  const zoomed = await transform();

  const viewport = await page.getByTestId('preview-viewport').boundingBox();
  expect(viewport).not.toBeNull();
  const x = viewport!.x + viewport!.width / 2;
  const y = viewport!.y + viewport!.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 45, y + 35, { steps: 5 });
  await page.mouse.up();
  await expect.poll(transform).not.toBe(zoomed);
  await page.waitForTimeout(400);
  const before = await transform();
  const url = await image.getAttribute('src');

  // Capture even transient disabled states; a later successful render alone
  // would hide the regression.
  await svgButton.evaluate(svg => {
    const buttons = [svg, document.querySelector('button[aria-label="Download as PNG"]')!];
    const observer = new MutationObserver(records => {
      if (records.some(record => record.oldValue === null || (record.target as HTMLButtonElement).disabled)) {
        document.documentElement.dataset.exportInterrupted = 'true';
      }
    });
    buttons.forEach(button => observer.observe(button, {
      attributes: true, attributeFilter: ['disabled'], attributeOldValue: true,
    }));
  });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.keyboard.press('ControlOrMeta+KeyS'),
  ]);
  expect(download.suggestedFilename()).toBe('untitled.mmd');
  await expect.poll(() => page.evaluate(() => {
    const draft = JSON.parse(localStorage.getItem('flowcanvas.draft.v2') || 'null');
    return draft?.lastSavedAt > 0 && draft?.isDirty === false;
  })).toBe(true);
  // Cover the render debounce and potential auto-fit after a metadata-only save.
  await page.waitForTimeout(700);
  await expect(image).toHaveAttribute('src', url!);
  expect(await transform()).toBe(before);
  await expect(svgButton).toBeEnabled();
  await expect(pngButton).toBeEnabled();
  await expect(page.locator('html')).not.toHaveAttribute('data-export-interrupted', 'true');

  // A real source edit must still invalidate and update the preview.
  await fillEditor(editor, 'flowchart TD\nA[Changed after save] --> B[Ready]');
  await expectValidPreview(page, 'Changed after save');
  await expect(image).not.toHaveAttribute('src', url!);
});

test('rapid edits and clearing the editor do not leave obsolete errors', async ({ page }) => {
  await page.goto('/');
  const editor = codeEditor(page);
  await fillEditor(editor, invalidCode);
  await expect(errorPanel(page)).toBeVisible();
  await fillEditor(editor, 'flowchart TD\nA[Transient] -->');
  await fillEditor(editor, 'flowchart TD\nA[Newest] --> B[Valid]');
  await expectValidPreview(page, 'Newest');

  await fillEditor(editor, invalidCode);
  await expect(errorPanel(page)).toBeVisible();
  await fillEditor(editor, '');
  await expect(errorPanel(page)).toHaveCount(0);
  await expect(page.locator(previewSelector)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
  await expectCleanRender(page);

  await fillEditor(editor, 'flowchart TD\nA[After clearing] --> B[Valid]');
  await expectValidPreview(page, 'After clearing');
});

test('mobile preview retains the last valid diagram through code and preview switches', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const view = page.getByRole('group', { name: 'Mobile view selector' });
  const editor = codeEditor(page);
  await view.getByRole('button', { name: 'Code' }).click();
  await fillEditor(editor, 'flowchart TD\nA[Mobile valid] --> B[Ready]');
  await view.getByRole('button', { name: 'Preview' }).click();
  await expectValidPreview(page, 'Mobile valid');

  await view.getByRole('button', { name: 'Code' }).click();
  await fillEditor(editor, invalidCode);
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
  await fillEditor(editor, 'flowchart TD\nA[Mobile recovered] --> B[Ready]');
  await view.getByRole('button', { name: 'Preview' }).click();
  await expectValidPreview(page, 'Mobile recovered');
  await page.setViewportSize({ width: 1200, height: 800 });
  await expectValidPreview(page, 'Mobile recovered');
  await expect(page.locator(previewSelector)).toHaveCount(1);
});

test('PNG export failure leaves no temporary elements or preview error', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');
  const editor = codeEditor(page);
  await fillEditor(editor, 'flowchart TD\nA[PNG source] --> B[Ready]');
  await expectValidPreview(page, 'PNG source');
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = () => { throw new Error('Forced PNG encoding failure'); };
  });
  await page.getByRole('button', { name: 'Download as PNG' }).click();
  await expect(page.getByText('PNG export failed', { exact: true })).toBeVisible();
  await expectValidPreview(page, 'PNG source');
  await fillEditor(editor, 'flowchart TD\nA[Still rendering] --> B[Ready]');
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
    await holdResult(page, obsolete.code);
    await page.goto('/');
    const editor = codeEditor(page);
    await fillEditor(editor, 'flowchart TD\nA[Before obsolete] --> B[Valid]');
    await expectValidPreview(page, 'Before obsolete');

    await fillEditor(editor, obsolete.code);
    await expect(marker).toHaveAttribute('data-obsolete-render', `held-${obsolete.outcome}`);
    await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
    await expectCleanRender(page);

    await fillEditor(editor, 'flowchart TD\nA[Newest after pending render] --> B[Valid]');
    await expectValidPreview(page, 'Newest after pending render');
    await page.evaluate(() => document.dispatchEvent(new Event('flowcanvas:release-obsolete')));
    await expect(marker).toHaveAttribute('data-obsolete-render', 'released');
    await expectValidPreview(page, 'Newest after pending render');
  });
}

test('mobile Preview opens a file with the keyboard shortcut', async ({ page }) => {
  // Playwright enables chooser interception asynchronously after a listener is
  // added. Subscribe before loading so a fast shortcut cannot outrun it.
  const chooserPromise = page.waitForEvent('filechooser');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const editor = codeEditor(page);
  await expect(page.getByTestId('preview-viewport')).toBeVisible();
  await expect(editor).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(1);

  await page.keyboard.press('ControlOrMeta+o');
  const chooser = await chooserPromise;
  const imported = 'flowchart TD\nA[Imported from Preview] --> B[Valid]';
  await chooser.setFiles({ name: 'mobile.mmd', mimeType: 'text/plain', buffer: Buffer.from(imported) });
  await expect(editor).toBeVisible();
  await expect(editor).toHaveEditorText(imported);
  await expect(page.locator('input[type="file"]')).toHaveCount(1);
  await page.getByRole('group', { name: 'Mobile view selector' }).getByRole('button', { name: 'Preview' }).click();
  await expectValidPreview(page, 'Imported from Preview');
});

async function holdResult(page: Page, code: string) {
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
            if (args[0] !== ${JSON.stringify(code)} || args[2] !== 'svg') {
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
}

for (const action of ['clear', 'new', 'example', 'share']) {
  test('pending private render cannot cross ' + action, async ({ page }) => {
    const pending = 'flowchart TD\nP[Private pending] --> B';
    await holdResult(page, pending);
    page.on('dialog', dialog => dialog.accept());
    await page.goto('/');
    const editor = codeEditor(page);
    await fillEditor(editor, 'flowchart TD\nP[Private last good] --> B');
    await expectValidPreview(page, 'Private last good');
    await fillEditor(editor, pending);
    await expect(page.locator('html')).toHaveAttribute('data-obsolete-render', 'held-success');
    if (action === 'share') {
      const state = Buffer.from(JSON.stringify({ v: 2, code: invalidCode, config: {} })).toString('base64url');
      await page.evaluate(value => {
        history.pushState(null, '', '/?state=' + value);
        dispatchEvent(new PopStateEvent('popstate'));
      }, state);
      await expect(editor).toHaveEditorText(invalidCode);
      await expect(page.getByTestId('preview-error')).toBeVisible();
    } else if (action === 'clear') {
      await fillEditor(editor, '');
    } else {
      await page.getByRole('button', { name: 'Open menu' }).first().click();
      if (action === 'new') await page.getByRole('button', { name: 'New', exact: true }).click();
      else {
        await page.getByRole('button', { name: 'Templates' }).click();
        await page.getByRole('button', { name: 'Sign-in with OAuth (PKCE)' }).click();
        await expectValidPreview(page, 'Authorization server');
      }
    }
    await page.evaluate(() => document.dispatchEvent(new Event('flowcanvas:release-obsolete')));
    await expect(page.locator('html')).toHaveAttribute('data-obsolete-render', 'released');
    if (action === 'example') await expectValidPreview(page, 'Authorization server');
    else {
      await expect(page.locator(previewSelector)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeDisabled();
      if (action !== 'share') await expect(editor).toHaveEditorText('');
    }
    await expectCleanRender(page);
  });
}

test('Save As and local library save preserve the verified image', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');
  await fillEditor(codeEditor(page), 'flowchart TD\nA[Metadata] --> B');
  await expectValidPreview(page, 'Metadata');
  const image = page.locator(previewSelector);
  const url = await image.getAttribute('src');
  const answers = ['renamed', 'Saved diagram', 'description', 'tag'];
  page.on('dialog', dialog => dialog.accept(answers.shift() ?? ''));
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save As...' }).click(),
  ]);
  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Save Local', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Saved diagram', exact: true })).toBeVisible();
  await expectValidPreview(page, 'Metadata');
  await expect(image).toHaveAttribute('src', url!);
});

test('switching documents during PNG encoding prevents a late download', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');
  await expectValidPreview(page, 'Take Umbrella');
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    const click = HTMLAnchorElement.prototype.click;
    HTMLCanvasElement.prototype.toBlob = function (callback, type) {
      encode.call(this, blob => {
        document.addEventListener('release-png', () => {
          callback(blob);
          // resolve() only queues the export continuation. Settle after it, and
          // after a frame, so a late click cannot land behind the assertion.
          requestAnimationFrame(() => requestAnimationFrame(() => {
            document.documentElement.dataset.pngSettled = '1';
          }));
        }, { once: true });
        document.documentElement.dataset.png = 'held';
      }, type);
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.download.endsWith('.png')) document.documentElement.dataset.png = 'downloaded';
      click.call(this);
    };
    document.addEventListener('flowcanvas:restore-export', () => {
      HTMLCanvasElement.prototype.toBlob = encode;
      HTMLAnchorElement.prototype.click = click;
    }, { once: true });
  });
  await page.getByRole('button', { name: 'Download as PNG' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-png', 'held');
  await page.locator('input[type=file]').setInputFiles({
    name: 'other.mmd', mimeType: 'text/plain', buffer: Buffer.from('graph TD\nA[Other document] --> B'),
  });
  await expectValidPreview(page, 'Other document');
  await page.evaluate(() => document.dispatchEvent(new Event('release-png')));
  await expect(page.locator('html')).toHaveAttribute('data-png-settled', '1');
  await expect(page.locator('html')).toHaveAttribute('data-png', 'held');
  await expectValidPreview(page, 'Other document');

  await page.evaluate(() => document.dispatchEvent(new Event('flowcanvas:restore-export')));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download as PNG' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  await expectValidPreview(page, 'Other document');
});
