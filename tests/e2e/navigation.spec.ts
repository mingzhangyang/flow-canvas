import { test, type Page } from '@playwright/test';
import { expect, editor as codeEditor, fillEditor } from './editor-helpers';

function galleryItem(id: string) {
  return { id, title: id, tags: [], description: '', previewCode: 'graph TD', code: 'graph TD\nA --> B',
    createdAt: 1, updatedAt: 1 };
}

async function search(page: Page, query: string) {
  const input = page.getByPlaceholder('Search by title or description');
  await input.fill(query);
  await input.press('Enter');
}

test('only the latest search applies and pagination uses the submitted query', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/gallery?*', async route => {
    const params = new URL(route.request().url()).searchParams;
    const query = params.get('q') || 'initial';
    const n = Number(params.get('page'));
    if (query === 'older') await pending;
    await route.fulfill({ json: { items: [galleryItem(query + '-' + n)], page: n, hasMore: n === 1 } });
  });
  await page.goto('/gallery');
  await expect(page.locator('article')).toContainText('initial-1');
  await Promise.all([page.waitForRequest(/q=older/), search(page, 'older')]);
  await search(page, 'newer');
  await expect(page.locator('article')).toContainText('newer-1');
  const late = page.waitForResponse(/q=older/);
  release();
  await (await late).finished();
  await page.getByPlaceholder('Search by title or description').fill('unsubmitted');
  await page.getByRole('button', { name: 'Load More' }).click();
  await expect(page.locator('article')).toContainText(['newer-1', 'newer-2']);
});

test('a gallery detail cannot reopen a diagram after leaving and returning', async ({ page }) => {
  const item = galleryItem('shared-123');
  await page.route('**/api/gallery?*', route => route.fulfill({ json: { items: [item], page: 1, hasMore: false } }));
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/diagrams/shared-123', async route => {
    await pending;
    await route.fulfill({ json: { item } });
  });
  await page.goto('/gallery');
  await Promise.all([page.waitForRequest(/api\/diagrams/), page.getByRole('button', { name: 'Open', exact: true }).click()]);
  await page.getByRole('button', { name: 'Editor', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goBack();
  await expect(page.locator('article')).toContainText(item.title);
  const late = page.waitForResponse(/api\/diagrams/);
  release();
  await (await late).finished();
  await search(page, 'again');
  await expect(page.locator('article')).toContainText(item.title);
  await expect(page).toHaveURL(/\/gallery$/);
});

