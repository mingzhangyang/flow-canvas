import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_PIXELS, MAX_SIDE, MAX_UPSCALE, PADDING, SHARE_LAYOUTS, computeShareFrame, createLruCache, diagramTitle,
  effectiveTransparent, inkFor, normalizeCaption, shareFileName, shareImageKey, smallTextAdvice, type ShareLayoutId,
} from '../../src/utils/share-layout';

const close = (actual: number, expected: number, message?: string) => assert.ok(Math.abs(actual - expected) < 1e-6, `${message ?? ''} ${actual} ≠ ${expected}`);

test('the layout list: Original plus four fixed 1080 px wide social sizes', () => {
  assert.deepEqual(SHARE_LAYOUTS.map((layout) => [layout.id, layout.size && `${layout.size.width}x${layout.size.height}`]), [
    ['original', null], ['portrait-3-4', '1080x1440'], ['portrait-4-5', '1080x1350'], ['square', '1080x1080'], ['story', '1080x1920'],
  ]);
});

test('fixed layouts keep their size and center the whole diagram inside even padding', () => {
  for (const layout of SHARE_LAYOUTS.filter((item) => item.size)) {
    for (const [width, height] of [[800, 400], [400, 1200], [2400, 600], [300, 300]]) {
      const frame = computeShareFrame({ width, height, layout: layout.id });
      assert.equal(frame.width, layout.size!.width);
      assert.equal(frame.height, layout.size!.height);
      // Never cropped: inside the padding on every side.
      assert.ok(frame.x >= PADDING - 1e-6 && frame.y >= PADDING - 1e-6, `${layout.id} ${width}x${height}`);
      assert.ok(frame.x + frame.drawWidth <= frame.width - PADDING + 1e-6);
      assert.ok(frame.y + frame.drawHeight <= frame.height - PADDING + 1e-6);
      // Centered, and the ratio is kept.
      close(frame.x, (frame.width - frame.drawWidth) / 2);
      close(frame.y, (frame.height - frame.drawHeight) / 2);
      close(frame.drawWidth / frame.drawHeight, width / height);
      // It fills the room in at least one direction (unless the upscale limit applies).
      const fills = Math.abs(frame.x - PADDING) < 1e-6 || Math.abs(frame.y - PADDING) < 1e-6;
      assert.ok(fills || frame.scale === MAX_UPSCALE, `${layout.id} ${width}x${height} fills its room`);
    }
  }
});

test('a wide diagram in 3:4 fills the width; a small one is enlarged at most ×3', () => {
  const wide = computeShareFrame({ width: 952, height: 400, layout: 'portrait-3-4' });
  close(wide.scale, 1);
  close(wide.x, 64);
  close(wide.y, (1440 - 400) / 2);
  const tiny = computeShareFrame({ width: 100, height: 50, layout: 'square' });
  assert.equal(tiny.scale, MAX_UPSCALE);
  close(tiny.drawWidth, 300);
});

test('caption and mark take bands above and below; the diagram stays centered in the rest', () => {
  const plain = computeShareFrame({ width: 400, height: 1200, layout: 'portrait-4-5' });
  const framed = computeShareFrame({ width: 400, height: 1200, layout: 'portrait-4-5', caption: true, mark: true });
  assert.ok(framed.scale < plain.scale, 'less room, smaller diagram');
  assert.ok(framed.caption && framed.mark);
  assert.ok(framed.caption.y < framed.y, 'caption above the diagram');
  assert.ok(framed.mark.y > framed.y + framed.drawHeight, 'mark below the diagram');
  assert.equal(framed.mark.y, framed.height - PADDING);
  assert.equal(framed.caption.maxWidth, 1080 - 2 * PADDING);
  assert.equal(plain.caption, null);
  assert.equal(plain.mark, null);
});

