import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Resolve workspace packages to their TypeScript source (see `@keiko/source` in package exports).
const conditions = ['@keiko/source', 'module', 'node', 'development|production']

export default defineConfig({
  resolve: {
    conditions,
    alias: [
      { find: /^@\//, replacement: fileURLToPath(new URL('./apps/web/src/', import.meta.url)) },
    ],
  },
  ssr: { resolve: { conditions, externalConditions: ['@keiko/source'] } },
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'packages/*/test/**/*.test.ts',
      'apps/{android,mcp}/test/**/*.test.ts',
      'apps/web/src/**/*.test.ts',
    ],
    // Tests against Postgres and Garage: `pnpm test:server` (vitest.server.config.ts).
    exclude: ['**/node_modules/**', 'apps/server/**'],
    passWithNoTests: true,
    testTimeout: 10_000,
  },
})
