import {
  CommandError,
  MAX_PAGE_ROWS,
  PAGE_ROWS,
  settingSpecs,
  type AsksPage,
  type PagedQueryId,
  type QueryId,
  type QueryMap,
  type SettingKey,
  type SettingValue,
} from '@keiko/commands'
import type { DeviceChange } from '@/app/device'
import type { ReadSource } from './remote'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from './deviceContext'

/** `Ask` with its types erased, for generic helpers. */
type AnyAsk = (id: string, params?: unknown) => Promise<unknown>

/**
 * Asks a query; a read through `useQueries` reads again when a table it read changes. A paged
 * query asked with a `limit` or a `cursor` answers with a page (paging.ts).
 */
export type Ask = {
  <K extends PagedQueryId>(
    id: K,
    params: NonNullable<QueryMap[K]['params']> & AsksPage,
  ): Promise<QueryMap[K]['page']>
  <K extends QueryId>(
    id: K,
    ...params: undefined extends QueryMap[K]['params']
      ? [params?: QueryMap[K]['params']]
      : [params: QueryMap[K]['params']]
  ): Promise<QueryMap[K]['result']>
}

/**
 * A query's params for its whole answer: a paged query's without paging params, which would
 * answer with a page (`usePages` reads those).
 */
type WholeParams<K extends QueryId> = K extends PagedQueryId
  ? QueryMap[K]['params'] extends infer P
    ? P extends object
      ? P & { limit?: undefined; cursor?: undefined }
      : P
    : never
  : QueryMap[K]['params']

/** Whether a change touches what a read used. */
const touches = (change: DeviceChange, read: ReadonlySet<ReadSource>) =>
  change.reset || [...change.tables].some((name) => read.has(name))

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

/** Reads under way on the page: the first screen is drawn once they've settled. */
let inFlight = 0
const settledListeners = new Set<() => void>()
const readEnded = () => {
  inFlight--
  if (inFlight === 0) for (const listener of settledListeners) listener()
}

/**
 * Resolves once no read is under way, two frames running (a read's answer mounts what reads
 * next): the screen is drawn with its content, not before it.
 */
export function whenReadsSettle(): Promise<void> {
  return new Promise((resolve) => {
    const check = () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (inFlight > 0) return
          settledListeners.delete(check)
          resolve()
        }),
      )
    settledListeners.add(check)
    check()
  })
}

/**
 * Asks queries (screens read only through queries: storage.md §4), and asks again when a commit
 * changes a table one of them read (or a rebuild replaces them). `deps` are the read's inputs:
 * `undefined` until a read for the current ones resolves, never a value read for others (deck
 * A's name under deck B). `refresh` only reads again (the minute, for what's due now): the last
 * value stays until the new one arrives. With `keep`, a key naming the read and its inputs, its
 * last answer on this device shows until the first read resolves: a screen opened again shows
 * what it showed, not an empty frame.
 */
