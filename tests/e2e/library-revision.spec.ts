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

const latest = 'flowchart TD\nA[Latest] --> D';

// Pause the next library open before its transaction starts. The click captures
// the old draft synchronously, while the editor remains usable until release.
async function delayNextLibrarySave(page: Page) {
  await page.evaluate(() => {
    const open = IDBFactory.prototype.open;
    const success = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'onsuccess')!;
    IDBFactory.prototype.open = function (name, version) {
      const request = open.call(this, name, version);
      if (name === 'flowcanvas.local-gallery.v1') {
        IDBFactory.prototype.open = open;
        Object.defineProperty(request, 'onsuccess', {
          configurable: true,
          set(handler: IDBRequest['onsuccess']) {
            success.set!.call(request, (event: Event) => {
              (window as typeof window & { releaseLibrarySave?: () => void }).releaseLibrarySave =
                () => handler?.call(request, event);
            });
          },
        });
      }
      return request;
    };
  });
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect.poll(() => page.evaluate(() =>
    typeof (window as typeof window & { releaseLibrarySave?: () => void }).releaseLibrarySave,
  )).toBe('function');
}

async function releaseLibrarySave(page: Page) {
  await page.evaluate(() => {
    const state = window as typeof window & { releaseLibrarySave?: () => void };
    const release = state.releaseLibrarySave;
    delete state.releaseLibrarySave;
    release?.();
  });
}

test('an in-flight update advances the revision without marking newer edits saved', async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await editor(page).fill(newer);
  await localTab(page).click();
  await expect(item(page)).toBeVisible();
  await delayNextLibrarySave(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await editor(page).fill(latest);
  const edited = await draft(page);
  await releaseLibrarySave(page);
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(before.localDiagramRevision);
  const after = await draft(page);
  expect(after).toEqual({ ...edited, localDiagramRevision: after.localDiagramRevision });
  expect(after).toMatchObject({ code: latest, currentLocalDiagramId: before.currentLocalDiagramId, isDirty: true });
  await localTab(page).click();
  await expect(item(page)).toContainText(newer);
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect(item(page)).toContainText(latest);
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(after.localDiagramRevision);
  expect(await draft(page)).toMatchObject({ currentLocalDiagramId: before.currentLocalDiagramId, isDirty: false });
});

test('reloading the same library ID and revision replaces the pending save lineage', async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await editor(page).fill(newer);
  await localTab(page).click();
  await expect(item(page)).toBeVisible();
  await delayNextLibrarySave(page);
  await item(page).getByRole('button', { name: 'Load', exact: true }).click();
  await expect(editor(page)).toHaveValue(original);
  const reloaded = await draft(page);
  expect(reloaded).toMatchObject({ currentLocalDiagramId: before.currentLocalDiagramId, localDiagramRevision: before.localDiagramRevision });
  await expect(page.getByText('Loaded "Revision test" from local library', { exact: true })).toBeVisible();
  await releaseLibrarySave(page);
  await expect(page.getByText('Saved "Revision test" locally', { exact: true })).toBeVisible();
  expect(await draft(page)).toEqual(reloaded);
  await localTab(page).click();
  await expect(item(page)).toContainText(newer);
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect(page.getByText(/unknown revision/)).toBeVisible();
  expect(await draft(page)).toMatchObject({ code: original, currentLocalDiagramId: null, isDirty: true });
});
