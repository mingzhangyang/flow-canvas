import assert from 'node:assert/strict';
import test from 'node:test';
import { FAILURES_BEFORE_RELOAD, createRetryableImport, offersReload } from '../../src/utils/retryable-import';

function controlledImporter() {
  const calls: Array<{ resolve: (value: { name: string }) => void; reject: (error: Error) => void }> = [];
  const importer = () => new Promise<{ name: string }>((resolve, reject) => { calls.push({ resolve, reject }); });
  return { calls, importer };
}

test('one fetch is in flight at a time and the module is kept once loaded', async () => {
  const { calls, importer } = controlledImporter();
  const chunk = createRetryableImport(importer);
  assert.equal(chunk.current(), null);
  const first = chunk.load();
  assert.equal(chunk.load(), first);
  assert.equal(calls.length, 1);
  calls[0].resolve({ name: 'page' });
  assert.deepEqual(await first, { name: 'page' });
  assert.deepEqual(chunk.current(), { name: 'page' });
  assert.equal(chunk.load(), first, 'a loaded chunk is not fetched again');
  assert.equal(calls.length, 1);
});

test('a failed fetch is forgotten so the next load fetches again', async () => {
  const { calls, importer } = controlledImporter();
  const chunk = createRetryableImport(importer);
  const failed = chunk.load();
  calls[0].reject(new Error('offline'));
  await assert.rejects(failed, /offline/);
  assert.equal(chunk.current(), null);

  const retry = chunk.load();
  assert.notEqual(retry, failed);
  assert.equal(calls.length, 2);
  calls[1].resolve({ name: 'page' });
  assert.deepEqual(await retry, { name: 'page' });
});

test('prefetch starts the fetch and swallows a failure', async () => {
  const { calls, importer } = controlledImporter();
  const chunk = createRetryableImport(importer);
  chunk.prefetch();
  assert.equal(calls.length, 1);
  calls[0].reject(new Error('offline'));
  await new Promise((resolve) => setImmediate(resolve));
  chunk.load();
  assert.equal(calls.length, 2, 'the failed prefetch does not block a later load');
});

test('Reload is offered from the second failure on', () => {
  assert.equal(FAILURES_BEFORE_RELOAD, 2);
  assert.deepEqual([0, 1, 2, 3].map(offersReload), [false, false, true, true]);
});
