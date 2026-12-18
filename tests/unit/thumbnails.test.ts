import assert from 'node:assert/strict';
import test from 'node:test';
import { createRenderQueue } from '../../src/utils/render-queue';
import { createThumbnailService, isLastingRenderFailure, thumbnailKey, thumbnailSource } from '../../src/utils/thumbnails';
import { DiagramSecurityError, THUMBNAIL_CODE_MAX } from '../../src/utils/mermaid-source';
import { GANTT_MAX_WIDTH, GANTT_MIN_WIDTH, axisLabelLength, ganttLayoutWidth } from '../../src/utils/gantt-width';
import { createSecureMermaidConfig } from '../../src/utils/mermaid-security';
import { THUMBNAIL_CODE_MAX as SERVER_LIMIT } from '../../src/server/validation';
import { DEFAULT_MERMAID_CONFIG as config } from '../../src/config/mermaid-config';
import type { ValidatedSvg } from '../../src/utils/mermaid-security';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test('render queue: foreground work runs before waiting background work; running work is not interrupted', async () => {
  const enqueue = createRenderQueue();
  const started: string[] = [];
  const gate = deferred<string>();
  const job = (name: string, background: boolean, wait?: Promise<string>) =>
    enqueue(async () => { started.push(name); return wait ?? name; }, undefined, { background });
  const first = job('thumb-1', true, gate.promise);
  const second = job('thumb-2', true);
  const third = job('thumb-3', true);
  const preview = job('preview', false);
  await tick();
  assert.deepEqual(started, ['thumb-1']);
  gate.resolve('thumb-1');
  assert.deepEqual(await Promise.all([first, preview, second, third]), ['thumb-1', 'preview', 'thumb-2', 'thumb-3']);
  assert.deepEqual(started, ['thumb-1', 'preview', 'thumb-2', 'thumb-3']);
});

test('render queue: aborting waiting background work resolves null without running it', async () => {
  const enqueue = createRenderQueue();
  const gate = deferred<string>();
  const ran: string[] = [];
  const running = enqueue(() => gate.promise);
  const controller = new AbortController();
  const waiting = enqueue(async () => { ran.push('x'); return 'x'; }, controller.signal, { background: true });
  controller.abort();
  assert.equal(await waiting, null);
  gate.resolve('done');
  assert.equal(await running, 'done');
  assert.deepEqual(ran, []);
});

function fakeRenderer() {
  const calls: Array<{ code: string; background?: boolean; signal?: AbortSignal; done: ReturnType<typeof deferred<ValidatedSvg | null>> }> = [];
  const render = (code: string, _config: unknown, _kind: 'svg', options: { signal?: AbortSignal; background?: boolean }) => {
    const done = deferred<ValidatedSvg | null>();
    calls.push({ code, background: options.background, signal: options.signal, done });
    return done.promise;
  };
  return { calls, render };
}
const svg = (text: string) => `<svg>${text}</svg>` as ValidatedSvg;
const immediately = (run: () => void) => run();

test('thumbnails: at most two admitted at once, as background renders', async () => {
  const { calls, render } = fakeRenderer();
  const service = createThumbnailService(render, { yieldTask: immediately });
  const results = ['a', 'b', 'c', 'd'].map((code) => service.request({ code, config }));
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.background));
  assert.deepEqual(service.stats(), { active: 2, waiting: 2, cached: 0 });
  calls[0].done.resolve(svg('a'));
  await tick();
  assert.equal(calls.length, 3);
  calls[1].done.resolve(svg('b'));
  calls[2].done.resolve(svg('c'));
  await tick();
  calls[3].done.resolve(svg('d'));
  const settled = await Promise.all(results);
  assert.deepEqual(settled.map((r) => r && r.ok && r.svg), ['<svg>a</svg>', '<svg>b</svg>', '<svg>c</svg>', '<svg>d</svg>']);
  assert.deepEqual(service.stats(), { active: 0, waiting: 0, cached: 4 });
});

