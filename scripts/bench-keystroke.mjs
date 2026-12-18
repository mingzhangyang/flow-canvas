// Per-keystroke cost of the editor (FC2.5 finding 2), before and after FC3.1.
// Builds a temporary production SPA with React's profiling build and three
// <Profiler> boundaries (whole app, editor panel, preview viewer), types into
// the editor one key at a time and records, for every input event:
//   handler   input event start -> end of dispatch (React commits synchronously here;
//             CodeMirror reads the DOM change in a microtask inside this span)
//   dispatch  keydown capture -> end of input dispatch: every listener and microtask of
//             the keystroke (keydown, keypress, beforeinput, input), the whole synchronous cost
//   frame     input event timestamp -> first task after the next animation frame
//   app/editor/viewer  React actualDuration summed over the keystroke's commits
//   first/second       app actualDuration of the first and second commit
//   share     first-commit actualDuration / baseDuration: 1.0 means every component re-rendered
//   after     commits from the end of the last key's window until the preview is ready:
//             FC3.1 syncs the text there (one commit), before it the render result only
// Event Timing is not used: headless Chromium reported ~160 ms presentation for
// every key regardless of work, so it does not describe the page.
// No application source changes. Only this temporary build is instrumented.
// The editor is found by role, so the same script measures the FC2.5 textarea
// and the FC3.1 CodeMirror editor; run it from each revision on one host.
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
const keys = arg('--keys', 20);
const interval = arg('--interval', 80);
assert.ok(Number.isInteger(rounds) && rounds > 0, '--rounds needs a positive integer');
assert.ok(throttle >= 1, '--throttle needs a rate of at least 1');
assert.ok(Number.isInteger(keys) && keys > 0 && keys <= 40, '--keys needs 1-40');
// FC2.5 debounced text 150 ms before rendering; FC3.1 syncs after 120 ms. A
// shorter interval keeps the sync and Mermaid out of the burst in both.
assert.ok(interval > 0 && interval < 120, '--interval must stay below the 120 ms editor sync');

const outDir = await mkdtemp(join(tmpdir(), 'fc-keystroke-'));
const onRender = '{(...a) => globalThis.__fcProfile?.(...a)}';
const wrap = (id, element) => `<Profiler id="${id}" onRender=${onRender}>${element}</Profiler>`;
function replaceOrFail(source, pattern, replacement, file) {
  const next = source.replace(pattern, replacement);
  assert.notEqual(next, source, `bench-keystroke probe no longer matches ${file}; update the probe`);
  return next;
}
const probes = {
  name: 'bench-keystroke', enforce: 'pre',
  transform(source, id) {
    const profiled = code => "import { Profiler } from 'react';\n" + code;
    if (id.endsWith('/src/main.tsx')) return profiled(replaceOrFail(source, '<App />', wrap('app', '<App />'), id));
    if (id.endsWith('/src/App.tsx')) {
      return profiled(replaceOrFail(source, /<EditorPanel[\s\S]*?\/>/, m => wrap('editor', m), id));
    }
    if (id.endsWith('/src/components/AppLayout.tsx')) {
      return profiled(replaceOrFail(source, /<MermaidViewer[\s\S]*?\/>/g, m => wrap('viewer', m), id));
    }
  },
};

const flow = n => 'flowchart TD\n' + Array.from({ length: n - 1 }, (_, i) => 'N' + i + ' --> N' + (i + 1)).join('\n');
const text = '%% typing benchmark keystrokes'.slice(0, keys);
const p50 = values => values[Math.floor((values.length - 1) / 2)];
// Nearest rank. With fewer than 20 samples this is the maximum.
const p95 = values => values[Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1)];
const fmt = v => v === undefined ? null : +v.toFixed(2);

