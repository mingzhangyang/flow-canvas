import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditBuffer, EDIT_SYNC_DELAY } from '../../src/editor/edit-buffer';

function fixture() {
  const commits: string[] = [];
  const timers = new Map<() => void, number>();
  let text = '';
  let reads = 0;
  const buffer = createEditBuffer((value) => commits.push(value), EDIT_SYNC_DELAY, (run, ms) => {
    timers.set(run, ms);
    return () => timers.delete(run);
  });
  const type = (value: string) => {
    text = value;
    buffer.edit(() => {
      reads++;
      return text;
    });
  };
  const fire = () => {
    assert.deepEqual([...timers.values()], [EDIT_SYNC_DELAY]);
    const [run] = timers.keys();
    timers.delete(run);
    run();
  };
  return { buffer, commits, timers, type, fire, reads: () => reads };
}

test('keystrokes re-arm one timer and commit the newest text once after a pause', () => {
  const f = fixture();
  for (const value of ['g', 'gr', 'gra', 'grap', 'graph']) {
    f.type(value);
    assert.equal(f.timers.size, 1);
    assert.deepEqual(f.commits, []);
  }
  assert.equal(f.reads(), 0, 'a keystroke never reads the document');
  assert.ok(f.buffer.pending);
  f.fire();
  assert.deepEqual(f.commits, ['graph']);
  assert.equal(f.reads(), 1);
  assert.equal(f.buffer.pending, false);
});

test('flush commits immediately, cancels the timer and is a no-op with nothing pending', () => {
  const f = fixture();
  f.buffer.flush();
  assert.deepEqual(f.commits, []);
  f.type('A');
  f.buffer.flush();
  assert.deepEqual(f.commits, ['A']);
  assert.equal(f.timers.size, 0);
  f.buffer.flush();
  assert.deepEqual(f.commits, ['A']);
});

test('discard drops pending text without committing', () => {
  const f = fixture();
  f.type('A');
  f.buffer.discard();
  assert.equal(f.timers.size, 0);
  assert.equal(f.buffer.pending, false);
  f.buffer.flush();
  assert.deepEqual(f.commits, []);
});

test('a flush started from inside the commit does not commit twice', () => {
  const commits: string[] = [];
  let buffer: ReturnType<typeof createEditBuffer>;
  // The workspace controller's commitDraft reads the draft, which flushes again.
  buffer = createEditBuffer((value) => {
    buffer.flush();
    commits.push(value);
  }, EDIT_SYNC_DELAY, () => () => {});
  buffer.edit(() => 'A');
  buffer.flush();
  assert.deepEqual(commits, ['A']);
});

test('an edit during the commit stays pending for the next flush', () => {
  const commits: string[] = [];
  let buffer: ReturnType<typeof createEditBuffer>;
  let first = true;
  buffer = createEditBuffer((value) => {
    commits.push(value);
    if (first) {
      first = false;
      buffer.edit(() => 'B');
    }
  }, EDIT_SYNC_DELAY, () => () => {});
  buffer.edit(() => 'A');
  buffer.flush();
  assert.ok(buffer.pending);
  buffer.flush();
  assert.deepEqual(commits, ['A', 'B']);
});

test('pending is reported on the first edit of a burst and after the commit, never per keystroke', () => {
  const log: string[] = [];
  let run = () => {};
  const buffer = createEditBuffer((value) => log.push('commit ' + value), EDIT_SYNC_DELAY, (next) => {
    run = next;
    return () => {};
  }, (pending) => log.push('pending ' + pending));
  for (const value of ['a', 'ab', 'abc']) buffer.edit(() => value);
  assert.deepEqual(log, ['pending true']);
  run();
  // The commit lands before "synced", so the preview never pairs old text with "not pending".
  assert.deepEqual(log, ['pending true', 'commit abc', 'pending false']);
  buffer.edit(() => 'x');
  buffer.discard();
  assert.deepEqual(log.slice(3), ['pending true', 'pending false']);
});
