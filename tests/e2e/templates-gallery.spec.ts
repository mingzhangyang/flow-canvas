import { test, type Page } from '@playwright/test';
import { editor, expect, expectExportReady, exportTrigger, primaryModifier } from './editor-helpers';

// FC4.2: templates open as new documents; galleries show rendered thumbnails,
// filter by tag, sort, and reuse a diagram as a new document.

const DRAFT = 'flowcanvas.draft.v2';
const stored = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), DRAFT);
const config = (theme: string) => ({ theme, securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true });
const GROUNDS: Record<string, string> = {
  editorial: 'rgb(255, 255, 255)', blueprint: 'rgb(11, 61, 145)', midnight: 'rgb(14, 17, 22)', default: 'rgb(255, 255, 255)',
};

async function openMenu(page: Page) {
  await page.getByRole('button', { name: 'Open menu' }).first().click();
  return page.getByTestId('desktop-menu');
}

test('every template opens as a new document and renders without an error', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await expectExportReady(page);
  let menu = await openMenu(page);
  await menu.getByRole('button', { name: 'Templates' }).click();
  const labels = await menu.getByRole('region', { name: /templates$/ }).getByRole('button').allTextContents();
  expect(labels.length).toBeGreaterThanOrEqual(12);
  const groups = await menu.getByRole('region', { name: /templates$/ }).evaluateAll((sections) => sections.map((s) => s.getAttribute('aria-label')));
  for (const kind of ['Flowchart', 'Sequence', 'Class', 'State', 'Entity relationship', 'Gantt', 'System architecture', 'User journey', 'Pie', 'Mindmap']) {
    expect(groups).toContain(`${kind} templates`);
  }
  await page.keyboard.press('Escape');

  page.on('dialog', (dialog) => dialog.accept());
  for (const label of labels) {
    menu = await openMenu(page);
    await menu.getByRole('button', { name: 'Templates' }).click();
    await menu.getByRole('button', { name: label, exact: true }).click();
    await expect.poll(async () => (await stored(page))?.currentFileName, { message: label }).toBe('untitled.mmd');
    await expect(exportTrigger(page), label).toHaveAttribute('data-can-export', 'true', { timeout: 20_000 });
    await expect(page.getByTestId('preview-error'), label).toHaveCount(0);
    expect((await stored(page)).code.split('\n').length, label).toBeGreaterThanOrEqual(9);
  }
});