test('thumbnails: a request aborted while waiting never renders', async () => {
  const { calls, render } = fakeRenderer();
  const service = createThumbnailService(render, { limit: 1, yieldTask: immediately });
  const first = service.request({ code: 'a', config });
  const controller = new AbortController();
  const dropped = service.request({ code: 'b', config }, controller.signal);
  controller.abort();
  assert.equal(await dropped, null);
  calls[0].done.resolve(svg('a'));
  await first;
  await tick();
  assert.deepEqual(calls.map((c) => c.code), ['a']);
  assert.deepEqual(service.stats(), { active: 0, waiting: 0, cached: 1 });
});

test('thumbnails: same content renders once, failures are remembered, aborted renders are not', async () => {
  const { calls, render } = fakeRenderer();
  const service = createThumbnailService(render, { yieldTask: immediately });
  const one = service.request({ code: 'a', config: { ...config, theme: 'midnight' } });
  calls[0].done.resolve(svg('a'));
  assert.deepEqual(await one, { ok: true, svg: svg('a'), theme: 'midnight' });
  assert.deepEqual(await service.request({ code: 'a', config: { ...config, theme: 'midnight' } }), { ok: true, svg: svg('a'), theme: 'midnight' });
  assert.equal(calls.length, 1);
  // Another theme is another thumbnail.
  const other = service.request({ code: 'a', config });
  assert.equal(calls.length, 2);
  calls[1].done.resolve(svg('a-default'));
  await other;

  const broken = service.request({ code: 'broken', config });
  calls[2].done.reject(new Error('parse error'));
  assert.deepEqual(await broken, { ok: false });
  assert.deepEqual(await service.request({ code: 'broken', config }), { ok: false });
  assert.equal(calls.length, 3);

  const cancelled = service.request({ code: 'gone', config });
  calls[3].done.resolve(null);
  assert.equal(await cancelled, null);
  await tick();
  void service.request({ code: 'gone', config });
  assert.equal(calls.length, 5);
});

test('thumbnails: the cache keeps the most recently used results', async () => {
  const { calls, render } = fakeRenderer();
  const service = createThumbnailService(render, { cacheSize: 2, limit: 3, yieldTask: immediately });
  for (const code of ['a', 'b']) {
    const pending = service.request({ code, config });
    calls.at(-1)!.done.resolve(svg(code));
    await pending;
  }
  await service.request({ code: 'a', config }); // touch a
  const c = service.request({ code: 'c', config });
  calls.at(-1)!.done.resolve(svg('c'));
  await c;
  assert.equal(calls.length, 3);
  void service.request({ code: 'a', config });
  assert.equal(calls.length, 3, 'a stayed');
  void service.request({ code: 'b', config });
  assert.equal(calls.length, 4, 'b was evicted');
});

test('thumbnail keys depend on code and normalized settings only', () => {
  assert.equal(thumbnailKey({ code: 'x', config }), thumbnailKey({ code: 'x', config: { ...config, extra: 1 } as never }));
  assert.notEqual(thumbnailKey({ code: 'x', config }), thumbnailKey({ code: 'x ', config }));
  assert.notEqual(thumbnailKey({ code: 'x', config }), thumbnailKey({ code: 'x', config: { ...config, htmlLabels: false } }));
});

test('thumbnails: code over the shared 8,000-character limit is never rendered', async () => {
  assert.equal(THUMBNAIL_CODE_MAX, 8000);
  assert.equal(SERVER_LIMIT, THUMBNAIL_CODE_MAX, 'public list and local library use one limit');
  const atLimit = 'graph TD\n' + 'x'.repeat(THUMBNAIL_CODE_MAX - 9);
  assert.equal(atLimit.length, THUMBNAIL_CODE_MAX);
  assert.deepEqual(thumbnailSource(atLimit, config), { code: atLimit, config });
  assert.equal(thumbnailSource(atLimit + 'x', config), null);
  assert.equal(thumbnailSource(undefined, config), null);
  assert.equal(thumbnailSource('graph TD', undefined), null);

  const { calls, render } = fakeRenderer();
  const service = createThumbnailService(render, { yieldTask: immediately });
  assert.deepEqual(await service.request({ code: atLimit + 'x', config }), { ok: false });
  assert.equal(calls.length, 0);
  assert.deepEqual(service.stats(), { active: 0, waiting: 0, cached: 0 });
});

