import { test, type Page } from '@playwright/test';
import { expect, fillEditor } from './editor-helpers';

const KEY = 'flowcanvas.draft.v2';
const SHARE_KEY = 'flowcanvas.shared-draft.v1:';
const localCode = 'flowchart TD\nA[Private draft] --> B[Keep]';
const sharedCode = 'flowchart TD\nS[Shared] --> T[Original]';
const editedCode = 'flowchart TD\nE[Edited] --> F[Keep this]';
const config = { theme: 'default', securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true };
const sharedPath = '/d/shared-123';
const sharedItem = { id: 'shared-123', title: 'Shared original', description: '', tags: [], code: sharedCode,
  config: { ...config, theme: 'dark' }, createdAt: 1, updatedAt: 1 };

function editor(page: Page) {
  return page.getByRole('textbox', { name: 'Mermaid code editor' });
}

async function localRaw(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), KEY);
}

async function prepareLocal(page: Page) {
  await page.goto('/');
  await fillEditor(editor(page), localCode);
  await expect.poll(async () => JSON.parse((await localRaw(page)) || 'null')?.code).toBe(localCode);
  return await localRaw(page);
}

async function expectSharedDraft(page: Page, path: string, code: string) {
  await expect.poll(async () => page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) || 'null')?.code, SHARE_KEY + path)).toBe(code);
}

function statePath(code: string) {
  const state = Buffer.from(JSON.stringify({ v: 2, code, config }), 'utf-8').toString('base64url');
  return `/?state=${state}`;
}

test('permanent share, its edits, reload and returning to local draft remain isolated', async ({ page }) => {
  const before = await prepareLocal(page);
  await page.route('**/api/diagrams/shared-123', (route) => route.fulfill({ json: { item: sharedItem } }));
  await page.goto(sharedPath);
  await expect(editor(page)).toHaveEditorText(sharedCode);
  await expect.poll(() => localRaw(page)).toBe(before);
  await fillEditor(editor(page), editedCode);
  await expectSharedDraft(page, sharedPath, editedCode);
  await expect.poll(() => localRaw(page)).toBe(before);
  await page.reload();
  await expect(editor(page)).toHaveEditorText(editedCode);
  await page.getByRole('button', { name: 'Return to local draft' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(editor(page)).toHaveEditorText(localCode);
  await expect.poll(() => localRaw(page)).toBe(before);
  await page.goBack();
  await expect(editor(page)).toHaveEditorText(editedCode);
  await page.goForward();
  await expect(editor(page)).toHaveEditorText(localCode);
});

for (const kind of ['state', 'legacy'] as const) {
  test(`${kind} share config-only and source edits never change the local snapshot`, async ({ page }) => {
    const before = await prepareLocal(page);
    const path = kind === 'state' ? statePath(localCode) : `/?code=${Buffer.from(localCode).toString('base64url')}`;
    // Same code as the local draft: compare the entire persisted record, not just source.
    await page.goto(path);
    await page.getByRole('tab', { name: 'Config' }).click();
    await page.getByRole('button', { name: /^Georgia$/ }).click();
    await expect.poll(() => page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) || 'null')?.mermaidConfig.fontFamily, SHARE_KEY + path)).toBe('Georgia, serif');
    await expect.poll(() => localRaw(page)).toBe(before);
    await page.getByRole('tab', { name: 'Editor' }).click();
    await fillEditor(editor(page), editedCode);
    await page.reload();
    await expect(editor(page)).toHaveEditorText(editedCode);
    await page.getByRole('tab', { name: 'Config' }).click();
    await expect(page.locator('#font-family')).toHaveValue('Georgia, serif');
    await expect.poll(() => localRaw(page)).toBe(before);
  });
}

test('a delayed permanent share response cannot replace user edits', async ({ page }) => {
  const before = await prepareLocal(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let requestCount = 0;
  let started!: () => void;
  const requested = new Promise<void>((resolve) => { started = resolve; });
  // Observe the application reading the response body, not merely network receipt.
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (String(args[0]).includes('/api/diagrams/shared-123')) {
        const read = response.json.bind(response);
        response.json = async () => {
          const value = await read();
          setTimeout(() => {
            const root = document.documentElement;
            root.dataset.shareResponseRead = String(Number(root.dataset.shareResponseRead ?? '0') + 1);
          }, 0);
          return value;
        };
      }
      return response;
    };
  });
  await page.route('**/api/diagrams/shared-123', async (route) => {
    requestCount++;
    started();
    await gate;
    await route.fulfill({ json: { item: sharedItem } });
  });
  try {
    await page.goto(sharedPath);
    await requested;
    await expect(page.getByText('Loading shared diagram...', { exact: true })).toBeVisible();
    await expect(editor(page)).toHaveEditorText('');
    await fillEditor(editor(page), editedCode);
    await expectSharedDraft(page, sharedPath, editedCode);
  } finally {
    release();
  }
  await expect.poll(async () => Number(await page.locator('html').getAttribute('data-share-response-read') ?? '0')).toBe(requestCount);
  await expect(editor(page)).toHaveEditorText(editedCode);
  await expectSharedDraft(page, sharedPath, editedCode);
  await expect.poll(() => localRaw(page)).toBe(before);
  await expect(page.getByText('Loading shared diagram...', { exact: true })).toHaveCount(0);
});

