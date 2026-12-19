import { test, type Page } from '@playwright/test';
import { expect, fillEditor } from './editor-helpers';

const KEY = 'flowcanvas.draft.v2';
const original = 'flowchart TD\nA[Original] --> B';
const newer = 'flowchart TD\nA[Newer] --> C';
const config = { theme: 'default', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true };

const editor = (page: Page) => page.getByRole('textbox', { name: 'Mermaid code editor' });
const localTab = (page: Page) => page.getByRole('tab', { name: 'Local' });
// FC3.3 restores the side tab on the next visit; these tests leave from Local.
async function showEditor(page: Page) {
  await expect(localTab(page)).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Editor' }).click();
}
const item = (page: Page) => page.locator('article').filter({ has: page.getByRole('heading', { name: 'Revision test', exact: true }) });
// FC4.2: cards show a rendered thumbnail, not the code, so read the stored record.
const libraryCode = (page: Page) => page.evaluate(() => new Promise<string | null>((resolve, reject) => {
  const open = indexedDB.open('flowcanvas.local-gallery.v1', 1);
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const db = open.result;
    const request = db.transaction('diagrams').objectStore('diagrams').getAll();
    request.onsuccess = () => {
      db.close();
      resolve((request.result as Array<{ title: string; code: string }>).find((r) => r.title === 'Revision test')?.code ?? null);
    };
    request.onerror = () => { db.close(); reject(request.error); };
  };
}));
async function expectLibraryCode(page: Page, code: string) {
  await expect(item(page)).toBeVisible();
  await expect.poll(() => libraryCode(page)).toBe(code);
}
const draft = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), KEY);

async function createLocal(page: Page, customSettings = false) {
  await page.goto('/');
  await fillEditor(editor(page), original);
  if (customSettings) {
    await page.getByRole('tab', { name: 'Config' }).click();
    await page.getByRole('button', { name: /^Georgia$/ }).click();
  }
  const answers = ['Revision test', 'Keep metadata', 'test'];
  page.on('dialog', (dialog) => {
    if (dialog.type() === 'prompt') return dialog.accept(answers.shift() ?? '');
    if (dialog.message().includes('creating a new diagram')) return dialog.dismiss();
    return dialog.accept();
  });
  await localTab(page).click();
  await page.getByRole('button', { name: 'Save Local', exact: true }).click();
  await expect(item(page)).toBeVisible();
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(0);
}

async function openShared(page: Page) {
  const state = Buffer.from(JSON.stringify({ v: 2, code: 'graph TD\nS --> T', config })).toString('base64url');
  await page.goto('/?state=' + state);
  await showEditor(page);
  await expect(editor(page)).toHaveEditorText('graph TD\nS --> T');
  await localTab(page).click();
  await expect(item(page)).toBeVisible();
}

// A source-only download must not discharge the settings when the full backing
// revision was deleted or is no longer known to match this working copy.
async function verifyLostSettingsStayDirty(page: Page) {
  // TEMPORARY (FC4.4 CI diagnosis): what moves between frames in WebKit.
  console.log('DIAG', JSON.stringify(await page.evaluate(async () => {
    const all = [...document.querySelectorAll('body *')];
    const rect = (e: Element) => { const r = e.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)},${Math.round(r.height)}`; };
    const name = (e: Element) => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${String(e.getAttribute('class') ?? '').slice(0, 50)}[${(e.textContent ?? '').trim().slice(0, 30)}]`;
    const moved = new Map<string, Set<string>>();
    let before = all.map(rect);
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame);
      const now = all.map(rect);
      now.forEach((r, j) => { if (r !== before[j]) { const k = name(all[j]); if (!moved.has(k)) moved.set(k, new Set([before[j]])); moved.get(k)!.add(r); } });
      before = now;
    }
    const scrollers = all.filter((e) => e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => `${name(e)} ${e.scrollHeight}/${e.clientHeight}`);
    return { moved: [...moved].slice(0, 15).map(([k, v]) => [k, [...v].slice(0, 4)]), scrollers, doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth, document.documentElement.scrollHeight, document.documentElement.clientHeight] };
  })));
  await page.getByRole('tab', { name: 'Editor' }).click();
  for (const shortcut of ['ControlOrMeta+KeyS', 'ControlOrMeta+Shift+KeyS']) {
    await Promise.all([page.waitForEvent('download'), page.keyboard.press(shortcut)]);
    await expect(page.getByText(/File contains code only/)).toBeVisible();
    await page.reload();
    await expect(editor(page)).toHaveEditorText(original);
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    expect(await draft(page)).toMatchObject({
      currentLocalDiagramId: null, localDiagramRevision: null,
      isDirty: true, configDirty: true, mermaidConfig: { fontFamily: 'Georgia, serif' },
    });
  }
  let confirmation = '';
  page.once('dialog', dialog => { confirmation = dialog.message(); });
  await page.keyboard.press('ControlOrMeta+KeyN');
  expect(confirmation).toContain('Discard unsaved changes before creating a new diagram');
  await expect(editor(page)).toHaveEditorText(original);
}

