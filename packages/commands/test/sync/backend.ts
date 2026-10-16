import type { SyncServiceOptions, TestSyncServer } from '@keiko/data'

/** Where the sync suites get their servers: in memory, users' files, or HTTP over Postgres. */
export interface SyncSuiteBackend {
  /** A new server, with no users yet. */
  create(options?: SyncServiceOptions): TestSyncServer | Promise<TestSyncServer>
  /** After the suite: delete what its servers stored. */
  cleanup?(): Promise<void>
  /** Runs of the convergence property (fewer where each sync costs more). Defaults to 300. */
  convergenceRuns?: number
}
