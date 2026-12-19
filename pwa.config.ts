import type { VitePWAOptions } from 'vite-plugin-pwa';

// FC4.4: installable app with an offline app shell. Kept apart from
// vite.config.ts so tests/unit/pwa-config.test.ts can check the caching rules.
//
// What the service worker may and may not do:
// - It precaches the build: index.html, every JS/CSS chunk (including the lazy
//   Mermaid, CodeMirror, template and theme chunks), the font and the icons.
//   These are hashed, immutable files that are the same for every user.
// - It never handles /api/*. There is no runtime caching at all, so gallery
//   lists, published diagrams and publish requests always go to the network,
//   exactly as before (the Worker answers them with Cache-Control: no-store).
// - Navigations fall back to the cached index.html (so /, /gallery, /d/:id and
//   the info pages open offline), except /api/* and real files.
// - A new version waits until the user chooses to reload (registerType
//   'prompt'): an unprompted reload could interrupt typing. Drafts are saved
//   locally either way.

// The app's --background in light and dark (oklch 0.985 0.018 96 and 0.145 0.035 232).
export const PWA_THEME_COLOR = '#fdfaed';
export const PWA_THEME_COLOR_DARK = '#000c16';

export const pwaOptions: Partial<VitePWAOptions> = {
  registerType: 'prompt',
  // Registration is imported lazily from src/pwa/register.ts; nothing is
  // injected into index.html (an inline script would break the CSP).
  injectRegister: false,
  strategies: 'generateSW',
  filename: 'sw.js',
  manifestFilename: 'manifest.webmanifest',
  // The glob below already precaches the icons and the plugin adds the manifest.
  includeManifestIcons: false,
  devOptions: { enabled: false },
  manifest: {
    id: '/',
    name: 'FlowCanvas — Mermaid Diagram Studio',
    short_name: 'FlowCanvas',
    description: 'Write Mermaid, see the diagram, export SVG or PNG. Works offline; drafts stay on this device.',
    lang: 'en',
    dir: 'ltr',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['standalone', 'minimal-ui'],
    orientation: 'any',
    theme_color: PWA_THEME_COLOR,
    background_color: PWA_THEME_COLOR,
    categories: ['productivity', 'developer tools', 'graphics'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
    // Social-card images are for link previews, not the app.
    globIgnores: ['**/og-image.*'],
    // The largest lazy chunk (Mermaid core) is about 0.6 MB; leave headroom.
    maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
    navigateFallback: '/index.html',
    navigateFallbackDenylist: [/^\/api\//, /\/[^/?]+\.[^/]+$/],
    runtimeCaching: [],
    cleanupOutdatedCaches: true,
    clientsClaim: false,
    skipWaiting: false,
    // Hashed chunk names already change with their content.
    dontCacheBustURLsMatching: /^assets\//,
  },
};
