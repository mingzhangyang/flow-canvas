import { test, type Page } from '@playwright/test';
import { expect } from './editor-helpers';

// FC4.4: the owner saw the preview jump from the minimum zoom straight to the
// maximum. The wheel zoom added 0.015 × |deltaY| to the scale, so one 100 px
// notch changed it by ±1.5. These tests pin the fix: every input is a small
// multiplicative step, button and wheel steps animate, and the system "reduce
// motion" setting makes them instant.

const image = (page: Page) => page.getByTestId('diagram-image');
const scale = (page: Page) => image(page).locator('xpath=../..')
  .evaluate((node) => new DOMMatrix(getComputedStyle(node).transform).a);

async function settledScale(page: Page) {
  const samples: number[] = [];
  await expect.poll(async () => {
    await page.waitForTimeout(150);
    samples.push(await scale(page));
    const recent = samples.slice(-4);
    return recent.length === 4 && Math.max(...recent) - Math.min(...recent) < 0.0005;
  }, { timeout: 15_000 }).toBe(true);
  return samples[samples.length - 1];
}

/** Records the scale on every animation frame until stopFrames() is called. */
async function startFrames(page: Page) {
  await page.evaluate(() => {
    const g = window as typeof window & { __frames?: number[]; __recording?: boolean };
    const node = document.querySelector('[data-testid=diagram-image]')!.parentElement!.parentElement!;
    g.__frames = [];
    g.__recording = true;
    const tick = () => {
      if (!g.__recording) return;
      g.__frames!.push(new DOMMatrix(getComputedStyle(node).transform).a);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function stopFrames(page: Page) {
  return page.evaluate(() => {
    const g = window as typeof window & { __frames?: number[]; __recording?: boolean };
    g.__recording = false;
    return g.__frames ?? [];
  });
}

async function ready(page: Page) {
  await page.goto('/');
  await expect(image(page)).toBeVisible();
  const box = (await page.getByTestId('preview-viewport').boundingBox())!;
  // Over the diagram, away from the controls at the bottom.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  return settledScale(page);
}

test.describe('preview zoom', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('one wheel notch is a small step in either direction, never a jump to a limit', async ({ page }) => {
    const start = await ready(page);
    await page.mouse.wheel(0, -100);
    const zoomedIn = await settledScale(page);
    expect(zoomedIn / start).toBeGreaterThan(1.1);
    expect(zoomedIn / start).toBeLessThan(1.3);

    await page.mouse.wheel(0, 100);
    expect(await settledScale(page)).toBeCloseTo(start, 3);
    await page.mouse.wheel(0, 100);
    const zoomedOut = await settledScale(page);
    expect(start / zoomedOut).toBeGreaterThan(1.1);
    expect(start / zoomedOut).toBeLessThan(1.3);
  });

  test('wheeling from the fitted view to the maximum passes through many scales', async ({ page }) => {
    const start = await ready(page);
    const seen = [start];
    for (let i = 0; i < 40 && seen[seen.length - 1] < 9.99; i += 1) {
      await page.mouse.wheel(0, -100);
      seen.push(await settledScale(page));
    }
    expect(seen[seen.length - 1]).toBeCloseTo(10, 2);
    for (let i = 1; i < seen.length; i += 1) {
      expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]);
      expect(seen[i] / seen[i - 1]).toBeLessThan(1.3);
    }
    expect(seen.length).toBeGreaterThan(8);
  });

  test('a wheel notch eases in over several frames', async ({ page }) => {
    const start = await ready(page);
    await startFrames(page);
    await page.mouse.wheel(0, -100);
    const end = await settledScale(page);
    const frames = await stopFrames(page);
    const between = frames.filter((value) => value > start + 0.001 && value < end - 0.001);
    expect(between.length).toBeGreaterThanOrEqual(1);
  });

  test('trackpad pinch (ctrl + wheel) follows small deltas without a page zoom', async ({ page }) => {
    const start = await ready(page);
    await page.keyboard.down('Control');
    for (let i = 0; i < 10; i += 1) await page.mouse.wheel(0, -5);
    await page.keyboard.up('Control');
    const pinched = await settledScale(page);
    // 10 × 5 px at 1 % per px is e^0.5 ≈ 1.65.
    expect(pinched / start).toBeGreaterThan(1.5);
    expect(pinched / start).toBeLessThan(1.8);
    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  });

  test('a wheel notch with Ctrl held is the same small, animated step as without', async ({ page }) => {
    const start = await ready(page);
    await startFrames(page);
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    const end = await settledScale(page);
    const frames = await stopFrames(page);
    // PR #20 review: it used to double at once, without frames in between.
    expect(end / start).toBeGreaterThan(1.1);
    expect(end / start).toBeLessThan(1.35);
    expect(frames.filter((value) => value > start + 0.001 && value < end - 0.001).length).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => window.visualViewport?.scale ?? 1)).toBe(1);
  });

  test('Zoom in and Zoom out step by ×1.25 and animate', async ({ page }) => {
    const start = await ready(page);
    await startFrames(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const end = await settledScale(page);
    const frames = await stopFrames(page);
    expect(end / start).toBeCloseTo(1.25, 2);
    expect(frames.filter((value) => value > start + 0.001 && value < end - 0.001).length).toBeGreaterThanOrEqual(1);

    await page.getByRole('button', { name: 'Zoom out' }).click();
    expect(await settledScale(page)).toBeCloseTo(start, 3);
  });

  test('quick presses add up evenly instead of compounding from mid-animation', async ({ page }) => {
    const start = await ready(page);
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });
    await zoomIn.click();
    await zoomIn.click();
    await zoomIn.click();
    expect(await settledScale(page) / start).toBeCloseTo(1.25 ** 3, 2);
  });

  test('Safari trackpad pinch (gesture events) scales with the gesture', async ({ page }) => {
    const start = await ready(page);
    const prevented = await page.getByTestId('preview-viewport').evaluate((viewport) => {
      const rect = viewport.getBoundingClientRect();
      const fire = (type: string, scale: number) => {
        const event = Object.assign(new Event(type, { bubbles: true, cancelable: true }), {
          scale, clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 3,
        });
        viewport.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const results = [fire('gesturestart', 1)];
      for (const value of [1.1, 1.3, 1.5]) results.push(fire('gesturechange', value));
      results.push(fire('gestureend', 1.5));
      return results.every(Boolean);
    });
    expect(prevented).toBe(true);
    expect(await settledScale(page) / start).toBeCloseTo(1.5, 2);
  });

  test('a two-finger touch pinch scales in proportion to the fingers', async ({ browserName, page }) => {
    test.skip(browserName !== 'chromium', 'uses the Chrome DevTools Protocol for touch input');
    const start = await ready(page);
    const box = (await page.getByTestId('preview-viewport').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 3;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', half: number) => cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: cx - half, y: cy, id: 1 }, { x: cx + half, y: cy, id: 2 }],
    });
    await touch('touchStart', 50);
    const seen: number[] = [];
    for (let half = 55; half <= 100; half += 5) {
      await touch('touchMove', half);
      seen.push(await scale(page));
    }
    await touch('touchEnd', 100);
    const end = await settledScale(page);
    // The fingers moved twice as far apart.
    expect(end / start).toBeGreaterThan(1.7);
    expect(end / start).toBeLessThan(2.3);
    for (let i = 1; i < seen.length; i += 1) expect(seen[i] / Math.max(seen[i - 1], 1e-6)).toBeLessThan(1.3);
  });
});