test('failed share does not display or write private content, and retry succeeds', async ({ page }) => {
  const before = await prepareLocal(page);
  let fail = true;
  await page.route('**/api/diagrams/shared-123', (route) => fail
    ? route.fulfill({ status: 503, json: { error: 'Shared service unavailable' } })
    : route.fulfill({ json: { item: sharedItem } }));
  await page.goto(sharedPath);
  await expect(page.getByRole('alert').filter({ hasText: 'Shared service unavailable' })).toBeVisible();
  await expect(editor(page)).toHaveEditorText('');
  await expect.poll(() => localRaw(page)).toBe(before);
  fail = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(editor(page)).toHaveEditorText(sharedCode);
  await expect.poll(() => localRaw(page)).toBe(before);
});

test('recovers filename, code, config, dirty status and intentionally empty new documents', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles({ name: 'research.mmd', mimeType: 'text/plain', buffer: Buffer.from(localCode) });
  await expect(editor(page)).toHaveEditorText(localCode);
  await page.getByRole('tab', { name: 'Config' }).click();
  await page.getByRole('button', { name: /^Georgia$/ }).click();
  await page.getByRole('tab', { name: 'Editor' }).click();
  await fillEditor(editor(page), editedCode);
  const before = await localRaw(page);
  expect(JSON.parse(before!).currentFileName).toBe('research.mmd');
  expect(JSON.parse(before!).isDirty).toBe(true);
  await page.reload();
  await expect(editor(page)).toHaveEditorText(editedCode);
  await expect(page.getByText('research.mmd · Unsaved changes')).toBeVisible();
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(page.locator('#font-family')).toHaveValue('Georgia, serif');
  await page.getByRole('tab', { name: 'Editor' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.keyboard.press('ControlOrMeta+KeyN');
  await expect(editor(page)).toHaveEditorText('');
  await page.reload();
  await expect(editor(page)).toHaveEditorText('');
  expect(JSON.parse((await localRaw(page))!).currentFileName).toBe('untitled.mmd');
});

test('a recovered library identity and timestamp survive reload', async ({ page }) => {
  await prepareLocal(page);
  const answers = ['Research library', 'Description', 'research'];
  page.on('dialog', (dialog) => dialog.accept(answers.shift() ?? ''));
  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('button', { name: 'Save to Library', exact: true }).click();
  await expect.poll(async () => JSON.parse((await localRaw(page)) || 'null')?.currentLocalDiagramId).toBeTruthy();
  const before = JSON.parse((await localRaw(page))!);
  expect(before.lastSavedAt).toBeGreaterThan(0);
  expect(before.isDirty).toBe(false);
  await page.reload();
  // FC3.3: the Library tab is restored; the code is one tab away.
  await expect(page.getByRole('tab', { name: 'Library' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Editor' }).click();
  await expect(editor(page)).toHaveEditorText(localCode);
  await expect(page.getByText(/research-library\.mmd · Saved/)).toBeVisible();
  await expect.poll(() => localRaw(page)).toBe(JSON.stringify(before));
});

test('storage write failure retains old snapshot, warns persistently and recovers on next edit', async ({ page }) => {
  const before = await prepareLocal(page);
  await page.evaluate((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      return original.call(this, name, value);
    };
    (window as typeof window & { restoreStorage?: () => void }).restoreStorage = () => { Storage.prototype.setItem = original; };
  }, KEY);
  await fillEditor(editor(page), editedCode);
  await expect(editor(page)).toHaveEditorText(editedCode);
  await expect(page.getByRole('alert').filter({ hasText: 'Autosave failed' })).toBeVisible();
  await expect.poll(() => localRaw(page)).toBe(before);
  await page.evaluate(() => (window as typeof window & { restoreStorage?: () => void }).restoreStorage?.());
  await fillEditor(editor(page), editedCode + '\nF --> G');
  await expect(page.getByText(/Autosave failed/)).toHaveCount(0);
  await page.reload();
  await expect(editor(page)).toHaveEditorText(editedCode + '\nF --> G');
});

test('unavailable storage on startup does not prevent editing', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await page.goto('/');
  await expect(page.getByRole('alert').filter({ hasText: 'Draft storage is unavailable' })).toBeVisible();
  await fillEditor(editor(page), editedCode);
  await expect(editor(page)).toHaveEditorText(editedCode);
  await expect(page.getByRole('alert').filter({ hasText: 'Autosave failed' })).toBeVisible();
});

test('a slow file read cannot replace a newer edit', async ({ page }) => {
  await prepareLocal(page);
  await page.evaluate(() => {
    const global = window as typeof window & { releaseFile?: () => void };
    Object.defineProperty(File.prototype, 'text', { configurable: true, value() {
      return new Promise<string>((resolve) => {
        global.releaseFile = () => resolve('flowchart TD\nA[Late import] --> B');
      });
    } });
  });
  await page.locator('input[type=file]').setInputFiles({ name: 'late.mmd', mimeType: 'text/plain', buffer: Buffer.from('late') });
  await expect.poll(() => page.evaluate(() => typeof (window as typeof window & { releaseFile?: () => void }).releaseFile)).toBe('function');
  await fillEditor(editor(page), editedCode);
  await page.evaluate(() => (window as typeof window & { releaseFile?: () => void }).releaseFile?.());
  await expect(page.getByText(/File open cancelled because the document changed/)).toBeVisible();
  await expect(editor(page)).toHaveEditorText(editedCode);
  expect(JSON.parse((await localRaw(page))!).currentFileName).toBe('untitled.mmd');
});
