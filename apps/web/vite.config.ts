import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Workspace packages resolve to their TypeScript source (see `@keiko/source` in package exports).
const conditions = ['@keiko/source', 'module', 'browser', 'development|production']

/**
 * Markdown's dependencies whose browser build needs the DOM (`DOMParser`, `document`), which a
 * worker doesn't have (the device runs in one: storage.md §4): their worker build instead, which
 * runs on the page too. Found through pnpm's links to every installed package.
 */
const workerBuild = (name: string) =>
  join(
    realpathSync(
      fileURLToPath(new URL(`../../node_modules/.pnpm/node_modules/${name}`, import.meta.url)),
    ),
    'index.js',
  )

export default defineConfig({
  resolve: {
    conditions,
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      'hast-util-from-html-isomorphic': workerBuild('hast-util-from-html-isomorphic'),
      'decode-named-character-reference': workerBuild('decode-named-character-reference'),
    },
  },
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
          // Account pictures, for offline: Keiko's own are named by their file's hash, so one
          // address never changes (the server redirects it to the stored file: an opaque
          // response, kept as it is); a provider's are kept and refreshed when online.
          {
            urlPattern: ({ url }) => /\/api\/pictures\/[^/]+\/[^/]+$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'account-pictures',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 40 },
            },
          },
          {
            urlPattern: ({ url }) =>
              [
                'lh3.googleusercontent.com',
                'avatars.githubusercontent.com',
                'cdn.discordapp.com',
              ].includes(url.hostname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'provider-pictures',
              cacheableResponse: { statuses: [0, 200] },
              expiration: { maxEntries: 40 },
            },
          },
        ],
        // The API is never cached: it's the server's answer or nothing.
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  // SQLite's WebAssembly build loads its own files: left out of dependency optimisation (its docs).
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  server: {
    port: 5173,
    // The API on the same origin, as in production (`/api` in front of the server).
    proxy: {
      '/api': { target: 'http://localhost:3000', rewrite: (path) => path.replace(/^\/api/, '') },
    },
  },
})
