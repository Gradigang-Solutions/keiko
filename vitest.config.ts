import { defineConfig } from 'vitest/config'

// Resolve workspace packages to their TypeScript source (see `@keiko/source` in package exports).
const conditions = ['@keiko/source', 'module', 'node', 'development|production']

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: ['@keiko/source'] } },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    // Tests against Postgres and Garage: `pnpm test:server` (vitest.server.config.ts).
    exclude: ['**/node_modules/**', 'packages/store-postgres/**', 'apps/server/**'],
    passWithNoTests: true,
    testTimeout: 10_000,
  },
})
