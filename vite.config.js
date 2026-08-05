import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'Vivaleisure Parking',
        short_name: 'Parking',
        description: 'Scan parking receipts and submit them for reimbursement.',
        theme_color: '#667eea',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'logo192.png', sizes: '192x192', type: 'image/png' },
          { src: 'logo512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'logo512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Tesseract's wasm/language bundles are large and fetched from a CDN.
        // Cache them so a second scan works offline.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/cdn\.jsdelivr\.net\/npm\/tesseract\.js.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tesseract-assets',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
          {
            urlPattern: /^https:\/\/tessdata\.projectnaptha\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'tesseract-langdata',
              expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
        // Never serve API responses from the service worker.
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  build: {
    outDir: 'build',
    sourcemap: true,
    // exceljs, pdf-lib and tesseract.js are reached only through dynamic
    // import(), so the bundler already gives each its own chunk and they stay
    // out of the initial download. No manual chunking needed.
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/setupTests.js'],
    css: false,
    alias: {
      // Created by vite-plugin-pwa at build time; absent under vitest.
      'virtual:pwa-register': new URL(
        './src/test/pwa-register-stub.js',
        import.meta.url
      ).pathname,
    },
  },
});
