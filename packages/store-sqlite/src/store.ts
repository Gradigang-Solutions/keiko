import {
  projections as defaultProjections,
  reportError,
  rowCount,
  tableNames,
  upcastEvent,
  type BackupInfo,
  type DeviceStore,
  type DeviceTransaction,
  type JsonValue,
  type KeikoEvent,
  type Projection,
  type ProjectionRun,
  type ReadTables,
  type RebuildProgress,
  type ScratchRow,
  type ScratchStore,
  type StoreChange,
  type StoredEvent,
  type TableName,
  type Transaction,
  type WriteTables,
} from '@keiko/core'
import { createOverlay, createScratchStore, type Overlay } from '@keiko/data'
import type { SqlValue, SqliteDriver } from './driver.ts'
import { createRowTables, rowTables, type Space } from './rows.ts'

/**
 * A transaction on a server's stream (`SqliteStore.stream`): besides appending events, it can
 * keep one as it came, unprojected, and start the library over.
 */
export interface StreamTransaction extends Transaction {
  /** Keeps `event` in the log as it is, without projecting it (an app newer than this one wrote it). */
  appendUnchecked(event: StoredEvent): void
  /** Empties the log and the tables, what this transaction appended included: a new epoch. */
  reset(): void
}

/** The SQLite store; on the server, its stream's writes go through `stream`. */
export interface SqliteStore extends DeviceStore {
  /**
   * Copies the database into a new file at `path` (`VACUUM INTO`), between transactions: what a
   * library file is made from (`trimLibraryCopy`).
   */
  copyInto(path: string): Promise<void>
  /**
   * A transaction on the stream: in turn with every other, one SQLite transaction from start to
   * end, so what the callback writes on the database besides (the server's own tables) commits
   * or rolls back with it.
   */
  stream<R>(fn: (tx: StreamTransaction) => Promise<R>): Promise<R>
}

export interface SqliteStoreOptions {
  projections?: readonly Projection[]
  /** The versions the tables count as built with, for a new database (an older app's, in tests). */
  projectionVersions?: Record<string, number>
  /** Where a listener's error goes; by default it's logged (`reportError`), outside the commit. */
  onListenerError?: (error: unknown) => void
  /**
   * False on the server: every event there is confirmed, so the base tables (what a device
   * rebases from) would be a copy of the tables; rebuilds leave them empty. Device operations
   * (rebases, pushes accepted) aren't for such a store.
   */
  baseTables?: boolean
  /**
   * A read of the store while a transaction is open throws instead of waiting for it (tests): one
   * made from inside that transaction's callback would wait forever, the device frozen. A read
   * from outside is refused the same way (the two can't be told apart); a test that reads beside
   * a transaction on purpose turns this off.
   */
  strictReads?: boolean
}

/** The layout of the database file; a file of another layout is refused (no migrations yet). */
export const LAYOUT = 1

/** Events read from the log at a time, when a whole long log is replayed. */
const PAGE = 1000

const isConfirmed = (event: StoredEvent) => event.seq !== null
const json = <T>(value: SqlValue | undefined) => JSON.parse(value as string) as T

/** A staged scratch store's server state and the stage it was built from (`stagedScratch`). */
interface Staged {
  remote: Overlay
  events: StoredEvent[]
  empty: boolean
}
const stagedScratches = new WeakMap<ScratchStore, Staged>()

/** Reads that show nothing of `hidden` tables (a rebuild starts them from empty). */
function without(reads: ReadTables, hidden: ReadonlySet<TableName>): ReadTables {
  return {
    get: async (table, id) => (hidden.has(table) ? undefined : reads.get(table, id)),
    getMany: async (table, ids) =>
      hidden.has(table) ? ids.map(() => undefined) : reads.getMany(table, ids),
    all: async (table) => (hidden.has(table) ? [] : reads.all(table)),
    where: async (table, field, value) =>
      hidden.has(table) ? [] : reads.where(table, field, value),
    whereMany: async (table, field, values) =>
      hidden.has(table) ? values.map(() => []) : reads.whereMany(table, field, values),
    range: async (table, index, options) =>
      hidden.has(table) ? [] : reads.range(table, index, options),
  }
}

