import { defineConfig } from 'vitest/config'

// Tests that need the local stack (`docker compose up`): Postgres, Garage. `pnpm test:server`.
const conditions = ['@keiko/source', 'module', 'node', 'development|production']

export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions, externalConditions: ['@keiko/source'] } },
  test: {
    include: ['packages/store-postgres/test/**/*.test.ts', 'apps/server/test/**/*.test.ts'],
    passWithNoTests: true,
    testTimeout: 30_000,
    // One database: files run one after another.
    fileParallelism: false,
  },
})
