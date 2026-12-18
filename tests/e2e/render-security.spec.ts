import { test, type Page } from '@playwright/test';
import { expect, fillEditor } from './editor-helpers';

const normal = 'flowchart TD\nA[Start] --> B[Finish]';
const config = { theme: 'forest', securityLevel: 'loose', fontFamily: 'Arial; color:red', htmlLabels: true };
const image = (page: Page) => page.getByTestId('diagram-image');
const editor = (page: Page) => page.getByRole('textbox', { name: 'Mermaid code editor' });
const share = (code: string, extra: object = {}) => '/?state=' + Buffer.from(JSON.stringify({ v: 2, code, config: { ...config, ...extra } })).toString('base64url');

async function expectStaticPreview(page: Page) {
  await expect(image(page)).toBeVisible();
  await expect.poll(() => image(page).evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
  await expect(page.locator('.mermaid-wrapper svg, .mermaid-wrapper iframe')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeEnabled();
  await expect(page.getByTestId('preview-error')).toHaveCount(0);
}

test('legacy loose configuration is normalized on a shared URL and rendered as an inert image', async ({ page }) => {
  await page.goto(share(normal, { secure: [], themeCSS: 'body{display:none}', dompurifyConfig: { ADD_TAGS: ['script'] } }));
  await expect(editor(page)).toHaveEditorText(normal);
  await expectStaticPreview(page);
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(page.getByText('All diagrams, including local files and shared copies, use strict rendering. Embedded configuration cannot change this policy.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Font Family')).toHaveValue('inherit');
});

test('blocks source config overrides and recovers without changing source or the local draft', async ({ page }) => {
  const source = '---\nconfig:\n  securityLevel: loose\n---\n' + normal;
  await page.goto('/');
  await fillEditor(editor(page), 'flowchart TD\nPrivate --> Draft');
  const storageKey = 'flowcanvas.draft.v2';
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), storageKey)).toContain('Private');
  const before = await page.evaluate((key) => localStorage.getItem(key), storageKey);
  await page.goto(share(source));
  await expect(editor(page)).toHaveEditorText(source);
  await expect(page.getByTestId('preview-error')).toContainText('Rendering blocked for safety');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeDisabled();
  await expect(page.locator('[data-flowcanvas-render-host]')).toHaveCount(0);
  await fillEditor(editor(page), normal);
  await expectStaticPreview(page);
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(before);
});

test('permanent gallery share cannot load remote HTML images or elevate security', async ({ page }) => {
  let remoteRequests = 0;
  await page.route('https://example.invalid/**', async (route) => {
    remoteRequests += 1;
    await route.abort();
  });
  const source = 'flowchart TD\nA["<img src=https://example.invalid/pixel>"] --> B';
  await page.route('**/api/diagrams/shared-123', (route) => route.fulfill({ json: { item: {
    id: 'shared-123', title: 'Shared security', description: '', tags: [], code: source,
    config, createdAt: 1, updatedAt: 1,
  } } }));
  await page.goto('/d/shared-123');
  await expect(editor(page)).toHaveEditorText(source);
  await expect(page.getByTestId('preview-error')).toContainText('Rendering blocked for safety');
  await expect(page.locator('[data-flowcanvas-render-host]')).toHaveCount(0);
  expect(remoteRequests).toBe(0);
  await fillEditor(editor(page), normal);
  await expectStaticPreview(page);
});

