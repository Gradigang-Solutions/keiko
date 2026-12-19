import type { Pool } from 'pg'
import type { Settings } from './settings.ts'

export type OwnQuota = 'default' | 'unlimited' | number

export interface Usage {
  libraryBytes: number
  fileBytes: number
  fileCount: number
  usedBytes: number
  limit: number | null
  own: OwnQuota
}

const QUOTA = 'storageQuota'

const HELD = `SELECT f.user_id, f.hash, f.size::float8 AS size FROM keiko_files f
  WHERE EXISTS (SELECT 1 FROM keiko_files_used u WHERE u.user_id = f.user_id AND u.hash = f.hash)
    OR EXISTS (SELECT 1 FROM "user" p WHERE p.id::text = f.user_id
      AND p.image LIKE '%/pictures/' || f.user_id || '/' || f.hash)`

const bytesOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null

export function createLimits(
  pool: Pool,
  settings: Settings,
  librarySize: (userId: string) => number,
) {
  async function defaultQuota(): Promise<number | null> {
    return bytesOf(await settings.get(QUOTA))
  }

  async function usages(userIds: readonly string[]): Promise<Map<string, Usage>> {
    const quota = await defaultQuota()
    const { rows } = await pool.query<{
      id: string
      file_bytes: number
      file_count: number
      own: boolean
      bytes: string | null
    }>(
      `WITH held AS (${HELD})
       SELECT ids.id, q.user_id IS NOT NULL AS own, q.bytes,
         coalesce((SELECT sum(h.size) FROM held h WHERE h.user_id = ids.id), 0) AS file_bytes,
         (SELECT count(*)::integer FROM held h WHERE h.user_id = ids.id) AS file_count
       FROM unnest($1::text[]) AS ids(id)
       LEFT JOIN keiko_quotas q ON q.user_id = ids.id`,
      [userIds],
    )
    const result = new Map<string, Usage>()
    for (const row of rows) {
      const fileBytes = Number(row.file_bytes)
      const libraryBytes = librarySize(row.id)
      const own: OwnQuota = !row.own
        ? 'default'
        : row.bytes === null
          ? 'unlimited'
          : Number(row.bytes)
      result.set(row.id, {
        libraryBytes,
        fileBytes,
        fileCount: row.file_count,
        usedBytes: libraryBytes + fileBytes,
        limit: own === 'default' ? quota : own === 'unlimited' ? null : own,
        own,
      })
    }
    return result
  }

  return {
    defaultQuota,
    usages,

    async usage(userId: string): Promise<Usage> {
      return (await usages([userId])).get(userId)!
    },

    async fits(userId: string, files: readonly { hash: string; size: number }[]): Promise<boolean> {
      const { usedBytes, limit } = (await usages([userId])).get(userId)!
      if (limit === null) return true
      const { rows } = await pool.query<{ hash: string }>(
        'SELECT hash FROM keiko_files WHERE user_id = $1 AND hash = ANY($2)',
        [userId, files.map((file) => file.hash)],
      )
      const held = new Set(rows.map((row) => row.hash))
      let incoming = 0
      for (const file of files) if (!held.has(file.hash)) incoming += file.size
      return usedBytes + incoming <= limit
    },

    async recordFiles(userId: string, files: readonly { hash: string; size: number }[]) {
      if (files.length === 0) return
      await pool.query(
        `INSERT INTO keiko_files (user_id, hash, size)
         SELECT $1, hash, size FROM unnest($2::text[], $3::bigint[]) AS f(hash, size)
         ON CONFLICT (user_id, hash) DO UPDATE SET size = EXCLUDED.size`,
        [userId, files.map((file) => file.hash), files.map((file) => file.size)],
      )
    },

    async markUsed(userId: string, hashes: ReadonlySet<string>) {
      const all = [...hashes]
      await pool.query('DELETE FROM keiko_files_used WHERE user_id = $1 AND NOT (hash = ANY($2))', [
        userId,
        all,
      ])
      await pool.query(
        `INSERT INTO keiko_files_used (user_id, hash) SELECT $1, unnest($2::text[])
         ON CONFLICT DO NOTHING`,
        [userId, all],
      )
    },

    setDefaultQuota: (bytes: number | null) => settings.set(QUOTA, bytes),

    async setQuota(userId: string, quota: OwnQuota): Promise<void> {
      if (quota === 'default') {
        await pool.query('DELETE FROM keiko_quotas WHERE user_id = $1', [userId])
        return
      }
      await pool.query(
        `INSERT INTO keiko_quotas (user_id, bytes) VALUES ($1, $2)
         ON CONFLICT (user_id) DO UPDATE SET bytes = EXCLUDED.bytes`,
        [userId, quota === 'unlimited' ? null : quota],
      )
    },
  }
}

export type Limits = ReturnType<typeof createLimits>
