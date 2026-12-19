// FC4.4: renders the PWA icons from public/logo.svg with the Playwright
// Chromium already used for tests. Run after changing the logo:
//   node scripts/generate-pwa-icons.mjs
// (set PW_CHROMIUM to a Chromium binary if Playwright's own is not installed).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.resolve(import.meta.dirname, '..');
const logo = fs.readFileSync(path.join(root, 'public/logo.svg'), 'utf8');
const out = path.join(root, 'public/icons');
fs.mkdirSync(out, { recursive: true });

// The logo draws a rounded panel at 26..234 of a 260 box. Full-bleed variants
// paint the panel's gradient over the whole canvas instead, so platforms that
// mask or round the icon themselves (Android maskable, iOS) show no corners.
const fullBleed = (viewBox) => logo
  .replace(/viewBox="[^"]*"/, `viewBox="${viewBox}"`)
  .replace(/<rect x="26" y="26" width="208" height="208" rx="52" fill="url\(#fcLogoPanel\)"\/>/,
    '<rect x="-200" y="-200" width="660" height="660" fill="url(#fcLogoPanel)"/>')
  .replace(/<rect x="26" y="26" width="208" height="208" rx="52"\/>/, '<rect x="-200" y="-200" width="660" height="660"/>')
  // Grid lines run edge to edge, with two more on each axis at 26 and 226.
  .replace(/M26 (\d+)H234/g, 'M-200 $1H460')
  .replace(/M(\d+) 26V234/g, 'M$1 -200V460')
  .replace('<path d="M-200 66H460"/>', '<path d="M-200 26H460"/><path d="M-200 226H460"/><path d="M26 -200V460"/><path d="M226 -200V460"/><path d="M-200 66H460"/>');

const icons = [
  { file: 'icon-192.png', size: 192, svg: logo },
  { file: 'icon-512.png', size: 512, svg: logo },
  // Maskable: the graph must stay inside the central circle of 40 % radius.
  // A 280-unit view puts its farthest node 105 units from the center (< 112).
  { file: 'maskable-512.png', size: 512, svg: fullBleed('-10 -10 280 280') },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed('16 16 228 228') },
];

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
try {
  for (const { file, size, svg } of icons) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const sized = svg.replace('<svg ', `<svg width="${size}" height="${size}" `);
    await page.setContent(`<!doctype html><style>html,body{margin:0;background:transparent}svg{display:block}</style>${sized}`);
    await page.screenshot({ path: path.join(out, file), omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    await page.close();
    console.log(`public/icons/${file} ${size}×${size}`);
  }
} finally {
  await browser.close();
}
