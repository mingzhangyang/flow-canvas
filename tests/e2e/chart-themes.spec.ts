import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { chooseExport, exportMenu, openExportMenu, transparentSwitch } from './editor-helpers';

// FC4.1: art-direction chart themes, export ground and reduced motion.

const DRAFT_KEY = 'flowcanvas.draft.v2';
const EXPORT_KEY = 'flowcanvas.export.v1';
const code = 'flowchart TD\n    A[Start] -->|go| B{Choice}\n    B --> C[Done]';
const THEMES = [
  { value: 'editorial', label: /^Editorial/, ground: '#ffffff', border: '#111111' },
  { value: 'blueprint', label: /^Blueprint/, ground: '#0b3d91', border: '#cfe2ff' },
  { value: 'botanical', label: /^Botanical/, ground: '#f4f7f1', border: '#4f7a4a' },
  { value: 'midnight', label: /^Midnight/, ground: '#0e1116', border: '#5f719a' },
] as const;

async function seed(page: Page, theme: string, exportSettings?: object) {
  await page.addInitScript(([key, draft, exportKey, settings]) => {
    if (sessionStorage.getItem('fc41-seeded')) return;
    sessionStorage.setItem('fc41-seeded', '1');
    localStorage.setItem(key, draft);
    if (settings) localStorage.setItem(exportKey, settings);
  }, [DRAFT_KEY, JSON.stringify({
    v: 2, code, currentFileName: 'themes.mmd', currentLocalDiagramId: null, localDiagramRevision: null,
    lastSavedAt: null, isDirty: true, configDirty: false,
    mermaidConfig: { theme, securityLevel: 'strict', fontFamily: 'inherit', htmlLabels: true },
  }), EXPORT_KEY, exportSettings ? JSON.stringify(exportSettings) : null] as const);
}

async function previewSvg(page: Page) {
  const image = page.getByTestId('diagram-image');
  await expect(image).toBeVisible();
  // The image URL is revoked when a new render replaces it; read it again then.
  return image.evaluate(async (img: HTMLImageElement) => fetch(img.src).then((r) => r.text(), () => ''));
}

test('each art theme is selectable, renders on its ground and is restored after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  await page.getByRole('tab', { name: 'Config' }).click();
  for (const theme of THEMES) {
    // FC4.4: the theme picker is a radio group of swatches.
    await page.getByRole('radio', { name: theme.label }).check();
    const image = page.getByTestId('diagram-image');
    await expect(image).toHaveAttribute('data-ground', theme.ground);
    await expect.poll(async () => (await previewSvg(page)).toLowerCase()).toContain(theme.border);
    await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null')?.mermaidConfig.theme, DRAFT_KEY))
      .toBe(theme.value);
  }
  await page.reload();
  await expect(page.getByTestId('diagram-image')).toHaveAttribute('data-ground', '#0e1116');
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(page.getByRole('radio', { name: /^Midnight/ })).toBeChecked();
});

test('art theme styles load as their own chunk with the theme CSS, curve and sizes', async ({ page }) => {
  await seed(page, 'blueprint');
  await page.goto('/');
  const svg = await previewSvg(page);
  expect(svg).toMatch(/stroke-dasharray:\s*6 4/);
  expect(svg).toMatch(/font-size:\s*12px/);
  expect(svg).toContain('ui-monospace');
  // A step curve draws only horizontal and vertical segments.
  const paths = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    return [...doc.querySelectorAll('.flowchart-link')].map((path) => path.getAttribute('d') ?? '');
  }, svg);
  expect(paths.length).toBeGreaterThan(0);
  for (const d of paths) expect(d).not.toMatch(/[CQ]/);
});

