import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// De app staat online op https://lennardhooft.github.io/mealprep/ (GitHub Pages).
export default defineConfig({
  base: '/mealprep/',
  plugins: [
    react(),
    VitePWA({
      // Een nieuwe versie wacht tot je op "Vernieuwen" tikt, zodat je nooit midden in iets herladen wordt.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Mealprep',
        short_name: 'Mealprep',
        description: 'Je meals bewaren, koken, plannen, kopen en invriezen.',
        lang: 'nl-BE',
        start_url: '/mealprep/vandaag',
        scope: '/mealprep/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0E1220',
        theme_color: '#2F5BEA',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: '/mealprep/index.html',
        // Supabase nooit uit de cache: offline gegevens komen uit de eigen kopie op het toestel.
        navigateFallbackDenylist: [/^\/mealprep\/404\.html$/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  server: { port: 5181, strictPort: true },
  preview: { port: 5181, strictPort: true },
  build: {
    target: 'es2022',
    sourcemap: false,
    // Bibliotheken apart: bij een nieuwe versie van de app hoeven die niet opnieuw gedownload te worden.
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'supabase', test: /node_modules[\\/]@supabase/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'icons', test: /node_modules[\\/]lucide-react/ },
          ],
        },
      },
    },
  },
});
