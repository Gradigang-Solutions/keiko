import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Workspace packages resolve to their TypeScript source (see `@keiko/source` in package exports).
const conditions = ['@keiko/source', 'module', 'browser', 'development|production']

export default defineConfig({
  resolve: { conditions, alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    // The app opens with no network: its files are cached by a service worker, updated in the
    // background and used at the next start.
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Keiko',
        short_name: 'Keiko',
        description: 'Spaced repetition, offline first.',
        theme_color: '#5847C2',
        background_color: '#FAFAF8',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // The logo's font comes in a hundred subsets for one glyph: the browser fetches the one it
        // needs, kept once fetched; a missing one falls back to the system's mincho.
        globIgnores: ['**/noto-serif-jp-*'],
        runtimeCaching: [
          {
            urlPattern: /noto-serif-jp-.*\.woff2$/,
            handler: 'CacheFirst',
            options: { cacheName: 'logo-font' },
          },
        ],
        // The API is never cached: it's the server's answer or nothing.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    port: 5173,
    // The API on the same origin, as in production (`/api` in front of the server).
    proxy: {
      '/api': { target: 'http://localhost:3000', rewrite: (path) => path.replace(/^\/api/, '') },
    },
  },
})
