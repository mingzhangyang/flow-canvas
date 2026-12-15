import { expect, test, type Page } from '@playwright/test';

const KEY = 'flowcanvas.draft.v2';
const original = 'flowchart TD\nA[Original] --> B';
const newer = 'flowchart TD\nA[Newer] --> C';
const config = { theme: 'default', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true };

const editor = (page: Page) => page.getByRole('textbox', { name: 'Mermaid code editor' });
const localTab = (page: Page) => page.getByRole('tab', { name: 'Local' });
const item = (page: Page) => page.locator('article').filter({ has: page.getByRole('heading', { name: 'Revision test', exact: true }) });
const draft = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), KEY);

async function createLocal(page: Page) {
  await page.goto('/');
  await editor(page).fill(original);
  const answers = ['Revision test', 'Keep metadata', 'test'];
  page.on('dialog', (dialog) => dialog.type() === 'prompt' ? dialog.accept(answers.shift() ?? '') : dialog.accept());
  await localTab(page).click();
  await page.getByRole('button', { name: 'Save Local', exact: true }).click();
  await expect(item(page)).toBeVisible();
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(0);
}

async function openShared(page: Page) {
  const state = Buffer.from(JSON.stringify({ v: 2, code: 'graph TD\nS --> T', config })).toString('base64url');
  await page.goto('/?state=' + state);
  await expect(editor(page)).toHaveValue('graph TD\nS --> T');
  await localTab(page).click();
  await expect(item(page)).toBeVisible();
}

for (const change of ['updated', 'deleted'] as const) {
  test('a returned local draft cannot overwrite a ' + change + ' library record', async ({ page }) => {
    await createLocal(page);
    const before = await draft(page);
    await openShared(page);
    if (change === 'updated') {
      await item(page).getByRole('button', { name: 'Load', exact: true }).click();
      await expect(editor(page)).toHaveValue(original);
      await editor(page).fill(newer);
      await localTab(page).click();
      await page.getByRole('button', { name: 'Update Local', exact: true }).click();
      await expect(item(page)).toContainText(newer);
    } else {
      await item(page).getByRole('button', { name: 'Delete', exact: true }).click();
      await expect(item(page)).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Return to local draft' }).click();
    await expect(editor(page)).toHaveValue(original);
    expect(await draft(page)).toEqual(before);
    await localTab(page).click();
    await page.getByRole('button', { name: 'Update Local', exact: true }).click();
    await expect(page.getByText(/Local diagram changed, was deleted, or has an unknown revision/)).toBeVisible();
    await expect.poll(async () => (await draft(page)).currentLocalDiagramId).toBeNull();
    expect(await draft(page)).toMatchObject({ code: original, localDiagramRevision: null, isDirty: true });
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    if (change === 'updated') await expect(item(page)).toContainText(newer);
    else await expect(page.getByText(/Local library is empty/)).toBeVisible();
    await page.getByRole('button', { name: 'Save Copy', exact: true }).click();
    await expect.poll(async () => (await draft(page)).currentLocalDiagramId).not.toBeNull();
    expect((await draft(page)).currentLocalDiagramId).not.toBe(before.currentLocalDiagramId);
  });
}

test('file export does not replace the library revision; a normal update preserves metadata', async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await editor(page).fill(newer);
  const download = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+KeyS');
  await download;
  expect((await draft(page)).localDiagramRevision).toBe(before.localDiagramRevision);
  await localTab(page).click();
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect(item(page)).toContainText(newer);
  await expect(item(page)).toContainText('Keep metadata');
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(before.localDiagramRevision);
  expect((await draft(page)).currentLocalDiagramId).toBe(before.currentLocalDiagramId);
});

test('a recovered snapshot without a library revision fails closed', async ({ page }) => {
  await createLocal(page);
  await page.evaluate((key) => {
    const value = JSON.parse(localStorage.getItem(key)!);
    delete value.localDiagramRevision;
    localStorage.setItem(key, JSON.stringify(value));
  }, KEY);
  await page.reload();
  await expect(editor(page)).toHaveValue(original);
  await editor(page).fill(newer);
  await localTab(page).click();
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect(page.getByText(/unknown revision/)).toBeVisible();
  await expect(item(page)).toContainText(original);
  expect(await draft(page)).toMatchObject({ code: newer, currentLocalDiagramId: null, localDiagramRevision: null, isDirty: true });
});
