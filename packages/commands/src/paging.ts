import { z } from 'zod'
import { CommandError } from './errors.ts'

/**
 * Paging (commands/queries.md, Paging): a list that grows with the library reads a page at a
 * time when the call names a `limit` or a `cursor`, and whole without either (what the screens and
 * a short list's reader want). A page holds its rows under the list's own name, with `total` (every
 * row) and `nextCursor` (null on the last page). The cursor names the last row's place in the
 * order (its sort values and id), not a count of rows: rows added or removed before it don't shift
 * the next page.
 */

/** Rows a page holds when the call names no limit: as many as the AI reads of a list. */
export const PAGE_ROWS = 50
/** The most rows a page holds. */
export const MAX_PAGE_ROWS = 1000

/** What a page says besides its rows. */
export interface Paging {
  /** Every row the call lists, on every page. */
  total: number
  /** Pass it back as `cursor`, with the same other params, for the next page; null on the last. */
  nextCursor: string | null
}

declare const pageMark: unique symbol
/** Marks a query's page, apart from its whole list (`QueryMap[id]['page']`). Type only. */
export interface Paged {
  readonly [pageMark]: true
}

/** A page of a list: its rows under the list's name (`decks`, `topics`…), `total` and `nextCursor`. */
export type Page<Key extends string, Row> = { [K in Key]: Row[] } & Paging & Paged

/**
 * The paging params, the same for every list that pages; `rows` names what a page holds (`decks`,
 * `top-level topics, each with its subtopics`).
 */
export function pageParams(rows: string) {
  return {
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE_ROWS)
      .optional()
      .describe(
        `Read a page of this many ${rows} (${PAGE_ROWS} is a good page; at most ${MAX_PAGE_ROWS}): the result then has them with total (every one) and nextCursor. Without limit or cursor, the whole list.`,
      ),
    cursor: z
      .string()
      .min(1)
      .optional()
      .describe(
        `The page after the one that gave this nextCursor: pass the other params as they were (limit may change; ${PAGE_ROWS} rows without it).`,
      ),
  }
}

/** Whether the params ask for a page rather than the whole list. */
export const asksPage = (params: { limit?: number | undefined; cursor?: string | undefined }) =>
  params.limit !== undefined || params.cursor !== undefined

/** Whether a query's result is a page (its whole list is an array). */
export const isPage = (value: unknown): value is Paging =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && 'nextCursor' in value

/** How a list is ordered, for paging it. */
export interface PageOrder<Row> {
  /** A total order: it ends on what tells any two rows apart (an id, a unique path). */
  compare(a: Row, b: Row): number
  /** The values `compare` reads of a row: what the cursor keeps of the last row of a page. */
  key(row: Row): Partial<Row>
  /** The call it's an order of (its sort, its filters): a cursor from another isn't taken. */
  scope: string
}

/** A cursor as text: opaque to callers, URL-safe, the same in every runtime. */
const encodeCursor = (value: unknown) => encodeURIComponent(JSON.stringify(value))
const decodeCursor = (text: string): unknown => JSON.parse(decodeURIComponent(text))

/** The last row of a page a cursor names, as far as `compare` reads it. */
function after<Row>(cursor: string, order: PageOrder<Row>): Row {
  let decoded: unknown
  try {
    decoded = decodeCursor(cursor)
  } catch {
    decoded = null
  }
  const { s, k } = (decoded ?? {}) as { s?: unknown; k?: unknown }
  if (s !== order.scope || typeof k !== 'object' || k === null) {
    throw new CommandError('invalidParams', 'Invalid cursor', [
      'cursor: not a nextCursor this call gave; pass it back with the same other params',
    ])
  }
  return k as Row
}

/** `rows` in `order`, the page the params ask for, and what it says besides them. */
export function pageOf<Row>(
  rows: readonly Row[],
  order: PageOrder<Row>,
  { limit = PAGE_ROWS, cursor }: { limit?: number | undefined; cursor?: string | undefined },
): { rows: Row[]; paging: Paging } {
  const sorted = rows.toSorted((a, b) => order.compare(a, b))
  let start = 0
  if (cursor !== undefined) {
    const last = after(cursor, order)
    start = sorted.findIndex((row) => order.compare(row, last) > 0)
    if (start === -1) start = sorted.length
  }
  const page = sorted.slice(start, start + limit)
  const more = start + limit < sorted.length
  return {
    rows: page,
    paging: {
      total: sorted.length,
      nextCursor: more ? encodeCursor({ s: order.scope, k: order.key(page.at(-1)!) }) : null,
    },
  }
}

/** A page of rows under the list's name. */
export function asPage<Key extends string, Row>(
  key: Key,
  rows: Row[],
  paging: Paging,
): Page<Key, Row> {
  // The mark is a type alone.
  const page = { [key]: rows, total: paging.total, nextCursor: paging.nextCursor }
  return page as unknown as Page<Key, Row>
}

/** Compares strings as the lists order names (`localeCompare`). */
export const compareText = (a: string, b: string) => a.localeCompare(b)
/** Compares ids by code unit: what breaks a tie the same way everywhere. */
export const compareIds = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/** A paged query's result asked for without paging params: its whole list. */
export const whole = <R>(result: R) => result as Exclude<R, Paged>
