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
        theme_color: '#FAFAF8',
        background_color: '#FAFAF8',
        display: 'standalone',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
      workbox: {
        // `mjs`: pdf.js's worker, which the document viewer needs offline; `wasm`: SQLite, which
        // the Anki import reads packages with.
        globPatterns: ['**/*.{js,mjs,wasm,css,html,svg,woff2}'],
        // The app's code must be precached to open offline, whatever its size (Workbox skips
        // files over 2 MiB by default, and the build fails).
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        // CJK and Arabic fonts come in a hundred slices each: the browser fetches the ones a page
        // needs, kept once fetched; one not fetched yet, offline, falls back to a system font.
        globIgnores: ['**/noto-{sans,serif}-{jp,sc,kr}-*', '**/ibm-plex-sans-arabic-*'],
        runtimeCaching: [
          {
            urlPattern: /(noto-(sans|serif)-(jp|sc|kr)|ibm-plex-sans-arabic)-.*\.woff2$/,
            handler: 'CacheFirst',
            options: { cacheName: 'language-fonts' },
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
