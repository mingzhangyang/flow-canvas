import assert from 'node:assert/strict';
import test from 'node:test';
import { canShareLink, shareLink } from '../../src/utils/web-share';

function withNavigator(share: unknown, canShare?: unknown) {
  const g = globalThis as Record<string, unknown>;
  const previous = Object.getOwnPropertyDescriptor(g, 'navigator');
  const previousWindow = g.window;
  Object.defineProperty(g, 'navigator', { value: { share, canShare }, configurable: true });
  g.window = { location: { origin: 'https://flowcanvas.example' } };
  return () => {
    if (previous) Object.defineProperty(g, 'navigator', previous);
    else delete g.navigator;
    g.window = previousWindow;
  };
}

test('no share sheet without navigator.share or when canShare refuses a link', async () => {
  let restore = withNavigator(undefined);
  assert.equal(canShareLink(), false);
  assert.equal(await shareLink({ title: 't', url: 'u' }), 'unavailable');
  restore();
  restore = withNavigator(async () => {}, () => false);
  assert.equal(canShareLink(), false);
  restore();
  restore = withNavigator(async () => {}, () => { throw new TypeError('bad'); });
  assert.equal(canShareLink(), false);
  restore();
});

test('shareLink reports shared, cancelled (AbortError) and unavailable (other errors)', async () => {
  const calls: unknown[] = [];
  let restore = withNavigator(async (data: unknown) => { calls.push(data); });
  assert.equal(canShareLink(), true);
  assert.equal(await shareLink({ title: 'a.mmd', url: 'https://x/?state=1' }), 'shared');
  assert.deepEqual(calls, [{ title: 'a.mmd', url: 'https://x/?state=1' }]);
  restore();
  restore = withNavigator(async () => { throw new DOMException('closed', 'AbortError'); }, () => true);
  assert.equal(await shareLink({ title: 't', url: 'u' }), 'cancelled');
  restore();
  restore = withNavigator(async () => { throw new DOMException('no gesture', 'NotAllowedError'); });
  assert.equal(await shareLink({ title: 't', url: 'u' }), 'unavailable');
  restore();
});
