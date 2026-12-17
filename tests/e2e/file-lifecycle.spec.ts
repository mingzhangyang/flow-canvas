import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

function toBase64Url(value: string) {
  return Buffer.from(value, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

async function openActionsMenu(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).first().click();
}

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

test('supports autosave/new/open/save/share flows', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('textarea[aria-label="Mermaid code editor"]').first();
  await expect(editor).toBeVisible();

  const source = 'graph TD\nA[Start] --> B[Done]';
  await editor.fill(source);
  await expect
    .poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem('flowcanvas.draft.v2') || 'null')?.code))
    .toBe(source);

  await page.reload();
  await expect(editor).toHaveValue(source);

  await openActionsMenu(page);
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('untitled.mmd');

  await page.locator('input[type="file"]').setInputFiles({
    name: 'import.mmd',
    mimeType: 'text/plain',
    buffer: Buffer.from('graph LR\nX --> Y'),
  });
  await expect(editor).toHaveValue('graph LR\nX --> Y');

  await openActionsMenu(page);
  const saveOpenedFilePromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const openedFileDownload = await saveOpenedFilePromise;
  expect(openedFileDownload.suggestedFilename()).toBe('import.mmd');

  page.once('dialog', (dialog) => dialog.accept('custom-diagram'));
  await openActionsMenu(page);
  const saveAsDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save As...' }).click();
  const saveAsDownload = await saveAsDownloadPromise;
  expect(saveAsDownload.suggestedFilename()).toBe('custom-diagram.mmd');

  await page.getByRole('button', { name: 'Copy share link' }).click();
  await expect(page.getByText('Share link copied').first()).toBeVisible();

  const copied = await page.evaluate(() => {
    const g = window as typeof window & { __copiedText?: string };
    return g.__copiedText || '';
  });
  expect(copied).toContain('?state=');

  await editor.fill('graph LR\nX --> Z');
  page.once('dialog', (dialog) => dialog.accept());
  await openActionsMenu(page);
  await page.getByRole('button', { name: 'New' }).click();
  await expect(editor).toHaveValue('');
});

test('does not overwrite autosaved draft when opening shared link', async ({ page }) => {
  const localDraft = 'graph TD\nL --> R';
  const sharedDraft = 'graph TD\nS --> T';
  const stateParam = toBase64Url(JSON.stringify({
    v: 2,
    code: sharedDraft,
    config: {
      theme: 'dark',
      securityLevel: 'strict',
      fontFamily: 'inherit',
      htmlLabels: true,
    },
  }));

  await page.goto('/');
  await page.locator('textarea[aria-label="Mermaid code editor"]').fill(localDraft);
  const before = await page.evaluate(() => localStorage.getItem('flowcanvas.draft.v2'));

  await page.goto(`/?state=${stateParam}`);

  const editor = page.locator('textarea[aria-label="Mermaid code editor"]').first();
  await expect(editor).toHaveValue(sharedDraft);
  await expect
    .poll(async () => page.evaluate(() => localStorage.getItem('flowcanvas.draft.v2')))
    .toBe(before);
});

test('supports keyboard shortcuts for save, save as, share, and new', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('textarea[aria-label="Mermaid code editor"]').first();
  await editor.fill('graph TD\nA --> B');

  const saveDownloadPromise = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+KeyS');
  const saveDownload = await saveDownloadPromise;
  expect(saveDownload.suggestedFilename()).toBe('untitled.mmd');

  page.once('dialog', (dialog) => dialog.accept('shortcut-saveas'));
  const saveAsDownloadPromise = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+Shift+KeyS');
  const saveAsDownload = await saveAsDownloadPromise;
  expect(saveAsDownload.suggestedFilename()).toBe('shortcut-saveas.mmd');

  await page.keyboard.press('ControlOrMeta+Shift+KeyC');
  await expect(page.getByText('Share link copied').first()).toBeVisible();

  const copied = await page.evaluate(() => {
    const g = window as typeof window & { __copiedText?: string };
    return g.__copiedText || '';
  });
  expect(copied).toContain('?state=');

  await editor.fill('graph TD\nA --> C');
  page.once('dialog', (dialog) => dialog.accept());
  await page.keyboard.press('ControlOrMeta+KeyN');
  await expect(editor).toHaveValue('');
});

