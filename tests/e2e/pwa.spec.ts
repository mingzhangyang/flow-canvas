import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test, type BrowserContext, type Page } from '@playwright/test';
import { editor, expect, fillEditor } from './editor-helpers';

// FC4.4: the installable app and its offline shell. The service worker exists
// only in production builds, so these tests run against `vite preview`:
//   npm run build && FLOW_CANVAS_E2E_PREVIEW=1 npx playwright test pwa
// Against the dev server they are skipped.

test.skip(process.env.FLOW_CANVAS_E2E_PREVIEW !== '1', 'needs the production build (FLOW_CANVAS_E2E_PREVIEW=1)');
test.use({ serviceWorkers: 'allow', viewport: { width: 1280, height: 800 } });

const image = (page: Page) => page.getByTestId('diagram-image');

/** Waits until a service worker controls the page, reloading once if needed. */
async function controlled(page: Page) {
  await page.goto('/');
  await expect(image(page)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
    await page.reload();
    await expect(image(page)).toBeVisible();
  }
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
}

async function goOffline(context: BrowserContext) {
  await context.setOffline(true);
}

test('the manifest, icons and iOS tags are served', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/manifest.webmanifest');
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ short_name: 'FlowCanvas', start_url: '/', scope: '/', display: 'standalone' });
  for (const icon of manifest.icons) {
    const response = await request.get(icon.src);
    expect(response.ok(), icon.src).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');
  }
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content', 'yes');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'FlowCanvas');
  expect((await request.get('/icons/apple-touch-icon.png')).ok()).toBe(true);
  // The CSP from FC1.3 is still the first thing in <head>.
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("script-src 'self' https://static.cloudflareinsights.com;");
  expect(csp).toContain("worker-src 'self' blob:");
});

test('after one visit the app opens and renders offline, including lazy diagram types', async ({ page, context }) => {
  await controlled(page);
  await goOffline(context);
  try {
    await page.reload();
    await expect(image(page)).toBeVisible();
    // A diagram type whose renderer is a separate lazy chunk.
    await fillEditor(editor(page), 'sequenceDiagram\n  Alice->>Bob: Offline?\n  Bob-->>Alice: Yes');
    await expect(page.getByTestId('preview-error')).toHaveCount(0);
    await expect.poll(async () => (await image(page).getAttribute('src')) ?? '').toMatch(/^blob:/);
    await expect(page.locator('[data-can-export="true"]')).toHaveCount(1);
    // Deep links fall back to the cached app shell too.
    await page.goto('/about');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});

test('API and gallery responses are never cached or served by the service worker', async ({ page, context }) => {
  await controlled(page);
  let apiHits = 0;
  await page.route('**/api/gallery?*', async (route) => {
    apiHits += 1;
    const item = {
      id: 'live-1', title: `Live ${apiHits}`, description: '', tags: [], previewCode: 'flowchart TD',
      code: 'flowchart TD\n  A --> B', createdAt: 1, updatedAt: 1,
    };
    await route.fulfill({ json: { items: [item], page: 1, limit: 24, hasMore: false } });
  });
  await page.goto('/gallery');
  await expect(page.getByText('Live 1')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Live 2')).toBeVisible();
  expect(apiHits).toBe(2);

  const cached = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    }
    return urls;
  });
  expect(cached.length).toBeGreaterThan(20);
  expect(cached.filter((url) => url.startsWith('/api/'))).toEqual([]);

  // Offline, the gallery page opens but its data request fails instead of
  // showing an old list.
  await page.unroute('**/api/gallery?*');
  await goOffline(context);
  try {
    const failed = page.waitForEvent('requestfailed', (request) => request.url().includes('/api/gallery'));
    await page.reload();
    await failed;
    await expect(page.getByText('Live 2')).toHaveCount(0);
  } finally {
    await context.setOffline(false);
  }
});

