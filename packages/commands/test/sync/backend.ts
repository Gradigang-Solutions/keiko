import type { SyncServiceOptions, TestSyncServer } from '@keiko/data'

export interface SyncSuiteBackend {
  create(options?: SyncServiceOptions): TestSyncServer | Promise<TestSyncServer>
  cleanup?(): Promise<void>
  /** Fewer where each sync costs more. Defaults to 300. */
  convergenceRuns?: number
}