test('Original keeps the ratio, is at least 1080 px wide and enlarges small diagrams up to ×3', () => {
  const small = computeShareFrame({ width: 200, height: 100, layout: 'original' });
  assert.equal(small.scale, MAX_UPSCALE);
  assert.equal(small.width, 1080);
  assert.equal(small.height, Math.floor(100 * 3 + 2 * PADDING));
  const medium = computeShareFrame({ width: 600, height: 900, layout: 'original' });
  close(medium.scale, (1080 - 128) / 600);
  close(medium.drawWidth, 952);
  assert.equal(medium.width, 1080);
  const big = computeShareFrame({ width: 1600, height: 1000, layout: 'original' });
  assert.equal(big.scale, 1);
  assert.equal(big.width, 1600 + 128);
  assert.equal(big.height, 1000 + 128);
  assert.equal(big.capped, false);
});

test('the pixel cap keeps every image under 4096 px a side and 12 MP, scaling everything together', () => {
  for (const [width, height] of [[9000, 600], [600, 9000], [3800, 3800], [20000, 20000]]) {
    const frame = computeShareFrame({ width, height, layout: 'original', caption: true, mark: true });
    assert.ok(frame.width <= MAX_SIDE && frame.height <= MAX_SIDE, `${width}x${height}`);
    assert.ok(frame.width * frame.height <= MAX_PIXELS, `${width}x${height}: ${frame.width * frame.height}`);
    assert.equal(frame.capped, true);
    assert.ok(frame.padding < PADDING && frame.caption!.fontSize < 40, 'padding and text shrink with the image');
    close(frame.drawWidth / frame.drawHeight, width / height);
    assert.ok(frame.x + frame.drawWidth <= frame.width + 1e-6 && frame.y + frame.drawHeight <= frame.height + 1e-6);
  }
  // Fixed layouts are far below the cap.
  assert.equal(computeShareFrame({ width: 20000, height: 20000, layout: 'story' }).capped, false);
});

test('small text is judged on drawn pixels: fixed layouts that shrink, and an Original the cap shrank', () => {
  assert.equal(computeShareFrame({ width: 952, height: 400, layout: 'square' }).tooSmall, false);
  assert.equal(computeShareFrame({ width: 1904, height: 400, layout: 'square' }).tooSmall, false); // exactly ×0.5
  assert.equal(computeShareFrame({ width: 2400, height: 400, layout: 'square' }).tooSmall, true);
  assert.equal(computeShareFrame({ width: 600, height: 4000, layout: 'portrait-3-4' }).tooSmall, true);
  // Original is at least full size, until the pixel cap halves a very wide diagram.
  assert.equal(computeShareFrame({ width: 3000, height: 600, layout: 'original' }).tooSmall, false);
  const wide = computeShareFrame({ width: 9000, height: 600, layout: 'original' });
  assert.ok(wide.capped && wide.scale < 0.5);
  assert.equal(wide.tooSmall, true);
});

test('the advice recommends Original only when Original would be readable', () => {
  const ok = { tooSmall: false };
  const small = { tooSmall: true };
  assert.equal(smallTextAdvice(ok, 'square', true), null);
  assert.match(smallTextAdvice(small, 'square', false)!, /Original keeps it readable/);
  for (const advice of [smallTextAdvice(small, 'square', true), smallTextAdvice(small, 'original', true)]) {
    assert.doesNotMatch(advice!, /Original/);
    assert.match(advice!, /Download the SVG/);
  }
});

test('bad sizes and unknown layouts are refused', () => {
  assert.throws(() => computeShareFrame({ width: 0, height: 10, layout: 'square' }), RangeError);
  assert.throws(() => computeShareFrame({ width: Number.NaN, height: 10, layout: 'square' }), RangeError);
  assert.throws(() => computeShareFrame({ width: 10, height: 10, layout: 'banner' as ShareLayoutId }), RangeError);
});