test.describe('visit statistics', () => {
  // The public address is answered with the local build, so no test reaches the real site.
  test.use({ serviceWorkers: 'block' });
  const beacon = 'https://static.cloudflareinsights.com/beacon.min.js';
  const tags = (page: Page) => page.locator('script[data-cf-beacon]');

  /** Opens the public address; `inserted` goes into the page as Cloudflare's own script would. */
  async function openPublicSite(page: Page, baseURL: string, inserted = '') {
    const requests: string[] = [];
    await page.route('https://static.cloudflareinsights.com/**', async (route) => {
      requests.push(route.request().url());
      await route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: '' });
    });
    await page.route('https://flow.orangely.xyz/**', async (route) => {
      const { pathname, search } = new URL(route.request().url());
      const response = await route.fetch({ url: new URL(pathname + search, baseURL).href });
      if (route.request().resourceType() !== 'document') return route.fulfill({ response });
      await route.fulfill({ response, body: (await response.text()).replace('</body>', `${inserted}</body>`) });
    });
    await page.goto('https://flow.orangely.xyz/');
    await expect(image(page)).toBeVisible();
    return requests;
  }

  test('a page without the script of Cloudflare, such as the cached one, adds it once', async ({ page, baseURL }) => {
    const requests = await openPublicSite(page, baseURL!);
    await expect(tags(page)).toHaveCount(1);
    await expect(tags(page)).toHaveAttribute(
      'data-cf-beacon',
      /^\{"token":"[0-9a-f]{32}","send":\{"to":"\/cdn-cgi\/rum"\}\}$/,
    );
    // The CSP lets it load.
    await expect.poll(() => requests).toEqual([beacon]);
  });

  test('a page where Cloudflare added the script is not counted twice', async ({ page, baseURL }) => {
    const inserted = `<script type="module" src="${beacon}/v1" data-cf-beacon='{"version":"1","token":"x"}' crossorigin="anonymous"></script>`;
    const requests = await openPublicSite(page, baseURL!, inserted);
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
    await expect(tags(page)).toHaveCount(1);
    expect(requests).toEqual([`${beacon}/v1`]);
  });

  test('other addresses, such as previews, are not counted', async ({ page }) => {
    await page.goto('/');
    await expect(image(page)).toBeVisible();
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 500)));
    await expect(tags(page)).toHaveCount(0);
  });
});

test.describe('updates', () => {
  // Changes dist/sw.js on disk to stand in for a new deployment.
  test.describe.configure({ mode: 'serial' });

  test('a new version waits for the user, then Reload switches to it and keeps the draft', async ({ page }) => {
    await controlled(page);
    await fillEditor(editor(page), 'flowchart LR\n  Keep --> Me');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('flowcanvas.draft.v2') ?? '')).toContain('Keep --> Me');
    const before = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);

    const swPath = path.resolve('dist/sw.js');
    const original = await readFile(swPath, 'utf8');
    await writeFile(swPath, `${original}\n// next deployment ${Date.now()}\n`);
    try {
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
      const prompt = page.getByTestId('update-prompt');
      await expect(prompt).toBeVisible({ timeout: 20_000 });
      await expect(prompt.getByRole('status')).toContainText('A new version is ready');
      // Nothing happens until the user chooses.
      await page.waitForTimeout(500);
      await expect(prompt).toBeVisible();

      await prompt.getByRole('button', { name: 'Later' }).click();
      await expect(prompt).toHaveCount(0);

      // The prompt comes back on the next visit while the update still waits.
      await page.reload();
      await expect(page.getByTestId('update-prompt')).toBeVisible({ timeout: 20_000 });
      const reloaded = page.waitForEvent('load');
      await page.getByTestId('update-prompt').getByRole('button', { name: 'Reload' }).click();
      await reloaded;
      await expect(image(page)).toBeVisible();
      await expect(editor(page)).toHaveEditorText('flowchart LR\n  Keep --> Me');
      await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(before);
      await expect.poll(() => page.evaluate(async () => !(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true);
      await expect(page.getByTestId('update-prompt')).toHaveCount(0);
    } finally {
      await writeFile(swPath, original);
    }
  });

  // PR #20 review: windows on the same route share one draft key, so the
  // update must never reload a window the user did not choose Reload in.
  test('Reload updates only its own window; other windows keep their page and offer to reload', async ({ page, context }) => {
    await controlled(page);
    const other = await context.newPage();
    await other.goto('/');
    await expect(image(other)).toBeVisible();
    await expect.poll(() => other.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // Survives only if this window is not reloaded.
    await other.evaluate(() => { (window as typeof window & { __sameDocument?: boolean }).__sameDocument = true; });

    const swPath = path.resolve('dist/sw.js');
    const original = await readFile(swPath, 'utf8');
    await writeFile(swPath, `${original}\n// next deployment ${Date.now()}\n`);
    try {
      await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
      await expect(page.getByTestId('update-prompt')).toBeVisible({ timeout: 20_000 });
      await expect(other.getByTestId('update-prompt')).toBeVisible({ timeout: 20_000 });

      const reloaded = page.waitForEvent('load');
      await page.getByTestId('update-prompt').getByRole('button', { name: 'Reload' }).click();
      await reloaded;
      await expect(image(page)).toBeVisible();
      await expect(page.getByTestId('update-prompt')).toHaveCount(0);

      // The other window was taken over by the new version but not reloaded.
      const otherPrompt = other.getByTestId('update-prompt');
      await expect(otherPrompt).toContainText('FlowCanvas was updated in another window.', { timeout: 20_000 });
      await other.waitForTimeout(1000);
      expect(await other.evaluate(() => (window as typeof window & { __sameDocument?: boolean }).__sameDocument)).toBe(true);
      // Its Reload now just reloads.
      const otherReloaded = other.waitForEvent('load');
      await otherPrompt.getByRole('button', { name: 'Reload' }).click();
      await otherReloaded;
      await expect(image(other)).toBeVisible();
      await expect(other.getByTestId('update-prompt')).toHaveCount(0);
    } finally {
      await writeFile(swPath, original);
      await other.close();
    }
  });
});
