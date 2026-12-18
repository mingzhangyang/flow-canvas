import type { ValidatedSvg } from '../../src/utils/mermaid-security';
import assert from 'node:assert/strict';
import test from 'node:test';
import { editCode, editConfig, fileDownloaded, openDocument } from '../../src/domain/document';
import { EDIT_SYNC_DELAY } from '../../src/editor/edit-buffer';
import {
  createPreviewScheduler, currentResult, HINT_AT, holdWhileEditing, PAUSE_AT, projectPreview, QUIET_MAX, QUIET_MIN, renderDelay,
  RESUME_BELOW, TEXT_RENDER_DELAY, type PreviewState, type PreviewTiming, type RenderOptions,
} from '../../src/utils/preview';
import { createRenderQueue } from '../../src/utils/render-queue';

function deferred() {
  let resolve!: (value: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

type Call = ReturnType<typeof deferred> & {
  code: string; theme: string; signal: AbortSignal; options: RenderOptions;
  /** Resolves after reporting a Mermaid execution time, as renderMermaid does. */
  succeed(svg: string, ms: number): void;
};

function fixture({ editing = () => false }: { editing?: () => boolean } = {}) {
  const events: PreviewState[] = [];
  const timings: PreviewTiming[] = [];
  const calls: Call[] = [];
  const timers = new Map<() => void | Promise<void>, number>();
  const frames = new Set<() => void | Promise<void>>();
  const tasks = new Set<() => void | Promise<void>>();
  const scheduler = createPreviewScheduler((code, config, _, options) => {
    const d = deferred();
    const call: Call = { ...d, code, theme: config.theme, signal: options.signal!, options,
      succeed(svg, ms) { options.onMeasured?.(ms); d.resolve(svg); } };
    calls.push(call);
    return call.promise as Promise<ValidatedSvg>;
  }, state => events.push(state), (run, delay) => {
    timers.set(run, delay);
    return () => timers.delete(run);
  }, {
    isEditing: editing,
    onTiming: (timing) => timings.push(timing),
    afterPaint: (run) => { frames.add(run); return () => frames.delete(run); },
    nextTask: (run) => { tasks.add(run); return () => tasks.delete(run); },
  });
  function fire(delay = 0) {
    assert.deepEqual([...timers.values()], [delay]);
    const [run] = timers.keys();
    timers.delete(run);
    return run();
  }
  function paint() {
    assert.equal(frames.size, 1, 'one render waits for a painted frame');
    const [run] = frames;
    frames.delete(run);
    return run();
  }
  function endTask() {
    for (const run of [...tasks]) { tasks.delete(run); void run(); }
  }
  return { ...scheduler, internal: scheduler.current, events, timings, calls, timers, frames, fire, paint, endTask,
    current: () => events.at(-1)! };
}

test('first preview, debounced edits, immutable config, equivalent settings and saves', async () => {
  const f = fixture();
  const a = openDocument('A');
  f.submit(a);
  const first = f.fire();
  f.calls[0].resolve('valid');
  await first;
  assert.equal(f.current().phase, 'ready');
  // FC3.1: only results are published; `pending` is derived during render.
  assert.equal(f.events.length, 1);
  f.submit(fileDownloaded(a, 'saved.mmd', 30));
  f.submit(editConfig(a, { ...a.mermaidConfig, securityLevel: 'loose' }));
  assert.equal(f.events.length, 1);
  assert.equal(f.timers.size, 0);
  const b = editConfig(a, { theme: 'dark' });
  f.submit(b);
  b.mermaidConfig.theme = 'forest';
  const second = f.fire(200);
  assert.equal(f.calls[1].theme, 'dark');
  f.calls[1].resolve('dark');
  await second;
  assert.equal(f.current().phase, 'ready');
});

for (const outcome of ['success', 'error']) {
  test('A → B → A ignores stale ' + outcome + ' even after latest settlement', async () => {
    const f = fixture();
    const a = openDocument('A');
    f.submit(a);
    const old = f.fire();
    const b = editCode(a, 'B');
    f.submit(b);
    f.submit(editCode(b, 'A'));
    const latest = f.fire(TEXT_RENDER_DELAY);
    assert.deepEqual(f.calls.map(c => c.code), ['A','A']);
    assert.ok(f.calls[0].signal.aborted);
    if (outcome === 'success') f.calls[1].reject(new Error('current'));
    else f.calls[1].resolve('new');
    await latest;
    const current = f.current();
    assert.equal(current.phase, outcome === 'success' ? 'failed' : 'ready');
    if (outcome === 'success') f.calls[0].resolve('obsolete');
    else f.calls[0].reject(new Error('obsolete'));
    await old;
    assert.equal(f.current(), current);
    assert.equal(f.events.length, 1);
  });
}

test('last good survives errors only within a nonblank lineage and recovery replaces it', async () => {
  const f = fixture();
  let doc = openDocument('private');
  for (const code of ['private', 'invalid', 'again', 'fixed']) {
    doc = editCode(doc, code);
    f.submit(doc);
    const done = f.fire(doc.contentVersion ? TEXT_RENDER_DELAY : 0);
    const call = f.calls.at(-1)!;
    if (code === 'private' || code === 'fixed') call.resolve(code);
    else call.reject(new Error(code));
    await done;
    const state = f.current();
    if (state.phase === 'failed') assert.equal(state.last?.svg, 'private');
    else {
      assert.equal(state.phase, 'ready');
      assert.equal(state.result.svg, code);
    }
  }
  const shared = openDocument('bad');
  const projected = projectPreview(f.current(), shared);
  assert.equal(projected.phase, 'pending');
  assert.equal(projected.last, null);
  f.submit(shared);
  const done = f.fire();
  f.calls.at(-1)!.reject(new Error('bad'));
  await done;
  const state = f.current();
  assert.equal(state.phase, 'failed');
  assert.equal(state.last, null);
  f.submit(editCode(shared, 'waiting'));
  f.submit(editCode(editCode(shared, 'waiting'), '  '));
  assert.deepEqual(f.current(), { phase: 'empty' });
  assert.equal(f.timers.size, 0);
});

test('same version and source in different documents, StrictMode cleanup and unmount', async () => {
  const f = fixture();
  const a = openDocument('same');
  f.submit(a);
  f.dispose();
  f.submit(a);
  const old = f.fire();
  f.submit(openDocument('same'));
  assert.ok(f.calls[0].signal.aborted);
  const latest = f.fire();
  f.dispose();
  const count = f.events.length;
  f.calls[0].resolve('old');
  f.calls[1].reject(new Error('late'));
  await Promise.all([old, latest]);
  assert.equal(f.events.length, count);
  assert.equal(f.timers.size, 0);
});

test('shared queue unlinks superseded work immediately, keeps other instances and waits through failure', async () => {
  const enqueue = createRenderQueue();
  const gate = deferred();
  const running = new AbortController();
  const first = enqueue(() => gate.promise, running.signal);
  const started: string[] = [];
  const task = (name: string, signal?: AbortSignal) => enqueue(async () => {
    started.push(name);
    return name;
  }, signal);
  const other = task('other');
  running.abort();
  for (let i=0; i<100; i++) {
    const controller = new AbortController();
    const waiting = task('obsolete', controller.signal);
    controller.abort();
    assert.equal(await waiting, null);
  }
  const latest = task('latest');
  assert.deepEqual(started, []);
  gate.reject(new Error('failure'));
  await assert.rejects(first, /failure/);
  assert.deepEqual(await Promise.all([other,latest]), ['other','latest']);
  assert.deepEqual(started, ['other','latest']);
});

test('performance counters distinguish coalesced, unlinked and completed stale jobs', async () => {
  const { renderCounts } = await import('../../scripts/render-metrics.mjs');
  const events = [
    'request', 'request', 'ready', 'queue', 'leave', 'start',
    'request', 'ready', 'queue', 'leave',
    'request', 'ready', 'queue', 'discard', 'end', 'leave', 'start', 'end',
  ].map((name, time) => [name, time]);
  assert.deepEqual(renderCounts(events), {
    requests: 4, starts: 2, skipped: 2, discarded: 1, pending: 1, active: 1,
  });
  assert.throws(() => renderCounts(events.slice(0, -1)), /unbalanced start/);
});

test('typing into a blank document coalesces immediately and clearing invalidates a running job', async () => {
  const f = fixture();
  let doc = openDocument();
  f.submit(doc);
  for (let i = 0; i < 50; i++) {
    doc = editCode(doc, String(i));
    f.submit(doc);
    assert.equal(f.timers.size, 1);
  }
  const done = f.fire(TEXT_RENDER_DELAY);
  assert.equal(f.calls[0].code, '49');
  f.submit(editCode(doc, ''));
  f.calls[0].resolve('late');
  await done;
  assert.deepEqual(f.current(), { phase: 'empty' });
});

test('an edit after a result publishes nothing synchronously; clearing still publishes empty', async () => {
  const f = fixture();
  const a = openDocument('A');
  f.submit(a);
  const first = f.fire();
  f.calls[0].resolve('a');
  await first;
  const published = f.events.length;
  const b = editCode(a, 'B');
  f.submit(b);
  // No setState from the layout effect: the hook projects `pending` itself.
  assert.equal(f.events.length, published);
  assert.deepEqual(projectPreview(f.current(), b), f.internal());
  assert.equal(f.internal().phase, 'pending');
  const blank = editCode(b, ' ');
  f.submit(blank);
  assert.deepEqual(f.current(), { phase: 'empty' });
  // After a blank edit the next edit has no last-good fallback.
  const c = editCode(blank, 'C');
  f.submit(c);
  const projected = projectPreview(f.current(), c);
  assert.equal(projected.phase, 'pending');
  assert.equal(projected.phase === 'pending' && projected.last, null);
});

test('the render delay plus the editor sync delay keeps last key to render start at 150 ms', () => {
  assert.equal(TEXT_RENDER_DELAY, 30);
  assert.equal(EDIT_SYNC_DELAY + TEXT_RENDER_DELAY, 150);
});

test('projecting the last published state always equals the scheduler state (200 seeded sequences)', async () => {
  let seed = 0x5eed;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x80000000;
  };
  for (let run = 0; run < 200; run++) {
    // FC3.2: sequences also type (the gate skips due renders), stop typing
    // (resume), report costs that pause and resume live preview, and ask for
    // a render now.
    let typing = false;
    const f = fixture({ editing: () => typing });
    let doc = openDocument(random() < 0.2 ? '' : 'start');
    const pending: Array<void | Promise<void>> = [];
    const check = (step: string) => {
      const published = f.events.at(-1) ?? { phase: 'empty' } as PreviewState;
      assert.deepEqual(projectPreview(published, doc), f.internal(), `run ${run} after ${step}`);
      // Timing is published exactly when it changes.
      assert.deepEqual(f.timing(), f.timings.at(-1) ?? { cost: null, paused: false, requested: false }, `run ${run} timing after ${step}`);
    };
    f.submit(doc);
    check('open');
    for (let step = 0; step < 30; step++) {
      const roll = random();
      if (roll < 0.3) doc = editCode(doc, 'text ' + step);
      else if (roll < 0.38) doc = editCode(doc, random() < 0.5 ? '' : '   ');
      else if (roll < 0.46) doc = openDocument(random() < 0.3 ? '' : 'replacement ' + step);
      else if (roll < 0.52) doc = editConfig(doc, { ...doc.mermaidConfig, theme: random() < 0.5 ? 'dark' : 'forest' });
      if (roll < 0.52) {
        f.submit(doc);
        check('submit ' + step);
        continue;
      }
      if (roll < 0.58) {
        typing = !typing;
        if (!typing) f.resume();
        check('typing ' + step);
        continue;
      }
      if (roll < 0.62) {
        f.renderNow();
        f.endTask();
        check('render now ' + step);
        continue;
      }
      // Fire the timer and any painted-frame wait, then settle the newest call.
      const [timer] = f.timers.keys();
      if (timer) {
        f.timers.delete(timer);
        pending.push(timer());
      }
      for (const frame of [...f.frames]) {
        f.frames.delete(frame);
        pending.push(frame());
      }
      await Promise.resolve();
      const call = f.calls.at(-1);
      if (call && !call.signal.aborted) {
        const costs = [100, 700, 1600, 2400];
        if (roll < 0.85) call.succeed('svg ' + step, costs[Math.floor(random() * costs.length)]);
        else call.reject(new Error('bad ' + step));
      }
      await Promise.all(pending.splice(0));
      check('settle ' + step);
    }
  }
});

test('while the editor holds unsynced text, a ready or failed preview is shown as pending', () => {
  const doc = openDocument('A');
  const request = { lineage: doc.lineage, contentVersion: doc.contentVersion };
  const result = { ...request, svg: 'a' as ValidatedSvg, theme: 'default' as const };
  const ready: PreviewState = { phase: 'ready', request, result };
  assert.equal(holdWhileEditing(ready, false), ready);
  const held = holdWhileEditing(ready, true);
  assert.deepEqual(held, { phase: 'pending', request, last: result });
  assert.equal(currentResult(held, doc), null, 'export is disabled while editing');
  const failed: PreviewState = { phase: 'failed', request, last: result, error: 'x' };
  assert.deepEqual(holdWhileEditing(failed, true), { phase: 'pending', request, last: result });
  const empty: PreviewState = { phase: 'empty' };
  assert.equal(holdWhileEditing(empty, true), empty);
});

// FC3.2: renders start only after a pause about as long as they take.
test('render delay adapts to the measured cost and keeps cheap diagrams at 150 ms', () => {
  assert.equal(QUIET_MIN, 150);
  assert.equal(renderDelay(null, 'text'), TEXT_RENDER_DELAY);
  assert.equal(renderDelay(90, 'text'), TEXT_RENDER_DELAY);
  assert.equal(renderDelay(null, 'config'), 200);
  assert.equal(renderDelay(600, 'text'), 600 - EDIT_SYNC_DELAY);
  assert.equal(renderDelay(1400, 'config'), 1400 - EDIT_SYNC_DELAY);
  assert.equal(renderDelay(1800, 'text'), QUIET_MAX - EDIT_SYNC_DELAY);
});

async function renderAt(f: ReturnType<typeof fixture>, ms: number, delay = 0) {
  const fired = f.fire(delay);
  // A slow render first waits for a painted frame, then calls Mermaid.
  const done = f.frames.size ? f.paint() : fired;
  await Promise.resolve();
  f.calls.at(-1)!.succeed('svg', ms);
  await done;
}

test('the cost belongs to the lineage; failures keep it and a replacement resets it', async () => {
  const f = fixture();
  const a = openDocument('A');
  f.submit(a);
  await renderAt(f, 600);
  assert.deepEqual(f.timing(), { cost: 600, paused: false, requested: false });
  const b = editCode(a, 'B');
  f.submit(b);
  assert.deepEqual([...f.timers.values()], [480]);
  // A failed render leaves the cost alone.
  f.fire(480);
  const failing = f.paint();
  await Promise.resolve();
  f.calls.at(-1)!.reject(new Error('syntax'));
  await failing;
  assert.equal(f.current().phase, 'failed');
  f.submit(editCode(b, 'C'));
  assert.deepEqual([...f.timers.values()], [480]);
  // A new document renders at once and forgets the cost.
  f.submit(openDocument('other'));
  assert.deepEqual([...f.timers.values()], [0]);
  assert.deepEqual(f.timing(), { cost: null, paused: false, requested: false });
});

test('a due render is skipped while the user types and runs once typing stops', async () => {
  let typing = false;
  const f = fixture({ editing: () => typing });
  const a = openDocument('A');
  f.submit(a);
  await renderAt(f, 100);
  // Typing when the timer fires: no render, still pending.
  const b = editCode(a, 'B');
  f.submit(b);
  typing = true;
  await f.fire(TEXT_RENDER_DELAY);
  assert.equal(f.calls.length, 1);
  assert.equal(f.internal().phase, 'pending');
  // The edit synced to the same text: resume re-arms the same request.
  typing = false;
  f.resume();
  const done = f.fire(TEXT_RENDER_DELAY);
  await Promise.resolve();
  assert.equal(f.calls.at(-1)!.code, 'B');
  // The gate is also checked inside the renderer, after the queue wait.
  assert.equal(f.calls.at(-1)!.options.shouldStart!(), true);
  typing = true;
  assert.equal(f.calls.at(-1)!.options.shouldStart!(), false);
  typing = false;
  f.calls.at(-1)!.succeed('b', 100);
  await done;
  assert.equal(f.current().phase, 'ready');
  // A skip inside the renderer (null without abort) also leaves it pending for resume.
  const c = editCode(b, 'C');
  f.submit(c);
  const skipped = f.fire(TEXT_RENDER_DELAY);
  await Promise.resolve();
  f.calls.at(-1)!.resolve(null as unknown as string);
  await skipped;
  assert.equal(f.internal().phase, 'pending');
  f.resume();
  assert.deepEqual([...f.timers.values()], [TEXT_RENDER_DELAY]);
});

test('renders of 2 s pause live preview until renderNow; faster than 1.5 s resumes', async () => {
  let typing = false;
  const f = fixture({ editing: () => typing });
  let doc = openDocument('A');
  f.submit(doc);
  await renderAt(f, PAUSE_AT);
  assert.deepEqual(f.timing(), { cost: 2000, paused: true, requested: false });
  // Edits and config changes schedule nothing while paused.
  doc = editCode(doc, 'B');
  f.submit(doc);
  doc = editConfig(doc, { theme: 'dark' });
  f.submit(doc);
  assert.equal(f.timers.size, 0);
  assert.equal(f.internal().phase, 'pending');
  f.resume();
  assert.equal(f.timers.size, 0, 'resume does not render a paused lineage');
  // renderNow renders at once, even while typing (it flushed first).
  typing = true;
  f.renderNow();
  assert.deepEqual([...f.timers.values()], [0]);
  assert.equal(f.timing().requested, true);
  f.fire(0);
  const done = f.paint();
  await Promise.resolve();
  assert.equal(f.calls.at(-1)!.options.shouldStart!(), true, 'a requested render is not gated');
  typing = false;
  f.calls.at(-1)!.succeed('b', RESUME_BELOW + 200);
  await done;
  f.endTask();
  assert.deepEqual(f.timing(), { cost: 1700, paused: true, requested: false }, '1.7 s stays paused');
  doc = editCode(doc, 'C');
  f.submit(doc);
  f.renderNow();
  f.endTask();
  await renderAt(f, RESUME_BELOW - 100);
  assert.deepEqual(f.timing(), { cost: 1400, paused: false, requested: false }, '1.4 s resumes');
  f.submit(editCode(doc, 'D'));
  assert.deepEqual([...f.timers.values()], [1400 - EDIT_SYNC_DELAY]);
  // A new document starts live.
  f.submit(openDocument('slow'));
  await renderAt(f, 5000);
  assert.equal(f.timing().paused, true);
  f.submit(openDocument('next'));
  assert.equal(f.timing().paused, false);
});

test('renderNow also covers the newer text its flush commits later in the same task', async () => {
  const f = fixture();
  let doc = openDocument('A');
  f.submit(doc);
  await renderAt(f, 3000);
  // The preview is ready for the old text; the editor's flush commits newer text
  // only after renderNow() returns (React hands it over before the next task).
  f.renderNow();
  assert.equal(f.timers.size, 0, 'nothing pending yet');
  doc = editCode(doc, 'flushed');
  f.submit(doc);
  assert.deepEqual([...f.timers.values()], [0]);
  f.fire(0);
  const done = f.paint();
  await Promise.resolve();
  assert.equal(f.calls.at(-1)!.code, 'flushed');
  f.calls.at(-1)!.succeed('x', 3000);
  await done;
  // The request ends with the task: a later edit does not render.
  f.endTask();
  f.submit(editCode(doc, 'later'));
  assert.equal(f.timers.size, 0);
});

test('only renders expected to take 500 ms wait for a painted frame first', async () => {
  const f = fixture();
  let doc = openDocument('A');
  f.submit(doc);
  await renderAt(f, HINT_AT - 100);
  doc = editCode(doc, 'B');
  f.submit(doc);
  const fast = f.fire(renderDelay(400, 'text'));
  assert.equal(f.frames.size, 0);
  await Promise.resolve();
  f.calls.at(-1)!.succeed('b', HINT_AT);
  await fast;
  doc = editCode(doc, 'C');
  f.submit(doc);
  await f.fire(renderDelay(HINT_AT, 'text'));
  assert.equal(f.calls.length, 2, 'Mermaid waits for the frame');
  assert.equal(f.frames.size, 1);
  // A newer edit cancels the frame wait too.
  f.submit(editCode(doc, 'D'));
  assert.equal(f.frames.size, 0);
});

test('timing is published only when it changes, never per edit', async () => {
  const f = fixture();
  let doc = openDocument('A');
  f.submit(doc);
  await renderAt(f, 640);
  const published = f.timings.length;
  for (let i = 0; i < 50; i++) {
    doc = editCode(doc, 'edit ' + i);
    f.submit(doc);
  }
  await renderAt(f, 610, renderDelay(640, 'text'));
  assert.equal(f.timings.length, published, '640 ms and 610 ms both round to 600 ms');
});