async function seedLibrary(page: Page, items: Array<Record<string, unknown>>) {
  await page.evaluate(async (records) => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('flowcanvas.local-gallery.v1', 1);
      open.onupgradeneeded = () => {
        const store = open.result.createObjectStore('diagrams', { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt');
        store.createIndex('title', 'title');
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('diagrams', 'readwrite');
        for (const record of records) tx.objectStore('diagrams').put(record);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }, items);
}

const libraryItems = [
  { id: 'l-1', title: 'beta pipeline', description: 'Release flow', tags: ['ops'], code: 'flowchart LR\n    Build --> Test --> Ship', config: config('blueprint'), createdAt: 100, updatedAt: 300 },
  { id: 'l-2', title: 'Alpha login', description: '', tags: ['auth', 'ops'], code: 'sequenceDiagram\n    User->>App: Sign in\n    App-->>User: Welcome', config: config('midnight'), createdAt: 300, updatedAt: 100 },
  { id: 'l-3', title: 'Gamma states', description: '', tags: ['auth'], code: 'stateDiagram-v2\n    [*] --> Idle\n    Idle --> Busy', config: config('editorial'), createdAt: 200, updatedAt: 200 },
];

const headings = (page: Page) => page.getByRole('region', { name: 'Library diagrams' }).getByRole('heading').allTextContents();

test('the library shows rendered thumbnails on each theme ground, filters by tag and sorts', async ({ page }) => {
  await page.goto('/');
  await seedLibrary(page, libraryItems);
  await page.getByRole('tab', { name: 'Library' }).click();
  const cards = page.getByRole('region', { name: 'Library diagrams' }).getByRole('article');
  await expect(cards).toHaveCount(3);
  await expect(page.getByRole('region', { name: 'Library diagrams' }).locator('pre')).toHaveCount(0);
  for (const item of libraryItems) {
    const frame = cards.filter({ has: page.getByRole('heading', { name: item.title }) }).locator('[data-thumbnail]');
    // The sidebar shows one card per row; a thumbnail renders when it is near the view.
    await frame.scrollIntoViewIfNeeded();
    await expect(frame).toHaveAttribute('data-thumbnail', 'ready');
    await expect(frame).toHaveCSS('background-color', GROUNDS[item.config.theme]);
    // An inert image of validated SVG, from an object URL.
    await expect(frame.locator('img')).toHaveAttribute('src', /^blob:/);
    expect(await frame.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.locator('[data-thumbnail="ready"]')).toHaveCount(3);

  expect(await headings(page)).toEqual(['beta pipeline', 'Gamma states', 'Alpha login']);
  await page.getByLabel('Sort diagrams').selectOption('name');
  expect(await headings(page)).toEqual(['Alpha login', 'beta pipeline', 'Gamma states']);
  await page.getByLabel('Sort diagrams').selectOption('created');
  expect(await headings(page)).toEqual(['Alpha login', 'Gamma states', 'beta pipeline']);

  await page.getByLabel('Filter by tag').selectOption('auth');
  expect(await headings(page)).toEqual(['Alpha login', 'Gamma states']);
  // A tag on a card toggles the filter.
  await cards.first().getByRole('button', { name: '#ops' }).click();
  await expect(page.getByLabel('Filter by tag')).toHaveValue('ops');
  expect(await headings(page)).toEqual(['Alpha login', 'beta pipeline']);
  await cards.first().getByRole('button', { name: '#ops' }).click();
  await expect(page.getByLabel('Filter by tag')).toHaveValue('');
  await expect(cards).toHaveCount(3);
});

// The columns follow the sidebar, not the window: a wide window with a narrow
// sidebar used to squeeze three cards into it.
for (const [width, split, columns] of [[1280, 20, 1], [1280, 35, 1], [1440, 50, 2], [1440, 60, 3]] as const) {
  test(`library cards fit a ${split}% sidebar at ${width} px in ${columns} column(s)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript((value) => localStorage.setItem('flowcanvas.view.v1', value),
      JSON.stringify({ v: 1, split, sideTab: 'code', zoom: 'fit', mobileView: 'preview' }));
    await page.goto('/');
    await seedLibrary(page, libraryItems);
    await page.getByRole('tab', { name: 'Library' }).click();
    const grid = page.getByRole('region', { name: 'Library diagrams' });
    await expect(grid.getByRole('article')).toHaveCount(3);
    await expect.poll(() => grid.evaluate((node) => {
      const panel = node.closest('[role=tabpanel]')!;
      const cards = [...node.querySelectorAll('article')];
      return {
        columns: getComputedStyle(node).gridTemplateColumns.split(' ').length,
        buttonsOutsideCard: cards.flatMap((card) => [...card.querySelectorAll('button')]
          .filter((button) => button.getBoundingClientRect().right > card.getBoundingClientRect().right)).length,
        scrollsSideways: panel.scrollWidth > panel.clientWidth,
      };
    })).toEqual({ columns, buttonsOutsideCard: 0, scrollsSideways: false });
  });
}

test('a large library diagram is not rendered as a thumbnail and does not hold up the preview', async ({ page }) => {
  // Over the 8,000-character limit shared with the public gallery list.
  const large = 'flowchart TD\n' + Array.from({ length: 700 }, (_, i) => `    N${i}[Step ${i}] --> N${i + 1}`).join('\n');
  expect(large.length).toBeGreaterThan(8000);
  await page.goto('/');
  await expectExportReady(page);
  await seedLibrary(page, [
    libraryItems[0],
    { id: 'l-big', title: 'Huge map', description: '', tags: [], code: large, config: config('midnight'), createdAt: 1, updatedAt: 1 },
  ]);
  await page.evaluate(() => {
    const w = window as typeof window & { __hosts: number };
    w.__hosts = 0;
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.dataset.flowcanvasRenderHost !== undefined) w.__hosts += 1;
      }
    }).observe(document.body, { childList: true });
  });
  await page.getByRole('tab', { name: 'Library' }).click();
  const big = page.getByRole('article', { name: 'Huge map' });
  await expect(big.locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'unavailable');
  await expect(big).toContainText('Open to preview');
  await expect(big.locator('img')).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'beta pipeline' }).locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'ready');
  // Only the small item reached Mermaid.
  expect(await page.evaluate(() => (window as typeof window & { __hosts: number }).__hosts)).toBe(1);
  // Open still loads it in full.
  await big.getByRole('button', { name: 'Open', exact: true }).click();
  await expect.poll(async () => (await stored(page))?.code).toBe(large);
});

test('Use copy opens a library item as a new, unlinked document', async ({ page }) => {
  await page.goto('/');
  await seedLibrary(page, libraryItems);
  await page.getByRole('tab', { name: 'Library' }).click();
  const card = page.getByRole('article', { name: 'Alpha login' });
  await card.getByRole('button', { name: 'Open', exact: true }).click();
  await expect.poll(async () => (await stored(page))?.currentLocalDiagramId).toBe('l-2');

  await page.getByRole('tab', { name: 'Library' }).click();
  await page.getByRole('article', { name: 'beta pipeline' }).getByRole('button', { name: 'Use copy' }).click();
  await expect(editor(page)).toHaveEditorText(libraryItems[0].code);
  expect(await stored(page)).toMatchObject({
    code: libraryItems[0].code, currentFileName: 'beta-pipeline-copy.mmd', currentLocalDiagramId: null,
    localDiagramRevision: null, isDirty: false, mermaidConfig: { theme: 'blueprint' },
  });
  // Saving the copy creates a new item; it can never write over the source.
  await page.getByRole('tab', { name: 'Library' }).click();
  await expect(page.getByRole('button', { name: 'Save to Library' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Update in Library' })).toHaveCount(0);

  // Unsaved work is behind the discard prompt.
  await page.getByRole('tab', { name: 'Editor' }).click();
  await editor(page).focus();
  await page.keyboard.press(`${await primaryModifier(page)}+End`);
  await page.keyboard.type(' --> Done');
  await expect.poll(async () => (await stored(page))?.isDirty).toBe(true);
  await page.getByRole('tab', { name: 'Library' }).click();
  const prompts: string[] = [];
  page.once('dialog', (dialog) => { prompts.push(dialog.message()); return dialog.dismiss(); });
  await page.getByRole('article', { name: 'Gamma states' }).getByRole('button', { name: 'Use copy' }).click();
  await expect.poll(() => prompts).toEqual(['Discard unsaved changes before opening a copy of "Gamma states"?']);
  expect((await stored(page)).code).toBe(libraryItems[0].code + ' --> Done');
});

function publicItem(n: number, patch: Record<string, unknown> = {}) {
  const themes = ['default', 'editorial', 'blueprint', 'botanical', 'midnight'];
  return {
    id: `public-${String(n).padStart(3, '0')}`, title: `Diagram ${n}`, description: '', tags: n % 2 ? ['ops'] : ['design'],
    previewCode: 'flowchart TD', code: `flowchart TD\n    A${n}[Step ${n}] --> B${n}[Next]`, config: config(themes[n % themes.length]),
    createdAt: n, updatedAt: 1000 - n, ...patch,
  };
}

test('public gallery thumbnails render lazily, safely, and the list follows sort and tag', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const external: string[] = [];
  await page.route('https://example.invalid/**', (route) => { external.push(route.request().url()); return route.abort(); });
  const requests: URLSearchParams[] = [];
  const items = [
    publicItem(0, { code: 'flowchart TD\n    A["<img src=https://example.invalid/pixel>"] --> B', title: 'Unsafe' }),
    publicItem(1, { code: undefined, title: 'Too large' }),
    ...Array.from({ length: 38 }, (_, i) => publicItem(i + 2)),
  ];
  await page.route('**/api/gallery?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    requests.push(params);
    const tag = params.get('tag');
    const list = tag ? items.filter((item) => item.tags.includes(tag)) : items;
    return route.fulfill({ json: { items: list, page: 1, limit: 24, hasMore: false } });
  });
  // Count renders: each Mermaid render owns a temporary host element.
  await page.addInitScript(() => {
    const w = window as typeof window & { __hosts: number; __maxHosts: number };
    w.__hosts = 0;
    w.__maxHosts = 0;
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.dataset.flowcanvasRenderHost !== undefined) w.__hosts += 1;
      }
      w.__maxHosts = Math.max(w.__maxHosts, document.querySelectorAll('[data-flowcanvas-render-host]').length);
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/gallery');
  const grid = page.getByRole('region', { name: 'Gallery diagrams' });
  await expect(grid.getByRole('article')).toHaveCount(40);
  // Cards appear before any thumbnail.
  await expect(page.getByRole('article', { name: 'Unsafe' }).locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'failed');
  await expect(page.getByRole('article', { name: 'Too large' }).locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'unavailable');
  await expect(page.getByRole('article', { name: 'Too large' })).toContainText('Open to preview');
  await expect(page.getByRole('article', { name: 'Unsafe' })).toContainText('Preview unavailable');
  await expect(page.getByRole('article', { name: 'Diagram 2', exact: true }).locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'ready');

  // Only cards near the viewport rendered.
  await page.waitForTimeout(1500);
  const visibleReady = await page.locator('[data-thumbnail="ready"]').count();
  expect(visibleReady).toBeGreaterThan(0);
  expect(visibleReady).toBeLessThan(38);
  const bottom = page.getByRole('article', { name: 'Diagram 39' });
  await expect(bottom.locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'pending');
  await bottom.scrollIntoViewIfNeeded();
  await expect(bottom.locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'ready');
  await expect(bottom.locator('[data-thumbnail]')).toHaveCSS('background-color', GROUNDS.midnight);
  // Mermaid renders one at a time; the unsafe source never reached Mermaid.
  const counts = await page.evaluate(() => {
    const w = window as typeof window & { __hosts: number; __maxHosts: number };
    return { hosts: w.__hosts, max: w.__maxHosts };
  });
  expect(counts.max).toBeLessThanOrEqual(1);
  expect(counts.hosts).toBeLessThanOrEqual(38);
  expect(external).toEqual([]);

  // Sort and tag go to the API.
  await page.getByLabel('Sort diagrams').selectOption('name');
  await expect.poll(() => requests.at(-1)?.get('sort')).toBe('name');
  await page.getByRole('article', { name: 'Diagram 3', exact: true }).getByRole('button', { name: '#ops' }).click();
  await expect.poll(() => requests.at(-1)?.get('tag')).toBe('ops');
  expect(requests.at(-1)?.get('sort')).toBe('name');
  await expect(page.getByLabel('Filter by tag')).toHaveValue('ops');
  await expect(grid.getByRole('article')).toHaveCount(items.filter((item) => item.tags.includes('ops')).length);
  await page.getByLabel('Filter by tag').selectOption('');
  await expect.poll(() => requests.at(-1)?.has('tag')).toBe(false);
});

test('Use copy from the public gallery opens a new local document, not the shared copy', async ({ page }) => {
  const item = { ...publicItem(7, { title: 'Release plan' }), config: config('botanical') };
  await page.route('**/api/gallery?*', (route) => route.fulfill({ json: { items: [item], page: 1, limit: 24, hasMore: false } }));
  await page.route(`**/api/diagrams/${item.id}`, (route) => route.fulfill({ json: { item } }));
  await page.goto('/');
  // A shared copy from earlier in this tab does not receive the reused diagram.
  await page.goto('/gallery');
  await page.getByRole('article', { name: 'Release plan' }).getByRole('button', { name: 'Use copy' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(editor(page)).toHaveEditorText(item.code);
  expect(await stored(page)).toMatchObject({
    code: item.code, currentFileName: 'release-plan-copy.mmd', currentLocalDiagramId: null, mermaidConfig: { theme: 'botanical' },
  });
  await expect(page.getByText('Shared copy · Separate from your local draft.')).toHaveCount(0);
});

test('a thumbnail that failed for a transient reason renders on retry; a parse error stays failed', async ({ page }) => {
  const items = [
    publicItem(3, { title: 'Botanical flow' }),
    publicItem(5, { title: 'Broken', code: 'flowchart TD\n    A --> (((' }),
  ];
  await page.route('**/api/gallery?*', (route) => route.fulfill({ json: { items, page: 1, limit: 24, hasMore: false } }));
  // The first check of Mermaid's output throws a plain error, as an interrupted
  // render would; it is not a parse or policy error, so it must be retried.
  // (A failed chunk fetch is not used here: some Chromium versions remember a
  // failed dynamic import until reload, so it cannot recover in that browser.)
  await page.addInitScript(() => {
    const w = window as typeof window & { __throws: number; __hosts: number };
    w.__throws = 0;
    w.__hosts = 0;
    const parse = DOMParser.prototype.parseFromString;
    DOMParser.prototype.parseFromString = function (this: DOMParser, text: string, type: DOMParserSupportedType) {
      if (type === 'image/svg+xml' && w.__throws === 0) {
        w.__throws += 1;
        throw new Error('Render interrupted');
      }
      return parse.call(this, text, type);
    };
    new MutationObserver((records) => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node instanceof HTMLElement && node.dataset.flowcanvasRenderHost !== undefined) w.__hosts += 1;
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/gallery');
  const thumb = page.getByRole('article', { name: 'Botanical flow' }).locator('[data-thumbnail]');
  await expect(thumb).toHaveAttribute('data-thumbnail', 'ready', { timeout: 15_000 });
  const broken = page.getByRole('article', { name: 'Broken' });
  await expect(broken.locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'failed');
  await expect(broken).toContainText('Preview unavailable');
  // Past the 1 s and 3 s retry delays: one failed render, its retry, and one
  // render of the broken diagram, which is not retried.
  await page.waitForTimeout(4500);
  const counts = await page.evaluate(() => {
    const w = window as typeof window & { __throws: number; __hosts: number };
    return { throws: w.__throws, hosts: w.__hosts };
  });
  expect(counts).toEqual({ throws: 1, hosts: 3 });
  await expect(broken.locator('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'failed');
});
