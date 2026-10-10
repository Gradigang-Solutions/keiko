import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: {
    conditions: ['@keiko/source'],
  },
  test: {
    include: ['packages/*/src/**/*.test.ts', 'packages/*/test/**/*.test.ts'],
    passWithNoTests: true,
    testTimeout: 10_000,
  },
})
