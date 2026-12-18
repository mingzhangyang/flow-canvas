import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { fillEditor, waitForPreview } from './editor-helpers';

// utils/download.ts revokes the object URL in the same task as the anchor
// click. This holds the browser to that: each engine must already have taken
// the bytes, so the file is complete even though the URL is gone. The Firefox
// and WebKit projects run every @download test; this one states the contract.
type Probe = {
  live: Set<string>;
  clicks: { href: string; liveAfterTask: boolean }[];
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const g = window as typeof window & { __probe: Probe };
    const probe: Probe = { live: new Set(), clicks: [] };
    g.__probe = probe;
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (blob) => { const url = create(blob); probe.live.add(url); return url; };
    URL.revokeObjectURL = (url) => { probe.live.delete(url); revoke(url); };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      const href = this.href;
      click.call(this);
      // A microtask runs once the synchronous caller, including its finally, has returned.
      if (href.startsWith('blob:')) queueMicrotask(() => probe.clicks.push({ href, liveAfterTask: probe.live.has(href) }));
    };
  });
});

const editor = (page: Page) => page.getByRole('textbox', { name: 'Mermaid code editor' });
const svgButton = (page: Page) => page.getByRole('button', { name: 'Download as SVG' });
// A large diagram makes a slow, partial or late read of the blob more likely to show.
const source = 'flowchart TD\n' + Array.from({ length: 119 }, (_, i) => `N${i}[Node ${i}] --> N${i + 1}[Node ${i + 1}]`).join('\n');

async function download(page: Page, trigger: () => Promise<unknown>) {
  const before = await page.evaluate(() => (window as typeof window & { __probe: Probe }).__probe.clicks.length);
  const [file] = await Promise.all([page.waitForEvent('download'), trigger()]);
  expect(await file.failure()).toBeNull();
  const bytes = await readFile(await file.path());
  const clicks = await page.evaluate(() => (window as typeof window & { __probe: Probe }).__probe.clicks);
  expect(clicks.slice(before)).toEqual([{ href: expect.stringMatching(/^blob:/), liveAfterTask: false }]);
  return { name: file.suggestedFilename(), bytes };
}

test('downloads stay complete when the object URL is revoked right after the click', { tag: '@download' }, async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await fillEditor(editor(page), source);
  // FC3.2: on a slow runner this diagram may pause live preview; render it then.
  await waitForPreview(page);

  const saved = await download(page, () => page.keyboard.press('ControlOrMeta+KeyS'));
  expect(saved.name).toBe('untitled.mmd');
  expect(saved.bytes.toString()).toBe(source);

  const svg = await download(page, () => svgButton(page).click());
  expect(svg.name).toMatch(/\.svg$/);
  const text = svg.bytes.toString();
  expect(text.trimEnd()).toMatch(/<\/svg>$/);
  expect(text).toContain('Node 0');
  expect(text).toContain('Node 119');

  const png = await download(page, () => page.getByRole('button', { name: 'Download as PNG' }).click());
  expect(png.name).toMatch(/\.png$/);
  expect(png.bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  // A truncated file loses its final IEND chunk.
  expect(png.bytes.subarray(-8, -4).toString()).toBe('IEND');
  const size = await page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]));
    const result = [image.width, image.height];
    image.close();
    return result;
  }, png.bytes.toString('base64'));
  expect(size).toEqual([png.bytes.readUInt32BE(16), png.bytes.readUInt32BE(20)]);

  // Only the preview image may still hold an object URL.
  await expect(page.locator('body > a[download], [data-flowcanvas-render-host]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() =>
    (window as typeof window & { __probe: Probe }).__probe.live.size)).toBeLessThanOrEqual(1);
});
