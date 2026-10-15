import {
  projections as defaultProjections,
  reportError,
  tableNames,
  upcastEvent,
  type IndexedField,
  type IndexedTable,
  type KeikoEvent,
  type Projection,
  type RangeIndex,
  type RangeOptions,
  type RangeValue,
  type RangedTable,
  type Row,
  type Store,
  type StoreChange,
  type StoredEvent,
  type TableName,
  type Transaction,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'
import type { Pool, PoolClient } from 'pg'
import {
  equalityColumn,
  indexedColumns,
  rangeColumns,
  rangesOf,
  sortKey,
  tableOf,
} from './schema.ts'

type Querier = Pick<Pool | PoolClient, 'query'>
/** Each table's generation: a number, or `current` (looked up by the query itself). */
type Generations = (name: TableName) => number | 'current'

export interface PostgresStoreOptions {
  pool: Pool
  /** Whose data: a store reads and writes one user's rows only (server.md §6). */
  userId: string
  projections?: readonly Projection[]
  /** Where a listener's error goes; by default it's logged, outside the commit. */
  onListenerError?: (error: unknown) => void
}

/** Rows a projection reads and writes, one user's, at the given generations. */
function access(db: Querier, userId: string, genOf: Generations): WriteTables {
  const gen = (name: TableName, params: unknown[]) => {
    const value = genOf(name)
    if (value !== 'current') {
      params.push(value)
      return `$${params.length}`
    }
    params.push(name)
    return `(SELECT gen FROM keiko_generations WHERE user_id = $1 AND table_name = $${params.length})`
  }
  const rows = async <T extends TableName>(
    name: T,
    where: string,
    params: unknown[],
    tail = '',
  ) => {
    const result = await db.query<{ row: Row<T> }>(
      `SELECT row FROM ${tableOf(name)} WHERE user_id = $1 AND gen = ${gen(name, params)}${where}${tail}`,
      params,
    )
    return result.rows.map((r) => r.row)
  }
  return {
    async get(name, id) {
      const found = await rows(name, ' AND id = $2', [userId, id])
      return found[0]
    },
    async getMany(name, ids) {
      if (ids.length === 0) return []
      const found = await rows(name, ' AND id = ANY($2::text[])', [userId, [...new Set(ids)]])
      const byId = new Map(found.map((row) => [row.id, row]))
      return ids.map((id) => byId.get(id))
    },
    all(name) {
      return rows(name, '', [userId], ' ORDER BY id_key')
    },
    where<T extends IndexedTable>(name: T, field: IndexedField<T>, value: string | null) {
      const params: unknown[] = [userId, JSON.stringify(value)]
      return rows(name, ` AND ${equalityColumn(field)} = $2`, params, ' ORDER BY id_key')
    },
    range<T extends RangedTable>(name: T, index: RangeIndex<T>, options: RangeOptions) {
      const def = rangesOf(name)[index]!
      const { number, string } = rangeColumns(def.field)
      const params: unknown[] = [userId]
      const param = (value: unknown) => `$${params.push(value)}`
      // A bound or cursor value as the column it compares with.
      const side = (value: RangeValue) =>
        typeof value === 'number'
          ? { column: number, value: param(value) }
          : { column: string, value: param(sortKey(value)) }
      let where = ` AND (${number} IS NOT NULL OR ${string} IS NOT NULL)`
      if (def.prefix)
        where += ` AND ${equalityColumn(def.prefix)} = ${param(JSON.stringify(options.prefix ?? null))}`
      if (options.from !== undefined) {
        const { column, value } = side(options.from)
        where += ` AND ${column} >= ${value}`
      }
      if (options.to !== undefined) {
        const { column, value } = side(options.to)
        where += ` AND ${column} < ${value}`
      }
      if (options.after) {
        const { column, value } = side(options.after.value)
        const id = param(sortKey(options.after.id))
        where += ` AND (${column} > ${value} OR (${column} = ${value} AND id_key > ${id}))`
      }
      const limit = options.limit === undefined ? '' : ` LIMIT ${param(options.limit)}`
      return rows(
        name,
        where,
        params,
        ` ORDER BY ${number} NULLS LAST, ${string} NULLS LAST, id_key${limit}`,
      )
    },
    async put(name, row) {
      const generation = genOf(name)
      if (generation === 'current') throw new Error('Writes need a generation')
      const columns = indexedColumns(name, row as unknown as Record<string, unknown>)
      const names = Object.keys(columns)
      const values = [userId, generation, row.id, JSON.stringify(row), ...Object.values(columns)]
      const placeholders = values.map((_, i) => (i === 3 ? `$${i + 1}::jsonb` : `$${i + 1}`))
      await db.query(
        `INSERT INTO ${tableOf(name)} (user_id, gen, id, row, ${names.join(', ')}) ` +
          `VALUES (${placeholders.join(', ')}) ON CONFLICT (user_id, gen, id) DO UPDATE SET ` +
          ['row', ...names].map((column) => `${column} = EXCLUDED.${column}`).join(', '),
        values,
      )
    },
    async delete(name, id) {
      const generation = genOf(name)
      if (generation === 'current') throw new Error('Writes need a generation')
      await db.query(`DELETE FROM ${tableOf(name)} WHERE user_id = $1 AND gen = $2 AND id = $3`, [
        userId,
        generation,
        id,
      ])
    },
  }
}

async function generations(db: Querier, userId: string): Promise<Map<TableName, number>> {
  const result = await db.query<{ table_name: TableName; gen: number }>(
    'SELECT table_name, gen FROM keiko_generations WHERE user_id = $1',
    [userId],
  )
  return new Map(result.rows.map((row) => [row.table_name, row.gen]))
}

/**
 * A `Store` on Postgres, for one user (the server: server.md §6). Tables and the log live in the
 * shared schema (`migrate`), every row under the user's id. Transactions of one user run one at a
 * time, across processes too (an advisory lock); a rebuild holds the same lock, so transactions
 * wait for its switch.
 */
export async function openPostgresStore(options: PostgresStoreOptions): Promise<Store> {
  return (await openStore(options)).store
}

/**
 * A store, and its transactions with the connection they run on, for other tables to change in
 * the same commit (the sync stream: `createPostgresSyncStorage`).
 */
export async function openStore(options: PostgresStoreOptions): Promise<{
  store: Store
  transactionWith<R>(fn: (tx: Transaction, client: PoolClient) => Promise<R>): Promise<R>
}> {
  const { pool, userId } = options
  const projections = options.projections ?? defaultProjections
  const onListenerError = options.onListenerError ?? reportError
  const lockKey = `keiko:store:${userId}`
  const listeners = new Set<(change: StoreChange) => void>()

  // A new user starts with the current projection versions. An existing one keeps theirs: a
  // projection added since is missing, so the caller builds it. Tables added since start at
  // generation 0, for both.
  await inTransaction(pool, lockKey, async (client) => {
    const known = await client.query('SELECT 1 FROM keiko_generations WHERE user_id = $1 LIMIT 1', [
      userId,
    ])
    if (!known.rowCount) {
      await client.query(
        `INSERT INTO keiko_projection_versions (user_id, name, version)
         SELECT $1, name, version FROM unnest($2::text[], $3::int[]) AS v(name, version)`,
        [userId, projections.map((p) => p.name), projections.map((p) => p.version)],
      )
    }
    await client.query(
      `INSERT INTO keiko_generations (user_id, table_name, gen)
       SELECT $1, name, 0 FROM unnest($2::text[]) AS name ON CONFLICT DO NOTHING`,
      [userId, [...tableNames]],
    )
  })

  let queue: Promise<unknown> = Promise.resolve()
  /** One at a time in this process (the lock does it across processes). */
  function serial<T>(op: () => Promise<T>): Promise<T> {
    const next = queue.then(op)
    queue = next.catch(() => undefined)
    return next
  }

  function notify(change: StoreChange) {
    for (const listener of listeners) {
      try {
        listener(change)
      } catch (error) {
        // The commit stands: a broken subscriber must not turn it into a failure.
        onListenerError(error)
      }
    }
  }

  async function run<R>(
    fn: (tx: Transaction, client: PoolClient) => Promise<R>,
    { dryRun = false, run: projectionRun }: TransactionOptions,
  ): Promise<TransactionResult<R>> {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey])
      const gens = await generations(client, userId)
      const tables = access(client, userId, (name) => gens.get(name) ?? 0)
      const appended: KeikoEvent[] = []
      const changed = new Set<TableName>()
      const writer: WriteTables = {
        ...tables,
        async put(name, row) {
          changed.add(name)
          await tables.put(name, row)
        },
        async delete(name, id) {
          changed.add(name)
          await tables.delete(name, id)
        },
      }
      const tx: Transaction = {
        get: tables.get,
        getMany: tables.getMany,
        all: tables.all,
        where: tables.where,
        range: tables.range,
        appended,
        async append(event: StoredEvent) {
          const stored = await client.query(
            'SELECT 1 FROM keiko_events WHERE user_id = $1 AND id = $2',
            [userId, event.id],
          )
          if (stored.rowCount) throw new Error(`Event ${event.id} is already stored`)
          const valid = upcastEvent(event)
          for (const projection of projections) {
            if (projection.handles.includes(valid.type)) {
              await projection.apply(valid, writer, projectionRun)
            }
          }
          // Its data as written, unknown fields included: history is never rewritten (data.md §5).
          // jsonb keeps values, not key order, which no code relies on (`sameJson`).
          await client.query(
            'INSERT INTO keiko_events (user_id, id, hlc, seq, event) ' +
              'VALUES ($1, $2, $3, $4, $5::jsonb)',
            [userId, event.id, event.meta.hlc, event.seq, JSON.stringify(event)],
          )
          appended.push(valid)
        },
      }
      const result = await fn(tx, client)
      await client.query(dryRun ? 'ROLLBACK' : 'COMMIT')
      if (!dryRun && appended.length > 0) notify({ events: [...appended], tables: changed })
      return { result, events: [...appended] }
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      throw error
    } finally {
      client.release()
    }
  }

  const committed = access(pool, userId, () => 'current')

  const store: Store = {
    get: committed.get,
    getMany: committed.getMany,
    all: committed.all,
    where: committed.where,
    range: committed.range,
    transaction(fn, transactionOptions = {}) {
      return serial(() => run(fn, transactionOptions))
    },
    async events() {
      const result = await pool.query<{ event: StoredEvent }>(
        'SELECT event FROM keiko_events WHERE user_id = $1 ORDER BY position',
        [userId],
      )
      return result.rows.map((row) => row.event)
    },
    async lastHlc() {
      const result = await pool.query<{ hlc: string | null }>(
        'SELECT max(hlc) AS hlc FROM keiko_events WHERE user_id = $1',
        [userId],
      )
      return result.rows[0]?.hlc ?? undefined
    },
    async projectionVersions() {
      const result = await pool.query<{ name: string; version: number }>(
        'SELECT name, version FROM keiko_projection_versions WHERE user_id = $1',
        [userId],
      )
      return Object.fromEntries(result.rows.map((row) => [row.name, row.version]))
    },
    rebuildProjections(names, { onProgress = () => {} } = {}) {
      return serial(() => rebuild(names, onProgress))
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }

  return {
    store,
    transactionWith: async (fn) => (await serial(() => run(fn, {}))).result,
  }

  /**
   * Built aside (data.md §7): the chosen projections' tables are written at the next generation,
   * read through the current one of the others, and switched in one transaction with their
   * versions. Transactions wait meanwhile (the lock); readers see the current tables throughout.
   */
  async function rebuild(
    names: readonly string[],
    onProgress: (progress: { done: number; total: number }) => void,
  ): Promise<void> {
    const first = projections.findIndex((projection) => names.includes(projection.name))
    // Those after the first that read other tables come along: they may read its tables.
    const chosen = projections.filter(
      (projection, i) =>
        names.includes(projection.name) || (first >= 0 && i > first && projection.rebuild),
    )
    const rebuilt = new Set(chosen.flatMap((projection) => projection.tables))
    const client = await pool.connect()
    /** Deletes the rebuilt tables' rows of every generation but `keep`'s (leftovers included). */
    const clearAllBut = async (keep: Map<TableName, number>) => {
      for (const name of rebuilt) {
        await client.query(`DELETE FROM ${tableOf(name)} WHERE user_id = $1 AND gen <> $2`, [
          userId,
          keep.get(name) ?? 0,
        ])
      }
    }
    // Unknown until read: a cleanup without them could delete the live rows.
    let current: Map<TableName, number> | undefined
    let switched = false
    try {
      await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey])
      const live = await generations(client, userId)
      current = live
      const next = new Map([...rebuilt].map((name) => [name, (live.get(name) ?? 0) + 1]))
      await clearAllBut(live)
      const writer = access(client, userId, (name) => next.get(name) ?? live.get(name) ?? 0)
      const replaying = chosen.filter((projection) => !projection.rebuild)
      const counted = await client.query<{ count: string }>(
        'SELECT count(*) FROM keiko_events WHERE user_id = $1',
        [userId],
      )
      const total = Number(counted.rows[0]?.count ?? 0)
      let done = 0
      for (let after = 0; ;) {
        const page = await client.query<{ position: string; event: StoredEvent }>(
          'SELECT position, event FROM keiko_events WHERE user_id = $1 AND position > $2 ' +
            'ORDER BY position LIMIT 1000',
          [userId, after],
        )
        for (const { event } of page.rows) {
          const valid = upcastEvent(event)
          for (const projection of replaying) {
            if (projection.handles.includes(valid.type)) await projection.apply(valid, writer)
          }
          done++
          if (done % 10_000 === 0) onProgress({ done, total })
        }
        if (page.rows.length < 1000) break
        after = Number(page.rows.at(-1)!.position)
      }
      if (replaying.length > 0) onProgress({ done: total, total })
      for (const projection of chosen) await projection.rebuild?.(writer, onProgress)

      await client.query('BEGIN')
      for (const [name, gen] of next) {
        await client.query(
          'UPDATE keiko_generations SET gen = $3 WHERE user_id = $1 AND table_name = $2',
          [userId, name, gen],
        )
      }
      for (const projection of chosen) {
        await client.query(
          `INSERT INTO keiko_projection_versions (user_id, name, version) VALUES ($1, $2, $3)
           ON CONFLICT (user_id, name) DO UPDATE SET version = EXCLUDED.version`,
          [userId, projection.name, projection.version],
        )
      }
      await client.query('COMMIT')
      switched = true
      // The old generation is now unread; if this fails, the next rebuild clears it.
      await clearAllBut(next).catch(() => undefined)
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      if (current && !switched) await clearAllBut(current).catch(() => undefined)
      throw error
    } finally {
      await client
        .query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey])
        .catch(() => undefined)
      client.release()
    }
    notify({ events: [], tables: new Set(tableNames), reset: true })
  }
}

/** Removes everything a user has (account deletion; test cleanup). */
export async function deleteUserData(pool: Pool, userId: string): Promise<void> {
  await inTransaction(pool, `keiko:store:${userId}`, async (client) => {
    for (const name of tableNames) {
      await client.query(`DELETE FROM ${tableOf(name)} WHERE user_id = $1`, [userId])
    }
    for (const table of [
      'keiko_events',
      'keiko_generations',
      'keiko_projection_versions',
      'keiko_streams',
      'keiko_runs',
      'keiko_upload_parts',
      'keiko_archived_events',
      'keiko_backups',
    ]) {
      await client.query(`DELETE FROM ${table} WHERE user_id = $1`, [userId])
    }
  })
}

/** Runs `fn` in a transaction holding the advisory lock `lockKey`. */
async function inTransaction(
  pool: Pool,
  lockKey: string,
  fn: (client: PoolClient) => Promise<void>,
): Promise<void> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [lockKey])
    await fn(client)
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}
