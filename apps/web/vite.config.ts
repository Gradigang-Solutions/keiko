import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readRelease, type Release } from '../../packages/data/src/sync/compatibility.ts'
import { buildLogo, iconLogos, type Build } from '../../packages/tokens/src/logo.ts'

const conditions = ['@keiko/source', 'module', 'browser', 'development|production']

// These Markdown dependencies' browser builds need the DOM, which the device's worker lacks: use
// their worker builds, which run on the page too.
const workerBuild = (name: string) =>
  join(
    realpathSync(
      fileURLToPath(new URL(`../../node_modules/.pnpm/node_modules/${name}`, import.meta.url)),
    ),
    'index.js',
  )

const native = process.env['KEIKO_NATIVE'] === '1'

const build = (process.env['KEIKO_BUILD'] ?? 'keiko') as Build
if (!(build in iconLogos)) throw new Error(`No build named ${build}`)

const splashLogo = (): Plugin => ({
  name: 'keiko:splash-logo',
  transformIndexHtml() {
    const logo = Object.entries(buildLogo(build) ?? {})
    if (logo.length === 0) return []
    const colors = logo.map(([name, value]) => `--logo-${name}: ${value};`).join(' ')
    return [{ tag: 'style', children: `:root { ${colors} }`, injectTo: 'head-prepend' }]
  },
})

const woff2Only = (): Plugin => ({
  name: 'keiko:woff2-only',
  generateBundle(_, bundle) {
    const assets = Object.entries(bundle).flatMap(([file, output]) =>
      output.type === 'asset' ? output.names.map((name) => ({ file, name })) : [],
    )
    const modern = new Set(assets.map(({ name }) => name).filter((name) => name.endsWith('.woff2')))
    for (const { file, name } of assets) {
      if (/\.(woff|ttf)$/.test(name) && modern.has(name.replace(/\.\w+$/, '.woff2'))) {
        delete bundle[file]
      }
    }
  },
})

const release = readRelease(
  JSON.parse(
    readFileSync(new URL('../../release/package.json', import.meta.url), 'utf8'),
  ) as Release,
)

export default defineConfig({
  define: {
    'import.meta.env.KEIKO_BUILD': JSON.stringify(build),
    'import.meta.env.KEIKO_VERSION': JSON.stringify(release.version),
    'import.meta.env.KEIKO_COMPATIBILITY': JSON.stringify(release.compatibility),
  },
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
    splashLogo(),
    native && woff2Only(),
    // Offline: a service worker caches the app, updated in the background and used at the next start.
    VitePWA({
      disable: native,
      registerType: 'autoUpdate',
      manifest: {
        name: 'Keiko',
        short_name: 'Keiko',
        description: 'Spaced repetition, offline first.',
        theme_color: '#FAFAF8',
        background_color: '#FAFAF8',
        display: 'standalone',
        icons: [
          { src: 'logo.svg', sizes: 'any', type: 'image/svg+xml' },
          { src: 'logo-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'logo-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'logo-android.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // `mjs`: pdf.js's worker; `wasm`: SQLite, for the Anki import.
        globPatterns: ['**/*.{js,mjs,wasm,css,html,svg,woff2}'],
        importScripts: ['reminders-sw.js'],
        // Workbox skips files over 2 MiB by default and the build fails; the app must be precached whole.
        maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
        // CJK and Arabic fonts come in a hundred slices each: fetched as needed, kept once fetched.
        globIgnores: ['**/noto-{sans,serif}-{jp,sc,kr}-*', '**/ibm-plex-sans-arabic-*'],
        runtimeCaching: [
          {
            urlPattern: /(noto-(sans|serif)-(jp|sc|kr)|ibm-plex-sans-arabic)-.*\.woff2$/,
            handler: 'CacheFirst',
            options: { cacheName: 'language-fonts' },
          },
          // Keiko's own pictures are named by their hash, so an address never changes (the server redirects
          // to the stored file: an opaque response); a provider's are refreshed when online.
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
        navigateFallbackDenylist: [/^\/api\//, /^\/preview/],
      },
    }),
  ],
  // SQLite's wasm build loads its own files.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', rewrite: (path) => path.replace(/^\/api/, '') },
    },
  },
})
