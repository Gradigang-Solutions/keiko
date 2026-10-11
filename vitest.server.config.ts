import { defineConfig } from 'vitest/config'

// Tests that need the local stack (`docker compose up`): Postgres, Garage. `pnpm test:server`.
// No `module` condition (unlike vitest.config.ts): it picks ESM builds of the server's dependencies
// (OpenTelemetry, through Better Auth) that import directories, which Node can't load.
const conditions = ['@keiko/source', 'node', 'development|production']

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
