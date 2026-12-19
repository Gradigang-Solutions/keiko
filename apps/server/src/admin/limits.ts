import type { Pool } from 'pg'
import type { Settings } from './settings.ts'

export const SHARED_FILES = ['full', 'split'] as const
export type SharedFiles = (typeof SHARED_FILES)[number]

export type OwnQuota = 'default' | 'unlimited' | number

export interface Usage {
  libraryBytes: number
  fileBytes: number | null
  usedBytes: number
  limit: number | null
  own: OwnQuota
}

const QUOTA = 'storageQuota'
const SHARED = 'sharedFiles'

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

  async function sharedFiles(): Promise<SharedFiles> {
    return (await settings.get(SHARED)) === 'split' ? 'split' : 'full'
  }

  async function usages(userIds: readonly string[]): Promise<Map<string, Usage>> {
    const [quota, shared] = await Promise.all([defaultQuota(), sharedFiles()])
    const { rows } = await pool.query<{
      id: string
      file_bytes: string | null
      file_share_bytes: string | null
      own: boolean
      bytes: string | null
    }>(
      `SELECT ids.id, u.file_bytes, u.file_share_bytes, q.user_id IS NOT NULL AS own, q.bytes
       FROM unnest($1::text[]) AS ids(id)
       LEFT JOIN keiko_usage u ON u.user_id = ids.id
       LEFT JOIN keiko_quotas q ON q.user_id = ids.id`,
      [userIds],
    )
    const result = new Map<string, Usage>()
    for (const row of rows) {
      const full = row.file_bytes === null ? null : Number(row.file_bytes)
      const split = row.file_share_bytes === null ? full : Number(row.file_share_bytes)
      const fileBytes = shared === 'split' ? split : full
      const libraryBytes = librarySize(row.id)
      const own: OwnQuota = !row.own
        ? 'default'
        : row.bytes === null
          ? 'unlimited'
          : Number(row.bytes)
      result.set(row.id, {
        libraryBytes,
        fileBytes,
        usedBytes: libraryBytes + (fileBytes ?? 0),
        limit: own === 'default' ? quota : own === 'unlimited' ? null : own,
        own,
      })
    }
    return result
  }

  return {
    defaultQuota,
    sharedFiles,
    usages,

    async usage(userId: string): Promise<Usage> {
      return (await usages([userId])).get(userId)!
    },

    async full(userId: string): Promise<boolean> {
      const { usedBytes, limit } = (await usages([userId])).get(userId)!
      return limit !== null && usedBytes > limit
    },

    setDefaultQuota: (bytes: number | null) => settings.set(QUOTA, bytes),

    setSharedFiles: (mode: SharedFiles) => settings.set(SHARED, mode),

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
