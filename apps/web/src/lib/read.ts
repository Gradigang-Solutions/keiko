import {
  CommandError,
  MAX_PAGE_ROWS,
  PAGE_ROWS,
  settingSpecs,
  type AsksPage,
  type Bus,
  type Paging,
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

type AnyAsk = (id: string, params?: unknown) => Promise<unknown>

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

// Without paging params: those would answer with a page (`usePages` reads them).
export type WholeParams<K extends QueryId> = K extends PagedQueryId
  ? QueryMap[K]['params'] extends infer P
    ? P extends object
      ? P & { limit?: undefined; cursor?: undefined }
      : P
    : never
  : QueryMap[K]['params']

const touches = (change: DeviceChange, read: ReadonlySet<ReadSource>) =>
  change.reset || [...change.tables].some((name) => read.has(name))

const sameDeps = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]))

const keptAnswers = new WeakMap<object, Map<string, unknown>>()
const KEPT_ANSWERS = 100

function keptFor(store: object): Map<string, unknown> {
  let kept = keptAnswers.get(store)
  if (!kept) keptAnswers.set(store, (kept = new Map()))
  return kept
}

// The first screen is drawn once the reads under way have settled.
let inFlight = 0
const settledListeners = new Set<() => void>()
const readEnded = () => {
  inFlight--
  if (inFlight === 0) for (const listener of settledListeners) listener()
}

// Two frames running: a read's answer mounts what reads next.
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
 * `deps` are the read's inputs: the answer is `undefined` until a read for the current ones
 * resolves, never a value read for others (deck A's name under deck B). `refresh` reads again
 * keeping the last value. With `keep`, the last answer for that key shows until the first read
 * resolves, so a screen opened again isn't an empty frame.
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
        if (live && mine === generation) used = reads
      }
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
 * Null params: nothing to ask yet. Use `keep` only for reads that just display, never for one a
 * screen acts on (the session in progress, a draft's fields): it would act on a stale answer.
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

/** A paged list's page, or the answer of a query that always pages (`card.search`). */
type PageOf<K extends QueryId> = K extends PagedQueryId
  ? QueryMap[K]['page']
  : Extract<QueryMap[K]['result'], Paging>

/** From the first page, `pageSize` rows at a time, until `wanted` are read or none are left. */
export async function readPages<K extends QueryId, Row>(
  ask: Ask | Bus['query'],
  id: K,
  params: NonNullable<QueryMap[K]['params']>,
  rowsOf: (page: PageOf<K>) => readonly Row[],
  wanted: number,
  pageSize = MAX_PAGE_ROWS,
): Promise<{ rows: Row[]; total: number; more: boolean }> {
  const rows: Row[] = []
  let total = 0
  let cursor: string | null = null
  for (let left = wanted; left > 0;) {
    const limit = Math.min(left, pageSize)
    const page = (await (ask as AnyAsk)(id, {
      ...params,
      limit,
      ...(cursor === null ? {} : { cursor }),
    })) as PageOf<K> & Paging
    rows.push(...rowsOf(page))
    total = page.total
    cursor = page.nextCursor
    if (cursor === null) break
    left -= limit
  }
  return { rows, total, more: cursor !== null }
}

export interface Pages<Row> {
  rows: Row[]
  total: number
  more: boolean
  showMore: () => void
}

// Every read asks for all the pages shown from the first, so a change shows in place, the list
// whole and in order.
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
    async (ask) =>
      params === null
        ? undefined
        : readPages(
            ask,
            id,
            params,
            rowsOf as (page: PageOf<K>) => readonly Row[],
            pages * pageSize,
          ),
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

export const settingDefault = <K extends SettingKey>(key: K): SettingValue<K> =>
  settingSpecs[key].default as SettingValue<K>

export function useSettingValue<K extends SettingKey>(key: K): SettingValue<K> | undefined {
  const all = useQuery('settings.get', {}, [], true)
  return all?.[key] as SettingValue<K> | undefined
}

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

export function useMinute(): number {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60_000))
  useEffect(() => {
    const timer = setInterval(() => setMinute(Math.floor(Date.now() / 60_000)), 5_000)
    return () => clearInterval(timer)
  }, [])
  return minute
}

export function useLastAnswer<T>(value: T | undefined): T | undefined {
  const last = useRef(value)
  if (value !== undefined) last.current = value
  return value ?? last.current
}