/**
 * The SQLite `DeviceStore` (storage.md §6): the log, outbox, meta, stage, backups, the tables and
 * the base tables in one database. The driver is synchronous; a store transaction is a SQLite
 * transaction, one at a time, and reads from outside it wait for it. Rebuilds, rebases and
 * confirmations build what they replace aside, then swap it in one SQLite transaction.
 */
export function openSqliteStore(db: SqliteDriver, options: SqliteStoreOptions = {}): SqliteStore {
  const projections = options.projections ?? defaultProjections
  const keepBase = options.baseTables ?? true
  const onListenerError = options.onListenerError ?? reportError
  const listeners = new Set<(change: StoreChange) => void>()

  db.exec(`CREATE TABLE IF NOT EXISTS system (key TEXT PRIMARY KEY, body TEXT NOT NULL)`)
  db.exec(
    `CREATE TABLE IF NOT EXISTS events (pos INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, seq INTEGER, hlc TEXT NOT NULL, body TEXT NOT NULL)`,
  )
  db.exec(`CREATE INDEX IF NOT EXISTS events_pending ON events (pos) WHERE seq IS NULL`)
  db.exec(`CREATE INDEX IF NOT EXISTS events_hlc ON events (hlc)`)
  // The log by server order: a server's pulls page through it.
  db.exec(`CREATE INDEX IF NOT EXISTS events_seq ON events (seq) WHERE seq IS NOT NULL`)
  db.exec(`CREATE TABLE IF NOT EXISTS outbox (pos INTEGER PRIMARY KEY, body TEXT NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, body TEXT NOT NULL)`)
  db.exec(
    `CREATE TABLE IF NOT EXISTS stage (seq INTEGER PRIMARY KEY, epoch TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL)`,
  )
  db.exec(
    `CREATE TABLE IF NOT EXISTS backups (id TEXT PRIMARY KEY, info TEXT NOT NULL, pos INTEGER NOT NULL)`,
  )
  db.exec(
    `CREATE TABLE IF NOT EXISTS backup_events (backup TEXT NOT NULL, pos INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (backup, pos)) WITHOUT ROWID`,
  )
  db.exec(
    `CREATE TABLE IF NOT EXISTS backup_outbox (backup TEXT NOT NULL, pos INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (backup, pos)) WITHOUT ROWID`,
  )
  createRowTables(db)
  const rows = rowTables(db)

  const sql = (text: string) => db.prepare(text)

  function system<T>(key: string): T | undefined {
    const row = sql('SELECT body FROM system WHERE key = ?').get(key)
    return row ? json<T>(row['body']) : undefined
  }
  const setSystem = (key: string, value: unknown) =>
    sql('INSERT OR REPLACE INTO system (key, body) VALUES (?, ?)').run(key, JSON.stringify(value))

  const layout = system<number>('layout')
  if (layout !== undefined && layout !== LAYOUT) {
    throw new Error(`This library's database has layout ${layout}; this app reads ${LAYOUT}`)
  }
  if (layout === undefined) {
    setSystem('layout', LAYOUT)
    setSystem(
      'versions',
      options.projectionVersions ??
        Object.fromEntries(projections.map((projection) => [projection.name, projection.version])),
    )
  }

  /** Runs `write` in one SQLite transaction: synchronous, so nothing interleaves with it. */
  function atomically(write: () => void) {
    db.exec('BEGIN IMMEDIATE')
    try {
      write()
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  let queue: Promise<unknown> = Promise.resolve()
  /** Runs `op` after every queued transaction, rebuild and write. */
  function serial<T>(op: () => Promise<T> | T): Promise<T> {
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
  const notifyReset = () =>
    notify({ events: [], tables: new Set<TableName>(tableNames), reset: true })

  // The log.
  const eventsWhere = (clause: string, ...params: SqlValue[]) =>
    sql(`SELECT body FROM events ${clause}`)
      .all(...params)
      .map((row) => json<StoredEvent>(row['body']))
  const allEvents = () => eventsWhere('ORDER BY pos')
  const pendingEvents = () => eventsWhere('WHERE seq IS NULL ORDER BY pos')
  const hasEvent = (id: string) => sql('SELECT 1 AS found FROM events WHERE id = ?').get(id)
  const appendEvent = (event: StoredEvent) =>
    sql('INSERT INTO events (id, seq, hlc, body) VALUES (?, ?, ?, ?)').run(
      event.id,
      event.seq,
      event.meta.hlc,
      JSON.stringify(event),
    )
  /** The log's events in order, a page at a time (a long log is never read in one go). */
  async function* pagesOf(confirmedOnly: boolean): AsyncGenerator<StoredEvent[]> {
    let after = 0
    for (;;) {
      const page = sql(
        `SELECT pos, body FROM events WHERE pos > ?${confirmedOnly ? ' AND seq IS NOT NULL' : ''} ORDER BY pos LIMIT ${PAGE}`,
      ).all(after)
      if (page.length === 0) return
      after = page.at(-1)!['pos'] as number
      yield page.map((row) => json<StoredEvent>(row['body']))
    }
  }

  const outboxNow = () =>
    sql('SELECT body FROM outbox ORDER BY pos')
      .all()
      .map((row) => json<JsonValue>(row['body']))
  const metaNow = () =>
    Object.fromEntries(
      sql('SELECT key, body FROM meta')
        .all()
        .map((row) => [row['key'] as string, json<JsonValue>(row['body'])]),
    )
  const writeOutbox = (entries: readonly JsonValue[]) => {
    sql('DELETE FROM outbox').run()
    for (const entry of entries) {
      sql('INSERT INTO outbox (body) VALUES (?)').run(JSON.stringify(entry))
    }
  }
  const writeMeta = (values: Readonly<Record<string, JsonValue>>) => {
    sql('DELETE FROM meta').run()
    for (const [key, value] of Object.entries(values)) {
      sql('INSERT INTO meta (key, body) VALUES (?, ?)').run(key, JSON.stringify(value))
    }
  }
  const stagedEvents = () =>
    sql('SELECT body FROM stage ORDER BY seq')
      .all()
      .map((row) => json<StoredEvent>(row['body']))

  /** Saves events and outbox (the whole log, or the pending events only) as a backup. */
  function saveBackup(info: BackupInfo, pendingOnly = false) {
    const id = info.id
    sql('DELETE FROM backup_events WHERE backup = ?').run(id)
    sql('DELETE FROM backup_outbox WHERE backup = ?').run(id)
    sql('INSERT OR REPLACE INTO backups (id, info, pos) VALUES (?, ?, ?)').run(
      id,
      JSON.stringify(info),
      Number(sql('SELECT COUNT(*) AS n FROM backups').get()!['n']),
    )
    sql(
      `INSERT INTO backup_events (backup, pos, body) SELECT ?, pos, body FROM events${pendingOnly ? ' WHERE seq IS NULL' : ''}`,
    ).run(id)
    sql('INSERT INTO backup_outbox (backup, pos, body) SELECT ?, pos, body FROM outbox').run(id)
  }

  /** Writes rows into a space (`null`: removed). */
  function writeRows(space: Space, written: readonly ScratchRow[]) {
    const puts = new Map<TableName, { id: string }[]>()
    for (const { table, id, row } of written) {
      if (!row) rows.remove(space, table, id)
      else if (puts.has(table)) puts.get(table)!.push(row)
      else puts.set(table, [row])
    }
    for (const [table, many] of puts) rows.putMany(space, table, many)
  }
  /** Replaces a space's tables with what an overlay over nothing holds. */
  function replaceSpace(space: Space, built: Overlay) {
    for (const table of tableNames) rows.clear(space, table)
    writeRows(space, built.written())
  }

  /** Projects `events` through every projection into `target`. */
  async function project<T extends WriteTables>(
    target: T,
    events: Iterable<StoredEvent> | AsyncIterable<StoredEvent[]>,
    onEvent?: (event: StoredEvent) => void,
  ): Promise<T> {
    const one = async (event: StoredEvent) => {
      const valid = upcastEvent(event)
      for (const projection of projections) {
        if (projection.handles.includes(valid.type)) await projection.apply(valid, target)
      }
      onEvent?.(event)
    }
    if (Symbol.asyncIterator in events) {
      for await (const page of events) for (const event of page) await one(event)
    } else for (const event of events) await one(event)
    return target
  }

  const live = rows.view('live')
  const baseView = rows.view('base')

  function scratchStore({ empty = false }: { empty?: boolean } = {}): ScratchStore {
    return createScratchStore(empty ? undefined : baseView, { projections, onListenerError })
  }

  /**
   * The transaction open on the database, settled when it ends: reads from outside it wait for
   * it (`outside`), as they'd otherwise see its uncommitted writes.
   */
  let open: Promise<unknown> | null = null
  /** A read from outside any transaction: after the one open, if any. */
  function outside<A extends unknown[], R>(read: (...args: A) => R) {
    return async (...args: A): Promise<Awaited<R>> => {
      if (open && options.strictReads) {
        throw new Error(
          'The store was read while a transaction is open: from inside it, read through the transaction (this read would hang); a test reading beside it on purpose opens its store with strictReads off',
        )
      }
      // oxlint-disable-next-line no-unmodified-loop-condition -- the open transaction's end clears it
      while (open) await open
      return await read(...args)
    }
  }

  /**
   * A store transaction is a SQLite transaction, from its start to its end: its projections
   * write the tables directly and read their own writes, and a rollback undoes them (a dry run
   * always rolls back). Whatever else the callback writes on the database commits with it.
   */
  async function run<R>(
    fn: (tx: DeviceTransaction & StreamTransaction) => Promise<R>,
    { dryRun = false, run: projectionRun }: { dryRun?: boolean; run?: ProjectionRun },
  ) {
    const appended: KeikoEvent[] = []
    const changed = new Set<TableName>()
    const writes: WriteTables = {
      ...live,
      async put(table, row) {
        changed.add(table)
        rows.put('live', table, row)
      },
      async putMany(table, many) {
        if (many.length > 0) changed.add(table)
        rows.putMany('live', table, many)
      },
      async delete(table, id) {
        changed.add(table)
        rows.remove('live', table, id)
      },
    }
    const tx: DeviceTransaction & StreamTransaction = {
      ...live,
      appended,
      appendUnchecked(event) {
        appendEvent(event)
      },
      reset() {
        sql('DELETE FROM events').run()
        for (const table of tableNames) {
          rows.clear('live', table)
          rows.clear('base', table)
          changed.add(table)
        }
        appended.length = 0
      },
      enqueue(entry) {
        sql('INSERT INTO outbox (body) VALUES (?)').run(JSON.stringify(entry))
      },
      async append(event) {
        if (hasEvent(event.id)) throw new Error(`Event ${event.id} is already stored`)
        const valid = upcastEvent(event)
        for (const projection of projections) {
          if (projection.handles.includes(valid.type)) {
            await projection.apply(valid, writes, projectionRun)
          }
        }
        appended.push(JSON.parse(JSON.stringify(valid)) as KeikoEvent)
        // As written, unknown fields included: history is never rewritten (data.md §5).
        appendEvent(event)
      },
    }
    db.exec('BEGIN IMMEDIATE')
    const rollback = () => db.exec('ROLLBACK')
    let end!: () => void
    open = new Promise<void>((resolve) => (end = resolve))
    let result: R
    try {
      result = await fn(tx)
      if (dryRun) rollback()
      else db.exec('COMMIT')
    } catch (error) {
      rollback()
      throw error
    } finally {
      open = null
      end()
    }
    if (!dryRun && appended.length > 0) notify({ events: [...appended], tables: changed })
    return { result, events: [...appended] }
  }

  const store: SqliteStore = {
    copyInto(path) {
      return serial(() => {
        db.prepare('VACUUM INTO ?').run(path)
      })
    },
    stream(fn) {
      return serial(async () => (await run(fn, {})).result)
    },
    get: outside(live.get),
    getMany: outside(live.getMany),
    all: outside(live.all),
    where: outside(live.where),
    whereMany: outside(live.whereMany),
    range: outside(live.range),
    transaction(fn, transactionOptions = {}) {
      return serial(() => run(fn, transactionOptions))
    },
    base: () => baseView,
    scratch: (scratchOptions) => scratchStore(scratchOptions),
    stagedScratch({ empty = false, onProgress } = {}) {
      return serial(async () => {
        const events = stagedEvents()
        // Counted in rows, so an import's batches move it as their notes and reviews go in.
        const total = events.reduce((sum, event) => sum + rowCount(event), 0)
        let done = 0
        let reported = 0
        onProgress?.({ done, total })
        const remote = createOverlay(empty ? undefined : baseView)
        await project(remote, events, (event) => {
          done += rowCount(event)
          if (done - reported >= PAGE) {
            reported = done
            onProgress?.({ done, total })
          }
        })
        if (reported < total) onProgress?.({ done: total, total })
        const scratch = createScratchStore(remote, { projections, onListenerError })
        stagedScratches.set(scratch, { remote, events, empty })
        return scratch
      })
    },
    rebase(build, { scratch, backup }) {
      return serial(async () => {
        const written = await scratch.written()
        const staged = stagedScratches.get(scratch)
        // The rows the current pending events changed, found again from the events themselves
        // (they're few): nothing to keep in step, nothing lost when the app restarts.
        const pending = pendingEvents()
        const probe = scratchStore()
        await probe.transaction(async (tx) => {
          for (const event of pending) await tx.append(event)
        })
        const previouslyPending = (await probe.written()).rows
        const contents = build({ outbox: outboxNow(), meta: metaNow() })
        if (staged && staged.empty !== contents.fromScratch) {
          throw new Error('A staged scratch store over nothing rebases a new epoch, and only it')
        }
        const remote = [...(staged?.events ?? []), ...written.events.filter(isConfirmed)]
        const local = written.events.filter((event) => !isConfirmed(event))
        if (!contents.fromScratch) {
          // A pending event can come back confirmed (a push whose reply was lost); a confirmed one
          // can't come again.
          const pendingIds = new Set(pending.map((event) => event.id))
          const again = remote.find((event) => !pendingIds.has(event.id) && hasEvent(event.id))
          if (again) throw new Error(`Event ${again.id} is already stored`)
        }
        // Built aside: until the swap, readers see the old tables, and a failure changes nothing.
        const base =
          staged?.remote ??
          (await project(createOverlay(contents.fromScratch ? undefined : baseView), remote))
        const replacesBase = contents.fromScratch || staged?.empty === true
        // Rows the old pending events changed go back to the new base (read before the swap).
        const restored: ScratchRow[] = []
        if (!contents.fromScratch && !staged) {
          for (const { table, id } of previouslyPending) {
            restored.push({ table, id, row: ((await base.get(table, id)) ?? null) as never })
          }
        }
        atomically(() => {
          if (backup) saveBackup(backup, true)
          // The base tables: the new server state.
          if (replacesBase) replaceSpace('base', base)
          else writeRows('base', base.written())
          // The tables: a staged scratch store read through to the new base, so they start as
          // it; a new epoch starts from nothing; otherwise only what the old pending events
          // changed goes back. Then the rows the scratch store wrote (remote + replayed pending).
          if (staged) for (const table of tableNames) rows.copy('base', 'live', table)
          else if (contents.fromScratch) for (const table of tableNames) rows.clear('live', table)
          else writeRows('live', restored)
          writeRows('live', written.rows)
          // The log: the confirmed events (unless replaced), then the server's, then the pending.
          if (contents.fromScratch) sql('DELETE FROM events').run()
          else sql('DELETE FROM events WHERE seq IS NULL').run()
          for (const event of [...remote, ...local]) appendEvent(event)
          for (const event of remote) sql('DELETE FROM stage WHERE id = ?').run(event.id)
          writeOutbox(contents.outbox)
          writeMeta(contents.meta)
        })
        notifyReset()
      })
    },
    rebuild(build, rebuildOptions = {}) {
      return serial(async () => {
        const contents = await build({
          events: allEvents(),
          outbox: outboxNow(),
          meta: metaNow(),
        })
        const events = contents.events.map((event) => JSON.parse(JSON.stringify(event)))
        const tables = await project(createOverlay(), events)
        const base = keepBase ? await project(createOverlay(), events.filter(isConfirmed)) : null
        atomically(() => {
          if (rebuildOptions.backup) saveBackup(rebuildOptions.backup)
          replaceSpace('live', tables)
          if (base) replaceSpace('base', base)
          sql('DELETE FROM events').run()
          for (const event of events) appendEvent(event)
          sql('DELETE FROM stage').run()
          writeOutbox(contents.outbox)
          writeMeta(contents.meta)
        })
        notifyReset()
      })
    },
    rebuildProjections(names, { onProgress = () => {} } = {}) {
      return serial(async () => {
        const first = projections.findIndex((projection) => names.includes(projection.name))
        // Those after the first that read other tables come along: they may read its tables.
        const chosen = projections.filter(
          (projection, i) =>
            names.includes(projection.name) || (first >= 0 && i > first && projection.rebuild),
        )
        const cleared = new Set(chosen.flatMap((projection) => projection.tables))
        const replaying = chosen.filter((projection) => !projection.rebuild)
        const total = Number(sql('SELECT COUNT(*) AS n FROM events').get()!['n'])
        const rebuilt = async (space: Space) => {
          const target = createOverlay(without(rows.view(space), cleared))
          let done = 0
          for await (const page of pagesOf(space === 'base')) {
            for (const event of page) {
              const valid = upcastEvent(event)
              for (const projection of replaying) {
                if (projection.handles.includes(valid.type)) await projection.apply(valid, target)
              }
              if (++done % 10_000 === 0) onProgress({ done, total })
            }
          }
          if (replaying.length > 0) onProgress({ done: total, total })
          for (const projection of chosen) {
            await projection.rebuild?.(target, (progress: RebuildProgress) => onProgress(progress))
          }
          return target.written()
        }
        const liveRows = await rebuilt('live')
        const baseRows = keepBase ? await rebuilt('base') : []
        const versions = await store.projectionVersions()
        atomically(() => {
          for (const table of cleared) {
            rows.clear('live', table)
            rows.clear('base', table)
          }
          writeRows('live', liveRows)
          writeRows('base', baseRows)
          setSystem('versions', {
            ...versions,
            ...Object.fromEntries(
              chosen.map((projection) => [projection.name, projection.version]),
            ),
          })
        })
        notifyReset()
      })
    },
    projectionVersions: outside(async () => {
      return system<Record<string, number>>('versions') ?? {}
    }),
    acceptPushed(accepted, { runIds, meta: metaPatch = {} }) {
      return serial(async () => {
        // The oldest pending runs and events, in order: the base moves by what the server has,
        // never past something it doesn't. (Outbox entries are opaque: matched by `runId` only.)
        const outbox = sql('SELECT pos, body FROM outbox ORDER BY pos').all()
        const oldestRuns = outbox
          .slice(0, runIds.length)
          .map((row) => json<{ runId?: string }>(row['body']))
        const oldestEvents = eventsWhere(
          `WHERE seq IS NULL ORDER BY pos LIMIT ${Math.floor(accepted.length)}`,
        )
        if (
          oldestRuns.length !== runIds.length ||
          oldestRuns.some((entry, i) => entry.runId !== runIds[i]) ||
          oldestEvents.length !== accepted.length ||
          oldestEvents.some((event, i) => event.id !== accepted[i]!.id)
        ) {
          throw new Error('acceptPushed takes the oldest pending runs and events, in order')
        }
        const base = await project(createOverlay(baseView), accepted)
        const done = new Set(runIds)
        atomically(() => {
          writeRows('base', base.written())
          for (const event of accepted) {
            sql('UPDATE events SET seq = ?, body = ? WHERE id = ?').run(
              event.seq,
              JSON.stringify(event),
              event.id,
            )
            sql('DELETE FROM stage WHERE id = ?').run(event.id)
          }
          for (const row of outbox) {
            if (done.has(json<{ runId?: string }>(row['body']).runId ?? '')) {
              sql('DELETE FROM outbox WHERE pos = ?').run(row['pos'] as number)
            }
          }
          for (const [key, value] of Object.entries(metaPatch)) {
            sql('INSERT OR REPLACE INTO meta (key, body) VALUES (?, ?)').run(
              key,
              JSON.stringify(value),
            )
          }
        })
      })
    },
    outbox: outside(async () => {
      return outboxNow()
    }),
    stage(events) {
      return serial(() => {
        const last = sql('SELECT seq, epoch FROM stage ORDER BY seq DESC LIMIT 1').get()
        let end = last ? { seq: last['seq'] as number, epoch: last['epoch'] as string } : undefined
        for (const event of events) {
          if (
            event.seq === null ||
            (end && (event.seq !== end.seq + 1 || event.epoch !== end.epoch))
          ) {
            throw new Error(`Event ${event.id} doesn't follow the stage (seq ${end?.seq ?? '-'})`)
          }
          end = { seq: event.seq, epoch: event.epoch }
        }
        atomically(() => {
          for (const event of events) {
            sql('INSERT INTO stage (seq, epoch, id, body) VALUES (?, ?, ?, ?)').run(
              event.seq,
              event.epoch,
              event.id,
              JSON.stringify(event),
            )
          }
        })
      })
    },
    staged: outside(async ({ after, limit }) => {
      return sql(`SELECT body FROM stage WHERE seq > ? ORDER BY seq LIMIT ${Math.floor(limit)}`)
        .all(after ?? -1)
        .map((row) => json<StoredEvent>(row['body']))
    }),
    stageEnd: outside(async () => {
      const last = sql('SELECT seq, epoch FROM stage ORDER BY seq DESC LIMIT 1').get()
      return last ? { seq: last['seq'] as number, epoch: last['epoch'] as string } : null
    }),
    clearStage() {
      return serial(() => {
        sql('DELETE FROM stage').run()
      })
    },
    log: outside(async ({ offset, limit }) => {
      return eventsWhere(
        `ORDER BY pos LIMIT ${Math.floor(limit)} OFFSET ${Math.max(0, Math.floor(offset))}`,
      )
    }),
    logSize() {
      return serial(() => ({
        events: Number(sql('SELECT COUNT(*) AS n FROM events').get()!['n']),
        outbox: outboxNow(),
      }))
    },
    confirmLog(count, epoch, build) {
      return serial(async () => {
        const events = allEvents()
        if (count > events.length) throw new Error(`The log holds fewer than ${count} events`)
        const contents = build({ outbox: outboxNow(), meta: metaNow() })
        const confirmed = events
          .slice(0, count)
          .map((event, i) => ({ ...event, seq: i + 1, epoch }))
        const pendingAfter = events.slice(count).map((event) => ({ ...event, seq: null }))
        const base = await project(createOverlay(), confirmed)
        atomically(() => {
          replaceSpace('base', base)
          sql('DELETE FROM events').run()
          for (const event of [...confirmed, ...pendingAfter]) appendEvent(event)
          sql('DELETE FROM stage').run()
          writeOutbox(contents.outbox)
          writeMeta(contents.meta)
        })
        notifyReset()
      })
    },
    contents() {
      return serial(() => ({ events: allEvents(), outbox: outboxNow(), meta: metaNow() }))
    },
    meta: outside(async (key) => {
      const row = sql('SELECT body FROM meta WHERE key = ?').get(key)
      return row ? json<JsonValue>(row['body']) : undefined
    }),
    setMeta(key, value) {
      return serial(() => {
        if (value === undefined) sql('DELETE FROM meta WHERE key = ?').run(key)
        else {
          sql('INSERT OR REPLACE INTO meta (key, body) VALUES (?, ?)').run(
            key,
            JSON.stringify(value),
          )
        }
      })
    },
    backup(info) {
      return serial(() => atomically(() => saveBackup(info)))
    },
    backups: outside(async () => {
      return sql('SELECT info FROM backups ORDER BY pos')
        .all()
        .map((row) => json<BackupInfo>(row['info']))
    }),
    readBackup: outside(async (id) => {
      if (!sql('SELECT 1 AS found FROM backups WHERE id = ?').get(id)) return undefined
      const read = (table: string) =>
        sql(`SELECT body FROM ${table} WHERE backup = ? ORDER BY pos`)
          .all(id)
          .map((row) => json<never>(row['body']))
      return { events: read('backup_events'), outbox: read('backup_outbox') }
    }),
    deleteBackup(id) {
      return serial(() =>
        atomically(() => {
          sql('DELETE FROM backups WHERE id = ?').run(id)
          sql('DELETE FROM backup_events WHERE backup = ?').run(id)
          sql('DELETE FROM backup_outbox WHERE backup = ?').run(id)
        }),
      )
    },
    events: outside(async () => {
      return allEvents()
    }),
    lastHlc: outside(async () => {
      const row = sql('SELECT MAX(hlc) AS hlc FROM events').get()
      return (row?.['hlc'] as string | null) ?? undefined
    }),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return store
}
