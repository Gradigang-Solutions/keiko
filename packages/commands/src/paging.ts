import { z } from 'zod'

/**
 * A list that grows with the library reads a page at a time when the call names a `limit` or a
 * `cursor`, and whole without either. The cursor is the next page's offset.
 */

/** As many as the AI reads of a list. */
export const PAGE_ROWS = 50
export const MAX_PAGE_ROWS = 1000

export interface Paging {
  total: number
  /** Pass it back as `cursor`, with the same other params; null on the last page. */
  nextCursor: string | null
}

declare const pageMark: unique symbol
/** Marks a query's page apart from its whole list. Type only. */
export interface Paged {
  readonly [pageMark]: true
}

export type Page<Key extends string, Row> = { [K in Key]: Row[] } & Paging & Paged

export function pageParams(rows: string) {
  return {
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE_ROWS)
      .optional()
      .describe(
        `Read a page of this many ${rows} (${PAGE_ROWS} is a good page; at most ${MAX_PAGE_ROWS}): the result then has them with total (every one) and nextCursor. Without limit or cursor, the list from its start: its reply says when there are more.`,
      ),
    cursor: z
      .string()
      .regex(/^\d+$/)
      .optional()
      .describe(
        `The page after the one that gave this nextCursor: pass the other params as they were (limit may change; ${PAGE_ROWS} rows without it).`,
      ),
  }
}

export const asksPage = (params: { limit?: number | undefined; cursor?: string | undefined }) =>
  params.limit !== undefined || params.cursor !== undefined

export const isPage = (value: unknown): value is Paging =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && 'nextCursor' in value

export function pageOf<Row>(
  rows: readonly Row[],
  { limit = PAGE_ROWS, cursor }: { limit?: number | undefined; cursor?: string | undefined },
): { rows: Row[]; paging: Paging } {
  const start = cursor === undefined ? 0 : Number(cursor)
  return {
    rows: rows.slice(start, start + limit),
    paging: {
      total: rows.length,
      nextCursor: start + limit < rows.length ? String(start + limit) : null,
    },
  }
}

export function asPage<Key extends string, Row>(
  key: Key,
  rows: Row[],
  paging: Paging,
): Page<Key, Row> {
  // The mark is a type alone.
  const page = { [key]: rows, total: paging.total, nextCursor: paging.nextCursor }
  return page as unknown as Page<Key, Row>
}

export const compareText = (a: string, b: string) => a.localeCompare(b)
/** By code unit: breaks a tie the same way everywhere. */
export const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

export const whole = <R>(result: R) => result as Exclude<R, Paged>
