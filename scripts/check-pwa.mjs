// FC4.4: checks the built PWA (dist/) after `npm run build`. Part of
// `npm run build:check`. Fails when the service worker could serve API data,
// when the manifest or icons are incomplete, or when the CSP was weakened.
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.cwd(), 'dist');
const errors = [];
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
const check = (ok, message) => { if (!ok) errors.push(message); };

function pngSize(file) {
  const buffer = fs.readFileSync(path.join(dist, file));
  if (buffer.toString('ascii', 1, 4) !== 'PNG') return null;
  return `${buffer.readUInt32BE(16)}x${buffer.readUInt32BE(20)}`;
}

for (const file of ['index.html', 'manifest.webmanifest', 'sw.js']) {
  if (!fs.existsSync(path.join(dist, file))) {
    console.error(`PWA check failed: dist/${file} is missing. Run a production build first.`);
    process.exit(1);
  }
}

// Manifest.
const manifest = JSON.parse(read('manifest.webmanifest'));
for (const field of ['name', 'short_name', 'start_url', 'scope', 'display', 'theme_color', 'background_color', 'id']) {
  check(typeof manifest[field] === 'string' && manifest[field], `manifest: missing ${field}`);
}
check(manifest.start_url === '/' && manifest.scope === '/', 'manifest: start_url and scope must be /');
check(manifest.display === 'standalone', 'manifest: display must be standalone');
const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
for (const icon of icons) {
  const file = icon.src.replace(/^\//, '');
  check(fs.existsSync(path.join(dist, file)), `manifest: icon ${icon.src} is not in the build`);
  if (fs.existsSync(path.join(dist, file))) check(pngSize(file) === icon.sizes, `manifest: ${icon.src} is ${pngSize(file)}, not ${icon.sizes}`);
}
check(icons.some((icon) => icon.sizes === '192x192' && icon.purpose === 'any'), 'manifest: needs a 192x192 icon');
check(icons.some((icon) => icon.sizes === '512x512' && icon.purpose === 'any'), 'manifest: needs a 512x512 icon');
check(icons.some((icon) => icon.purpose === 'maskable'), 'manifest: needs a maskable icon');

// index.html: manifest link, iOS tags, CSP unchanged, no inline scripts.
const html = read('index.html');
check(/<link rel="manifest" href="\/manifest\.webmanifest">/.test(html), 'index.html: no manifest link');
for (const name of ['apple-mobile-web-app-capable', 'apple-mobile-web-app-title', 'theme-color']) {
  check(html.includes(`name="${name}"`), `index.html: no ${name} meta tag`);
}
check(/<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png"/.test(html), 'index.html: no apple-touch-icon');
if (fs.existsSync(path.join(dist, 'icons/apple-touch-icon.png'))) {
  check(pngSize('icons/apple-touch-icon.png') === '180x180', 'apple-touch-icon must be 180x180');
}
const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)?.[1]?.replaceAll('&#39;', "'");
check(!!csp, 'index.html: CSP meta tag missing');
if (csp) {
  for (const directive of ["default-src 'self'", "script-src 'self' https://static.cloudflareinsights.com;", "connect-src 'self'", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'"]) {
    check(csp.includes(directive), `CSP: expected "${directive}"`);
  }
  check(!/unsafe-eval|script-src[^;]*unsafe-inline/.test(csp), 'CSP: scripts must not allow unsafe-eval or unsafe-inline');
}
check(!/<script(?![^>]*\bsrc=)[^>]*>/.test(html), 'index.html: inline <script> found (blocked by the CSP)');

// Service worker: precache only, nothing under /api, and no runtime routes
// besides the navigation fallback, which must exclude /api.
const sw = read('sw.js');
const urls = [...sw.matchAll(/url:"([^"]+)"/g)].map((match) => match[1]);
check(urls.length > 0, 'sw.js: empty precache');
check(urls.includes('index.html'), 'sw.js: index.html is not precached');
check(urls.some((url) => /^assets\/index-.*\.js$/.test(url)), 'sw.js: entry chunk is not precached');
check(urls.some((url) => /^assets\/mermaid\.core-.*\.js$/.test(url)), 'sw.js: lazy Mermaid chunk is not precached');
check(!urls.some((url) => /(^|\/)api\//.test(url)), 'sw.js: an /api URL is precached');
check(new Set(urls).size === urls.length, 'sw.js: duplicate precache entries');
const routes = (sw.match(/registerRoute\(/g) || []).length;
check(routes === 1, `sw.js: expected only the navigation route, found ${routes} registerRoute calls`);
check(/NavigationRoute\([^)]*createHandlerBoundToURL\("\/index\.html"\)[^)]*denylist:\[\/\^\\\/api\\\/\//.test(sw),
  'sw.js: the navigation fallback must deny /api/');
check(!/skipWaiting\(\)/.test(sw.replace(/addEventListener\("message"[^}]*\}/, '')), 'sw.js: must wait for the user before activating (no unconditional skipWaiting)');

if (errors.length) {
  console.error(['PWA check failed:', ...errors.map((error) => `- ${error}`)].join('\n'));
  process.exit(1);
}
console.log(`PWA check passed: ${urls.length} precached files, manifest "${manifest.short_name}", ${icons.length} icons.`);