test('deleting the current full library copy preserves settings dirtiness after downloads', { tag: '@download' }, async ({ page }) => {
  await createLocal(page, true);
  expect(await draft(page)).toMatchObject({ isDirty: false, configDirty: false, mermaidConfig: { fontFamily: 'Georgia, serif' } });
  await item(page).getByRole('button', { name: 'Delete' }).click();
  await expect(item(page)).toHaveCount(0);
  await expect.poll(() => draft(page)).toMatchObject({
    currentLocalDiagramId: null, localDiagramRevision: null, isDirty: true, configDirty: true,
  });
  await verifyLostSettingsStayDirty(page);
  await localTab(page).click();
  await page.getByRole('button', { name: 'Save Local' }).click();
  await expect.poll(() => draft(page)).toMatchObject({ isDirty: false, configDirty: false });
});

for (const change of ['updated', 'deleted'] as const) {
  test('a returned local draft cannot overwrite a ' + change + ' library record', { tag: '@download' }, async ({ page }) => {
    await createLocal(page, true);
    const before = await draft(page);
    expect(before).toMatchObject({ isDirty: false, configDirty: false, mermaidConfig: { fontFamily: 'Georgia, serif' } });
    await openShared(page);
    if (change === 'updated') {
      await item(page).getByRole('button', { name: 'Open', exact: true }).click();
      await expect(editor(page)).toHaveEditorText(original);
      await fillEditor(editor(page), newer);
      await localTab(page).click();
      await page.getByRole('button', { name: 'Update Local', exact: true }).click();
      await expectLibraryCode(page, newer);
    } else {
      await item(page).getByRole('button', { name: 'Delete' }).click();
      await expect(item(page)).toHaveCount(0);
    }
    await page.getByRole('button', { name: 'Return to local draft' }).click();
    await expect(editor(page)).toHaveEditorText(original);
    expect(await draft(page)).toEqual(before);
    await localTab(page).click();
    await page.getByRole('button', { name: 'Update Local', exact: true }).click();
    await expect(page.getByText(/Local diagram changed, was deleted, or has an unknown revision/)).toBeVisible();
    await expect.poll(async () => (await draft(page)).currentLocalDiagramId).toBeNull();
    expect(await draft(page)).toMatchObject({ code: original, localDiagramRevision: null, isDirty: true, configDirty: true });
    await verifyLostSettingsStayDirty(page);
    await localTab(page).click();
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    if (change === 'updated') await expectLibraryCode(page, newer);
    else await expect(page.getByText(/Local library is empty/)).toBeVisible();
    await page.getByRole('button', { name: 'Save Copy', exact: true }).click();
    await expect.poll(async () => (await draft(page)).currentLocalDiagramId).not.toBeNull();
    expect((await draft(page)).currentLocalDiagramId).not.toBe(before.currentLocalDiagramId);
  });
}

test('file export does not replace the library revision; a normal update preserves metadata', { tag: '@download' }, async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await fillEditor(editor(page), newer);
  const download = page.waitForEvent('download');
  await page.keyboard.press('ControlOrMeta+KeyS');
  await download;
  expect((await draft(page)).localDiagramRevision).toBe(before.localDiagramRevision);
  await localTab(page).click();
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expectLibraryCode(page, newer);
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
  await showEditor(page);
  await expect(editor(page)).toHaveEditorText(original);
  await fillEditor(editor(page), newer);
  await localTab(page).click();
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect(page.getByText(/unknown revision/)).toBeVisible();
  await expectLibraryCode(page, original);
  expect(await draft(page)).toMatchObject({ code: newer, currentLocalDiagramId: null, localDiagramRevision: null, isDirty: true });
});

const latest = 'flowchart TD\nA[Latest] --> D';

// Pause the next library open before its transaction starts. The click captures
// the old draft synchronously, while the editor remains usable until release.
async function delayNextLibraryOpen(page: Page, action: () => Promise<void>) {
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
              (window as typeof window & { releaseLibraryOpen?: () => void }).releaseLibraryOpen =
                () => handler?.call(request, event);
            });
          },
        });
      }
      return request;
    };
  });
  await action();
  await expect.poll(() => page.evaluate(() =>
    typeof (window as typeof window & { releaseLibraryOpen?: () => void }).releaseLibraryOpen,
  )).toBe('function');
}

async function releaseLibraryOpen(page: Page) {
  await page.evaluate(() => {
    const state = window as typeof window & { releaseLibraryOpen?: () => void };
    const release = state.releaseLibraryOpen;
    delete state.releaseLibraryOpen;
    release?.();
  });
}

