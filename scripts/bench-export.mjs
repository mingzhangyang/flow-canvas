import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

// Run against a fresh production build. No probes ship with the application.
// FC2.5: --samples N (default 3) measured downloads per case, excluding each page's warmup.
const samplesArg = process.argv.indexOf('--samples');
const count = samplesArg > 0 ? Number(process.argv[samplesArg + 1]) : 3;
assert.ok(Number.isInteger(count) && count > 0, '--samples needs a positive integer');
const server = await preview({ preview: { host: '127.0.0.1', port: 4189, strictPort: true } });
let browser;
try {
  // CHROMIUM_PATH selects a preinstalled browser when it differs from the lockfile's build.
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  console.log(process.version, browser.version());
  // Chromium stops starting downloads after ten from one page, so measurements
  // rotate through fresh pages, each rendering its diagram first.
  async function open(code) {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      document.addEventListener('click', event => {
        if (event.target.closest('button[aria-label^="Download as"]')) performance.mark('begin');
        if (event.target.matches('a[download]')) performance.mark('download');
      }, true);
    });
    await page.goto('http://127.0.0.1:4189');
    await page.getByRole('textbox', { name: 'Mermaid code editor' }).fill(code);
    await page.waitForFunction(() => document.querySelector('button[aria-label="Download as SVG"]:enabled'));
    return page;
  }
  const rows = [];
  const chain = nodes => ['flowchart TD', ...Array.from({ length: nodes - 1 }, (_, i) => `N${i} --> N${i + 1}`)];
  // A wide fan-out stresses width rather than height.
  const wide = nodes => ['flowchart LR', 'N0 --> ' + Array.from({ length: nodes - 1 }, (_, i) => `N${i + 1}`).join(' & ')];
  for (const [shape, nodes] of [['chain', 6], ['chain', 40], ['chain', 120], ['wide', 61]]) {
    for (const format of ['SVG', 'PNG']) {
      const code = (shape === 'wide' ? wide : chain)(nodes).join('\n');
      const samples = [];
      let pixels = 0;
      // Each fresh page gets one uncounted warmup, then at most four measured
      // downloads, staying under Chromium's per-page limit.
      while (samples.length < count) {
        const page = await open(code);
        const button = page.getByRole('button', { name: 'Download as ' + format });
        for (let i = 0; i < 5 && samples.length < count; i++) {
          await page.evaluate(() => performance.clearMarks());
          const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
          const ms = await page.evaluate(() =>
            performance.getEntriesByName('download')[0].startTime - performance.getEntriesByName('begin')[0].startTime);
          const bytes = await readFile(await file.path());
          if (format === 'PNG') {
            assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
            pixels = bytes.readUInt32BE(16) * bytes.readUInt32BE(20);
            assert.ok(pixels > 0);
          } else {
            assert.match(bytes.toString(), new RegExp('N' + (nodes - 1) + '\\b'));
          }
          if (i) samples.push({ ms, bytes: bytes.length });
          await file.delete();
        }
        await page.close();
      }
      const sorted = key => samples.map(s => s[key]).sort((a, b) => a - b);
      const median = key => sorted(key)[Math.floor((count - 1) / 2)];
      const p95 = sorted('ms')[Math.min(count - 1, Math.ceil(count * 0.95) - 1)];
      rows.push({ shape, nodes, format, medianMs: +median('ms').toFixed(1), p95Ms: +p95.toFixed(1),
        bytes: median('bytes'), pixels });
    }
  }
  console.table(rows);
} finally {
  await browser?.close();
  await server.close();
}
