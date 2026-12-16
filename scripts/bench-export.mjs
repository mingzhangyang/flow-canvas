import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { preview } from 'vite';

// Run against a fresh production build. No probes ship with the application.
const server = await preview({ preview: { host: '127.0.0.1', port: 4189, strictPort: true } });
let browser;
try {
  browser = await chromium.launch();
  console.log(process.version, browser.version());
  const page = await browser.newPage();
  await page.addInitScript(() => {
    document.addEventListener('click', event => {
      if (event.target.closest('button[aria-label^="Download as"]')) performance.mark('begin');
      if (event.target.matches('a[download]')) performance.mark('download');
    }, true);
  });
  await page.goto('http://127.0.0.1:4189');
  const editor = page.getByRole('textbox', { name: 'Mermaid code editor' });
  const rows = [];
  for (const nodes of [6, 40, 120]) {
    const edges = Array.from({ length: nodes - 1 }, (_, i) => `N${i} --> N${i + 1}`);
    await editor.fill(['flowchart TD', ...edges].join('\n'));
    await page.waitForFunction(() => document.querySelector('button[aria-label="Download as SVG"]:enabled'));
    for (const format of ['SVG', 'PNG']) {
      const button = page.getByRole('button', { name: 'Download as ' + format });
      const samples = [];
      let pixels = 0;
      for (let i = 0; i < 4; i++) {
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
      const median = key => samples.map(s => s[key]).sort((a, b) => a - b)[1];
      rows.push({ nodes, format, medianMs: +median('ms').toFixed(1), bytes: median('bytes'), pixels });
    }
  }
  console.table(rows);
} finally {
  await browser?.close();
  await server.close();
}
