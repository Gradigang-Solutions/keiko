import { pictureFileOf } from '@keiko/core'
import type { Pool } from 'pg'
import type { Limits } from '../admin/limits.ts'
import type { Files } from './files.ts'

/** How long a file stays unreferenced before it goes: a device uploads files before their rows. */
export const FILE_GRACE_MS = 24 * 60 * 60 * 1000

export interface FileCollection {
  pool: Pool
  files: Files
  limits: Pick<Limits, 'recordFiles' | 'markUsed'>
  referencedFiles(userId: string): Promise<Set<string> | null>
  filesInUse(userId: string): Promise<Set<string> | null>
  now?: () => number
  graceMs?: number
  userIds?: readonly string[]
}

export async function collectFiles({
  pool,
  files,
  limits,
  referencedFiles,
  filesInUse,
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
      const picture = pictureFileOf(image)
      if (picture) keep.add(picture)
      const collected = await files.deleteUnreferenced(id, keep, before)
      deleted += collected.deleted
      const stored = [...collected.stored.sizes].map(([hash, size]) => ({ hash, size }))
      await pool.query(
        `DELETE FROM keiko_files WHERE user_id = $1 AND NOT (hash = ANY($2))
         AND created_at < $3`,
        [id, stored.map((file) => file.hash), new Date(before)],
      )
      await limits.recordFiles(id, stored)
      await limits.markUsed(id, (await filesInUse(id)) ?? new Set())
    } catch (error) {
      console.error(`Collecting files of ${id} failed`, error)
    }
  }
  return deleted
}
