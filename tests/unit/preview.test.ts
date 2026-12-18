import type { ValidatedSvg } from '../../src/utils/mermaid-security';
import assert from 'node:assert/strict';
import test from 'node:test';
import { editCode, editConfig, fileDownloaded, openDocument } from '../../src/domain/document';
import { EDIT_SYNC_DELAY } from '../../src/editor/edit-buffer';
import { createPreviewScheduler, currentResult, holdWhileEditing, projectPreview, TEXT_RENDER_DELAY, type PreviewState } from '../../src/utils/preview';
import { createRenderQueue } from '../../src/utils/render-queue';

function deferred() {
  let resolve!: (value: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function fixture() {
  const events: PreviewState[] = [];
  const calls: Array<ReturnType<typeof deferred> & { code: string; theme: string; signal: AbortSignal }> = [];
  const timers = new Map<() => Promise<void>, number>();
  const scheduler = createPreviewScheduler((code, config, _, signal) => {
    const call = { ...deferred(), code, theme: config.theme, signal };
    calls.push(call);
    return call.promise as Promise<ValidatedSvg>;
  }, state => events.push(state), (run, delay) => {
    timers.set(run, delay);
    return () => timers.delete(run);
  });
  function fire(delay = 0) {
    assert.deepEqual([...timers.values()], [delay]);
    const [run] = timers.keys();
    timers.delete(run);
    return run();
  }
  return { ...scheduler, internal: scheduler.current, events, calls, timers, fire, current: () => events.at(-1)! };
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
    const f = fixture();
    let doc = openDocument(random() < 0.2 ? '' : 'start');
    const pending: Array<Promise<void>> = [];
    const check = (step: string) => {
      const published = f.events.at(-1) ?? { phase: 'empty' } as PreviewState;
      assert.deepEqual(projectPreview(published, doc), f.internal(), `run ${run} after ${step}`);
    };
    f.submit(doc);
    check('open');
    for (let step = 0; step < 25; step++) {
      const roll = random();
      if (roll < 0.35) doc = editCode(doc, 'text ' + step);
      else if (roll < 0.45) doc = editCode(doc, random() < 0.5 ? '' : '   ');
      else if (roll < 0.55) doc = openDocument(random() < 0.3 ? '' : 'replacement ' + step);
      else if (roll < 0.62) doc = editConfig(doc, { ...doc.mermaidConfig, theme: random() < 0.5 ? 'dark' : 'forest' });
      if (roll < 0.62) {
        f.submit(doc);
        check('submit ' + step);
        continue;
      }
      // Fire the timer, if any, and settle the newest call.
      const [run] = f.timers.keys();
      if (run) {
        f.timers.delete(run);
        pending.push(run());
      }
      const call = f.calls.at(-1);
      if (call && !call.signal.aborted) {
        if (roll < 0.85) call.resolve('svg ' + step);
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
  const result = { ...request, svg: 'a' as ValidatedSvg };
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
