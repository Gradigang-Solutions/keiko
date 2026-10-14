import { randomUUID } from 'node:crypto'
import type { StoredEvent } from '@keiko/core'
import { isAt, type ReplaceNote, type StreamPoint } from '@keiko/data'
import type { Pool, PoolClient } from 'pg'

/**
 * - `manual`: Back up now.
 * - `replaced`: the history a force push or restore replaced, with what replaced it (`note`).
 *
 * Both are pointers into the history, so there's no limit; both stay until the user deletes them.
 */
export type BackupKind = 'manual' | 'replaced'

export interface Backup {
  id: string
  kind: BackupKind
  epoch: string
  head: number
  createdAt: Date
  /** What replaced the history a `replaced` backup holds; null for a manual one. */
  note: ReplaceNote | null
}

interface BackupRow {
  id: string
  kind: BackupKind
  epoch: string
  head: string
  created_at: Date
  note: ReplaceNote | null
}

const backupOf = (row: BackupRow): Backup => ({
  id: row.id,
  kind: row.kind,
  epoch: row.epoch,
  head: Number(row.head),
  createdAt: row.created_at,
  note: row.note ?? null,
})

const COLUMNS = 'id, kind, epoch, head, created_at, note'

/**
 * Library backups (server.md §7.1). A backup is a point in a stream's history: an epoch and a
 * head. History within an epoch is append-only and a replaced epoch's events are archived, so
 * the point is all a restore needs; files are content-addressed and stay.
 */
export function createPostgresBackups(pool: Pool) {
  return {
    async list(userId: string): Promise<Backup[]> {
      const rows = await pool.query<BackupRow>(
        `SELECT ${COLUMNS} FROM keiko_backups WHERE user_id = $1 ORDER BY created_at DESC, id`,
        [userId],
      )
      return rows.rows.map(backupOf)
    },

    /**
     * A backup of the stream as it is (Back up now): the one there already when a backup points
     * at this very place (a backup is a point in the history: one per point), `empty` when the
     * stream holds nothing yet.
     */
    async create(userId: string, now = new Date()): Promise<Backup | 'empty'> {
      return underLock(pool, userId, async (client) => {
        const stream = await client.query<{
          epoch: string
          head: string
          origin: StreamPoint | null
        }>('SELECT epoch, head, origin FROM keiko_streams WHERE user_id = $1 AND head > 0', [
          userId,
        ])
        const point = stream.rows[0]
        if (!point) return 'empty'
        const here = { epoch: point.epoch, head: Number(point.head), origin: point.origin ?? null }
        // The backup there already: at this point, or the one this epoch restored, if it's still
        // where that left it.
        const candidates = await client.query<BackupRow>(
          `SELECT ${COLUMNS} FROM keiko_backups WHERE user_id = $1 AND head = $2
           ORDER BY created_at, id`,
          [userId, point.head],
        )
        const existing = candidates.rows.find((row) =>
          isAt(here, { epoch: row.epoch, head: Number(row.head) }),
        )
        if (existing) return backupOf(existing)
        const row = await client.query<BackupRow>(
          `INSERT INTO keiko_backups (user_id, id, kind, epoch, head, created_at)
           VALUES ($1, $2, 'manual', $3, $4, $5)
           RETURNING ${COLUMNS}`,
          [userId, randomUUID(), point.epoch, point.head, now],
        )
        return backupOf(row.rows[0]!)
      })
    },

    /**
     * Deletes a backup, and the archived events of its epoch when no other backup points into
     * it. Deleting it again changes nothing.
     */
    async delete(userId: string, backupId: string): Promise<boolean> {
      return underLock(pool, userId, async (client) => {
        const deleted = await client.query<{ epoch: string }>(
          'DELETE FROM keiko_backups WHERE user_id = $1 AND id = $2 RETURNING epoch',
          [userId, backupId],
        )
        const epoch = deleted.rows[0]?.epoch
        if (epoch) {
          await client.query(
            `DELETE FROM keiko_archived_events WHERE user_id = $1 AND epoch = $2
               AND NOT EXISTS (SELECT 1 FROM keiko_backups WHERE user_id = $1 AND epoch = $2)`,
            [userId, epoch],
          )
        }
        return Boolean(epoch)
      })
    },

    /**
     * A backup's point and the history up to it, in order: from the stream, or the archive once
     * replaced. Read in one snapshot, and whole or not at all (null): a restore never rebuilds
     * part of one.
     */
    async historyOf(
      userId: string,
      backupId: string,
    ): Promise<{ epoch: string; head: number; at: Date; events: StoredEvent[] } | null> {
      const client = await pool.connect()
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
        const found = await client.query<{
          epoch: string
          head: string
          created_at: Date
          current: boolean
        }>(
          `SELECT b.epoch, b.head, b.created_at, b.epoch = s.epoch AS current FROM keiko_backups b
           JOIN keiko_streams s ON s.user_id = b.user_id
           WHERE b.user_id = $1 AND b.id = $2`,
          [userId, backupId],
        )
        const backup = found.rows[0]
        const events = backup
          ? await client.query<{ event: StoredEvent }>(
              backup.current
                ? 'SELECT event FROM keiko_events WHERE user_id = $1 AND seq <= $2 ORDER BY seq'
                : 'SELECT event FROM keiko_archived_events WHERE user_id = $1 AND epoch = $3 ' +
                    'AND seq <= $2 ORDER BY seq',
              backup.current ? [userId, backup.head] : [userId, backup.head, backup.epoch],
            )
          : null
        await client.query('COMMIT')
        if (!backup || events?.rowCount !== Number(backup.head)) return null
        return {
          epoch: backup.epoch,
          head: Number(backup.head),
          at: backup.created_at,
          events: events.rows.map((row) => row.event),
        }
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
    },
  }
}
/**
 * Runs `fn` in a transaction holding the user's store lock, which every stream write holds too:
 * a user's backups, force pushes and restores change one at a time (one backup per point, the
 * archive).
 */
async function underLock<T>(pool: Pool, userId: string, fn: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`keiko:store:${userId}`])
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

export type PostgresBackups = ReturnType<typeof createPostgresBackups>
