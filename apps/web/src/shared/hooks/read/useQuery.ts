import { CommandError, type PagedQueryId, type QueryId, type QueryMap } from '@keiko/commands'
import { useQueries, type AnyAsk } from './useQueries'

// Without paging params: those would answer with a page (`usePages` reads them).
export type WholeParams<K extends QueryId> = K extends PagedQueryId
  ? QueryMap[K]['params'] extends infer P
    ? P extends object
      ? P & { limit?: undefined; cursor?: undefined }
      : P
    : never
  : QueryMap[K]['params']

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
