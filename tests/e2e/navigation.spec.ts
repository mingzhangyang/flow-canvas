import { expect, test, type Page } from '@playwright/test';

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
  await Promise.all([page.waitForRequest(/api\/diagrams/), page.getByRole('button', { name: 'Load', exact: true }).click()]);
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
  await editor.fill('graph LR\nKeep --> Me');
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
  await page.evaluate(() => window.dispatchEvent(new Event('release-import')));
  await expect(page.getByText(/File open cancelled/)).toBeVisible();
  await expect(editor).toHaveValue('graph LR\nKeep --> Me');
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
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  const late = page.waitForResponse('**/api/diagrams');
  release();
  await (await late).finished();
  await page.goBack();
  await expect(page.getByRole('textbox', { name: 'Mermaid code editor' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});
