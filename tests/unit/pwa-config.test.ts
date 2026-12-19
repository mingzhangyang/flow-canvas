import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { PWA_THEME_COLOR, pwaOptions } from '../../pwa.config';

// FC4.4: the service worker may cache the app, never API data.
const workbox = pwaOptions.workbox!;

test('no runtime caching: API and gallery responses always come from the network', () => {
  assert.deepEqual(workbox.runtimeCaching, []);
  assert.ok(!workbox.globPatterns!.some((pattern) => /api/.test(pattern)));
});

test('the navigation fallback serves the app shell, but never for /api or files', () => {
  assert.equal(workbox.navigateFallback, '/index.html');
  const denied = (path: string) => workbox.navigateFallbackDenylist!.some((pattern) => pattern.test(path));
  for (const path of ['/api/gallery', '/api/diagrams/abc', '/sw.js', '/icons/icon-192.png', '/manifest.webmanifest']) {
    assert.ok(denied(path), `${path} must not get index.html`);
  }
  for (const path of ['/', '/gallery', '/d/abc123', '/about', '/privacy', '/terms']) {
    assert.ok(!denied(path), `${path} should open offline`);
  }
});

test('updates wait for the user: no skipWaiting or clientsClaim on install', () => {
  assert.equal(pwaOptions.registerType, 'prompt');
  assert.equal(workbox.skipWaiting, false);
  assert.equal(workbox.clientsClaim, false);
  assert.equal(workbox.cleanupOutdatedCaches, true);
});

test('registration is never injected as an inline script (the CSP forbids inline scripts)', () => {
  assert.equal(pwaOptions.injectRegister, false);
  assert.equal(pwaOptions.devOptions?.enabled, false);
});

test('the manifest is complete and matches index.html', () => {
  const manifest = pwaOptions.manifest as Record<string, unknown> & { icons: Array<{ sizes: string; purpose: string }> };
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, PWA_THEME_COLOR);
  assert.ok(manifest.icons.some((icon) => icon.sizes === '192x192'));
  assert.ok(manifest.icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'maskable'));
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
  assert.ok(html.includes(`content="${PWA_THEME_COLOR}"`));
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(html, /name="apple-mobile-web-app-title" content="FlowCanvas"/);
  assert.match(html, /viewport-fit=cover/);
});
