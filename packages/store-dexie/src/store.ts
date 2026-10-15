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
  type ProjectionRun,
  type RangeOptions,
  type ReadTables,
  type Row,
  type ScratchRow,
  type ScratchStore,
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
  type BackupEventRecord,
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
  /**
   * From how many staged events a rebase builds the server state aside, by pages, rather than in
   * memory (always for a new epoch). Defaults to 10,000; tests make it small.
   */
  asideFrom?: number
  /** Rows written aside per IndexedDB transaction, and held before they are. Defaults to 5,000. */
  chunk?: number
}

/** A device store on IndexedDB, open until `close`. */
export interface DexieStore extends DeviceStore {
  close(): void
}

/** Rows written aside per IndexedDB transaction (a rebuild's new tables). */
const CHUNK = 5000
/** Events read per page when a rebuild replays the log. */
const PAGE = 1000
/** Rows kept in memory per table (see `keptRows`): a day's queue many times over. */
const KEPT_ROWS = 20_000
const keptKey = (name: TableName, slot: number) => `${name}:${slot}`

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
  const backupEvents = db.table<BackupEventRecord, [string, number]>('backupEvents')
  const chunkSize = options.chunk ?? CHUNK
  const asideFrom = options.asideFrom ?? 10_000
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

  /**
   * The slots, kept once read: every read needs its table's, and asking IndexedDB each time cost
   * a request per read. Forgotten when a switch here starts and when it ends (`switchingSlots`),
   * and on another context's message; a read that began before a switch never keeps what it read.
   */
  let keptSlots: Slots | undefined
  let slotsGeneration = 0
  let switching = 0
  const forgetSlots = () => {
    keptSlots = undefined
    slotsGeneration++
    keptRows.clear()
    rowsGeneration++
  }
  const slotsNow = async () => {
    if (keptSlots) return keptSlots
    const generation = slotsGeneration
    const slots = (await system.get('slots'))!.value as Slots
    if (switching === 0 && generation === slotsGeneration) keptSlots = slots
    return slots
  }

  /**
   * Rows read by id, kept per table and slot (null: no such row), the most recently used
   * `KEPT_ROWS` of each: a review reads the same cards, schedules and settings again on every
   * tap, and they rarely change. Never state of its own, only what IndexedDB last answered: a
   * write to a slot drops the rows it touches (`writeRows`, `writeAside`, `copySlot`), a slot
   * switch or another context's message drops them all (`forgetSlots`), and a read that began
   * before either never keeps what it read (`rowsGeneration`). Handed out as copies.
   */
  const keptRows = new Map<string, Map<string, unknown>>()
  let rowsGeneration = 0
  /** The slot reads of `kind` use now, if known without asking IndexedDB. */
  const keptSlotOf = (name: TableName, kind: Kind | ((name: TableName) => number)) =>
    typeof kind === 'function' || !keptSlots ? undefined : keptSlots[name]![kind]
  /** A kept row (null: none), or undefined when it isn't kept. */
  function keptRow(name: TableName, slot: number, id: string): unknown {
    const rows = keptRows.get(keptKey(name, slot))
    if (!rows?.has(id)) return undefined
    // Most recently used last: the first one is dropped when the table's are too many.
    const row = rows.get(id)
    rows.delete(id)
    rows.set(id, row)
    return row
  }
  /** Keeps rows read at `slot`, unless something was written or switched since `generation`. */
  function keepRows(
    name: TableName,
    slot: number,
    generation: number,
    rows: readonly (readonly [id: string, row: unknown])[],
  ) {
    if (generation !== rowsGeneration || switching > 0) return
    const key = keptKey(name, slot)
    let kept = keptRows.get(key)
    if (!kept) keptRows.set(key, (kept = new Map()))
    for (const [id, row] of rows) {
      kept.delete(id)
      kept.set(id, row === undefined ? null : clone(row))
    }
    for (const id of kept.keys()) {
      if (kept.size <= KEPT_ROWS) break
      kept.delete(id)
    }
  }
  /** Drops the kept rows a write to `slot` touches. */
  function forgetRows(name: TableName, slot: number, ids: Iterable<string>) {
    rowsGeneration++
    const kept = keptRows.get(keptKey(name, slot))
    if (kept) for (const id of ids) kept.delete(id)
  }
  /**
   * How many writes to rows or slots the database has had, counted in `system` by every context:
   * one that finds the count moved since its last write or catch-up forgets everything it kept,
   * so an operation under the lock never acts on slots or rows another context changed (its
   * message may come later, or never without BroadcastChannel). Reads outside the lock learn of
   * another context's writes from its message.
   */
  let seenWrites = 0
  async function catchUp() {
    const writes = ((await system.get('writes'))?.value ?? 0) as number
    if (writes === seenWrites) return
    forgetSlots()
    seenWrites = writes
  }
  /** Counts a write, inside an IndexedDB transaction over `system`. */
  const countWrite = () => system.put({ key: 'writes', value: ++seenWrites })

  /** Runs `op`, which writes new slots, with none kept meanwhile. */
  async function switchingSlots<T>(op: () => Promise<T>): Promise<T> {
    switching++
    forgetSlots()
    try {
      return await op()
    } finally {
      switching--
      forgetSlots()
    }
  }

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
      // Another context may have switched the slots.
      forgetSlots()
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

  /**
   * Runs `op` after every queued write here, holding the database's lock across tabs, and first
   * catches up with what another context wrote meanwhile (`catchUp`).
   */
  function serial<T>(op: () => Promise<T>): Promise<T> {
    const next = queue.then(() =>
      locked(async () => {
        await catchUp()
        try {
          return await op()
        } catch (error) {
          // A write that failed may have counted itself without being stored: another context's
          // next write could bring the database's count to ours. The next operation forgets all.
          seenWrites = -1
          throw error
        }
      }),
    )
    queue = next.catch(() => undefined)
    return next
  }

  /**
   * Reads one table at its current slot of `kind`, in one IndexedDB transaction with the slot,
   * or at a slot given (tables built aside).
   */
  function at<R>(
    name: TableName,
    kind: Kind | ((name: TableName) => number),
    query: (table: Table<RowRecord, [number, string]>, slot: number) => Promise<R>,
  ): Promise<R> {
    const table = rowTable(name)
    if (typeof kind === 'function')
      return db.transaction('r', table, () => query(table, kind(name)))
    return db.transaction('r', [system, table], async () => {
      const slot = (await slotsNow())[name]![kind]
      return query(table, slot)
    })
  }

  /** The tables (`live`) or the base tables, as stored; or the tables at the slots given. */
  /** Rows by id: the kept ones from memory, the others in one read (and kept). */
  async function readById(
    name: TableName,
    kind: Kind | ((name: TableName) => number),
    ids: readonly string[],
  ): Promise<unknown[]> {
    const found = new Map<string, unknown>()
    const slot = keptSlotOf(name, kind)
    if (slot !== undefined) {
      for (const id of ids) {
        const row = keptRow(name, slot, id)
        if (row !== undefined) found.set(id, row)
      }
    }
    const missing = [...new Set(ids.filter((id) => !found.has(id)))]
    if (missing.length > 0) {
      const generation = rowsGeneration
      await at(name, kind, async (table, readSlot) => {
        const records = await table.bulkGet(missing.map((id) => [readSlot, id] as [number, string]))
        const rows = missing.map((id, i) => [id, records[i]?.row] as const)
        for (const [id, row] of rows) found.set(id, row ?? null)
        if (typeof kind !== 'function') keepRows(name, readSlot, generation, rows)
      })
    }
    return ids.map((id) => {
      const row = found.get(id)
      return row === null || row === undefined ? undefined : clone(row)
    })
  }

  function reads(kind: Kind | ((name: TableName) => number)): ReadTables {
    return {
      get: async (name, id) => (await readById(name, kind, [id]))[0] as never,
      getMany: (name, ids) => readById(name, kind, ids) as never,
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

  async function apply(
    event: StoredEvent,
    tables: WriteTables,
    using = projections,
    projectionRun?: ProjectionRun,
  ) {
    const valid = upcastEvent(event)
    for (const projection of using) {
      if (projection.handles.includes(valid.type)) {
        await projection.apply(valid, tables, projectionRun)
      }
    }
    return valid
  }

  /** Writes rows at their table's slot, inside an IndexedDB transaction over them and `system`. */
  async function writeRows(rows: readonly ScratchRow[], slotOf: (name: TableName) => number) {
    await countWrite()
    for (const [name, list] of byTable(rows)) {
      const table = rowTable(name)
      const slot = slotOf(name)
      const removed = list
        .filter((r) => r.row === null)
        .map((r) => [slot, r.id] as [number, string])
      const put = list.flatMap((r) => (r.row === null ? [] : [rowRecord(name, slot, r.row)]))
      forgetRows(
        name,
        slot,
        list.map((r) => r.id),
      )
      if (removed.length > 0) await table.bulkDelete(removed)
      if (put.length > 0) await table.bulkPut(put)
    }
  }

  /** Writes rows at new slots, aside (nothing reads them until a switch), a chunk at a time. */
  async function writeAside(rows: readonly ScratchRow[], slotOf: (name: TableName) => number) {
    for (const [name, list] of byTable(rows)) {
      const table = rowTable(name)
      const slot = slotOf(name)
      for (let i = 0; i < list.length; i += chunkSize) {
        const chunk = list.slice(i, i + chunkSize)
        forgetRows(
          name,
          slot,
          chunk.map((r) => r.id),
        )
        await db.transaction('rw', table, async () => {
          const removed = chunk.flatMap((r) =>
            r.row === null ? [[slot, r.id] as [number, string]] : [],
          )
          const put = chunk.flatMap((r) => (r.row === null ? [] : [rowRecord(name, slot, r.row)]))
          if (removed.length > 0) await table.bulkDelete(removed)
          if (put.length > 0) await table.bulkPut(put)
        })
      }
    }
  }

  /** Copies a table's rows from one slot to another, a chunk at a time. */
  async function copySlot(name: TableName, from: number, to: number) {
    const table = rowTable(name)
    for (let after: string | null = null; ;) {
      const lower: [number, unknown] = [from, after ?? Dexie.minKey]
      const page: RowRecord[] = await table
        .where('[slot+id]')
        .between(lower, [from, Dexie.maxKey], after === null, false)
        .limit(chunkSize)
        .toArray()
      if (page.length === 0) return
      forgetRows(
        name,
        to,
        page.map((record) => record.id),
      )
      await db.transaction('rw', table, () =>
        table.bulkPut(page.map((record) => rowRecord(name, to, record.row))),
      )
      if (page.length < chunkSize) return
      after = page.at(-1)!.id
    }
  }

  /**
   * Tables built aside at their slots (`slotOf`), by pages: what projections write is held in
   * memory and written out once it's a chunk (`flush`, between events), so a whole history never
   * sits in memory. Tables not in `names` are read from `lower` (a projection rebuild's others).
   */
  function asideBuilder(
    slotOf: (name: TableName) => number,
    names: ReadonlySet<TableName>,
    lower?: ReadTables,
  ) {
    const aside = reads(slotOf)
    const under: ReadTables =
      lower === undefined
        ? aside
        : {
            get: (name, id) => (names.has(name) ? aside : lower).get(name, id),
            getMany: (name, ids) => (names.has(name) ? aside : lower).getMany(name, ids),
            all: (name) => (names.has(name) ? aside : lower).all(name),
            where: (name, field, value) =>
              (names.has(name) ? aside : lower).where(name, field, value),
            range: (name, index, bounds) =>
              (names.has(name) ? aside : lower).range(name, index, bounds),
          }
    let overlay = createOverlay(under)
    let held = 0
    const tables: WriteTables = {
      get: (name, id) => overlay.get(name, id),
      getMany: (name, ids) => overlay.getMany(name, ids),
      all: (name) => overlay.all(name),
      where: (name, field, value) => overlay.where(name, field, value),
      range: (name, index, bounds) => overlay.range(name, index, bounds),
      async put(name, row) {
        held++
        await overlay.put(name, row)
      },
      async delete(name, id) {
        held++
        await overlay.delete(name, id)
      },
    }
    return {
      tables,
      /** Writes out what's held once it's a chunk, or with `all`, whatever there is. */
      async flush(all = false) {
        if (!all && held < chunkSize) return
        await writeAside(overlay.written(), slotOf)
        overlay = createOverlay(under)
        held = 0
      },
    }
  }

  /** Projects the log's events (the first `count`, else every one) onto `target`, by pages. */
  async function replayLog(
    builder: ReturnType<typeof asideBuilder>,
    {
      count = Infinity,
      onlyConfirmed = false,
      using = projections,
      onEvent = () => {},
    }: {
      count?: number
      onlyConfirmed?: boolean
      using?: readonly Projection[]
      onEvent?: () => void
    } = {},
  ) {
    let done = 0
    for (let after = 0; done < count;) {
      const page = await events.where('position').above(after).limit(PAGE).toArray()
      for (const record of page) {
        if (done >= count) break
        const event = record.event as StoredEvent
        if (!onlyConfirmed || isConfirmed(event)) await apply(event, builder.tables, using)
        done++
        onEvent()
        await builder.flush()
      }
      if (page.length < PAGE) break
      after = page.at(-1)!.position!
    }
    await builder.flush(true)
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

  /**
   * Saves a backup, inside a transaction over `backupsTable` and `backupEvents` (and `events`,
   * without `from.events`): the events given, or the log's, read and written by pages.
   */
  async function saveBackup(
    info: BackupInfo,
    from: { events?: readonly StoredEvent[]; outbox: readonly JsonValue[] },
  ) {
    const existing = await backupsTable.where('id').equals(info.id).first()
    await backupsTable.put({
      ...(existing?.n === undefined ? {} : { n: existing.n }),
      id: info.id,
      at: info.at,
      outbox: from.outbox.map(clone),
    })
    await backupEvents
      .where('[backup+position]')
      .between([info.id, Dexie.minKey], [info.id, Dexie.maxKey])
      .delete()
    if (from.events) {
      await backupEvents.bulkAdd(
        from.events.map((event, position) => ({ backup: info.id, position, event: clone(event) })),
      )
      return
    }
    let position = 0
    for (let after = 0; ;) {
      const page = await events.where('position').above(after).limit(PAGE).toArray()
      await backupEvents.bulkAdd(
        page.map((record) => ({ backup: info.id, position: position++, event: record.event })),
      )
      if (page.length < PAGE) break
      after = page.at(-1)!.position!
    }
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
    /** Builds the tables and base tables at the new slots. */
    fill: (fresh: Slots) => Promise<void>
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
      await next.fill(fresh)
      await switchingSlots(() =>
        db.transaction(
          'rw',
          [events, outboxTable, metaTable, stageTable, backupsTable, backupEvents, system],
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
            await countWrite()
          },
        ),
      )
      switched = true
    } finally {
      // The slots no one reads now; if this fails, the next rebuild clears them.
      await clearAllBut(tableNames, switched ? fresh : slots).catch(() => undefined)
    }
  }

  const allTables = new Set<TableName>(tableNames)
  /** What a staged scratch store was built from (see `stagedScratch`). */
  type Staged = { total: number; empty: boolean } & (
    | { kind: 'memory'; remote: ReturnType<typeof createOverlay> }
    | { kind: 'aside'; slots: Slots; fresh: Slots }
  )
  const stagedScratches = new WeakMap<ScratchStore, Staged>()
  /** The last staged scratch store built aside: its slots are the only ones kept aside. */
  let latestAside: ScratchStore | null = null

  /**
   * Commits a rebase on a scratch store built aside: the tables become its base tables (the
   * server state) with its rows on top, the log takes the stage (by pages) and its pending
   * events, all switched in one step.
   */
  async function commitAside(
    staged: Extract<Staged, { kind: 'aside' }>,
    next: {
      rows: readonly ScratchRow[]
      local: readonly StoredEvent[]
      fromScratch: boolean
      outbox: readonly JsonValue[]
      meta: Record<string, JsonValue>
      backup?: { info: BackupInfo; events: readonly StoredEvent[]; outbox: readonly JsonValue[] }
    },
  ) {
    const { slots, fresh } = staged
    let switched = false
    try {
      for (const name of tableNames) await copySlot(name, fresh[name]!.base, fresh[name]!.live)
      await writeAside(next.rows, (name) => fresh[name]!.live)
      await switchingSlots(() =>
        db.transaction(
          'rw',
          [events, outboxTable, metaTable, stageTable, backupsTable, backupEvents, system],
          async () => {
            if (next.backup) await saveBackup(next.backup.info, next.backup)
            if (next.fromScratch) await events.clear()
            else await events.where('pending').equals(1).delete()
            for (let after = -Infinity; ;) {
              const page = await stageTable.where('seq').above(after).limit(PAGE).toArray()
              if (page.length === 0) break
              // A pending event can come back confirmed (removed above); a confirmed one can't.
              if (!next.fromScratch) {
                const again = await events
                  .where('id')
                  .anyOf(page.map((record) => record.id))
                  .first()
                if (again) throw new Error(`Event ${again.id} is already stored`)
              }
              await events.bulkAdd(page.map((record) => eventRecord(record.event as StoredEvent)))
              if (page.length < PAGE) break
              after = page.at(-1)!.seq
            }
            await events.bulkAdd(next.local.map(eventRecord))
            await replaceOutboxAndMeta(next.outbox, next.meta)
            await stageTable.clear()
            await system.put({ key: 'slots', value: fresh })
            await countWrite()
          },
        ),
      )
      switched = true
    } finally {
      latestAside = null
      // The slots no one reads now; if this fails, the next rebuild clears them.
      await clearAllBut(tableNames, switched ? fresh : slots).catch(() => undefined)
    }
  }

  async function run<R>(
    fn: (tx: DeviceTransaction) => Promise<R>,
    { dryRun = false, run: projectionRun }: TransactionOptions,
  ): Promise<TransactionResult<R>> {
    const buffer = createOverlay(live)
    /** Upcast, for projections and callers; `written` is what the log keeps. */
    const appended: KeikoEvent[] = []
    const written: StoredEvent[] = []
    const enqueued: JsonValue[] = []
    const tx: DeviceTransaction = {
      get: buffer.get,
      getMany: buffer.getMany,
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
        const valid = await apply(event, buffer, projections, projectionRun)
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
    stagedScratch({ empty = false, onProgress = () => {} } = {}) {
      return serial(async () => {
        const total = await stageTable.count()
        /** Projects the stage onto `target`, by pages. */
        const project = async (
          target: WriteTables,
          flush: () => Promise<void> = async () => {},
        ) => {
          let done = 0
          onProgress({ done, total })
          for (let after = -Infinity; ;) {
            const page = await stageTable.where('seq').above(after).limit(PAGE).toArray()
            for (const record of page) {
              await apply(record.event as StoredEvent, target)
              await flush()
              if (++done % 10_000 === 0) onProgress({ done, total })
            }
            if (page.length < PAGE) break
            after = page.at(-1)!.seq
          }
          onProgress({ done: total, total })
        }
        if (!empty && total < asideFrom) {
          // Few: the server state is held in memory, over the base tables.
          const remote = createOverlay(base)
          await project(remote)
          const scratch = createScratchStore(remote, { projections, onListenerError })
          stagedScratches.set(scratch, { kind: 'memory', remote, total, empty })
          return scratch
        }
        // Many, or a new epoch: built aside at new slots, from the base tables (or nothing).
        const slots = await slotsNow()
        await clearAllBut(tableNames, slots)
        const fresh = freshSlots(slots, tableNames)
        if (!empty) {
          for (const name of tableNames) {
            await copySlot(name, slots[name]!.base, fresh[name]!.base)
          }
        }
        const builder = asideBuilder((name) => fresh[name]!.base, allTables)
        await project(builder.tables, () => builder.flush())
        await builder.flush(true)
        const scratch = createScratchStore(
          reads((name) => fresh[name]!.base),
          { projections, onListenerError },
        )
        stagedScratches.set(scratch, { kind: 'aside', slots, fresh, total, empty })
        latestAside = scratch
        return scratch
      })
    },
    rebase(build, { scratch, backup }) {
      return serial(async () => {
        const staged = stagedScratches.get(scratch)
        const written = await scratch.written()
        const pendingRecords = await events.where('pending').equals(1).toArray()
        const pending = pendingRecords.map((r) => r.event as StoredEvent)
        const current = await db.transaction('r', [outboxTable, metaTable], async () => ({
          outbox: (await outboxTable.orderBy('position').toArray()).map((r) => r.entry),
          meta: Object.fromEntries((await metaTable.toArray()).map((r) => [r.key, r.value])),
        }))
        const contents = build(current)
        if (staged) {
          if (staged.empty !== contents.fromScratch) {
            throw new Error('A staged scratch store over nothing rebases a new epoch, and only it')
          }
          if ((await stageTable.count()) !== staged.total) {
            throw new Error('The stage changed since the scratch store was made')
          }
        }
        const local = written.events.filter((event) => !isConfirmed(event)).map(clone)
        const backupOf = backup && { info: backup, events: pending, outbox: current.outbox }

        if (staged?.kind === 'aside') {
          if (
            latestAside !== scratch ||
            JSON.stringify(await slotsNow()) !== JSON.stringify(staged.slots)
          ) {
            throw new Error('The tables changed since the scratch store was made: sync again')
          }
          await commitAside(staged, {
            rows: written.rows,
            local,
            fromScratch: contents.fromScratch,
            outbox: contents.outbox,
            meta: { ...contents.meta },
            ...(backupOf ? { backup: backupOf } : {}),
          })
          reset()
          return
        }

        // What the scratch store appended: server events (with a seq), then the pending ones; a
        // staged one's server events are the stage's (few, here).
        const remote = staged
          ? (await stageTable.orderBy('seq').toArray()).map((r) => clone(r.event as StoredEvent))
          : written.events.filter(isConfirmed).map(clone)

        if (contents.fromScratch) {
          await replaceAll({
            fill: async (fresh) => {
              await writeAside(written.rows, (name) => fresh[name]!.live)
              const nextBase = asideBuilder((name) => fresh[name]!.base, allTables)
              for (const event of remote) {
                await apply(event, nextBase.tables)
                await nextBase.flush()
              }
              await nextBase.flush(true)
            },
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

        // The rows the current pending events changed, found again from the events themselves
        // (they're few): nothing to keep in step, nothing lost when the app restarts.
        const probe = createOverlay(base)
        for (const event of pending) await apply(event, probe)
        let nextBase = staged?.remote
        if (!nextBase) {
          nextBase = createOverlay(base)
          for (const event of remote) await apply(event, nextBase)
        }
        const baseRows = nextBase.written()
        // The delta: rows the old pending events changed go back to the new base, then the rows
        // the server events wrote, then those the scratch store wrote (replayed pending) on top.
        const delta = new Map<string, ScratchRow>()
        for (const { table, id } of probe.written()) {
          delta.set(`${table}\0${id}`, { table, id, row: (await nextBase.get(table, id)) ?? null })
        }
        if (staged) for (const row of baseRows) delta.set(`${row.table}\0${row.id}`, row)
        for (const row of written.rows) delta.set(`${row.table}\0${row.id}`, row)

        await db.transaction(
          'rw',
          [
            events,
            outboxTable,
            metaTable,
            stageTable,
            backupsTable,
            backupEvents,
            system,
            ...allRowTables,
          ],
          async () => {
            const slots = await slotsNow()
            if (backupOf) await saveBackup(backup, backupOf)
            await events.bulkDelete(pendingRecords.map((r) => r.position!))
            await events.bulkAdd([...remote, ...local].map(eventRecord))
            await writeRows(baseRows, (name) => slots[name]!.base)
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
        await replaceAll({
          fill: async (fresh) => {
            const nextLive = asideBuilder((name) => fresh[name]!.live, allTables)
            const nextBase = asideBuilder((name) => fresh[name]!.base, allTables)
            for (const event of log) {
              await apply(event, nextLive.tables)
              await nextLive.flush()
              if (!isConfirmed(event)) continue
              await apply(event, nextBase.tables)
              await nextBase.flush()
            }
            await nextLive.flush(true)
            await nextBase.flush(true)
          },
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
        const fresh = freshSlots(slots, rebuilt)

        // Built aside, by pages, over the other tables as stored.
        const rebuild = async (kind: Kind) => {
          const builder = asideBuilder((name) => fresh[name]![kind], rebuilt, reads(kind))
          if (replaying.length > 0) {
            let done = 0
            await replayLog(builder, {
              onlyConfirmed: kind === 'base',
              using: replaying,
              onEvent: () => {
                if (++done % 10_000 === 0) onProgress({ done, total })
              },
            })
            onProgress({ done: total, total })
          }
          for (const projection of chosen) await projection.rebuild?.(builder.tables, onProgress)
          await builder.flush(true)
        }

        let switched = false
        try {
          await rebuild('live')
          await rebuild('base')
          await switchingSlots(() =>
            db.transaction('rw', system, async () => {
              const versions = (await system.get('versions'))!.value as Record<string, number>
              for (const projection of chosen) versions[projection.name] = projection.version
              await system.put({ key: 'versions', value: versions })
              await system.put({ key: 'slots', value: fresh })
              await countWrite()
            }),
          )
          switched = true
        } finally {
          await clearAllBut(rebuilt, switched ? fresh : slots).catch(() => undefined)
        }
        reset()
      })
    },
    async log({ offset, limit }) {
      if (limit === 0) return []
      const page = await events.orderBy('position').offset(offset).limit(limit).toArray()
      return page.map((r) => r.event as StoredEvent)
    },
    logSize() {
      return serial(() =>
        db.transaction('r', [events, outboxTable], async () => ({
          events: await events.count(),
          outbox: (await outboxTable.orderBy('position').toArray()).map((r) => r.entry),
        })),
      )
    },
    confirmLog(count, epoch, build) {
      return serial(async () => {
        if (count > (await events.count())) {
          throw new Error(`The log holds fewer than ${count} events`)
        }
        const current = await db.transaction('r', [outboxTable, metaTable], async () => ({
          outbox: (await outboxTable.orderBy('position').toArray()).map((r) => r.entry),
          meta: Object.fromEntries((await metaTable.toArray()).map((r) => [r.key, r.value])),
        }))
        const contents = build(current)
        const slots = await slotsNow()
        await clearAllBut(tableNames, slots)
        const fresh = freshSlots(slots, tableNames)
        let switched = false
        try {
          // The tables stay as they are (the same events, in the same order), at the new slots;
          // the base tables become the projection of the events confirmed.
          for (const name of tableNames) {
            await copySlot(name, slots[name]!.live, fresh[name]!.live)
          }
          await replayLog(
            asideBuilder((name) => fresh[name]!.base, allTables),
            { count },
          )
          await switchingSlots(() =>
            db.transaction('rw', [events, outboxTable, metaTable, stageTable, system], async () => {
              let seq = 0
              for (let after = 0; ;) {
                const page = await events.where('position').above(after).limit(PAGE).toArray()
                const confirmed: EventRecord[] = []
                for (const record of page.slice(0, count - seq)) {
                  seq++
                  confirmed.push({
                    ...eventRecord({ ...(record.event as StoredEvent), seq, epoch }),
                    position: record.position!,
                  })
                }
                await events.bulkPut(confirmed)
                if (seq === count || page.length < PAGE) break
                after = page.at(-1)!.position!
              }
              await replaceOutboxAndMeta(contents.outbox, { ...contents.meta })
              await stageTable.clear()
              await system.put({ key: 'slots', value: fresh })
              await countWrite()
            }),
          )
          switched = true
        } finally {
          await clearAllBut(tableNames, switched ? fresh : slots).catch(() => undefined)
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
        // The base tables changed: other contexts forget what they kept of them.
        announce({ events: [], tables: new Set() })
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
        db.transaction('rw', [events, outboxTable, backupsTable, backupEvents], async () =>
          saveBackup(info, {
            outbox: (await outboxTable.orderBy('position').toArray()).map((r) => r.entry),
          }),
        ),
      )
    },
    async backups() {
      return (await backupsTable.orderBy('n').toArray()).map((r) => ({ id: r.id, at: r.at }))
    },
    async readBackup(id) {
      return db.transaction('r', [backupsTable, backupEvents], async () => {
        const record = await backupsTable.where('id').equals(id).first()
        if (!record) return undefined
        const saved = await backupEvents
          .where('[backup+position]')
          .between([id, Dexie.minKey], [id, Dexie.maxKey])
          .toArray()
        return {
          events: saved.map((r) => r.event as StoredEvent),
          outbox: record.outbox as JsonValue[],
        }
      })
    },
    deleteBackup(id) {
      return serial(() =>
        db.transaction('rw', [backupsTable, backupEvents], async () => {
          await backupsTable.where('id').equals(id).delete()
          await backupEvents
            .where('[backup+position]')
            .between([id, Dexie.minKey], [id, Dexie.maxKey])
            .delete()
        }),
      )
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
