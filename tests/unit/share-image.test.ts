import assert from 'node:assert/strict';
import test from 'node:test';
import { canCopyImage, canShareFiles, copyImage, shareFiles } from '../../src/utils/share-image';

const g = globalThis as Record<string, unknown>;

function withNavigator(value: Record<string, unknown>, clipboardItem?: unknown) {
  const previous = Object.getOwnPropertyDescriptor(g, 'navigator');
  const previousItem = g.ClipboardItem;
  Object.defineProperty(g, 'navigator', { value, configurable: true });
  g.ClipboardItem = clipboardItem;
  return () => {
    if (previous) Object.defineProperty(g, 'navigator', previous);
    else delete g.navigator;
    g.ClipboardItem = previousItem;
  };
}

const png = () => [new File([new Uint8Array([1, 2, 3])], 'a-1x1.png', { type: 'image/png' })];

test('file sharing needs both share and canShare, and canShare must accept the files', () => {
  let restore = withNavigator({ share: async () => {} });
  assert.equal(canShareFiles(png()), false, 'share without canShare cannot take files');
  restore();
  restore = withNavigator({ share: async () => {}, canShare: () => false });
  assert.equal(canShareFiles(png()), false);
  restore();
  restore = withNavigator({ share: async () => {}, canShare: () => { throw new TypeError('x'); } });
  assert.equal(canShareFiles(png()), false);
  restore();
  restore = withNavigator({ share: async () => {}, canShare: (data: { files?: File[] }) => Boolean(data.files?.length) });
  assert.equal(canShareFiles(png()), true);
  restore();
});

test('shareFiles calls navigator.share synchronously with only the files and reports the outcome', async () => {
  const calls: unknown[] = [];
  let synchronous = false;
  let restore = withNavigator({ canShare: () => true, share: (data: unknown) => { calls.push(data); return Promise.resolve(); } });
  const files = png();
  const result = shareFiles(files);
  synchronous = calls.length === 1; // before any await
  assert.equal(await result, 'shared');
  assert.ok(synchronous, 'share ran inside the call, not after a microtask');
  // Only the files: no title or text (iOS targets differ in how they treat it).
  assert.deepEqual(calls, [{ files }]);
  restore();

  restore = withNavigator({ canShare: () => true, share: () => Promise.reject(new DOMException('closed', 'AbortError')) });
  assert.equal(await shareFiles(png()), 'cancelled');
  restore();
  restore = withNavigator({ canShare: () => true, share: () => Promise.reject(new DOMException('no gesture', 'NotAllowedError')) });
  assert.equal(await shareFiles(png()), 'unavailable');
  restore();
  restore = withNavigator({ canShare: () => true, share: () => { throw new TypeError('sync failure'); } });
  assert.equal(await shareFiles(png()), 'unavailable');
  restore();
  restore = withNavigator({ canShare: () => false, share: () => { throw new Error('must not be called'); } });
  assert.equal(await shareFiles(png()), 'unavailable');
  restore();
});

test('copyImage writes one image/png ClipboardItem, also from a pending Promise', async () => {
  const written: Array<Record<string, unknown>> = [];
  class FakeItem {
    static supports = (type: string): boolean => type === 'image/png';
    constructor(readonly items: Record<string, unknown>) {}
  }
  let restore = withNavigator({ clipboard: { write: async (items: FakeItem[]) => { written.push(...items.map((item) => item.items)); } } }, FakeItem);
  assert.equal(canCopyImage(), true);
  const blob = new Blob([new Uint8Array([1])], { type: 'image/png' });
  assert.equal(await copyImage(blob), true);
  const later = Promise.resolve(blob);
  assert.equal(await copyImage(later), true);
  assert.deepEqual(written.map((item) => Object.keys(item)), [['image/png'], ['image/png']]);
  assert.equal(written[1]['image/png'], later, 'the Promise itself goes to the clipboard, keeping the click');
  restore();

  restore = withNavigator({ clipboard: { write: async () => { throw new DOMException('denied', 'NotAllowedError'); } } }, FakeItem);
  assert.equal(await copyImage(blob), false);
  restore();
  restore = withNavigator({ clipboard: { writeText: async () => {} } }, undefined);
  assert.equal(canCopyImage(), false);
  assert.equal(await copyImage(blob), false);
  restore();
  class NoPng extends FakeItem { static supports = () => false; }
  restore = withNavigator({ clipboard: { write: async () => {} } }, NoPng);
  assert.equal(canCopyImage(), false);
  restore();
});
