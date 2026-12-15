import { expect, test, type Page } from '@playwright/test';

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
  await expect(editor(page)).toHaveValue(normal);
  await expectStaticPreview(page);
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(page.getByText('All diagrams, including local files and shared copies, use strict rendering. Embedded configuration cannot change this policy.', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Font Family')).toHaveValue('inherit');
});

test('blocks source config overrides and recovers without changing source or the local draft', async ({ page }) => {
  const source = '---\nconfig:\n  securityLevel: loose\n---\n' + normal;
  await page.goto('/');
  await editor(page).fill('flowchart TD\nPrivate --> Draft');
  const storageKey = 'flowcanvas.draft.v2';
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), storageKey)).toContain('Private');
  const before = await page.evaluate((key) => localStorage.getItem(key), storageKey);
  await page.goto(share(source));
  await expect(editor(page)).toHaveValue(source);
  await expect(page.getByTestId('preview-error')).toContainText('Rendering blocked for safety');
  await expect(page.getByRole('button', { name: 'Download as SVG' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Download as PNG' })).toBeDisabled();
  await expect(page.locator('[data-flowcanvas-render-host]')).toHaveCount(0);
  await editor(page).fill(normal);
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
  await expect(editor(page)).toHaveValue(source);
  await expect(page.getByTestId('preview-error')).toContainText('Rendering blocked for safety');
  await expect(page.locator('[data-flowcanvas-render-host]')).toHaveCount(0);
  expect(remoteRequests).toBe(0);
  await editor(page).fill(normal);
  await expectStaticPreview(page);
});

test('valid rendered SVG can be downloaded without active hyperlinks or injected DOM', async ({ page }) => {
  await page.goto('/');
  await editor(page).fill(normal + '\nclick A "https://example.invalid/"');
  await expectStaticPreview(page);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download as SVG' }).click(),
  ]);
  const stream = await download.createReadStream();
  const parts: Buffer[] = [];
  for await (const part of stream) parts.push(Buffer.isBuffer(part) ? part : Buffer.from(part));
  const output = Buffer.concat(parts).toString('utf8');
  expect(output).toContain('<svg');
  expect(output).not.toMatch(/<script\b|\bonload\s*=|href\s*=\s*["']https?:/i);
});

test('static SVG validator rejects active elements, CSS resources and XML reinterpretation', async ({ page }) => {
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