test('valid rendered SVG can be downloaded without active hyperlinks or injected DOM', { tag: '@download' }, async ({ page }) => {
  // Production CSP allows blob images but disallows fetch(blob:). Retain
  // the original Blob in this test so the exact preview bytes can be compared.
  await page.addInitScript(() => {
    const blobs = new Map<string, Blob>();
    const create = URL.createObjectURL;
    URL.createObjectURL = value => {
      const url = create(value);
      if (value instanceof Blob) blobs.set(url, value);
      return url;
    };
    Object.defineProperty(window, 'previewBlobs', { value: blobs });
  });
  await page.goto('/');
  await fillEditor(editor(page), normal + '\nclick A "https://example.invalid/"');
  await expectStaticPreview(page);
  const downloadSvg = async () => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download as SVG' }).click(),
    ]);
    const stream = await download.createReadStream();
    const parts: Buffer[] = [];
    for await (const part of stream) parts.push(Buffer.isBuffer(part) ? part : Buffer.from(part));
    return Buffer.concat(parts);
  };
  const verified = Buffer.from(await image(page).evaluate(async (node: HTMLImageElement) => {
    const { previewBlobs } = window as typeof window & { previewBlobs: Map<string, Blob> };
    return Array.from(new Uint8Array(await previewBlobs.get(node.src)!.arrayBuffer()));
  }));
  // FC4.1: by default the export is the verified preview plus one ground rect,
  // re-validated; with a transparent background it is the preview's exact bytes.
  const grounded = (await downloadSvg()).toString('utf8');
  const ground = /<rect x="[^"]*" y="[^"]*" width="[^"]*" height="[^"]*" data-flowcanvas-ground="" style="fill:#ffffff;stroke:none"\/>/g;
  expect(grounded.match(ground)).toHaveLength(1);
  // Re-validation re-serializes, which can reorder namespace attributes; compare
  // both documents through the same parser and serializer.
  const same = await page.evaluate(([a, b]) => {
    const canonical = (svg: string) => new XMLSerializer().serializeToString(new DOMParser().parseFromString(svg, 'image/svg+xml'));
    return canonical(a) === canonical(b);
  }, [grounded.replace(ground, ''), verified.toString('utf8')]);
  expect(same).toBe(true);
  await page.getByRole('tab', { name: 'Config' }).click();
  await page.getByRole('checkbox', { name: /Transparent background/ }).check();
  const bytes = await downloadSvg();
  expect(bytes.equals(verified)).toBe(true);
  for (const output of [grounded, bytes.toString('utf8')]) {
    expect(output).toContain('<svg');
    expect(output).not.toMatch(/<script\b|\bonload\s*=|href\s*=\s*["']https?:/i);
  }
});

test('static SVG validator rejects active elements, CSS resources and XML reinterpretation', async ({ page }) => {
  test.skip(process.env.FLOW_CANVAS_E2E_PREVIEW === '1', 'Direct source-module import requires Vite dev.');
  await page.goto('/');
  // Exercise the production validator in a real browser, independent of whether
  // Mermaid's own sanitizer already removes any of these fixtures.
  const result = await page.evaluate(async () => {
    const modulePath = '/src/utils/mermaid-security.ts';
    const { validateStaticSvg } = await import(modulePath);
    const wrap = (body: string, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
    const fixtures = [
      wrap('<script>0</script>'),
      wrap('<rect onclick="void 0"/>'),
      wrap('<image href="https://example.invalid/image"/>'),
      wrap('<style>rect{fill:url(https://example.invalid/image)}</style>'),
      wrap('<style>rect{fill:u\\72l(https://example.invalid/image)}</style>'),
      wrap('<use href="https://example.invalid/image#node"/>'),
      wrap('<foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src="https://example.invalid/image"></div></foreignObject>'),
      wrap('<set attributeName="href" to="javascript:void 0"/>'),
      wrap('<use href="#node"/>', 'xml:base="https://example.invalid/"'),
      '<svg xmlns="http://example.invalid/"><rect/></svg>',
      wrap('<rect/>') + '<img src="https://example.invalid/image">',
    ];
    const blocked = fixtures.map((source) => {
      try { validateStaticSvg(source); return false; } catch { return true; }
    });
    const valid = validateStaticSvg(wrap('<defs><marker id="arrow"><path d="M0 0L5 5"/></marker></defs><style>path{marker-end:url(#arrow)}</style><foreignObject width="100" height="50"><div xmlns="http://www.w3.org/1999/xhtml">Hello<br>world</div></foreignObject><a href="https://example.invalid/">Link</a>', 'viewBox="0 0 100 50"'));
    const url = URL.createObjectURL(new Blob([valid], { type: 'image/svg+xml' }));
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { blocked, valid, width: img.naturalWidth };
    } finally { URL.revokeObjectURL(url); }
  });
  expect(result.blocked).toEqual(Array(11).fill(true));
  expect(result.valid).not.toContain('https://example.invalid/');
  expect(result.valid).toContain('url(#arrow)');
  expect(result.width).toBeGreaterThan(0);
});

test('blocks image metadata before any same-origin or external image request', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/security-pixel.png', async (route) => {
    requests.push(route.request().url());
    await route.abort();
  });
  await page.goto('/');
  await fillEditor(editor(page), normal);
  await expectStaticPreview(page);
  for (const metadata of [
    '@{img: "/security-pixel.png"}',
    '@{"img": "/security-pixel.png"}',
    "@{'img': '/security-pixel.png'}",
    '@{\n  "img": "/security-pixel.png"\n}',
    '@{"\\x69mg": "https://example.invalid/security-pixel.png"}',
  ]) {
    await fillEditor(editor(page), normal + '\nA' + metadata);
    await expect(page.getByTestId('preview-error')).toContainText('Extended node/edge metadata');
    await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeDisabled();
    await expect(page.locator('[data-flowcanvas-render-host]')).toHaveCount(0);
    await fillEditor(editor(page), normal);
    await expectStaticPreview(page);
  }
  expect(requests).toEqual([]);
});

