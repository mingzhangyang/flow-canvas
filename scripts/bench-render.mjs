import { renderCounts } from './render-metrics.mjs';
import { build, preview } from 'vite';
import { chromium } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const outDir = await mkdtemp(join(tmpdir(), 'fc-render-'));
const legacy = process.argv.includes('--fc22');
// FC2.5: more rounds give a usable p95. Three remains the default for quick runs.
const roundsArg = process.argv.indexOf('--rounds');
const rounds = roundsArg > 0 ? Number(process.argv[roundsArg + 1]) : 3;
assert.ok(Number.isInteger(rounds) && rounds > 0, '--rounds needs a positive integer');
// --throttle N slows the page's CPU N times through DevTools to approximate a constrained device.
const throttleArg = process.argv.indexOf('--throttle');
const throttle = throttleArg > 0 ? Number(process.argv[throttleArg + 1]) : 1;
assert.ok(throttle >= 1, '--throttle needs a rate of at least 1');
// Instrument only this temporary build. No source, config or SVG enters the trace.
const probes = {
  name: 'bench-only', enforce: 'pre',
  transform(source, id) {
    const mark = name => `performance.mark('${name}');\n`;
    if (id.endsWith(legacy ? '/MermaidViewer.tsx' : '/preview.ts')) {
      return source.replace('let cancelled = false;', mark('request') + 'let cancelled = false;')
        .replace('const controller = new AbortController();', mark('request') + 'const controller = new AbortController();')
        .replace('const svg = await renderMermaid', mark('ready') + 'const svg = await renderMermaid');
    }
    if (!id.endsWith('/mermaid-render.ts') && !id.endsWith('/render-queue.ts')) return;
    return source
      .replace('const source = prepare', mark('take') + 'const source = prepare')
      .replace("mermaidLoader = import", mark('load') + "mermaidLoader = import")
      .replace('const mermaid = await loadMermaid();', 'const mermaid = await loadMermaid();' + mark('loaded'))
      .replace('mermaid.initialize', mark('start') + 'mermaid.initialize')
      .replace('return isCancelled() ? null : validateStaticSvg(svg);', `
        ${mark('done')}
        if (window.hold) {
          const delay = window.hold;
          window.hold = 0;
          await new Promise(resolve => setTimeout(resolve, delay));
        }
        if (isCancelled()) { ${mark('discard')} return null; }
        ${mark('check')}
        const safe = validateStaticSvg(svg);
        ${mark('safe')}
        return safe;`)
      .replace('host.remove();', mark('end') + 'host.remove();')
      .replace('const result = renderTail.then(render);',
        mark('queue') + 'const result = renderTail.then(() => {performance.mark("leave"); return render();});')
      .replace('pending.add(', mark('queue') + 'pending.add(')
      .replaceAll('pending.delete(', mark('leave') + 'pending.delete(');
  },
};