let browser, server;
try {
  await build({
    plugins: [probes],
    // The production profiling build keeps Profiler timings; nothing else changes.
    resolve: { alias: [{ find: /^react-dom\/client$/, replacement: 'react-dom/profiling' }] },
    build: { outDir }, logLevel: 'error',
  });
  server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4189, strictPort: true } });
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  console.log(process.version, browser.version(), { rounds, throttle, keys, interval });
  const samples = [];
  const bursts = [];
  for (let round = 0; round < rounds; round++) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    page.on('pageerror', e => console.error(e.message));
    if (throttle > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    }
    await page.addInitScript(() => {
      const g = window;
      g.__keys = [];
      g.__commits = [];
      g.__long = [];
      g.__tasks = [];
      let current = null;
      g.__fcProfile = (id, phase, actual, base, start, commit) => {
        g.__commits.push({ id, phase, actual, base, commit, inEvent: current !== null });
      };
      document.addEventListener('keydown', () => { g.__tasks.push(performance.now()); }, true);
      document.addEventListener('input', e => {
        current = { start: performance.now(), stamp: e.timeStamp };
        g.__keys.push(current);
        const record = current;
        requestAnimationFrame(() => setTimeout(() => { record.frame = performance.now(); }));
      }, true);
      // Window bubble runs after React's root listener, including its sync commit.
      window.addEventListener('input', () => { if (current) current.handlerEnd = performance.now(); current = null; });
      new PerformanceObserver(list => g.__long.push(...list.getEntries().map(e => [e.startTime, e.duration])))
        .observe({ type: 'longtask', buffered: true });
    });
    await page.goto('http://127.0.0.1:4189');
    const editor = page.getByRole('textbox', { name: 'Mermaid code editor' });
    const svg = page.locator('button[aria-label="Download as SVG"]');
    await svg.waitFor();
    for (const size of [6, 40, 120]) {
      const scenario = 'flow' + size;
      console.log(round, scenario);
      await editor.fill(flow(size));
      await page.waitForFunction(() => document.querySelector('button[aria-label="Download as SVG"]:enabled'));
      await page.waitForTimeout(400);
      await editor.focus();
      await page.keyboard.press('Control+End');
      await page.keyboard.press('Enter');
      // The Enter edit renders too; keep its result out of the first key's window.
      await page.waitForTimeout(250);
      await page.waitForFunction(() => document.querySelector('button[aria-label="Download as SVG"]:enabled'));
      await page.waitForTimeout(400);
      await page.evaluate(() => { window.__keys = []; window.__commits = []; window.__long = []; window.__tasks = []; });
      for (const ch of text) {
        await page.keyboard.type(ch);
        await page.waitForTimeout(interval);
      }
      // Let the sync and the debounced render after the burst finish.
      await page.waitForTimeout(250);
      await page.waitForFunction(() => document.querySelector('button[aria-label="Download as SVG"]:enabled'));
      await page.waitForTimeout(200);
      const data = await page.evaluate(() => ({
        keys: window.__keys, commits: window.__commits, long: window.__long, tasks: window.__tasks,
      }));
      assert.equal(data.keys.length, text.length, `${scenario}: one input event per key`);
      assert.equal(data.tasks.length, text.length, `${scenario}: one keydown per key`);
      const last = data.keys.at(-1);
      const after = data.commits.filter(c => c.id === 'app' && c.commit >= last.start + 100);
      bursts.push({
        scenario, round, afterCommits: after.length, afterApp: after.reduce((total, c) => total + c.actual, 0),
        burstCommits: data.commits.filter(c => c.id === 'app' && c.commit >= data.keys[0].start && c.commit < last.start + 100).length,
      });
      assert.ok(data.commits.some(c => c.id === 'editor') && data.commits.some(c => c.id === 'viewer'), 'profilers fired');
      data.keys.forEach((key, i) => {
        // A keystroke owns commits until the next key, capped at 100 ms so a
        // debounced Mermaid render after the last key is never counted.
        const end = Math.min(data.keys[i + 1]?.start ?? Infinity, key.start + 100);
        const own = data.commits.filter(c => c.commit >= key.start && c.commit < end);
        const sum = id => own.filter(c => c.id === id).reduce((total, c) => total + c.actual, 0);
        const app = own.filter(c => c.id === 'app');
        samples.push({
          scenario, round,
          handler: key.handlerEnd - key.start,
          dispatch: key.handlerEnd - data.tasks[i],
          frame: key.frame - key.stamp,
          commits: app.length,
          syncCommits: own.filter(c => c.id === 'app' && c.inEvent).length,
          app: sum('app'), editor: sum('editor'), viewer: sum('viewer'),
          // A key without a commit costs no React render time.
          first: app[0]?.actual ?? 0, second: app[1]?.actual ?? 0,
          share: app[0] ? app[0].actual / app[0].base : NaN,
          long: data.long.filter(([s]) => s >= key.start && s < end).length,
        });
      });
      // Let the debounced render after the burst finish before the next scenario.
      await page.waitForFunction(() => document.querySelector('button[aria-label="Download as SVG"]:enabled'));
      await page.waitForTimeout(400);
    }
    await page.close();
  }
  const rows = [...new Set(samples.map(s => s.scenario))].map(scenario => {
    const group = samples.filter(s => s.scenario === scenario);
    const sorted = key => group.map(s => s[key]).filter(Number.isFinite).sort((a, b) => a - b);
    const stat = key => [fmt(p50(sorted(key))), fmt(p95(sorted(key)))];
    const [handlerP50, handlerP95] = stat('handler');
    const [dispatchP50, dispatchP95] = stat('dispatch');
    const [frameP50, frameP95] = stat('frame');
    const [appP50, appP95] = stat('app');
    const [editorP50, editorP95] = stat('editor');
    const [viewerP50, viewerP95] = stat('viewer');
    const [firstP50] = stat('first');
    const [secondP50] = stat('second');
    return {
      scenario, n: group.length,
      handlerP50, handlerP95, dispatchP50, dispatchP95, frameP50, frameP95, appP50, appP95, firstP50, secondP50,
      editorP50, editorP95, viewerP50, viewerP95,
      // Share is over keys that committed at all; NaN means none did.
      shareP50: fmt(p50(sorted('share'))),
      commitsMax: Math.max(...sorted('commits')), syncCommitsMin: Math.min(...sorted('syncCommits')),
      keysWithCommits: group.filter(s => s.commits > 0).length,
      longTasks: group.reduce((total, s) => total + s.long, 0),
    };
  });
  const burstRows = [...new Set(bursts.map(b => b.scenario))].map(scenario => {
    const group = bursts.filter(b => b.scenario === scenario);
    const sorted = key => group.map(b => b[key]).sort((a, b) => a - b);
    return {
      scenario, bursts: group.length,
      burstCommitsP50: p50(sorted('burstCommits')), afterCommitsP50: p50(sorted('afterCommits')),
      afterAppP50: fmt(p50(sorted('afterApp'))), afterAppP95: fmt(p95(sorted('afterApp'))),
    };
  });
  console.table(rows);
  console.table(burstRows);
  if (process.argv.includes('--json')) console.log(JSON.stringify({ rows, bursts: burstRows }));
} finally {
  await browser?.close();
  await server?.close();
  await rm(outDir, { recursive: true, force: true });
}
