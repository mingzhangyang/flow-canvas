import assert from 'node:assert/strict';
import test from 'node:test';
import { ZOOM_MAX, ZOOM_MIN } from '../../src/domain/view-state';
import {
  BUTTON_ZOOM_FACTOR, MAX_EVENT_FACTOR, clampScale, stepScale, wheelPixels, wheelZoomFactor, zoomAroundPoint, zoomDuration,
} from '../../src/utils/zoom';

const notch = (deltaY: number, deltaMode = 0, ctrlKey = false) => ({ deltaY, deltaMode, ctrlKey });

test('FC4.4 regression: one mouse-wheel notch is a small step, not a jump across the range', () => {
  // The old wheel zoom added 0.015 × 100 = 1.5 to the scale per notch, so
  // from 1.5 a single notch out reached the 0.1 minimum.
  for (const scale of [0.1, 0.3, 1, 1.5, 4, 10]) {
    const zoomedIn = clampScale(scale * wheelZoomFactor(notch(-100)));
    const zoomedOut = clampScale(scale * wheelZoomFactor(notch(100)));
    assert.ok(zoomedIn / scale <= 1.25 + 1e-9, `in from ${scale}: ${zoomedIn}`);
    assert.ok(scale / zoomedOut <= 1.25 + 1e-9, `out from ${scale}: ${zoomedOut}`);
  }
  assert.ok(clampScale(1.5 * wheelZoomFactor(notch(100))) > 1);
});

test('wheel zoom is multiplicative and symmetric: N notches in then N out return to the start', () => {
  let scale = 0.8;
  for (let i = 0; i < 7; i += 1) scale *= wheelZoomFactor(notch(-100));
  for (let i = 0; i < 7; i += 1) scale *= wheelZoomFactor(notch(100));
  assert.ok(Math.abs(scale - 0.8) < 1e-9);
});

test('going from the minimum to the maximum takes many notches', () => {
  let scale = ZOOM_MIN;
  let notches = 0;
  while (scale < ZOOM_MAX && notches < 1000) {
    scale = clampScale(scale * wheelZoomFactor(notch(-100)));
    notches += 1;
  }
  assert.ok(notches >= 20, `${notches} notches`);
});

test('line and page deltas are converted to pixels; a single event is capped', () => {
  assert.equal(wheelPixels(notch(3, 1)), 99);
  assert.equal(wheelPixels(notch(1, 2)), 800);
  assert.equal(wheelPixels(notch(Number.NaN)), 0);
  assert.equal(wheelZoomFactor(notch(-1, 2)), MAX_EVENT_FACTOR);
  assert.equal(wheelZoomFactor(notch(10_000)), 1 / MAX_EVENT_FACTOR);
  // Firefox line-mode notch (3 lines) is about the same step as a 100 px notch.
  assert.ok(Math.abs(wheelZoomFactor(notch(-3, 1)) - wheelZoomFactor(notch(-100))) < 0.03);
});

test('trackpad pinch (ctrl + wheel) follows small deltas proportionally', () => {
  const factor = wheelZoomFactor(notch(-5, 0, true));
  assert.ok(factor > 1.04 && factor < 1.06, String(factor));
  assert.ok(Math.abs(wheelZoomFactor(notch(5, 0, true)) * factor - 1) < 1e-9);
});

test('a mouse-wheel notch with Ctrl held steps like a plain notch, not like a pinch', async () => {
  const { isPinch } = await import('../../src/utils/zoom');
  assert.equal(isPinch(notch(-5, 0, true)), true);
  assert.equal(isPinch(notch(-5, 0, false)), false);
  for (const ctrlNotch of [notch(-100, 0, true), notch(-3, 1, true), notch(-1, 2, true)]) {
    assert.equal(isPinch(ctrlNotch), false);
  }
  assert.equal(wheelZoomFactor(notch(-100, 0, true)), wheelZoomFactor(notch(-100)));
  assert.equal(wheelZoomFactor(notch(-3, 1, true)), wheelZoomFactor(notch(-3, 1)));
  assert.ok(wheelZoomFactor(notch(-100, 0, true)) < 1.3);
});

test('button steps are ×1.25 and stop at the limits', () => {
  assert.equal(stepScale(1, 1), BUTTON_ZOOM_FACTOR);
  assert.equal(stepScale(1, -1), 1 / BUTTON_ZOOM_FACTOR);
  assert.equal(stepScale(9.5, 1), ZOOM_MAX);
  assert.equal(stepScale(0.11, -1), ZOOM_MIN);
  assert.equal(clampScale(Number.NaN), 1);
});

test('zooming around a point keeps that content point under it', () => {
  const view = { scale: 2, positionX: -40, positionY: 30 };
  const point = { x: 300, y: 200 };
  const contentX = (point.x - view.positionX) / view.scale;
  const contentY = (point.y - view.positionY) / view.scale;
  const next = zoomAroundPoint(view, 3, point);
  assert.equal(next.scale, 3);
  assert.ok(Math.abs(next.positionX + contentX * 3 - point.x) < 1e-9);
  assert.ok(Math.abs(next.positionY + contentY * 3 - point.y) < 1e-9);
  assert.equal(zoomAroundPoint(view, 50, point).scale, ZOOM_MAX);
});

test('reduced motion makes every zoom instant', () => {
  assert.equal(zoomDuration(200, false), 200);
  assert.equal(zoomDuration(200, true), 0);
});

test('a zoom tween keeps the zoom point still on every frame and ends exactly on the target', async () => {
  const { tweenView, easeOut } = await import('../../src/utils/zoom');
  const from = { scale: 1, positionX: 10, positionY: -20 };
  const point = { x: 400, y: 300 };
  const to = zoomAroundPoint(from, 2.5, point);
  const contentX = (point.x - from.positionX) / from.scale;
  const contentY = (point.y - from.positionY) / from.scale;
  let last = from.scale;
  for (let i = 1; i <= 10; i += 1) {
    const view = tweenView(from, to, i / 10);
    assert.ok(Math.abs(view.positionX + contentX * view.scale - point.x) < 1e-6);
    assert.ok(Math.abs(view.positionY + contentY * view.scale - point.y) < 1e-6);
    assert.ok(view.scale >= last);
    last = view.scale;
  }
  assert.deepEqual(tweenView(from, to, 1), to);
  assert.equal(easeOut(-1), 0);
  assert.equal(easeOut(2), 1);
  // A pan without a scale change moves linearly in eased time.
  const pan = tweenView(from, { ...from, positionX: 110 }, 0.5);
  assert.equal(pan.scale, 1);
  assert.ok(pan.positionX > 60 && pan.positionX < 110);
});
