import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';
import {pwaOptions} from './pwa.config';

// Production only: Vite's dev preamble and HMR need different privileges.
// A meta policy is carried by the built SPA HTML, including deep share links
// served through static-asset fallback. No Worker/API changes are needed.
function productionContentSecurityPolicy(): Plugin {
  return {
    name: 'flowcanvas-production-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler() {
        return [{
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: [
              "default-src 'self'",
              // Cloudflare Web Analytics: added by Cloudflare or by src/analytics.ts, reports to /cdn-cgi/rum on this origin.
              "script-src 'self' https://static.cloudflareinsights.com",
              "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
              "font-src 'self' data:", "connect-src 'self'",
              "object-src 'none'", "frame-src 'none'", "base-uri 'none'",
              "form-action 'none'", "worker-src 'self' blob:",
            ].join('; '),
          },
          injectTo: 'head-prepend',
        }];
      },
    },
  };
}

export default defineConfig({
  // FC4.4: manifest and service worker (production builds only).
  plugins: [productionContentSecurityPolicy(), react(), tailwindcss(), VitePWA(pwaOptions)],
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
  },
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
});