let browser, server;
try {
  await build({ plugins: [probes], build: { outDir }, logLevel: 'error' });
  server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 4188, strictPort: true } });
  // CHROMIUM_PATH selects a preinstalled browser when it differs from the lockfile's build.
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  console.log(process.version, browser.version());
  const rows = [];
  for (let round = 0; round < rounds; round++) {
    const page = await browser.newPage();
    page.on('pageerror', e => console.error(e.message));
    if (throttle > 1) {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    }
    await page.addInitScript(() => {
      // Main-thread tasks over 50 ms, as reported by the browser.
      window.__long = [];
      window.__longObserver = new PerformanceObserver(list => window.__long.push(...list.getEntries().map(e => e.duration)));
      window.__longObserver.observe({ type: 'longtask', buffered: true });
      document.addEventListener('input', () => performance.mark('input'), true);
      document.addEventListener('load', e => {
        if (e.target.matches?.('.mermaid-wrapper img')) performance.mark('image');
      }, true);
    });
    // FC3.1 replaced the textarea with CodeMirror; find the editor by role.
    const editor = page.getByRole('textbox', { name: 'Mermaid code editor' });
    const flow = n => 'flowchart TD\n' + Array.from({length:n-1}, (_,i) => 'N'+i+' --> N'+(i+1)).join('\n');
    const fill = code => editor.fill(code);
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    async function sample(name, act, outcome = 'image') {
      if (name !== 'cold') await page.evaluate(() => { performance.clearMarks(); window.__long = []; });
      console.log(round,name);
      await act();
      if (outcome === 'image') await page.waitForFunction(() =>
        performance.getEntriesByName('image').at(-1)?.startTime >
          (performance.getEntriesByName('request').at(-1)?.startTime ?? 0) &&
        document.querySelector('button[aria-label="Download as SVG"]:enabled'));
      else if (outcome === 'error') await page.getByTestId('preview-error').waitFor();
      else await pause(350);
      const events = await page.evaluate(() => performance.getEntriesByType('mark').map(m => [m.name,m.startTime]));
      const times = key => events.filter(([k]) => k === key).map(([,t]) => t);
      const last = key => times(key).at(-1);
      const counts = renderCounts(events);
      // Observer callbacks are delivered asynchronously. takeRecords drains
      // entries already queued for completed tasks instead of racing a timer.
      const long = await page.evaluate(() => {
        window.__long.push(...window.__longObserver.takeRecords().map(e => e.duration));
        return window.__long;
      });
      const { requests, starts } = counts;
      const row = {name, ...counts,
        load:last('loaded')-last('load'), debounce:last('ready')-last('request'),
        wait:last('take')-last('ready'), execute:last('done')-last('start'),
        validate:last('safe')-last('check'), preview:last('image')-(last('input') ?? last('request')),
        navigation:name === 'cold' ? last('image') : NaN,
        longTasks:long.length, longMax:long.length ? Math.max(...long) : 0};
      if (outcome === 'image') assert.ok(row.validate >= 0 && row.execute >= 0 && requests && starts);
      if (outcome === 'idle') assert.equal(requests,0);
      assert.ok(row.active <= 1 && (legacy || row.pending <= 1));
      if (name === 'cold') assert.ok(row.load > 0);
      if (name === 'switch' || name === 'backlog') assert.equal(row.discarded, 1);
      if (outcome === 'image') assert.ok(row.wait >= 0 && row.debounce >= 0);
      rows.push(row);
    }
    await sample('cold', () => page.goto('http://127.0.0.1:4188'));
    for (const size of [6,40,120]) await sample('flow'+size, () => fill(flow(size)));
    await sample('wide60', () => fill('flowchart LR\nR --> ' + Array.from({length:60}, (_,i) => 'C'+i).join(' & ')));
    await sample('sequence', () => fill('sequenceDiagram\nAlice->>Bob: Hello\nBob-->>Alice: Hi'));
    await sample('class', () => fill('classDiagram\nAnimal <|-- Duck'));
    for (const [name,count,interval] of [['rapid',15,20],['sustained',40,80]]) {
      await sample(name, async () => {
        for (let i=0;i<count;i++) {
          if (i) await pause(interval);
          await fill(flow(6)+'\nN5 --> '+name+i);
        }
      });
    }
    await sample('metadata', async () => {
      for (let i=0;i<4;i++) await page.keyboard.press('Control+s');
    }, 'idle');
    for (let i=0;i<2;i++) {
      await sample('invalid', () => fill('flowchart TD\nA[broken'), 'error');
      await sample('recover', () => fill(flow(6+i)));
    }
    for (const name of ['switch','backlog']) {
      await sample(name, async () => {
        await page.evaluate(() => { window.hold = 1600; });
        await fill(flow(9));
        await page.waitForFunction(() => performance.getEntriesByName('done').length);
        if (name === 'switch') {
          await page.locator('input[type=file]').setInputFiles({name:'switch.mmd',mimeType:'text/plain',buffer:Buffer.from(flow(8))});
        } else {
          for (let i=0;i<5;i++) {
            if (i) await pause(250);
            await fill(flow(10+i));
          }
        }
      });
    }
    await page.getByRole('tab',{name:'Config'}).click();
    await sample('config', async () => {
      for (let i=0;i<8;i++) await page.getByRole('button',{name:i%2 ? /^Minimal/ : /^Present/}).click();
    });
    await page.close();
  }
  console.table([...new Set(rows.map(r=>r.name))].map(name => {
    const group = rows.filter(r=>r.name===name);
    return {name,n:group.length,...Object.fromEntries(Object.keys(group[0]).slice(1).map(k=>{
      const values = group.map(r=>r[k]).sort((a,b)=>a-b);
      const mid = values.length/2;
      const value = ['active','pending'].includes(k) ? values.at(-1) : (values[Math.floor(mid)]+values[Math.ceil(mid)-1])/2;
      return [k,Number.isFinite(value) ? +value.toFixed(1) : null];
    }))};
  }));
  // p95 by nearest rank. With fewer than 20 samples this is the maximum.
  const p95 = values => values[Math.min(values.length - 1, Math.ceil(values.length * 0.95) - 1)];
  console.table([...new Set(rows.map(r=>r.name))].map(name => {
    const group = rows.filter(r=>r.name===name);
    // Percentiles use only finite samples, indexed by that filtered length.
    const sorted = key => group.map(r=>r[key]).filter(Number.isFinite).sort((a,b)=>a-b);
    const p50 = values => values[Math.floor((values.length - 1) / 2)];
    const fmt = v => v === undefined ? null : +v.toFixed(1);
    return {name, n:group.length,
      previewP50:fmt(p50(sorted('preview'))), previewP95:fmt(p95(sorted('preview'))),
      executeP95:fmt(p95(sorted('execute'))), longTasksP95:p95(sorted('longTasks')) ?? 0,
      longMaxP95:fmt(p95(sorted('longMax')))};
  }));
} finally {
  await browser?.close();
  await server?.close();
  await rm(outDir,{recursive:true,force:true});
}
