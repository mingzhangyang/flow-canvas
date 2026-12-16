import type { ValidatedSvg } from '../../src/utils/mermaid-security';
import assert from 'node:assert/strict';
import test from 'node:test';
import { editCode, editConfig, fileDownloaded, openDocument } from '../../src/domain/document';
import { createPreviewScheduler, projectPreview, type PreviewState } from '../../src/utils/preview';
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
  return { ...scheduler, events, calls, timers, fire, current: () => events.at(-1)! };
}

test('first preview, debounced edits, immutable config, equivalent settings and saves', async () => {
  const f = fixture();
  const a = openDocument('A');
  f.submit(a);
  const first = f.fire();
  f.calls[0].resolve('valid');
  await first;
  assert.equal(f.current().phase, 'ready');
  f.submit(fileDownloaded(a, 'saved.mmd', 30));
  f.submit(editConfig(a, { ...a.mermaidConfig, securityLevel: 'loose' }));
  assert.equal(f.events.length, 2);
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
    const latest = f.fire(150);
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
    assert.equal(f.events.length, 4);
  });
}

test('last good survives errors only within a nonblank lineage and recovery replaces it', async () => {
  const f = fixture();
  let doc = openDocument('private');
  for (const code of ['private', 'invalid', 'again', 'fixed']) {
    doc = editCode(doc, code);
    f.submit(doc);
    const done = f.fire(doc.contentVersion ? 150 : 0);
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
  const done = f.fire(150);
  assert.equal(f.calls[0].code, '49');
  f.submit(editCode(doc, ''));
  f.calls[0].resolve('late');
  await done;
  assert.deepEqual(f.current(), { phase: 'empty' });
});