export function useQueries<T>(
  read: (ask: Ask) => Promise<T>,
  deps: readonly unknown[],
  refresh: readonly unknown[] = [],
  keep?: string,
): T | undefined {
  const device = useDevice()
  const [state, setState] = useState<{ deps: readonly unknown[]; value: T }>()
  const latest = useRef(read)
  latest.current = read

  useEffect(() => {
    let live = true
    let generation = 0
    let used = new Set<ReadSource>()
    const run = async () => {
      inFlight++
      try {
        await runOnce()
      } finally {
        readEnded()
      }
    }
    const runOnce = async () => {
      const mine = ++generation
      // Each query of the read says which tables it read, in the worker that ran it.
      const reads = new Set<ReadSource>()
      const record = (tables: ReadSource[] | undefined) => {
        for (const name of tables ?? []) reads.add(name)
      }
      const ask = (async (id: string, params?: unknown) => {
        try {
          const { value, tables } = await device.query(id, params)
          record(tables)
          return value
        } catch (error) {
          // A query that failed still says what it read: a change there may make it answer.
          record((error as { tables?: ReadSource[] }).tables)
          throw error
        }
      }) as Ask
      let result: T
      try {
        result = await latest.current(ask)
      } finally {
        // Succeeded or not, the latest read's tables are the ones to watch.
        if (live && mine === generation) used = reads
      }
      // A later read started meanwhile: its answer is the one to show.
      if (live && mine === generation) {
        setState({ deps, value: result })
        if (keep !== undefined) {
          const kept = keptFor(device)
          kept.delete(keep)
          kept.set(keep, result)
          if (kept.size > KEPT_ANSWERS) kept.delete(kept.keys().next().value!)
        }
      }
    }
    const onError = (error: unknown) => console.error(error)
    run().catch(onError)
    const stop = device.onChange((change) => {
      if (touches(change, used)) run().catch(onError)
    })
    return () => {
      live = false
      stop()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `deps` are the read's own inputs
  }, [device, ...deps, ...refresh])

  if (state && sameDeps(state.deps, deps)) return state.value
  return keep === undefined ? undefined : (keptFor(device).get(keep) as T | undefined)
}

/**
 * A query's answer (`bus.query`), run again when a table it read changes, or when `refresh`
 * changes (the minute, for "due now" reads) without losing the answer shown meanwhile. Null
 * params: nothing to ask yet (no deck chosen), and no answer. With `keep`, its last answer shows
 * until the first read resolves (see `useQueries`): only for reads that just display, never for one
 * a screen acts on (the session in progress, a draft's fields), which would act on a stale answer.
 */
export function useQuery<K extends QueryId>(
  id: K,
  params: WholeParams<K> | null,
  refresh: readonly unknown[] = [],
  keep = false,
): QueryMap[K]['result'] | undefined {
  return useQueries(
    async (ask) => (params === null ? undefined : (ask as AnyAsk)(id, params)),
    [id, JSON.stringify(params)],
    refresh,
    keep && params !== null ? `query:${id}:${JSON.stringify(params)}` : undefined,
  ) as QueryMap[K]['result'] | undefined
}

/** `useQuery`, with null when what it asks for isn't there (a `notFound` error). */
export function useQueryOrNull<K extends QueryId>(
  id: K,
  params: WholeParams<K> | null,
  refresh: readonly unknown[] = [],
  keep = false,
): QueryMap[K]['result'] | null | undefined {
  return useQueries(
    async (ask) =>
      params === null
        ? null
        : (ask as AnyAsk)(id, params).catch((error: unknown) => {
            if (error instanceof CommandError && error.code === 'notFound') return null
            throw error
          }),
    [id, JSON.stringify(params)],
    refresh,
    keep && params !== null ? `queryOrNull:${id}:${JSON.stringify(params)}` : undefined,
  ) as QueryMap[K]['result'] | null | undefined
}

/** What `usePages` shows: the rows read so far, how many there are in all, and a way to more. */
export interface Pages<Row> {
  rows: Row[]
  /** Every row the list has. */
  total: number
  /** Whether rows are left to show. */
  more: boolean
  /** Shows the next page too. */
  showMore: () => void
}

/**
 * A paged query's list, a page at a time (paging.ts): its first `pageSize` rows, and a page more
 * with each `showMore`. Every read asks for all the pages shown from the first, so a change shows
 * in place, the list whole and in order; new params start again from one page. `rowsOf` picks a
 * page's rows. While a read for new params or another page is under way, the last answer stays;
 * with `keep`, as `useQueries` keeps it, the screen opened again shows what it showed.
 */
export function usePages<K extends PagedQueryId, Row>(
  id: K,
  params: NonNullable<QueryMap[K]['params']> | null,
  rowsOf: (page: QueryMap[K]['page']) => readonly Row[],
  {
    pageSize = PAGE_ROWS,
    refresh = [],
    keep = false,
  }: { pageSize?: number; refresh?: readonly unknown[]; keep?: boolean } = {},
): Pages<Row> | undefined {
  const key = JSON.stringify(params)
  const [shown, setShown] = useState({ key, pages: 1 })
  const pages = shown.key === key ? shown.pages : 1
  const read = useQueries(
    async (ask) => {
      if (params === null) return undefined
      const rows: Row[] = []
      let total = 0
      let cursor: string | null = null
      // At most `MAX_PAGE_ROWS` a request: more pages shown take more requests.
      for (let wanted = pages * pageSize; wanted > 0;) {
        const limit = Math.min(wanted, MAX_PAGE_ROWS)
        const page = await (ask as AnyAsk)(id, {
          ...params,
          limit,
          ...(cursor === null ? {} : { cursor }),
        })
        const typed = page as QueryMap[K]['page']
        rows.push(...rowsOf(typed))
        total = typed.total
        cursor = typed.nextCursor
        if (cursor === null) break
        wanted -= limit
      }
      return { rows, total, more: cursor !== null }
    },
    [id, key, pages],
    refresh,
    keep && params !== null ? `pages:${id}:${key}:${pages}:${pageSize}` : undefined,
  )
  const last = useLastAnswer(read)
  if (!last) return undefined
  return {
    ...last,
    showMore: () => setShown({ key, pages: pages + 1 }),
  }
}

/** A setting's value (its default until set), read as a query: reads again when it changes. */
/** A setting's default, as the catalog has it: what a screen shows until the value is read. */
export const settingDefault = <K extends SettingKey>(key: K): SettingValue<K> =>
  settingSpecs[key].default as SettingValue<K>

export function useSettingValue<K extends SettingKey>(key: K): SettingValue<K> | undefined {
  const all = useQuery('settings.get', {}, [], true)
  return all?.[key] as SettingValue<K> | undefined
}

/**
 * A value read from outside the library (the device's files), again when `deps` change: undefined
 * until the read for the current ones resolves.
 */
export function useAsync<T>(read: () => Promise<T>, deps: readonly unknown[]): T | undefined {
  const [state, setState] = useState<{ deps: readonly unknown[]; value: T }>()
  const latest = useRef(read)
  latest.current = read
  useEffect(() => {
    let live = true
    latest
      .current()
      .then((value) => live && setState({ deps, value }))
      .catch((error: unknown) => console.error(error))
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `deps` are the read's own inputs
  }, deps)
  return state && sameDeps(state.deps, deps) ? state.value : undefined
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
