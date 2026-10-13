import {
  projections as defaultProjections,
  reportError,
  tableNames,
  upcastEvent,
  type BackupInfo,
  type DeviceContents,
  type DeviceStore,
  type DeviceTransaction,
  type JsonValue,
  type KeikoEvent,
  type Projection,
  type RangeOptions,
  type ReadTables,
  type Row,
  type ScratchRow,
  type StoreChange,
  type StoredEvent,
  type TableName,
  type TransactionOptions,
  type TransactionResult,
  type WriteTables,
} from '@keiko/core'
import { createOverlay, createScratchStore } from '@keiko/data'
import { cmp, Dexie, type DexieOptions, type Table } from 'dexie'
import {
  declareSchema,
  indexLayout,
  equalityIndex,
  objectStoreOf,
  rangeIndex,
  rangesOf,
  rowRecord,
  type BackupRecord,
  type EventRecord,
  type RowRecord,
  type Slots,
  type StageRecord,
} from './schema.ts'

export interface DexieStoreOptions {
  /** The database's name: one per library on the device. */
  name: string
  projections?: readonly Projection[]
  /** Where a listener's error goes; by default it's logged (`reportError`), outside the commit. */
  onListenerError?: (error: unknown) => void
  /** IndexedDB itself, where there's no global one (tests in Node: `fake-indexeddb`). */
  indexedDB?: DexieOptions['indexedDB']
  IDBKeyRange?: DexieOptions['IDBKeyRange']
}

/** A device store on IndexedDB, open until `close`. */
export interface DexieStore extends DeviceStore {
  close(): void
}

/** Rows written aside per IndexedDB transaction (a rebuild's new tables). */
const CHUNK = 5000
/** Events read per page when a rebuild replays the log. */
const PAGE = 1000

type Kind = 'live' | 'base'

/** Rows and events are plain JSON by design, so a JSON round-trip is a full copy. */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

const isConfirmed = (event: StoredEvent) => event.seq !== null

function eventRecord(event: StoredEvent): EventRecord {
  return {
    id: event.id,
    hlc: event.meta.hlc,
    event: clone(event),
    ...(event.seq === null ? { pending: 1 as const } : {}),
  }
}

/** `lower`, with the tables `names` read as empty (a rebuild starts them over). */
function without(lower: ReadTables, names: ReadonlySet<TableName>): ReadTables {
  return {
    get: async (name, id) => (names.has(name) ? undefined : lower.get(name, id)),
    all: async (name) => (names.has(name) ? [] : lower.all(name)),
    where: async (name, field, value) => (names.has(name) ? [] : lower.where(name, field, value)),
    range: async (name, index, options) =>
      names.has(name) ? [] : lower.range(name, index, options),
  }
}

const rowsOf = <T extends TableName>(records: RowRecord[]) => records.map((r) => r.row as Row<T>)

/** New slots for `names`, after every slot in use. */
function freshSlots(slots: Slots, names: Iterable<TableName>): Slots {
  const fresh = { ...slots }
  for (const name of names) {
    const top = Math.max(slots[name]!.live, slots[name]!.base)
    fresh[name] = { live: top + 1, base: top + 2 }
  }
  return fresh
}

function byTable(rows: readonly ScratchRow[]): Map<TableName, ScratchRow[]> {
  const tables = new Map<TableName, ScratchRow[]>()
  for (const row of rows) {
    let list = tables.get(row.table)
    if (!list) tables.set(row.table, (list = []))
    list.push(row)
  }
  return tables
}

/**
 * The device store on IndexedDB (web), through Dexie. It keeps nothing in memory between calls:
 * another instance on the same database (a restart, another tab) sees the same store.
 *
 * IndexedDB commits a transaction as soon as its callback awaits anything else, so a store
 * transaction runs in memory over the stored tables (`createOverlay`) and is written in one
 * IndexedDB transaction when its callback resolves. Everything that writes runs one at a time,
 * in this context and across tabs (a Web Lock on the database's name). Commits are announced to
 * the other tabs' subscribers too (a `BroadcastChannel`).
 */