test('returning to the editor does not revive a pending file import', async ({ page }) => {
  await page.goto('/');
  const editor = page.getByRole('textbox', { name: 'Mermaid code editor' });
  await fillEditor(editor, 'graph LR\nKeep --> Me');
  await page.evaluate(() => {
    File.prototype.text = () => new Promise<string>(resolve => {
      window.addEventListener('release-import', () => resolve('late'), { once: true });
    });
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'late.mmd', mimeType: 'text/plain', buffer: Buffer.from('late') });
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect(editor).toBeVisible();
  await page.evaluate(async () => {
    window.dispatchEvent(new Event('release-import'));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
  await expect(page.getByText(/File open cancelled/)).toHaveCount(0);
  await expect(editor).toHaveEditorText('graph LR\nKeep --> Me');
});

test('a late publish result cannot navigate away from the selected page', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/diagrams', async route => {
    await pending;
    await route.fulfill({ json: { id: 'published', shareUrl: '/d/published' } });
  });
  page.on('dialog', dialog => dialog.accept(dialog.defaultValue()));
  await page.goto('/');
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await Promise.all([page.waitForRequest('**/api/diagrams'), page.getByRole('button', { name: 'Publish Diagram' }).click()]);
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  const late = page.waitForResponse('**/api/diagrams');
  release();
  await (await late).finished();
  await page.goBack();
  await expect(page.getByRole('textbox', { name: 'Mermaid code editor' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('superseded file reads cannot overwrite the latest import feedback or content', async ({ page }) => {
  await page.goto('/');
  const editor = page.getByRole('textbox', { name: 'Mermaid code editor' });
  await fillEditor(editor, 'graph LR\nKeep --> Me');
  await page.evaluate(() => {
    File.prototype.text = function () {
      return new Promise<string>((resolve, reject) => {
        window.addEventListener(this.name, () => {
          if (this.name.startsWith('fail')) reject(new Error('Read failed'));
          else resolve('graph LR\nImported --> ' + this.name.replace('.mmd', ''));
        }, { once: true });
      });
    };
  });
  const selectFile = (name: string) => page.locator('input[type=file]').setInputFiles({
    name, mimeType: 'text/plain', buffer: Buffer.from('unused'),
  });
  const finishRead = (name: string) => page.evaluate(async eventName => {
    window.dispatchEvent(new Event(eventName));
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, name);
  const failure = page.getByText(/Could not read the selected file/);

  await selectFile('old.mmd');
  await selectFile('failNew.mmd');
  await finishRead('failNew.mmd');
  await expect(failure).toBeVisible();
  await finishRead('old.mmd');
  await expect(failure).toBeVisible();
  await expect(page.getByText(/File open cancelled/)).toHaveCount(0);
  await expect(editor).toHaveEditorText('graph LR\nKeep --> Me');

  await selectFile('failOld.mmd');
  await selectFile('latest.mmd');
  await finishRead('latest.mmd');
  await expect(editor).toHaveEditorText('graph LR\nImported --> latest');
  // The first failure may still be shown until its existing timer elapses.
  // Wait for it to clear before resolving a different obsolete failure.
  await expect(failure).toHaveCount(0);
  await finishRead('failOld.mmd');
  await expect(failure).toHaveCount(0);
  await expect(editor).toHaveEditorText('graph LR\nImported --> latest');
});

test('a stale publication cannot close a newly opened mobile menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/diagrams', async route => {
    await pending;
    await route.fulfill({ json: { id: 'published', shareUrl: '/d/published' } });
  });
  page.on('dialog', dialog => dialog.accept(dialog.defaultValue()));
  await page.goto('/');
  const openMenu = () => page.getByRole('button', { name: 'Open menu' }).click();
  const menu = page.getByRole('dialog', { name: 'Editor actions' });
  await openMenu();
  await expect(menu).toHaveClass(/translate-y-0/);
  await Promise.all([page.waitForRequest('**/api/diagrams'), menu.getByRole('button', { name: 'Publish Diagram' }).click()]);
  await expect(menu).toHaveClass(/translate-y-full/);
  await openMenu();
  await menu.getByRole('button', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await page.goBack();
  await expect(page.getByRole('textbox', { name: 'Mermaid code editor' })).toBeVisible();
  await openMenu();
  await expect(menu.getByRole('button', { name: 'Publishing...' })).toBeDisabled();
  const late = page.waitForResponse('**/api/diagrams');
  release();
  await (await late).finished();
  await expect(menu.getByRole('button', { name: 'Publish Diagram' })).toBeEnabled();
  await expect(menu).toHaveClass(/translate-y-0/);
  await expect(page).toHaveURL(/\/$/);
});

test('a failed clipboard write cannot prompt for a superseded document', async ({ page }) => {
  await page.goto('/');
  const editor = page.getByRole('textbox', { name: 'Mermaid code editor' }).first();
  await expect(editor).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: () => new Promise<void>((_, reject) => {
        document.documentElement.dataset.copy = 'pending';
        window.addEventListener('reject-copy', () => reject(new Error('Denied')), { once: true });
      }),
    } });
    window.prompt = () => {
      document.documentElement.dataset.copy = 'prompted';
      return null;
    };
  });
  await page.keyboard.press('Control+Shift+c');
  await expect(page.locator('html')).toHaveAttribute('data-copy', 'pending');
  await page.keyboard.press('Control+n');
  await expect(editor).toHaveEditorText('');
  await page.evaluate(() => window.dispatchEvent(new Event('reject-copy')));
  await expect(page.locator('html')).toHaveAttribute('data-copy', 'pending');
});
