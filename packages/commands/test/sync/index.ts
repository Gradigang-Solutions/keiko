/**
 * The sync tests as suites, run against each server: `syncSuite(backend)` and
 * `convergenceSuite(backend)`. The memory server runs them in `pnpm test`; the HTTP server on
 * Postgres in `pnpm test:server`.
 */
export type { SyncSuiteBackend } from './backend.ts'
export { convergenceSuite } from './convergence.ts'
export { syncSuite } from './suite.ts'
