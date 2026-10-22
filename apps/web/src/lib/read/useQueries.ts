import type { AsksPage, PagedQueryId, QueryId, QueryMap } from '@keiko/commands'
import type { DeviceChange } from '@/app/device'
import type { ReadSource } from '@/lib/remote'
import { useEffect, useRef, useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { readEnded, readStarted } from './readsSettle'

export type AnyAsk = (id: string, params?: unknown) => Promise<unknown>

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

const touches = (change: DeviceChange, read: ReadonlySet<ReadSource>) =>
  change.reset || [...change.tables].some((name) => read.has(name))

export const sameDeps = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => Object.is(value, b[i]))

const keptAnswers = new WeakMap<object, Map<string, unknown>>()
const KEPT_ANSWERS = 100

function keptFor(store: object): Map<string, unknown> {
  let kept = keptAnswers.get(store)
  if (!kept) keptAnswers.set(store, (kept = new Map()))
  return kept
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
      readStarted()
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