test('thumbnails: parse and policy errors are lasting; anything else may be transient', () => {
  const named = (name: string, message = 'x') => Object.assign(new Error(message), { name });
  for (const lasting of [
    new DiagramSecurityError('blocked'),
    named('MermaidParseError'),
    named('UnknownDiagramError', 'No diagram type detected'),
    Object.assign(new Error('x'), { hash: { line: 2 } }),
    new Error('Parse error on line 3:'),
    new Error('Lexical error on line 1.'),
  ]) assert.ok(isLastingRenderFailure(lasting), String(lasting));
  for (const transient of [
    new TypeError('Failed to fetch dynamically imported module: /assets/mermaid.js'),
    new Error('Load failed'),
    named('AbortError', 'The operation was aborted.'),
    named('TimeoutError', 'Render timed out'),
    'string thrown',
    undefined,
  ]) assert.ok(!isLastingRenderFailure(transient), String(transient));
});

test('thumbnails: transient failures are reported and not remembered, so a retry renders again', async () => {
  const { calls, render } = fakeRenderer();
  const service = createThumbnailService(render, { yieldTask: immediately });
  const first = service.request({ code: 'flaky', config });
  calls[0].done.reject(new TypeError('Failed to fetch dynamically imported module'));
  assert.deepEqual(await first, { ok: false, transient: true });
  await tick();
  const second = service.request({ code: 'flaky', config });
  assert.equal(calls.length, 2, 'rendered again');
  calls[1].done.resolve(svg('flaky'));
  assert.deepEqual(await second, { ok: true, svg: svg('flaky'), theme: config.theme });
  // A lasting failure stays failed without another render.
  const broken = service.request({ code: 'broken', config });
  calls[2].done.reject(new DiagramSecurityError('blocked'));
  assert.deepEqual(await broken, { ok: false });
  assert.deepEqual(await service.request({ code: 'broken', config }), { ok: false });
  assert.equal(calls.length, 3);
});

test('gantt layout width: adapts to the axis format and task labels, within 300-1200 px', () => {
  assert.equal(ganttLayoutWidth('flowchart TD\nA-->B'), null);
  assert.equal(ganttLayoutWidth(''), null);
  assert.equal(axisLabelLength('%Y-%m-%d'), 10);
  assert.equal(axisLabelLength('%b %d'), 6);
  assert.equal(axisLabelLength('%-d %B'), 12);
  // Default axis format: ten ticks of 10 characters.
  assert.equal(ganttLayoutWidth('gantt\n  A task :a1, 2026-01-01, 3d'), Math.round(10 * (10 * 6.5 + 12) + 150));
  // A short axis format needs less room than the default.
  const short = ganttLayoutWidth('gantt\n  axisFormat %d\n  A :a1, 2026-01-01, 3d')!;
  assert.ok(short >= GANTT_MIN_WIDTH && short < 920, String(short));
  assert.equal(ganttLayoutWidth('gantt\n  axisFormat %d\n  A :a1, 2026-01-01, 3d'), Math.round(10 * (2 * 6.5 + 12) + 150));
  // Long task labels widen the chart, up to the cap.
  assert.equal(ganttLayoutWidth(`gantt\n  axisFormat %d\n  ${'x'.repeat(200)} :a1, 2026-01-01, 3d`), GANTT_MAX_WIDTH);
  // Front matter, comments and keyword lines are skipped.
  const decorated = '---\ntitle: Plan\n---\n%% note\n\ngantt\n  title A very very very long title that is not a task\n  dateFormat YYYY-MM-DD\n  axisFormat %b %d\n  section Build: phase\n  Ship :s1, 2026-01-01, 3d';
  assert.equal(ganttLayoutWidth(decorated), Math.round(10 * (6 * 6.5 + 12) + 150));
});

test('gantt layout width reaches Mermaid only for Gantt charts', () => {
  assert.deepEqual(createSecureMermaidConfig(config, 'svg', undefined, { ganttWidth: 660 }).gantt, { useWidth: 660 });
  assert.equal(createSecureMermaidConfig(config, 'svg', undefined, { ganttWidth: null }).gantt, undefined);
  assert.equal(createSecureMermaidConfig(config, 'svg').gantt, undefined);
});
