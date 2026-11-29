import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), VitePWA({
      registerType: 'autoUpdate',
      // Capacitor manages its own bundled web assets; do not inject a PWA worker into Android.
      injectRegister: false,
      includeAssets: ['kram-icon.svg'],
      workbox: {runtimeCaching:[{urlPattern:({request})=>request.destination==='image',handler:'CacheFirst',options:{cacheName:'kram-exercise-images',expiration:{maxEntries:100,maxAgeSeconds:60*60*24*30},cacheableResponse:{statuses:[0,200]}}}]},
      manifest: {
        name: 'KRAM Personal Planner',
        short_name: 'KRAM',
        description: 'Your day, your pace. Plan tasks, schedules and habits.',
        theme_color: '#F6F2EA',
        background_color: '#F6F2EA',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        scope: '/',
        icons: [{ src: '/kram-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
    })],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
