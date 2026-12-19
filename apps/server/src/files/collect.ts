import { pictureFileOf } from '@keiko/core'
import type { Pool } from 'pg'
import type { Files } from './files.ts'

/** How long a file stays unreferenced before it goes: a device uploads files before their rows. */
export const FILE_GRACE_MS = 24 * 60 * 60 * 1000

export interface FileCollection {
  pool: Pool
  files: Files
  referencedFiles(userId: string): Promise<Set<string> | null>
  filesInUse(userId: string): Promise<Set<string> | null>
  now?: () => number
  graceMs?: number
  userIds?: readonly string[]
}

export async function collectFiles({
  pool,
  files,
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
  const held = new Map<string, Map<string, number>>()
  for (const { id, image } of users.rows) {
    try {
      const keep = (await referencedFiles(id)) ?? new Set<string>()
      const picture = pictureFileOf(image)
      if (picture) keep.add(picture)
      const collected = await files.deleteUnreferenced(id, keep, before)
      deleted += collected.deleted
      const used = (await filesInUse(id)) ?? new Set<string>()
      if (picture) used.add(picture)
      const sizes = new Map([...collected.stored.sizes].filter(([hash]) => used.has(hash)))
      let bytes = 0
      for (const size of sizes.values()) bytes += size
      held.set(id, sizes)
      await pool.query(
        `INSERT INTO keiko_usage (user_id, file_bytes, file_count, measured_at)
         SELECT $1::text, $2, $3, now() WHERE EXISTS (SELECT 1 FROM "user" WHERE id::text = $1::text)
         ON CONFLICT (user_id) DO UPDATE
         SET file_bytes = EXCLUDED.file_bytes, file_count = EXCLUDED.file_count,
             measured_at = EXCLUDED.measured_at`,
        [id, bytes, sizes.size],
      )
    } catch (error) {
      console.error(`Collecting files of ${id} failed`, error)
    }
  }
  if (!userIds) {
    await recordShares(pool, held)
    await pool.query(
      `INSERT INTO keiko_settings (key, value) VALUES ('lastCollect', to_jsonb(now()))
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    )
  }
  return deleted
}

async function recordShares(pool: Pool, held: Map<string, Map<string, number>>): Promise<void> {
  const holders = new Map<string, number>()
  for (const sizes of held.values()) {
    for (const hash of sizes.keys()) holders.set(hash, (holders.get(hash) ?? 0) + 1)
  }
  for (const [userId, sizes] of held) {
    let share = 0
    for (const [hash, size] of sizes) share += size / holders.get(hash)!
    await pool.query('UPDATE keiko_usage SET file_share_bytes = $2 WHERE user_id = $1', [
      userId,
      Math.round(share),
    ])
  }
}
