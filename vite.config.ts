import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';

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
              "default-src 'self'", "script-src 'self'",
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
  plugins: [productionContentSecurityPolicy(), react(), tailwindcss()],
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
