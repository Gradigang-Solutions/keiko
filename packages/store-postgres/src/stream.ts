import { randomUUID } from 'node:crypto'
import { projections, tableNames, type Projection, type StoredEvent } from '@keiko/core'
import {
  isAt,
  type PushedRun,
  type StreamPoint,
  type StreamWrite,
  type SyncStorage,
} from '@keiko/data'
import type { Pool } from 'pg'
import { tableOf } from './schema.ts'
import { openStore } from './store.ts'

export interface PostgresSyncStorageOptions {
  pool: Pool
  projections?: readonly Projection[]
}

/**
 * Sync streams on Postgres (server.md §6), one per user: the user's store holds the stream's
 * events (with their `seq`) and its projection; `keiko_streams` its epoch and head. A write is one
 * transaction of the user's store, under its lock, so a user's pushes run one at a time across
 * processes, and a refused one leaves nothing behind.
 */
export function createPostgresSyncStorage(options: PostgresSyncStorageOptions): SyncStorage {
  const { pool } = options
  const stores = new Map<string, ReturnType<typeof openStore>>()

  /**
   * The user's store, opened once per process, its projections brought up to date first: pushes
   * are checked against them, and a table built by an older version may lack what the current
   * one reads.
   */
  function storeOf(userId: string) {
    let opened = stores.get(userId)
    if (!opened) {
      opened = openStore({
        pool,
        userId,
        ...(options.projections ? { projections: options.projections } : {}),
      }).then(async (store) => {
        const built = await store.store.projectionVersions()
        const outdated = (options.projections ?? projections)
          .filter((projection) => built[projection.name] !== projection.version)
          .map((projection) => projection.name)
        if (outdated.length > 0) await store.store.rebuildProjections(outdated)
        return store
      })
      opened.catch(() => stores.delete(userId))
      stores.set(userId, opened)
    }
    return opened
  }

  /** A new user's stream starts empty, in a new epoch. */
  async function ensureStream(userId: string) {
    await pool.query(
      'INSERT INTO keiko_streams (user_id, epoch, head) VALUES ($1, $2, 0) ON CONFLICT DO NOTHING',
      [userId, randomUUID()],
    )
  }

  return {
    async read(userId, fn) {
      await ensureStream(userId)
      const client = await pool.connect()
      try {
        // One snapshot: the head and the events agree, whatever commits meanwhile.
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
        const row = await client.query<{ epoch: string; head: string }>(
          'SELECT epoch, head FROM keiko_streams WHERE user_id = $1',
          [userId],
        )
        const { epoch, head } = row.rows[0]!
        const result = await fn({
          epoch,
          head: Number(head),
          async events(after, limit) {
            const page = await client.query<{ event: StoredEvent }>(
              'SELECT event FROM keiko_events WHERE user_id = $1 AND seq > $2 AND seq <= $3 ' +
                'ORDER BY seq LIMIT $4',
              [userId, after, head, limit],
            )
            return page.rows.map((r) => r.event)
          },
          async run(runId) {
            const found = await client.query<{ run: PushedRun }>(
              'SELECT run FROM keiko_runs WHERE user_id = $1 AND run_id = $2',
              [userId, runId],
            )
            return found.rows[0]?.run
          },
        })
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined)
        throw error
      } finally {
        client.release()
      }
    },

    async write(userId, fn) {
      await ensureStream(userId)
      const { transactionWith } = await storeOf(userId)
      return transactionWith(async (tx, client) => {
        const row = await client.query<{ epoch: string; head: string; origin: StreamPoint | null }>(
          'SELECT epoch, head, origin FROM keiko_streams WHERE user_id = $1',
          [userId],
        )
        let epoch = row.rows[0]!.epoch
        let head = Number(row.rows[0]!.head)
        let origin = row.rows[0]!.origin ?? null
        const write: StreamWrite = {
          get epoch() {
            return epoch
          },
          get head() {
            return head
          },
          get origin() {
            return origin
          },
          async hasRun(runId) {
            const found = await client.query(
              'SELECT 1 FROM keiko_runs WHERE user_id = $1 AND run_id = $2',
              [userId, runId],
            )
            return Boolean(found.rowCount)
          },
          async append(event) {
            await tx.append(event)
            head++
          },
          async appendUnchecked(event) {
            await client.query(
              'INSERT INTO keiko_events (user_id, id, hlc, seq, event) ' +
                'VALUES ($1, $2, $3, $4, $5::jsonb)',
              [userId, event.id, event.meta.hlc, event.seq, JSON.stringify(event)],
            )
            head++
          },
          async addRuns(runs) {
            for (const run of runs) {
              await client.query(
                'INSERT INTO keiko_runs (user_id, run_id, run) VALUES ($1, $2, $3::jsonb)',
                [userId, run.runId, JSON.stringify(run)],
              )
            }
          },
          async replace(note, restores) {
            // The replaced epoch's events stay restorable (server.md §7.1), as a `replaced`
            // backup saying what replaced them, unless a backup holds that place already (one
            // per point); its projection and runs go, and the new history is projected from
            // scratch.
            const held = (
              await client.query<{ epoch: string; head: string }>(
                'SELECT epoch, head FROM keiko_backups WHERE user_id = $1 AND head = $2',
                [userId, head],
              )
            ).rows.some((backup) =>
              isAt({ epoch, head, origin }, { epoch: backup.epoch, head: Number(backup.head) }),
            )
            if (head > 0 && !held) {
              await client.query(
                `INSERT INTO keiko_backups (user_id, id, kind, epoch, head, created_at, note)
                 VALUES ($1, $2, 'replaced', $3, $4, now(), $5::jsonb)`,
                [userId, randomUUID(), epoch, head, JSON.stringify(note)],
              )
            }
            // Archived only when a backup points into this epoch (server.md §6): one held through
            // the place it restored points into the epoch it came from, archived already.
            const pointedAt = await client.query(
              'SELECT 1 FROM keiko_backups WHERE user_id = $1 AND epoch = $2 LIMIT 1',
              [userId, epoch],
            )
            if (pointedAt.rowCount) {
              await client.query(
                `INSERT INTO keiko_archived_events (user_id, epoch, seq, event)
                 SELECT user_id, $2, seq, event FROM keiko_events
                 WHERE user_id = $1 AND seq IS NOT NULL`,
                [userId, epoch],
              )
            }
            await client.query('DELETE FROM keiko_events WHERE user_id = $1', [userId])
            await client.query('DELETE FROM keiko_runs WHERE user_id = $1', [userId])
            for (const name of tableNames) {
              await client.query(`DELETE FROM ${tableOf(name)} WHERE user_id = $1`, [userId])
            }
            epoch = randomUUID()
            head = 0
            origin = restores ?? null
            return epoch
          },
          async upload() {
            const found = await client.query<{ upload_id: string; parts: string }>(
              'SELECT upload_id, count(*) AS parts FROM keiko_upload_parts WHERE user_id = $1 ' +
                'GROUP BY upload_id',
              [userId],
            )
            const upload = found.rows[0]
            return upload ? { uploadId: upload.upload_id, next: Number(upload.parts) } : null
          },
          async addPart(uploadId, part, events, runs) {
            if (part === 0) {
              await client.query('DELETE FROM keiko_upload_parts WHERE user_id = $1', [userId])
            }
            await client.query(
              'INSERT INTO keiko_upload_parts (user_id, upload_id, part, events, runs) ' +
                'VALUES ($1, $2, $3, $4::jsonb, $5::jsonb)',
              [userId, uploadId, part, JSON.stringify(events), JSON.stringify(runs)],
            )
          },
          async takeUpload() {
            const parts = await client.query<{
              part: number
              events: StoredEvent[]
              runs: PushedRun[]
            }>('DELETE FROM keiko_upload_parts WHERE user_id = $1 RETURNING part, events, runs', [
              userId,
            ])
            const ordered = parts.rows.toSorted((a, b) => a.part - b.part)
            return {
              events: ordered.flatMap((part) => part.events),
              runs: ordered.flatMap((part) => part.runs),
            }
          },
          async dropUpload() {
            await client.query('DELETE FROM keiko_upload_parts WHERE user_id = $1', [userId])
          },
        }
        const result = await fn(write)
        await client.query(
          'UPDATE keiko_streams SET epoch = $2, head = $3, origin = $4::jsonb WHERE user_id = $1',
          [userId, epoch, head, origin === null ? null : JSON.stringify(origin)],
        )
        return result
      })
    },

    async projection(userId) {
      return (await storeOf(userId)).store
    },
  }
}