test('an in-flight update advances the revision without marking newer edits saved', async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await fillEditor(editor(page), newer);
  await localTab(page).click();
  await expect(item(page)).toBeVisible();
  await delayNextLibraryOpen(page, () => page.getByRole('button', { name: 'Update Local', exact: true }).click());
  await page.getByRole('tab', { name: 'Editor' }).click();
  await fillEditor(editor(page), latest);
  // FC3.1: the editor syncs after a short pause; capture the synced draft.
  await expect.poll(async () => (await draft(page)).code).toBe(latest);
  const edited = await draft(page);
  await releaseLibraryOpen(page);
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(before.localDiagramRevision);
  const after = await draft(page);
  expect(after).toEqual({ ...edited, localDiagramRevision: after.localDiagramRevision });
  expect(after).toMatchObject({ code: latest, currentLocalDiagramId: before.currentLocalDiagramId, isDirty: true });
  await localTab(page).click();
  await expectLibraryCode(page, newer);
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expectLibraryCode(page, latest);
  await expect.poll(async () => (await draft(page)).localDiagramRevision).toBeGreaterThan(after.localDiagramRevision);
  expect(await draft(page)).toMatchObject({ currentLocalDiagramId: before.currentLocalDiagramId, isDirty: false });
});

test('reloading the same library ID and revision replaces the pending save lineage', async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.getByRole('tab', { name: 'Editor' }).click();
  await fillEditor(editor(page), newer);
  await localTab(page).click();
  await expect(item(page)).toBeVisible();
  await delayNextLibraryOpen(page, () => page.getByRole('button', { name: 'Update Local', exact: true }).click());
  await item(page).getByRole('button', { name: 'Open', exact: true }).click();
  await expect(editor(page)).toHaveEditorText(original);
  const reloaded = await draft(page);
  expect(reloaded).toMatchObject({ currentLocalDiagramId: before.currentLocalDiagramId, localDiagramRevision: before.localDiagramRevision });
  await expect(page.getByText('Loaded "Revision test" from local library', { exact: true })).toBeVisible();
  await releaseLibraryOpen(page);
  await expect(page.getByText('Saved "Revision test" locally', { exact: true })).toBeVisible();
  expect(await draft(page)).toEqual(reloaded);
  await localTab(page).click();
  await expectLibraryCode(page, newer);
  await page.getByRole('button', { name: 'Update Local', exact: true }).click();
  await expect(page.getByText(/unknown revision/)).toBeVisible();
  expect(await draft(page)).toMatchObject({ code: original, currentLocalDiagramId: null, isDirty: true });
});

test('an aborted delete keeps the committed item and its current draft link', async ({ page }) => {
  await createLocal(page);
  const before = await draft(page);
  await page.evaluate(() => {
    const remove = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function (key) {
      const request = remove.call(this, key);
      request.addEventListener('success', () => this.transaction.abort());
      return request;
    };
  });
  await item(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(/transaction aborted/)).toBeVisible();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(item(page)).toContainText('Current');
  expect(await draft(page)).toEqual(before);
});

test('a stale local list cannot delete a newer revision from another tab', async ({ page, context }) => {
  await createLocal(page);
  const other = await context.newPage();
  await other.goto('/');
  await showEditor(other);
  await fillEditor(editor(other), newer);
  await localTab(other).click();
  await other.getByRole('button', { name: 'Update Local' }).click();
  await expectLibraryCode(other, newer);
  await item(page).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(/Local diagram changed/)).toBeVisible();
  await page.getByRole('button', { name: 'Refresh' }).click();
  await expectLibraryCode(page, newer);
});

test('Save and Save As preserve unsaved settings across reload until a full save', { tag: '@download' }, async ({ page }) => {
  await createLocal(page);
  await page.getByRole('tab', { name: 'Config' }).click();
  await page.getByRole('button', { name: /^Georgia$/ }).click();
  await page.getByRole('tab', { name: 'Editor' }).click();
  for (const shortcut of ['ControlOrMeta+KeyS', 'ControlOrMeta+Shift+KeyS']) {
    await Promise.all([page.waitForEvent('download'), page.keyboard.press(shortcut)]);
    await expect(page.getByText(/File contains code only/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/Unsaved changes/)).toBeVisible();
    expect(await draft(page)).toMatchObject({ isDirty: true, configDirty: true, mermaidConfig: { fontFamily: 'Georgia, serif' } });
  }
  await localTab(page).click();
  await page.getByRole('button', { name: 'Update Local' }).click();
  await expect.poll(() => draft(page)).toMatchObject({ isDirty: false, configDirty: false });
});

test('a delayed local search cannot replace a more recent result', async ({ page }) => {
  await createLocal(page);
  const input = page.getByPlaceholder('Search local diagrams');
  await input.fill('no match');
  await delayNextLibraryOpen(page, () => input.press('Enter'));
  await input.fill('revision');
  await input.press('Enter');
  await expect(item(page)).toBeVisible();
  // Observe the old read completing before checking the rendered list.
  await page.evaluate(() => {
    const getAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...args) {
      IDBObjectStore.prototype.getAll = getAll;
      this.transaction.addEventListener('complete', () => {
        requestAnimationFrame(() => requestAnimationFrame(() => {
          document.documentElement.dataset.readFinished = 'yes';
        }));
      });
      return getAll.apply(this, args);
    };
  });
  await releaseLibraryOpen(page);
  await expect(page.locator('html')).toHaveAttribute('data-read-finished', 'yes');
  await expect(item(page)).toBeVisible();
});