test.describe('preview zoom with reduced motion', () => {
  test.use({ viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' } });

  test('buttons and wheel still step, but without animation frames in between', async ({ page }) => {
    const start = await ready(page);
    await startFrames(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const afterButton = await settledScale(page);
    const box = (await page.getByTestId('preview-viewport').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
    await page.mouse.wheel(0, -100);
    const afterWheel = await settledScale(page);
    const frames = await stopFrames(page);
    expect(afterButton / start).toBeCloseTo(1.25, 2);
    expect(afterWheel / afterButton).toBeGreaterThan(1.1);
    const tween = (from: number, to: number) => frames.filter((value) => value > from + 0.001 && value < to - 0.001);
    expect(tween(start, afterButton)).toEqual([]);
    expect(tween(afterButton, afterWheel)).toEqual([]);
  });

  test('the diagram is measured and fitted as without reduced motion', async ({ browser, page }) => {
    // FC4.1's reduced-motion rule used `transition-duration: 0.01ms` on every
    // element, which started a transition on every property change. Mermaid
    // then measured its nodes before they moved (a 2109×2088 image for the
    // 421×497 default diagram) and an instant fit read the old transform.
    const fitted = await ready(page);
    const size = () => image(page).evaluate((img: HTMLImageElement) => [img.width, img.height]);
    const reduced = await size();
    const other = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'no-preference' });
    try {
      await other.goto(page.url());
      await expect(image(other)).toBeVisible();
      expect(await image(other).evaluate((img: HTMLImageElement) => [img.width, img.height])).toEqual(reduced);
      expect(await settledScale(other)).toBeCloseTo(fitted, 2);
    } finally {
      await other.close();
    }
  });

  test('Fit jumps straight to the fitted scale', async ({ page }) => {
    const fitted = await ready(page);
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    const zoomed = await settledScale(page);
    await startFrames(page);
    await page.getByRole('button', { name: 'Fit diagram to view' }).click();
    expect(await settledScale(page)).toBeCloseTo(fitted, 3);
    const frames = await stopFrames(page);
    expect(frames.filter((value) => value > fitted + 0.001 && value < zoomed - 0.001)).toEqual([]);
  });
});
