import { expect, test } from '@playwright/test';
import { chooseExport, exportItem, exportTrigger, fillEditor, openExportMenu } from './editor-helpers';

for (const failure of ['decode', 'encode', 'click']) {
  test('PNG releases resources and retries after ' + failure + ' failure', { tag: '@download' }, async ({ page }) => {
    await page.goto('/');
    const image = page.getByTestId('diagram-image');
    await expect(image).toBeVisible();
    const preview = await image.getAttribute('src');
    await page.evaluate(stage => {
      const active = new Set<string>();
      const create = URL.createObjectURL;
      const revoke = URL.revokeObjectURL;
      URL.createObjectURL = blob => {
        const url = create(blob);
        active.add(url);
        document.documentElement.dataset.urls = String(active.size);
        return url;
      };
      URL.revokeObjectURL = url => {
        active.delete(url);
        document.documentElement.dataset.urls = String(active.size);
        revoke(url);
      };
      if (stage === 'decode') {
        const original = HTMLImageElement.prototype.decode;
        HTMLImageElement.prototype.decode = async () => {
          HTMLImageElement.prototype.decode = original;
          throw new Error('decode failed');
        };
      } else if (stage === 'encode') {
        const original = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = callback => {
          HTMLCanvasElement.prototype.toBlob = original;
          callback(null);
        };
      } else {
        const original = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = () => {
          HTMLAnchorElement.prototype.click = original;
          throw new Error('click failed');
        };
      }
    }, failure);
    const png = exportItem(page, 'Download PNG');
    await chooseExport(page, 'Download PNG');
    await expect(page.getByText('PNG export failed', { exact: true })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-urls', '0');
    await expect(page.locator('body > a[download], [data-flowcanvas-render-host]')).toHaveCount(0);
    await openExportMenu(page);
    await expect(png).toBeEnabled();
    const [download] = await Promise.all([page.waitForEvent('download'), png.click()]);
    expect(await download.failure()).toBeNull();
    await expect(page.locator('html')).toHaveAttribute('data-urls', '0');
    await expect(image).toHaveAttribute('src', preview!);
  });
}

test('an edit aborts pending decode and cannot download the previous version', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  const downloads: string[] = [];
  page.on('download', download => downloads.push(download.suggestedFilename()));
  await page.evaluate(() => {
    HTMLImageElement.prototype.decode = function () {
      document.documentElement.dataset.decode = 'waiting';
      return new Promise(resolve => {
        const observer = new MutationObserver(() => {
          if (this.hasAttribute('src')) return;
          observer.disconnect();
          document.documentElement.dataset.decode = 'cancelled';
          resolve();
        });
        observer.observe(this, { attributes: true, attributeFilter: ['src'] });
      });
    };
  });
  const png = exportItem(page, 'Download PNG');
  await chooseExport(page, 'Download PNG');
  await expect(page.locator('html')).toHaveAttribute('data-decode', 'waiting');
  // FC4.3: the closed menu's button shows the export in progress.
  await expect(exportTrigger(page)).toHaveAttribute('aria-busy', 'true');
  await openExportMenu(page);
  await expect(png).toBeDisabled();
  // A screen reader hears why it's disabled; the name stays the same.
  await expect(png).toHaveAccessibleDescription('Exporting…');
  await fillEditor(page.getByRole('textbox', { name: 'Mermaid code editor' }), 'graph TD\nEdited --> B');
  await expect(page.locator('html')).toHaveAttribute('data-decode', 'cancelled');
  await expect(exportTrigger(page)).not.toHaveAttribute('aria-busy');
  await openExportMenu(page);
  await expect(png).toBeEnabled();
  await expect(png).not.toHaveAttribute('aria-describedby');
  expect(downloads).toEqual([]);
  await expect(page.getByText('PNG export failed')).toHaveCount(0);
});

test('saving metadata during PNG encoding preserves the download and releases the bitmap', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type) {
      encode.call(this, blob => {
        document.addEventListener('finish-encode', () => callback(blob), { once: true });
        document.documentElement.dataset.bitmap = String(this.width * this.height);
      }, type);
    };
  });
  const png = exportItem(page, 'Download PNG');
  await chooseExport(page, 'Download PNG');
  await expect(page.locator('html')).toHaveAttribute('data-bitmap', '0');
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
  expect(file.suggestedFilename()).toMatch(/\.mmd$/);
  await openExportMenu(page);
  await expect(png).toBeDisabled();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.evaluate(() => document.dispatchEvent(new Event('finish-encode'))),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  await expect(png).toBeEnabled();
});