export async function openDexieStore(options: DexieStoreOptions): Promise<DexieStore> {
  const projections = options.projections ?? defaultProjections
  const onListenerError = options.onListenerError ?? reportError
  const db = new Dexie(options.name, {
    ...(options.indexedDB ? { indexedDB: options.indexedDB } : {}),
    ...(options.IDBKeyRange ? { IDBKeyRange: options.IDBKeyRange } : {}),
    cache: 'disabled',
  })
  declareSchema(db)
  await db.open()

  const events = db.table<EventRecord, number>('events')
  const outboxTable = db.table<{ position?: number; entry: JsonValue }, number>('outbox')
  const metaTable = db.table<{ key: string; value: JsonValue }, string>('meta')
  const stageTable = db.table<StageRecord, number>('stage')
  const backupsTable = db.table<BackupRecord, number>('backups')
  const system = db.table<{ key: string; value: unknown }, string>('system')
  const rowTable = (name: TableName) => db.table<RowRecord, [number, string]>(objectStoreOf(name))
  const allRowTables = tableNames.map(rowTable)

  const locks = (globalThis as { navigator?: { locks?: LockManager } }).navigator?.locks
  const lockName = `keiko:store:${options.name}`
  /**
   * Runs `op` holding the database's lock. A lock refused outright (some embedded contexts) runs
   * it without, as where there are no Web Locks; an error from `op` itself goes through.
   */
  async function locked<T>(op: () => Promise<T>): Promise<T> {
    if (!locks) return op()
    let started = false
    try {
      return await locks.request(lockName, () => {
        started = true
        return op()
      })
    } catch (error) {
      if (started) throw error
      return op()
    }
  }

  // A new database starts with the current projection versions; an existing one keeps its own,
  // so a projection added since is missing and the caller builds it. Tables added since start
  // with empty slots. Rows stored under another index layout get their keys rewritten (see
  // `indexLayout`), every slot's, each table in one transaction.
  await locked(async () => {
    const fresh = await db.transaction('rw', system, async () => {
      const isNew = !(await system.get('versions'))
      if (isNew) {
        const versions = Object.fromEntries(projections.map((p) => [p.name, p.version]))
        await system.put({ key: 'versions', value: versions })
        await system.put({ key: 'layout', value: indexLayout })
      }
      const slots = ((await system.get('slots'))?.value ?? {}) as Slots
      for (const name of tableNames) slots[name] ??= { live: 0, base: 1 }
      await system.put({ key: 'slots', value: slots })
      return isNew
    })
    if (fresh || (await system.get('layout'))?.value === indexLayout) return
    for (const name of tableNames) {
      const table = rowTable(name)
      await db.transaction('rw', table, () =>
        table.toCollection().modify((record, ref) => {
          ref.value = rowRecord(name, record.slot, record.row)
        }),
      )
    }
    await system.put({ key: 'layout', value: indexLayout })
  })

  const slotsNow = async () => (await system.get('slots'))!.value as Slots

  const listeners = new Set<(change: StoreChange) => void>()
  const channel =
    typeof BroadcastChannel === 'undefined'
      ? undefined
      : new BroadcastChannel(`keiko:store:${options.name}`)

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

  /** Tells this context's subscribers and the other tabs'. */
  function announce(change: StoreChange) {
    notify(change)
    const message = {
      events: change.events,
      tables: [...change.tables],
      reset: change.reset === true,
    }
    // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel takes no origin: it stays within this one
    channel?.postMessage(message)
  }

  if (channel) {
    channel.addEventListener('message', (message: MessageEvent) => {
      const data = message.data as { events: KeikoEvent[]; tables: TableName[]; reset: boolean }
      notify({
        events: data.events,
        tables: new Set(data.tables),
        ...(data.reset ? { reset: true } : {}),
      })
    })
  }

  const reset = () => announce({ events: [], tables: new Set<TableName>(tableNames), reset: true })

  let queue: Promise<unknown> = Promise.resolve()

  /** Runs `op` after every queued write here, holding the database's lock across tabs. */
  function serial<T>(op: () => Promise<T>): Promise<T> {
    const next = queue.then(() => locked(op))
    queue = next.catch(() => undefined)
    return next
  }

  /** Reads one table at its current slot of `kind`, in one IndexedDB transaction with the slot. */
  function at<R>(
    name: TableName,
    kind: Kind,
    query: (table: Table<RowRecord, [number, string]>, slot: number) => Promise<R>,
  ): Promise<R> {
    const table = rowTable(name)
    return db.transaction('r', [system, table], async () => {
      const slot = (await slotsNow())[name]![kind]
      return query(table, slot)
    })
  }

  /** The tables (`live`) or the base tables, as stored. */
  function reads(kind: Kind): ReadTables {
    return {
      get: (name, id) =>
        at(name, kind, async (table, slot) => (await table.get([slot, id]))?.row as never),
      all: (name) =>
        at(name, kind, async (table, slot) =>
          rowsOf(
            await table
              .where('[slot+id]')
              .between([slot, Dexie.minKey], [slot, Dexie.maxKey])
              .toArray(),
          ),
        ),
      where: (name, field, value) =>
        at(name, kind, async (table, slot) => {
          const key = JSON.stringify(value)
          return rowsOf(
            await table
              .where(equalityIndex(field))
              .between([slot, key, Dexie.minKey], [slot, key, Dexie.maxKey])
              .toArray(),
          )
        }),
      range: (name, index, bounds: RangeOptions) =>
        at(name, kind, async (table, slot) => {
          const def = rangesOf(name)[index]!
          const head = def.prefix ? [slot, JSON.stringify(bounds.prefix ?? null)] : [slot]
          // `[...head, v]` sorts before every `[...head, v, id]`: bounds on the value alone.
          let lower: unknown[] = [...head, bounds.from ?? Dexie.minKey]
          let lowerOpen = false
          if (bounds.after) {
            const after = [...head, bounds.after.value, bounds.after.id]
            if (cmp(after, lower) >= 0) {
              lower = after
              lowerOpen = true
            }
          }
          const upper = [...head, bounds.to ?? Dexie.maxKey]
          if (cmp(lower, upper) >= 0 || bounds.limit === 0) return []
          let found = table.where(rangeIndex(def)).between(lower, upper, !lowerOpen, false)
          if (bounds.limit !== undefined) found = found.limit(bounds.limit)
          return rowsOf(await found.toArray())
        }),
    }
  }

  const live = reads('live')
  const base = reads('base')

  async function apply(event: StoredEvent, tables: WriteTables, using = projections) {
    const valid = upcastEvent(event)
    for (const projection of using) {
      if (projection.handles.includes(valid.type)) await projection.apply(valid, tables)
    }
    return valid
  }

  /** Writes rows at their table's slot, inside an IndexedDB transaction over their tables. */
  async function writeRows(rows: readonly ScratchRow[], slotOf: (name: TableName) => number) {
    for (const [name, list] of byTable(rows)) {
      const table = rowTable(name)
      const slot = slotOf(name)
      const removed = list
        .filter((r) => r.row === null)
        .map((r) => [slot, r.id] as [number, string])
      const put = list.flatMap((r) => (r.row === null ? [] : [rowRecord(name, slot, r.row)]))
      if (removed.length > 0) await table.bulkDelete(removed)
      if (put.length > 0) await table.bulkPut(put)
    }
  }

  /** Writes rows at new slots, aside: nothing reads them until a switch. */
  async function writeAside(rows: readonly ScratchRow[], slotOf: (name: TableName) => number) {
    for (const [name, list] of byTable(rows)) {
      const table = rowTable(name)
      const kept = list.filter((r) => r.row !== null)
      for (let i = 0; i < kept.length; i += CHUNK) {
        const chunk = kept.slice(i, i + CHUNK)
        await db.transaction('rw', table, () =>
          table.bulkPut(chunk.map((r) => rowRecord(name, slotOf(name), r.row!))),
        )
      }
    }
  }

  /**
   * Deletes the rows of `names` at any slot but `slots`' (left over by a rebuild that failed or
   * was switched away from). A table's two current slots are always consecutive.
   */
  async function clearAllBut(names: Iterable<TableName>, slots: Slots) {
    for (const name of names) {
      const { live: a, base: b } = slots[name]!
      const table = rowTable(name)
      await db.transaction('rw', table, async () => {
        // Slots are whole numbers: `[n]` sorts before every key of slot n.
        await table
          .where('[slot+id]')
          .between([-Infinity], [Math.min(a, b)])
          .delete()
        await table
          .where('[slot+id]')
          .between([Math.max(a, b) + 1], [Infinity])
          .delete()
      })
    }
  }

  async function readContents(): Promise<DeviceContents> {
    return db.transaction('r', [events, outboxTable, metaTable], async () => ({
      events: (await events.orderBy('position').toArray()).map((r) => r.event as StoredEvent),
      outbox: (await outboxTable.orderBy('position').toArray()).map((r) => r.entry),
      meta: Object.fromEntries((await metaTable.toArray()).map((r) => [r.key, r.value])),
    }))
  }

  async function saveBackup(info: BackupInfo, from: Pick<DeviceContents, 'events' | 'outbox'>) {
    const existing = await backupsTable.where('id').equals(info.id).first()
    await backupsTable.put({
      ...(existing?.n === undefined ? {} : { n: existing.n }),
      id: info.id,
      at: info.at,
      events: from.events.map(clone),
      outbox: from.outbox.map(clone),
    })
  }

  async function replaceOutboxAndMeta(
    outbox: readonly JsonValue[],
    meta: Record<string, JsonValue>,
  ) {
    await outboxTable.clear()
    await outboxTable.bulkAdd(outbox.map((entry) => ({ entry: clone(entry) })))
    await metaTable.clear()
    await metaTable.bulkPut(
      Object.entries(meta).map(([key, value]) => ({ key, value: clone(value) })),
    )
  }

  /**
   * Replaces the log, every table and base table (built aside at new slots), outbox and meta, in
   * one switch. The stage loses `unstage` (every event, or those ids).
   */
  async function replaceAll(next: {
    live: readonly ScratchRow[]
    base: readonly ScratchRow[]
    events: readonly StoredEvent[]
    outbox: readonly JsonValue[]
    meta: Record<string, JsonValue>
    unstage: 'all' | readonly string[]
    backup?: { info: BackupInfo } & Pick<DeviceContents, 'events' | 'outbox'>
  }) {
    const slots = await slotsNow()
    await clearAllBut(tableNames, slots)
    const fresh = freshSlots(slots, tableNames)
    let switched = false
    try {
      await writeAside(next.live, (name) => fresh[name]!.live)
      await writeAside(next.base, (name) => fresh[name]!.base)
      await db.transaction(
        'rw',
        [events, outboxTable, metaTable, stageTable, backupsTable, system],
        async () => {
          if (next.backup) await saveBackup(next.backup.info, next.backup)
          await events.clear()
          await events.bulkAdd(next.events.map(eventRecord))
          await replaceOutboxAndMeta(next.outbox, next.meta)
          if (next.unstage === 'all') await stageTable.clear()
          else
            await stageTable
              .where('id')
              .anyOf([...next.unstage])
              .delete()
          await system.put({ key: 'slots', value: fresh })
        },
      )
      switched = true
    } finally {
      // The slots no one reads now; if this fails, the next rebuild clears them.
      await clearAllBut(tableNames, switched ? fresh : slots).catch(() => undefined)
    }
  }

  async function run<R>(
    fn: (tx: DeviceTransaction) => Promise<R>,
    { dryRun = false }: TransactionOptions,
  ): Promise<TransactionResult<R>> {
    const buffer = createOverlay(live)
    /** Upcast, for projections and callers; `written` is what the log keeps. */
    const appended: KeikoEvent[] = []
    const written: StoredEvent[] = []
    const enqueued: JsonValue[] = []
    const tx: DeviceTransaction = {
      get: buffer.get,
      all: buffer.all,
      where: buffer.where,
      range: buffer.range,
      appended,
      enqueue(entry) {
        enqueued.push(clone(entry))
      },
      async append(event) {
        if (
          written.some((w) => w.id === event.id) ||
          (await events.where('id').equals(event.id).count()) > 0
        ) {
          throw new Error(`Event ${event.id} is already stored`)
        }
        const valid = await apply(event, buffer)
        appended.push(clone(valid))
        // As written, unknown fields included: history is never rewritten (data.md §5).
        written.push(clone(event))
      },
    }

    // Writes stay in the overlay until here, so the callback may await anything meanwhile.
    const result = await fn(tx)
    const rows = buffer.written()
    if (!dryRun && (rows.length > 0 || written.length > 0 || enqueued.length > 0)) {
      const touched = [...new Set(rows.map((r) => r.table))].map(rowTable)
      await db.transaction('rw', [events, outboxTable, system, ...touched], async () => {
        const slots = await slotsNow()
        await writeRows(rows, (name) => slots[name]!.live)
        await events.bulkAdd(written.map(eventRecord))
        await outboxTable.bulkAdd(enqueued.map((entry) => ({ entry })))
      })
      if (appended.length > 0) {
        announce({ events: [...appended], tables: new Set(rows.map((r) => r.table)) })
      }
    }
    return { result, events: [...appended] }
  }

  const store: DexieStore = {
    ...live,
    transaction(fn, transactionOptions = {}) {
      return serial(() => run(fn, transactionOptions))
    },
    base: () => base,
    scratch: ({ empty = false } = {}) =>
      createScratchStore(empty ? undefined : base, { projections, onListenerError }),
    rebase(build, { scratch, backup }) {
      return serial(async () => {
        const written = await scratch.written()
        const pendingRecords = await events.where('pending').equals(1).toArray()
        const pending = pendingRecords.map((r) => r.event as StoredEvent)
        // The rows the current pending events changed, found again from the events themselves
        // (they're few): nothing to keep in step, nothing lost when the app restarts.
        const probe = createOverlay(base)
        for (const event of pending) await apply(event, probe)
        const current = await db.transaction('r', [outboxTable, metaTable], async () => ({
          outbox: (await outboxTable.orderBy('position').toArray()).map((r) => r.entry),
          meta: Object.fromEntries((await metaTable.toArray()).map((r) => [r.key, r.value])),
        }))
        const contents = build(current)
        // What the scratch store appended: server events (with a seq), then the pending ones.
        const remote = written.events.filter(isConfirmed).map(clone)
        const local = written.events.filter((event) => !isConfirmed(event)).map(clone)
        const backupOf = backup && { info: backup, events: pending, outbox: current.outbox }

        if (contents.fromScratch) {
          const nextBase = createOverlay()
          for (const event of remote) await apply(event, nextBase)
          await replaceAll({
            live: written.rows,
            base: nextBase.written(),
            events: [...remote, ...local],
            outbox: contents.outbox,
            meta: { ...contents.meta },
            unstage: remote.map((event) => event.id),
            ...(backupOf ? { backup: backupOf } : {}),
          })
          reset()
          return
        }

        // A pending event can come back confirmed (a push whose reply was lost); a confirmed one
        // can't come again.
        const stored = await events
          .where('id')
          .anyOf(remote.map((event) => event.id))
          .toArray()
        const again = stored.find((record) => record.pending !== 1)
        if (again) throw new Error(`Event ${again.id} is already stored`)

        const nextBase = createOverlay(base)
        for (const event of remote) await apply(event, nextBase)
        // The delta: rows the old pending events changed go back to the new base, then the rows
        // the scratch store wrote (remote + replayed pending) go on top.
        const delta = new Map<string, ScratchRow>()
        for (const { table, id } of probe.written()) {
          delta.set(`${table}\0${id}`, { table, id, row: (await nextBase.get(table, id)) ?? null })
        }
        for (const row of written.rows) delta.set(`${row.table}\0${row.id}`, row)

        await db.transaction(
          'rw',
          [events, outboxTable, metaTable, stageTable, backupsTable, system, ...allRowTables],
          async () => {
            const slots = await slotsNow()
            if (backupOf) await saveBackup(backup, backupOf)
            await events.bulkDelete(pendingRecords.map((r) => r.position!))
            await events.bulkAdd([...remote, ...local].map(eventRecord))
            await writeRows(nextBase.written(), (name) => slots[name]!.base)
            await writeRows([...delta.values()], (name) => slots[name]!.live)
            await replaceOutboxAndMeta(contents.outbox, { ...contents.meta })
            await stageTable
              .where('id')
              .anyOf(remote.map((event) => event.id))
              .delete()
          },
        )
        reset()
      })
    },
    rebuild(build, rebuildOptions = {}) {
      return serial(async () => {
        const current = await readContents()
        const contents = await build(current)
        const log = contents.events.map(clone)
        const nextLive = createOverlay()
        const nextBase = createOverlay()
        for (const event of log) {
          await apply(event, nextLive)
          if (isConfirmed(event)) await apply(event, nextBase)
        }
        await replaceAll({
          live: nextLive.written(),
          base: nextBase.written(),
          events: log,
          outbox: contents.outbox,
          meta: { ...contents.meta },
          unstage: 'all',
          ...(rebuildOptions.backup ? { backup: { info: rebuildOptions.backup, ...current } } : {}),
        })
        reset()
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
        const rebuilt = new Set(chosen.flatMap((projection) => projection.tables))
        const replaying = chosen.filter((projection) => !projection.rebuild)
        const slots = await slotsNow()
        await clearAllBut(rebuilt, slots)
        const total = await events.count()

        // Built in memory over the other tables, as stored, then written aside.
        const rebuild = async (kind: Kind) => {
          const target = createOverlay(without(reads(kind), rebuilt))
          let done = 0
          for (let after = 0; ;) {
            const page = await events.where('position').above(after).limit(PAGE).toArray()
            for (const record of page) {
              const event = record.event as StoredEvent
              if (kind === 'live' || isConfirmed(event)) await apply(event, target, replaying)
              done++
              if (done % 10_000 === 0) onProgress({ done, total })
            }
            if (page.length < PAGE) break
            after = page.at(-1)!.position!
          }
          if (replaying.length > 0) onProgress({ done: total, total })
          for (const projection of chosen) await projection.rebuild?.(target, onProgress)
          return target.written()
        }
        const nextLive = await rebuild('live')
        const nextBase = await rebuild('base')

        const fresh = freshSlots(slots, rebuilt)
        let switched = false
        try {
          await writeAside(nextLive, (name) => fresh[name]!.live)
          await writeAside(nextBase, (name) => fresh[name]!.base)
          await db.transaction('rw', system, async () => {
            const versions = (await system.get('versions'))!.value as Record<string, number>
            for (const projection of chosen) versions[projection.name] = projection.version
            await system.put({ key: 'versions', value: versions })
            await system.put({ key: 'slots', value: fresh })
          })
          switched = true
        } finally {
          await clearAllBut(rebuilt, switched ? fresh : slots).catch(() => undefined)
        }
        reset()
      })
    },
    async projectionVersions() {
      return { ...((await system.get('versions'))!.value as Record<string, number>) }
    },
    acceptPushed(accepted, { runIds, meta = {} }) {
      return serial(async () => {
        // The oldest pending runs and events, in order: the base moves by what the server has,
        // never past something it doesn't. (Outbox entries are opaque: matched by `runId` only.)
        const oldestRuns =
          runIds.length === 0
            ? []
            : await outboxTable.orderBy('position').limit(runIds.length).toArray()
        const oldestEvents =
          accepted.length === 0
            ? []
            : await events.where('pending').equals(1).limit(accepted.length).toArray()
        if (
          oldestRuns.some((r, i) => (r.entry as { runId?: string }).runId !== runIds[i]) ||
          oldestEvents.some((r, i) => r.id !== accepted[i]!.id) ||
          oldestEvents.length !== accepted.length
        ) {
          throw new Error('acceptPushed takes the oldest pending runs and events, in order')
        }
        const nextBase = createOverlay(base)
        for (const event of accepted) await apply(event, nextBase)
        const done = new Set(runIds)
        await db.transaction(
          'rw',
          [events, outboxTable, metaTable, stageTable, system, ...allRowTables],
          async () => {
            const slots = await slotsNow()
            await events.bulkPut(
              oldestEvents.map((r, i) => ({ ...eventRecord(accepted[i]!), position: r.position! })),
            )
            await writeRows(nextBase.written(), (name) => slots[name]!.base)
            await stageTable
              .where('id')
              .anyOf(accepted.map((event) => event.id))
              .delete()
            const finished = (await outboxTable.toArray()).filter((r) =>
              done.has((r.entry as { runId?: string }).runId ?? ''),
            )
            await outboxTable.bulkDelete(finished.map((r) => r.position!))
            await metaTable.bulkPut(
              Object.entries(meta).map(([key, value]) => ({ key, value: clone(value) })),
            )
          },
        )
      })
    },
    async outbox() {
      return (await outboxTable.orderBy('position').toArray()).map((r) => r.entry)
    },
    stage(staged) {
      return serial(async () => {
        let end = (await stageTable.orderBy('seq').last())?.event as StoredEvent | undefined
        for (const event of staged) {
          if (
            event.seq === null ||
            (end && (event.seq !== end.seq! + 1 || event.epoch !== end.epoch))
          ) {
            throw new Error(`Event ${event.id} doesn't follow the stage (seq ${end?.seq ?? '-'})`)
          }
          end = event
        }
        await stageTable.bulkAdd(
          staged.map((event) => ({ seq: event.seq!, id: event.id, event: clone(event) })),
        )
      })
    },
    async staged({ after, limit }) {
      if (limit === 0) return []
      const records = await stageTable
        .where('seq')
        .above(after ?? -Infinity)
        .limit(limit)
        .toArray()
      return records.map((r) => r.event as StoredEvent)
    },
    async stageEnd() {
      const last = (await stageTable.orderBy('seq').last())?.event as StoredEvent | undefined
      return last ? { seq: last.seq!, epoch: last.epoch } : null
    },
    clearStage() {
      return serial(() => stageTable.clear())
    },
    contents() {
      return serial(readContents)
    },
    async meta(key) {
      return (await metaTable.get(key))?.value
    },
    setMeta(key, value) {
      return serial(async () => {
        if (value === undefined) await metaTable.delete(key)
        else await metaTable.put({ key, value: clone(value) })
      })
    },
    backup(info) {
      return serial(() =>
        db.transaction('rw', [events, outboxTable, metaTable, backupsTable], async () =>
          saveBackup(info, await readContents()),
        ),
      )
    },
    async backups() {
      return (await backupsTable.orderBy('n').toArray()).map((r) => ({ id: r.id, at: r.at }))
    },
    async readBackup(id) {
      const record = await backupsTable.where('id').equals(id).first()
      return record
        ? { events: record.events as StoredEvent[], outbox: record.outbox as JsonValue[] }
        : undefined
    },
    deleteBackup(id) {
      return serial(async () => {
        await backupsTable.where('id').equals(id).delete()
      })
    },
    async events() {
      return (await events.orderBy('position').toArray()).map((r) => r.event as StoredEvent)
    },
    async lastHlc() {
      return (await events.orderBy('hlc').last())?.hlc
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    close() {
      channel?.close()
      db.close()
    },
  }
  return store
}
