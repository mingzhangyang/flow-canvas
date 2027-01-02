const HOST = 'flow.orangely.xyz';
/** Cloudflare Web Analytics site tag. It is public: every page that counts visits shows it. */
const TOKEN = 'd9478788f4244de28a26ddb058e80920';

/**
 * Counts visits that Cloudflare's own script misses. Cloudflare adds its script only to pages a
 * browser requests from the network. Once the service worker is installed, every visit opens the
 * precached index.html, which has no such script, so the app adds it here.
 *
 * Call it after the load event: a script that Cloudflare added is in the page by then, and the
 * visit is left to that one.
 */
export function setupAnalytics() {
  if (window.location.hostname !== HOST || document.querySelector('script[data-cf-beacon]')) return;
  const script = document.createElement('script');
  script.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  // Reports go to this site, which connect-src 'self' covers. By default a script without
  // Cloudflare's own settings reports to cloudflareinsights.com, which the CSP blocks.
  script.dataset.cfBeacon = JSON.stringify({ token: TOKEN, send: { to: '/cdn-cgi/rum' } });
  document.head.append(script);
}