test('cache keys differ for every input that changes the picture', () => {
  const base = { contentVersion: 3, theme: 'editorial', transparent: false, layout: 'square' as const, caption: null, mark: false };
  const key = shareImageKey(base);
  assert.equal(shareImageKey({ ...base }), key);
  for (const change of [
    { contentVersion: 4 }, { theme: 'midnight' }, { transparent: true }, { layout: 'story' as const }, { caption: 'Plan' }, { mark: true },
  ]) assert.notEqual(shareImageKey({ ...base, ...change }), key, JSON.stringify(change));
  // A caption that looks like another field can't collide.
  assert.notEqual(shareImageKey({ ...base, caption: 'true' }), shareImageKey({ ...base, caption: null, mark: true }));
});

test('social layouts are always painted; Original follows the preference', () => {
  assert.equal(effectiveTransparent('original', true), true);
  assert.equal(effectiveTransparent('original', false), false);
  for (const layout of ['portrait-3-4', 'portrait-4-5', 'square', 'story'] as const) assert.equal(effectiveTransparent(layout, true), false);
});

test('the LRU cache keeps the most recently used entries and releases the rest', () => {
  const released: string[] = [];
  const cache = createLruCache<string>(2, (value) => released.push(value));
  cache.set('a', 'A');
  cache.set('b', 'B');
  assert.equal(cache.get('a'), 'A'); // a is now the newest
  cache.set('c', 'C');
  assert.deepEqual(released, ['B']);
  assert.equal(cache.get('b'), undefined);
  assert.equal(cache.size, 2);
  cache.set('a', 'A2'); // replacing releases the old value
  assert.deepEqual(released, ['B', 'A']);
  cache.clear();
  assert.deepEqual(released.sort(), ['A', 'A2', 'B', 'C']);
  assert.equal(cache.size, 0);
});

test('caption text: front-matter title, else the file name, else nothing', () => {
  assert.equal(diagramTitle('---\ntitle: Release plan\n---\nflowchart TD\nA-->B', 'x.mmd'), 'Release plan');
  assert.equal(diagramTitle('---\nconfig:\n  look: neo\ntitle: "Quoted"\n---\ngraph', 'x.mmd'), 'Quoted');
  assert.equal(diagramTitle('flowchart TD\nA-->B', 'release-plan_v2.mmd'), 'Release plan v2');
  assert.equal(diagramTitle('flowchart TD', 'untitled.mmd'), '');
  assert.equal(diagramTitle('flowchart TD', '流程图.mmd'), '流程图');
  assert.equal(diagramTitle('flowchart TD', `${'a'.repeat(200)}.mmd`).length, 80);
  assert.equal(normalizeCaption('  two \n lines  '), 'two lines');
});

test('file names carry the layout and stay safe', () => {
  // With the caption on, the document's name is used.
  assert.equal(shareFileName('release-plan.mmd', 'portrait-3-4', true), 'release-plan-3x4.png');
  assert.equal(shareFileName('untitled.mmd', 'original', true), 'flowcanvas-diagram-original.png');
  assert.equal(shareFileName('My Plan (final).mermaid', 'story', true), 'my-plan-final-9x16.png');
  assert.equal(shareFileName('../../etc/passwd', 'square', true), 'etc-passwd-1x1.png');
  assert.equal(shareFileName('流程图.mmd', 'portrait-4-5', true), '流程图-4x5.png');
  // With it off, a generic name that keeps the layout.
  assert.equal(shareFileName('client-roadmap.mmd', 'portrait-3-4', false), 'flowcanvas-diagram-3x4.png');
  assert.equal(shareFileName('流程图.mmd', 'story', false), 'flowcanvas-diagram-9x16.png');
});

test('caption ink contrasts with the ground', () => {
  assert.equal(inkFor('#fdfaed'), '#1f2328');
  assert.equal(inkFor('#ffffff'), '#1f2328');
  assert.equal(inkFor('#0b1220'), '#f3f4f6');
  assert.equal(inkFor(null), '#3f3f46');
});
