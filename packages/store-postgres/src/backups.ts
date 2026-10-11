import { randomUUID } from 'node:crypto'
import type { StoredEvent } from '@keiko/core'
import type { Pool } from 'pg'

/**
 * - `daily`: the server's automatic one (keep 30).
 * - `manual`: Back up now (keep 30).
 * - `replaced`: the epoch a force push or restore replaced, kept 30 days.
 */
export type BackupKind = 'daily' | 'manual' | 'replaced'

export interface Backup {
  id: string
  kind: BackupKind
  epoch: string
  head: number
  createdAt: Date
}

const KEEP = 30
const DAY_MS = 24 * 60 * 60 * 1000

interface BackupRow {
  id: string
  kind: BackupKind
  epoch: string
  head: string
  created_at: Date
}

const backupOf = (row: BackupRow): Backup => ({
  id: row.id,
  kind: row.kind,
  epoch: row.epoch,
  head: Number(row.head),
  createdAt: row.created_at,
})

/**
 * Library backups (server.md §7.1). A backup is a point in a stream's history: an epoch and a
 * head. History within an epoch is append-only and a replaced epoch's events are archived, so
 * the point is all a restore needs; files are content-addressed and stay.
 */
export function createPostgresBackups(pool: Pool) {
  return {
    async list(userId: string): Promise<Backup[]> {
      const rows = await pool.query<BackupRow>(
        'SELECT id, kind, epoch, head, created_at FROM keiko_backups WHERE user_id = $1 ' +
          'ORDER BY created_at DESC, id',
        [userId],
      )
      return rows.rows.map(backupOf)
    },

    /** A backup of the stream as it is, or null when it holds nothing yet. */
    async create(userId: string, kind: 'manual' | 'daily', now = new Date()) {
      const row = await pool.query<BackupRow>(
        `INSERT INTO keiko_backups (user_id, id, kind, epoch, head, created_at)
         SELECT user_id, $2, $3, epoch, head, $4 FROM keiko_streams
         WHERE user_id = $1 AND head > 0
         RETURNING id, kind, epoch, head, created_at`,
        [userId, randomUUID(), kind, now],
      )
      await prune(pool, userId, now)
      return row.rows[0] ? backupOf(row.rows[0]) : null
    },

    /** The history up to a backup, in order: from the stream, or the archive once replaced. */
    async eventsOf(userId: string, backupId: string): Promise<StoredEvent[] | null> {
      const found = await pool.query<{ epoch: string; head: string; current: boolean }>(
        `SELECT b.epoch, b.head, b.epoch = s.epoch AS current FROM keiko_backups b
         JOIN keiko_streams s ON s.user_id = b.user_id
         WHERE b.user_id = $1 AND b.id = $2`,
        [userId, backupId],
      )
      const backup = found.rows[0]
      if (!backup) return null
      const events = await pool.query<{ event: StoredEvent }>(
        backup.current
          ? 'SELECT event FROM keiko_events WHERE user_id = $1 AND seq <= $2 ORDER BY seq'
          : 'SELECT event FROM keiko_archived_events WHERE user_id = $1 AND epoch = $3 ' +
              'AND seq <= $2 ORDER BY seq',
        backup.current ? [userId, backup.head] : [userId, backup.head, backup.epoch],
      )
      return events.rows.map((row) => row.event)
    },

    /**
     * The daily round (run hourly): backs up each stream that changed since its last backup and
     * has no daily one from the last day, then prunes every user's backups.
     */
    async runDaily(now = new Date()): Promise<number> {
      const made = await pool.query<{ user_id: string }>(
        `INSERT INTO keiko_backups (user_id, id, kind, epoch, head, created_at)
         SELECT s.user_id, gen_random_uuid()::text, 'daily', s.epoch, s.head, $1
         FROM keiko_streams s
         WHERE s.head > 0
           AND NOT EXISTS (SELECT 1 FROM keiko_backups b
                           WHERE b.user_id = s.user_id AND b.epoch = s.epoch AND b.head = s.head)
           AND NOT EXISTS (SELECT 1 FROM keiko_backups b
                           WHERE b.user_id = s.user_id AND b.kind = 'daily'
                             AND b.created_at > $1::timestamptz - interval '1 day')
         RETURNING user_id`,
        [now],
      )
      await prune(pool, null, now)
      return made.rowCount ?? 0
    },
  }
}

/**
 * Keeps the latest 30 daily and manual backups, `replaced` ones for 30 days, and the archived
 * events of an epoch while a backup points into it. One user's, or everyone's (`null`).
 */
async function prune(pool: Pool, userId: string | null, now: Date) {
  await pool.query(
    `DELETE FROM keiko_backups b USING (
       SELECT user_id, id, row_number() OVER (
         PARTITION BY user_id, kind ORDER BY created_at DESC, id) AS rank
       FROM keiko_backups WHERE kind IN ('daily', 'manual') AND ($1::text IS NULL OR user_id = $1)
     ) ranked
     WHERE b.user_id = ranked.user_id AND b.id = ranked.id AND ranked.rank > $2`,
    [userId, KEEP],
  )
  await pool.query(
    `DELETE FROM keiko_backups WHERE kind = 'replaced' AND created_at < $2
       AND ($1::text IS NULL OR user_id = $1)`,
    [userId, new Date(now.getTime() - KEEP * DAY_MS)],
  )
  await pool.query(
    `DELETE FROM keiko_archived_events a
     WHERE ($1::text IS NULL OR a.user_id = $1)
       AND NOT EXISTS (SELECT 1 FROM keiko_backups b
                       WHERE b.user_id = a.user_id AND b.epoch = a.epoch)`,
    [userId],
  )
}

export type PostgresBackups = ReturnType<typeof createPostgresBackups>