test('exports SVG and PNG from preview controls', { tag: '@download' }, async ({ page }) => {
  await page.goto('/');

  const editor = page.locator('textarea[aria-label="Mermaid code editor"]').first();
  await editor.fill('graph TD\nA --> B\nB --> C');
  await expect(page.locator('.mermaid-wrapper img').first()).toBeVisible();

  const svgDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download as SVG' }).click();
  const svgDownload = await svgDownloadPromise;
  expect(svgDownload.suggestedFilename()).toMatch(/^flowchart-\d+\.svg$/);

  const pngDownloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download as PNG' }).click();
  await expect(page.getByText('PNG export started', { exact: true })).toBeVisible();
  const png = await pngDownloadPromise;
  expect(png.suggestedFilename()).toMatch(/^flowchart-\d+\.png$/);
  const bytes = await readFile(await png.path());
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(bytes.readUInt32BE(16)).toBeGreaterThan(0);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(0);
  const visible = await page.evaluate(async data => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    image.close();
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v > 0);
  }, bytes.toString('base64'));
  expect(visible).toBe(true);
});

test('supports mobile editor and menu interactions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const mobileViewSelector = page.getByRole('group', { name: 'Mobile view selector' });
  await mobileViewSelector.getByRole('button', { name: 'Code' }).click();
  const editor = page.locator('textarea[aria-label="Mermaid code editor"]:visible').first();
  await expect(editor).toBeVisible();
  await editor.fill('graph TD\nMobile --> Preview');

  await openActionsMenu(page);
  const mobileDialog = page.getByRole('dialog', { name: 'Editor actions' });
  await expect(mobileDialog).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(mobileDialog).toHaveClass(/translate-y-full/);
  await expect(mobileDialog).toHaveClass(/pointer-events-none/);

  await mobileViewSelector.getByRole('button', { name: 'Preview' }).click();
  await expect(page.locator('textarea[aria-label="Mermaid code editor"]:visible')).toHaveCount(0);

  await mobileViewSelector.getByRole('button', { name: 'Code' }).click();
  await expect(page.locator('textarea[aria-label="Mermaid code editor"]:visible').first()).toHaveValue('graph TD\nMobile --> Preview');
});

test('supports local IndexedDB library save, load, and delete', async ({ page }) => {
  const dialogAnswers = ['Local Diagram', 'Private browser copy', 'local,test'];
  page.on('dialog', async (dialog) => {
    await dialog.accept(dialogAnswers.shift() ?? '');
  });

  await page.goto('/');

  const editor = page.locator('textarea[aria-label="Mermaid code editor"]').first();
  const original = 'graph TD\nLocal --> Library';
  await editor.fill(original);

  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Save Local' }).click();

  await expect(page.getByText('Local Diagram').first()).toBeVisible();
  await expect(page.getByText('#local').first()).toBeVisible();

  await page.getByRole('tab', { name: 'Editor' }).click();
  await editor.fill('graph TD\nChanged --> Draft');

  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await page.getByRole('tab', { name: 'Editor' }).click();

  await expect(editor).toHaveValue(original);

  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  await expect(page.getByText('Local library is empty.')).toBeVisible();
});

test('renders gallery as a dedicated page', async ({ page }) => {
  await page.route('**/api/gallery?*', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        items: [],
        page: 1,
        limit: 24,
        hasMore: false,
      }),
    });
  });
  await page.route('**/api/gallery', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        items: [],
        page: 1,
        limit: 24,
        hasMore: false,
      }),
    });
  });

  await page.goto('/gallery');

  await expect(page).toHaveURL(/\/gallery$/);
  await expect(page.getByText('Browse reusable Mermaid diagrams.')).toBeVisible();
  await expect(page.locator('textarea[aria-label="Mermaid code editor"]')).toHaveCount(0);

  await page.locator('header').getByRole('button', { name: 'Editor' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('textarea[aria-label="Mermaid code editor"]').first()).toBeVisible();
});

test('renders about, privacy, and terms pages', async ({ page }) => {
  const pages = [
    { path: '/about', text: 'A focused workspace for Mermaid diagrams.' },
    { path: '/privacy', text: 'Privacy Policy' },
    { path: '/terms', text: 'Terms of Use' },
  ];

  for (const infoPage of pages) {
    await page.goto(infoPage.path);

    await expect(page).toHaveURL(new RegExp(`${infoPage.path}$`));
    await expect(page.getByText(infoPage.text).first()).toBeVisible();
    await expect(page.locator('textarea[aria-label="Mermaid code editor"]')).toHaveCount(0);
  }

  await page.locator('header').getByRole('button', { name: 'Editor' }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('textarea[aria-label="Mermaid code editor"]').first()).toBeVisible();
});
