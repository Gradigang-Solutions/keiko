import type { MemorySyncServerOptions, TestSyncServer } from '@keiko/data'

/** Where the sync suites get their servers: the memory server, or HTTP over Postgres. */
export interface SyncSuiteBackend {
  /** A new server, with no users yet. */
  create(options?: MemorySyncServerOptions): TestSyncServer | Promise<TestSyncServer>
  /** After the suite: delete what its servers stored. */
  cleanup?(): Promise<void>
  /** Runs of the convergence property (fewer where each sync costs more). Defaults to 300. */
  convergenceRuns?: number
}
