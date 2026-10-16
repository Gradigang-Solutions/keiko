import type { Pool } from 'pg'
import type { Files } from './files.ts'

/** How long a file stays unreferenced before it goes: a device uploads files before their rows. */
export const FILE_GRACE_MS = 24 * 60 * 60 * 1000

export interface FileCollection {
  pool: Pool
  files: Files
  /** The files a user's library refers to; null when the user has no library (yet). */
  referencedFiles(userId: string): Promise<Set<string> | null>
  now?: () => number
  graceMs?: number
  /** Only these accounts (every one by default). */
  userIds?: readonly string[]
}

/**
 * Deletes, account by account, the stored files nothing refers to any more (server.md §5): not
 * the library's rows, nor its backups, an unfinished upload or the account's picture, and stored
 * more than a grace period ago. An account that fails is skipped (logged), the others go on.
 * Returns how many files went.
 */
export async function collectFiles({
  pool,
  files,
  referencedFiles,
  now = Date.now,
  graceMs = FILE_GRACE_MS,
  userIds,
}: FileCollection): Promise<number> {
  const before = now() - graceMs
  const users = await pool.query<{ id: string; image: string | null }>(
    userIds ? 'SELECT id, image FROM "user" WHERE id = ANY($1)' : 'SELECT id, image FROM "user"',
    userIds ? [userIds] : [],
  )
  let deleted = 0
  for (const { id, image } of users.rows) {
    try {
      const keep = (await referencedFiles(id)) ?? new Set<string>()
      // The picture is a file of the user's, named only by the account (`/pictures/<id>/<hash>`).
      const picture = image?.match(/\/pictures\/[^/]+\/([0-9a-f]{64})$/)?.[1]
      if (picture) keep.add(picture)
      deleted += await files.deleteUnreferenced(id, keep, before)
    } catch (error) {
      console.error(`Collecting files of ${id} failed`, error)
    }
  }
  return deleted
}
