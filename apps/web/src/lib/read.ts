import {
  CommandError,
  createSettingsReader,
  type QueryId,
  type QueryMap,
  type QueryOptions,
  type SettingsReader,
} from '@keiko/commands'
import type { ReadTables, StoreChange, TableName } from '@keiko/core'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from './deviceContext'

/** What a read gets: synced data, device-only data, and settings resolved over both. */
export interface Reads {
  synced: ReadTables
  local: ReadTables
  settings: SettingsReader
}

/** `tables`, recording which ones are read. */
function tracking(tables: ReadTables, read: Set<TableName>): ReadTables {
  return {
    get: (name, id) => (read.add(name), tables.get(name, id)),
    getMany: (name, ids) => (read.add(name), tables.getMany(name, ids)),
    all: (name) => (read.add(name), tables.all(name)),
    where: (name, field, value) => (read.add(name), tables.where(name, field, value)),
    range: (name, index, options) => (read.add(name), tables.range(name, index, options)),
  }
}

const touches = (change: StoreChange, read: ReadonlySet<TableName>) =>
  change.reset === true || [...change.tables].some((name) => read.has(name))

const sameDeps = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]))

/** The last answers of reads that keep theirs, per device (its store), the oldest dropped first. */
const keptAnswers = new WeakMap<object, Map<string, unknown>>()
const KEPT_ANSWERS = 100

function keptFor(store: object): Map<string, unknown> {
  let kept = keptAnswers.get(store)
  if (!kept) keptAnswers.set(store, (kept = new Map()))
  return kept
}

/**
 * Reads the stores, and reads again when a commit changes a table the read used (or a rebuild
 * replaces them). `deps` are the read's inputs: `undefined` until a read for the current ones
 * resolves, never a value read for others (deck A's name under deck B). `refresh` only reads
 * again (the minute, for what's due now): the last value stays until the new one arrives.
 * With `keep`, a key naming the read and its inputs, its last answer on this device shows until
 * the first read resolves: a screen opened again shows what it showed, not an empty frame.
 */
export function useRead<T>(
  read: (reads: Reads) => Promise<T>,
  deps: readonly unknown[],
  refresh: readonly unknown[] = [],
  keep?: string,
): T | undefined {
  const { store, localStore } = useDevice()
  const [state, setState] = useState<{ deps: readonly unknown[]; value: T }>()
  const latest = useRef(read)
  latest.current = read

  useEffect(() => {
    let live = true
    let generation = 0
    const synced = new Set<TableName>()
    const local = new Set<TableName>()
    const run = async () => {
      const mine = ++generation
      synced.clear()
      local.clear()
      const reads = {
        synced: tracking(store, synced),
        local: tracking(localStore, local),
      }
      const result = await latest.current({
        ...reads,
        settings: createSettingsReader(reads.synced, reads.local),
      })
      // A later read started meanwhile: its answer is the one to show.
      if (live && mine === generation) {
        setState({ deps, value: result })
        if (keep !== undefined) {
          const kept = keptFor(store)
          kept.delete(keep)
          kept.set(keep, result)
          if (kept.size > KEPT_ANSWERS) kept.delete(kept.keys().next().value!)
        }
      }
    }
    const onError = (error: unknown) => console.error(error)
    run().catch(onError)
    const stopSynced = store.subscribe((change) => {
      if (touches(change, synced)) run().catch(onError)
    })
    const stopLocal = localStore.subscribe((change) => {
      if (touches(change, local)) run().catch(onError)
    })
    return () => {
      live = false
      stopSynced()
      stopLocal()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `deps` are the read's own inputs
  }, [store, localStore, ...deps, ...refresh])

  if (state && sameDeps(state.deps, deps)) return state.value
  return keep === undefined ? undefined : (keptFor(store).get(keep) as T | undefined)
}

/**
 * A query's answer (`bus.query`), run again when a table it read changes, or when `refresh`
 * changes (the minute, for "due now" reads) without losing the answer shown meanwhile. Null
 * params: nothing to ask yet (no deck chosen), and no answer. With `keep`, its last answer shows
 * until the first read resolves (see `useRead`): only for reads that just display, never for one
 * a screen acts on (the session in progress, a draft's fields), which would act on a stale answer.
 */
export function useQuery<K extends QueryId>(
  id: K,
  params: QueryMap[K]['params'] | null,
  refresh: readonly unknown[] = [],
  keep = false,
): QueryMap[K]['result'] | undefined {
  const { bus } = useDevice()
  const query = bus.query as (
    id: K,
    params: QueryMap[K]['params'],
    options: QueryOptions,
  ) => Promise<QueryMap[K]['result']>
  return useRead(
    async ({ synced, local }) =>
      params === null ? undefined : query(id, params, { reads: { store: synced, local } }),
    [id, JSON.stringify(params)],
    refresh,
    keep && params !== null ? `query:${id}:${JSON.stringify(params)}` : undefined,
  )
}

/** `useQuery`, with null when what it asks for isn't there (a `notFound` error). */
export function useQueryOrNull<K extends QueryId>(
  id: K,
  params: QueryMap[K]['params'] | null,
  refresh: readonly unknown[] = [],
  keep = false,
): QueryMap[K]['result'] | null | undefined {
  const { bus } = useDevice()
  const query = bus.query as (
    id: K,
    params: QueryMap[K]['params'],
    options: QueryOptions,
  ) => Promise<QueryMap[K]['result']>
  return useRead(
    async ({ synced, local }) =>
      params === null
        ? null
        : query(id, params, { reads: { store: synced, local } }).catch((error: unknown) => {
            if (error instanceof CommandError && error.code === 'notFound') return null
            throw error
          }),
    [id, JSON.stringify(params)],
    refresh,
    keep && params !== null ? `queryOrNull:${id}:${JSON.stringify(params)}` : undefined,
  )
}

/** The current minute, updated as it changes: for reads of what's due now. */
export function useMinute(): number {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000))
  useEffect(() => {
    const timer = setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 5_000)
    return () => clearInterval(timer)
  }, [])
  return minute
}

/**
 * The last answer a read gave, kept while it reads for new inputs (another range, another
 * deck): what's shown changes once, to the new answer, rather than going empty in between.
 */
export function useLastAnswer<T>(value: T | undefined): T | undefined {
  const last = useRef(value)
  if (value !== undefined) last.current = value
  return value ?? last.current
}
