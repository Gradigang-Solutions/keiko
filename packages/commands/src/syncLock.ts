/** Held by the sync engine during the blocking phase of a sync (rebase, conflict resolution). */
export interface SyncLock {
  isLocked(): boolean
}

export function createSyncLock() {
  let locked = false
  return {
    isLocked: () => locked,
    lock() {
      locked = true
    },
    unlock() {
      locked = false
    },
  }
}

/** Commands that wait for a sync even though they only change local state (sync.md §2.1). */
export const lockedWhileSyncing: ReadonlySet<string> = new Set(['review.start'])
