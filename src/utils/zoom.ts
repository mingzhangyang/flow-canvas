// FC4.4: preview zoom math. DOM-free, so the steps can be checked in unit tests.
//
// Before FC4.4 the wheel used react-zoom-pan-pinch's default, which adds
// `0.015 × |deltaY|` to the scale. A mouse wheel notch is about 100 px, so one
// notch changed the scale by ±1.5 whatever the current scale: from a fitted
// 0.3 one notch went to 1.8, and one notch back from 1.5 hit the 0.1 minimum.
// Zoom is now multiplicative: each input multiplies the scale by a factor, so
// every notch or button press is the same visual step at any scale.

import { ZOOM_MAX, ZOOM_MIN } from '../domain/view-state';

/** One button press or Alt+=/Alt+- multiplies or divides the scale by this. */
export const BUTTON_ZOOM_FACTOR = 1.25;
/** Wheel: ln(scale) changes by this per pixel of scroll (100 px ≈ ×1.22). */
export const WHEEL_ZOOM_RATE = 0.002;
/**
 * Trackpad pinch (Chromium and Firefox send it as a wheel event with
 * ctrlKey): ln(scale) changes by this per pixel, so the image follows the
 * fingers.
 */
export const PINCH_ZOOM_RATE = 0.01;
/** No single event may change the scale by more than this factor. */
export const MAX_EVENT_FACTOR = 2;

/** Animation lengths in ms (FC4.1 motion tokens: 120 small, 200 medium). */
export const ZOOM_MOTION = { button: 200, wheel: 120, fit: 240 } as const;

// Firefox reports a mouse-wheel notch as 3 lines; 33 px a line makes it about
// the 100 px notch of other browsers.
const LINE_PX = 33;
const PAGE_PX = 800;

export function clampScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, scale));
}

/** The scale after one button step, `direction` 1 for in and -1 for out. */
export function stepScale(scale: number, direction: 1 | -1): number {
  return clampScale(scale * BUTTON_ZOOM_FACTOR ** direction);
}

export interface WheelInput {
  deltaY: number;
  /** WheelEvent.deltaMode: 0 pixels, 1 lines (Firefox mouse wheels), 2 pages. */
  deltaMode: number;
  ctrlKey: boolean;
}

/** Wheel delta in pixels, whatever unit the browser reported. */
export function wheelPixels({ deltaY, deltaMode }: WheelInput): number {
  if (!Number.isFinite(deltaY)) return 0;
  return deltaMode === 1 ? deltaY * LINE_PX : deltaMode === 2 ? deltaY * PAGE_PX : deltaY;
}

/**
 * Below this many pixels, a ctrl + wheel event in pixel mode is a trackpad
 * pinch (Chrome, Edge and Firefox send pinches that way, a few px per event).
 * A mouse-wheel notch with Ctrl held is 100 px, or lines or pages.
 */
export const PINCH_MAX_PX = 50;

/**
 * A trackpad pinch, as opposed to a wheel notch with Ctrl held (PR #20 review:
 * those were taken as pinches, so each notch doubled the scale at once).
 */
export function isPinch(input: WheelInput): boolean {
  return !!input.ctrlKey && input.deltaMode === 0 && Math.abs(input.deltaY) < PINCH_MAX_PX;
}

/** The factor one wheel event multiplies the scale by (> 1 zooms in). */
export function wheelZoomFactor(input: WheelInput): number {
  const rate = isPinch(input) ? PINCH_ZOOM_RATE : WHEEL_ZOOM_RATE;
  const factor = Math.exp(-wheelPixels(input) * rate);
  return Math.min(MAX_EVENT_FACTOR, Math.max(1 / MAX_EVENT_FACTOR, factor));
}

export interface ViewTransform {
  scale: number;
  positionX: number;
  positionY: number;
}

/**
 * The transform at `scale` that keeps the content point under `point` (in the
 * wrapper's coordinates) where it is. The content is drawn at
 * `translate(positionX, positionY) scale(scale)` from its top-left corner.
 */
export function zoomAroundPoint(view: ViewTransform, scale: number, point: { x: number; y: number }): ViewTransform {
  const next = clampScale(scale);
  const ratio = next / view.scale;
  return {
    scale: next,
    positionX: point.x - (point.x - view.positionX) * ratio,
    positionY: point.y - (point.y - view.positionY) * ratio,
  };
}

/** Animation time for a zoom: none when the system asks for reduced motion. */
export function zoomDuration(ms: number, reducedMotion: boolean): number {
  return reducedMotion ? 0 : ms;
}

/** Ease-out (cubic), the FC4.1 motion curve for zoom steps. */
export function easeOut(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 3;
}

/**
 * The view `t` (0–1, linear time) of the way from `from` to `to`. The scale
 * moves geometrically, so every frame is the same visual step, and the
 * position follows the scale, so the point both views zoom around stays still
 * on every frame instead of drifting and coming back.
 */
export function tweenView(from: ViewTransform, to: ViewTransform, t: number): ViewTransform {
  const e = easeOut(t);
  if (e >= 1) return to;
  const sameScale = Math.abs(to.scale - from.scale) < 1e-9;
  const scale = sameScale ? from.scale : from.scale * (to.scale / from.scale) ** e;
  const k = sameScale ? e : (scale - from.scale) / (to.scale - from.scale);
  return {
    scale,
    positionX: from.positionX + (to.positionX - from.positionX) * k,
    positionY: from.positionY + (to.positionY - from.positionY) * k,
  };
}
