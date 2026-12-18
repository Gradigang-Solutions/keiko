import { pictureFileOf } from '@keiko/core'
import type { Pool } from 'pg'
import type { Files } from './files.ts'

/** How long a file stays unreferenced before it goes: a device uploads files before their rows. */
export const FILE_GRACE_MS = 24 * 60 * 60 * 1000

export interface FileCollection {
  pool: Pool
  files: Files
  referencedFiles(userId: string): Promise<Set<string> | null>
  now?: () => number
  graceMs?: number
  userIds?: readonly string[]
}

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
      const picture = pictureFileOf(image)
      if (picture) keep.add(picture)
      const collected = await files.deleteUnreferenced(id, keep, before)
      deleted += collected.deleted
      await pool.query(
        `INSERT INTO keiko_usage (user_id, file_bytes, file_count, measured_at)
         SELECT $1::text, $2, $3, now() WHERE EXISTS (SELECT 1 FROM "user" WHERE id::text = $1::text)
         ON CONFLICT (user_id) DO UPDATE
         SET file_bytes = EXCLUDED.file_bytes, file_count = EXCLUDED.file_count,
             measured_at = EXCLUDED.measured_at`,
        [id, collected.stored.bytes, collected.stored.count],
      )
    } catch (error) {
      console.error(`Collecting files of ${id} failed`, error)
    }
  }
  if (!userIds) {
    await pool.query(
      `INSERT INTO keiko_settings (key, value) VALUES ('lastCollect', to_jsonb(now()))
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    )
  }
  return deleted
}