test('SVG export is on the theme ground by default and transparent when chosen', { tag: '@download' }, async ({ page }) => {
  await seed(page, 'blueprint');
  await page.goto('/');
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  const exportSvg = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'),
      chooseExport(page, 'Download SVG')]);
    return (await readFile((await download.path())!)).toString('utf8');
  };
  const grounded = await exportSvg();
  expect(grounded).toMatch(/<svg[^>]*>\s*<rect[^>]*data-flowcanvas-ground=""[^>]*style="fill:#0b3d91;stroke:none"/);

  // FC4.3: the preference is in the Export menu, and only there.
  await page.getByRole('tab', { name: 'Config' }).click();
  await expect(page.getByText('Transparent background')).toHaveCount(0);
  await openExportMenu(page);
  const transparent = transparentSwitch(page);
  await expect(transparent).toHaveAttribute('aria-checked', 'false');
  await transparent.click();
  await expect(transparent).toHaveAttribute('aria-checked', 'true');
  // A preference, not a command: the menu stays open.
  await expect(exportMenu(page)).toBeVisible();
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), EXPORT_KEY)).toBe('{"v":1,"transparent":true}');
  expect(await exportSvg()).not.toContain('data-flowcanvas-ground');

  await page.reload();
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  await openExportMenu(page);
  await expect(transparentSwitch(page)).toHaveAttribute('aria-checked', 'true');
  expect(await exportSvg()).not.toContain('data-flowcanvas-ground');
});

for (const transparent of [false, true]) {
  test(`PNG export of a dark art theme is ${transparent ? 'transparent' : 'on its ground'}`, { tag: '@download' }, async ({ page }) => {
    await seed(page, 'midnight', { v: 1, transparent });
    await page.goto('/');
    await expect(page.getByTestId('diagram-image')).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'),
      chooseExport(page, 'Download PNG')]);
    const bytes = await readFile((await download.path())!);
    const edges = await page.evaluate(async (data) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      image.close();
      const [w, h] = [canvas.width - 1, canvas.height - 1];
      const mid = (n: number) => Math.floor(n / 2);
      // Four corners and the middle of each edge, so a one-sided gap shows.
      const points = [[0, 0], [w, 0], [0, h], [w, h], [mid(w), 0], [mid(w), h], [0, mid(h)], [w, mid(h)]];
      return points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]);
    }, bytes.toString('base64'));
    const expected = transparent ? [0, 0, 0, 0] : [0x0e, 0x11, 0x16, 255];
    expect(edges).toEqual(Array(8).fill(expected));
  });
}

test('the export ground keeps the static SVG boundary', async ({ page }) => {
  test.skip(process.env.FLOW_CANVAS_E2E_PREVIEW === '1', 'Direct source-module import requires Vite dev.');
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const modulePath = '/src/utils/mermaid-security.ts';
    const { validateStaticSvg, withSvgGround } = await import(modulePath);
    const svg = validateStaticSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="-8 -4 100 50"><rect width="10" height="10"/></svg>');
    const rejected = ['red', '#fff', '#0b3d91;x', 'url(#a)', '#0b3d91" onload="x'].map((color) => {
      try { withSvgGround(svg, color); return false; } catch { return true; }
    });
    const grounded = withSvgGround(svg, '#0B3D91');
    const root = new DOMParser().parseFromString(grounded, 'image/svg+xml').documentElement;
    const first = root.firstElementChild!;
    return {
      rejected,
      revalidated: validateStaticSvg(grounded) === grounded,
      first: [first.localName, first.getAttribute('x'), first.getAttribute('y'), first.getAttribute('width'), first.getAttribute('height'), first.getAttribute('style')],
      count: root.children.length,
    };
  });
  expect(result.rejected).toEqual(Array(5).fill(true));
  expect(result.revalidated).toBe(true);
  expect(result.first).toEqual(['rect', '-108', '-54', '300', '150', 'fill:#0B3D91;stroke:none']);
  expect(result.count).toBe(2);
});

test('reduced motion turns off app animations and transitions', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByTestId('diagram-image')).toBeVisible();
  const durations = await page.evaluate(() => [...document.querySelectorAll('.mermaid-wrapper, [data-testid="preview-progress"], .animate-spin')]
    .map((element) => getComputedStyle(element))
    .flatMap((style) => [style.transitionDuration, style.animationDuration])
    .flatMap((value) => value.split(',').map((part) => Number.parseFloat(part) * (part.trim().endsWith('ms') ? 1 : 1000))));
  expect(durations.length).toBeGreaterThan(0);
  for (const ms of durations) expect(ms).toBeLessThan(1);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const normal = await page.getByTestId('preview-progress').evaluate((element) => getComputedStyle(element).transitionDuration);
  expect(normal).toBe('0.3s');
});