test('rejects oversized diagrams instead of exporting Mermaid fallback output', async ({ page }) => {
  await page.goto('/');
  const prefix = normal + '\n%% ';
  const exact = prefix + 'x'.repeat(50_000 - prefix.length);
  await fillEditor(editor(page), exact);
  await expectStaticPreview(page);
  await fillEditor(editor(page), 'flowchart TD\nA[' + 'x'.repeat(50_000) + ']');
  await expect(page.getByTestId('preview-error')).toContainText('The diagram is too large');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeDisabled();
  await fillEditor(editor(page), normal);
  await expectStaticPreview(page);
});

test('normalizes legacy IndexedDB settings and commits only validated font input', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async ({ code, config }) => {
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
        tx.objectStore('diagrams').put({ id: 'legacy', title: 'Legacy fixture', description: '', tags: [], code, config, createdAt: 1, updatedAt: 1 });
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  }, { code: normal, config });
  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(editor(page)).toHaveEditorText(normal);
  await page.getByRole('tab', { name: 'Config' }).click();
  const font = page.getByLabel('Font Family');
  await expect(font).toHaveValue('inherit');
  await font.fill('"Fira Code", monospace');
  await font.press('Enter');
  await expect(font).toHaveValue('"Fira Code", monospace');
  await font.fill('Arial; color:red');
  await font.press('Enter');
  await expect(font).toHaveValue('inherit');
  await page.getByRole('tab', { name: 'Local' }).click();
  await page.getByRole('button', { name: 'Update Local' }).click();
  await expect(page.getByText('Saved "Legacy fixture" locally', { exact: true })).toBeVisible();
  const saved = await page.evaluate(async () => new Promise<unknown>((resolve, reject) => {
    const open = indexedDB.open('flowcanvas.local-gallery.v1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('diagrams', 'readonly').objectStore('diagrams').get('legacy');
      request.onsuccess = () => { db.close(); resolve(request.result.config); };
      request.onerror = () => { db.close(); reject(request.error); };
    };
  }));
  expect(saved).toEqual({ ...config, securityLevel: 'strict', fontFamily: 'inherit' });
  await page.reload();
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(page.getByLabel('Font Family')).toHaveValue('inherit');
});
