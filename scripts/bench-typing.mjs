// Typing with pauses on large diagrams (FC2.5 finding 1): baseline for FC3.2.
// Mermaid renders in one long main-thread task. A key typed while it runs
// waits until it ends. This types the way people do, a few keys and then a
// short pause, and records:
//   render    Mermaid execution (initialize + render) of a single settled render
//   starts    Mermaid executions started by the typing pattern, including the final one
//   delay     keydown event timestamp -> keydown capture listener: how long each
//             key waited for the main thread
//   blocked   keys that waited more than 100 ms
//   paused    FC3.2 paused live preview after the pattern; the final render was
//             then started with Render now (still counted in starts)
// The same script runs on revisions before FC3.2, where nothing pauses.
// Builds a temporary production SPA; only this build gets two performance marks
// around Mermaid execution. No source, config or SVG enters the trace.
import { build, preview } from 'vite';
import { chromium } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const arg = (name, fallback) => {
  const index = process.argv.indexOf(name);
  return index > 0 ? Number(process.argv[index + 1]) : fallback;
};
const rounds = arg('--rounds', 3);
const throttle = arg('--throttle', 1);
assert.ok(Number.isInteger(rounds) && rounds > 0, '--rounds needs a positive integer');
assert.ok(throttle >= 1, '--throttle needs a rate of at least 1');
// Three keys 60 ms apart, then a 250 ms pause, six times. The pause is longer
// than the 150 ms from last key to render start, so each one can start a render.
const GROUPS = 6, GROUP_KEYS = 3, KEY_GAP = 60, PAUSE = 250;
const SIZES = [10, 40, 120, 250, 500];

const outDir = await mkdtemp(join(tmpdir(), 'fc-typing-'));
const probes = {
  name: 'bench-typing', enforce: 'pre',
  transform(source, id) {
    if (!id.endsWith('/src/utils/mermaid-render.ts')) return;
    const next = source
      .replace('mermaid.initialize(', "performance.mark('render-start');\n      mermaid.initialize(")
      .replace('const { svg } = await mermaid.render(id, source, host);',
        "const { svg } = await mermaid.render(id, source, host);\n      performance.mark('render-end');");
    assert.equal((next.match(/performance\.mark/g) || []).length, 2, 'bench-typing probes no longer match mermaid-render.ts');
    return next;
  },
};

// Labelled nodes, as real diagrams have; labels cost layout time.
const flow = n => 'flowchart TD\n' + Array.from({ length: n - 1 }, (_, i) => `N${i}[Node ${i}] --> N${i + 1}[Node ${i + 1}]`).join('\n');
const pick = (values, p) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  return sorted.length ? +sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)].toFixed(1) : null;
};

let browser, server;
try {
  await build({ plugins: [probes], build: { outDir }, logLevel: 'error' });
  server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4190, strictPort: true } });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  console.log(process.version, browser.version(), { rounds, throttle });
  const results = Object.fromEntries(SIZES.map(n => [n, { render: [], delay: [], starts: [], paused: 0 }]));
  for (let round = 0; round < rounds; round++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', e => console.error(e.message));
    if (throttle > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    }
    await page.addInitScript(() => {
      window.__delay = [];
      document.addEventListener('keydown', e => window.__delay.push(performance.now() - e.timeStamp), true);
    });
    await page.goto('http://127.0.0.1:4190');
    const editor = page.getByRole('textbox', { name: 'Mermaid code editor' });
    const isPaused = async () => (await page.getByTestId('preview-paused').count()) > 0;
    // Waits for an exportable preview; a paused preview (FC3.2) is rendered with Render now.
    const ready = async () => {
      const deadline = Date.now() + 180_000;
      for (;;) {
        if (await page.locator('button[aria-label="Download as SVG"]:enabled').count()) return;
        // While the requested render runs the button reads "Rendering…".
        const renderNow = page.getByRole('button', { name: 'Render now', exact: true });
        if (await renderNow.count()) {
          // It can turn into "Rendering…" between the check and the click.
          await renderNow.click({ timeout: 2000 }).catch(() => {});
          await editor.focus();
        }
        assert.ok(Date.now() < deadline, 'preview did not become ready');
        await page.waitForTimeout(50);
      }
    };
    const marks = () => page.evaluate(() => performance.getEntriesByType('mark').map(m => [m.name, m.startTime]));
    await ready();
    for (const n of SIZES) {
      console.log(round, 'flow' + n);
      const result = results[n];
      await editor.focus();
      await page.keyboard.press('Control+KeyA');
      await page.keyboard.insertText(flow(n));
      await ready();
      await page.waitForTimeout(300);
      // One settled render of a new line, measured alone.
      await page.evaluate(() => performance.clearMarks());
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      await ready();
      await page.waitForTimeout(300);
      const settled = await marks();
      const start = settled.findLast(([name]) => name === 'render-start')?.[1];
      const end = settled.findLast(([name]) => name === 'render-end')?.[1];
      result.render.push(end - start);

      await page.evaluate(() => { performance.clearMarks(); window.__delay = []; });
      for (let group = 0; group < GROUPS; group++) {
        for (let key = 0; key < GROUP_KEYS; key++) {
          await page.keyboard.type('x');
          await page.waitForTimeout(KEY_GAP);
        }
        await page.waitForTimeout(PAUSE);
      }
      const delays = await page.evaluate(() => window.__delay);
      assert.equal(delays.length, GROUPS * GROUP_KEYS, 'one keydown per key');
      result.delay.push(...delays);
      if (await isPaused()) result.paused++;
      // Includes the render after the last pause: the ideal is 1.
      await ready();
      result.starts.push((await marks()).filter(([name]) => name === 'render-start').length);
      await page.waitForTimeout(300);
    }
    await page.close();
  }
  console.table(SIZES.map(n => {
    const { render, delay, starts, paused } = results[n];
    return {
      nodes: n, chars: flow(n).length,
      renderP50: pick(render, 0.5), renderMax: pick(render, 1),
      startsP50: pick(starts, 0.5),
      delayP50: pick(delay, 0.5), delayP95: pick(delay, 0.95), delayMax: pick(delay, 1),
      blocked: `${delay.filter(d => d > 100).length}/${delay.length}`,
      paused: `${paused}/${rounds}`,
    };
  }));
} finally {
  await browser?.close();
  await server?.close();
  await rm(outDir, { recursive: true, force: true });
}
