import { z } from 'zod'
import { parseHlc } from './hlc.ts'
import {
  cardSnapshot,
  deckSnapshot,
  noteSnapshot,
  noteTypeSnapshot,
  presetSnapshot,
  topicSnapshot,
} from './schemas/content.ts'
import { importCreated, importTotals, mediaFile } from './schemas/import.ts'
import { highlightSnapshot, materialSnapshot } from './schemas/material.ts'
import { proposalItem, proposalStatuses } from './schemas/proposal.ts'
import { reviewData, scheduleChange } from './schemas/review.ts'
import type { Row, SyncedTable } from './tables.ts'

const id = z.string().min(1)
const hlc = z.string().refine((value) => {
  try {
    parseHlc(value)
    return true
  } catch {
    return false
  }
}, 'Invalid HLC timestamp')
const live = { id, deleted: z.boolean() }
/** Where a row sits in its run, as written: replays order a card's history by it. */
const ordered = { id, cardId: id, hlc, index: z.number().int().min(0) }

const { reviewId: _reviewId, ...reviewFields } = reviewData.shape

/**
 * `schema` with every object in it, however nested, keeping the keys it doesn't name (`data.md`
 * §6): a field a newer app added to a row comes back untouched in the row this app writes over it.
 * Only what rows are checked with: the same shapes as command params stay strict.
 */
function loose<T extends z.ZodType>(schema: T): T {
  const s = schema as z.ZodType
  if (s instanceof z.ZodObject) {
    const { shape } = s
    const looseShape = Object.fromEntries(
      Object.entries(shape).map(([key, value]) => [key, loose(value as z.ZodType)]),
    )
    return s.clone({ ...s.def, shape: looseShape, catchall: z.unknown() }) as never
  }
  if (s instanceof z.ZodArray)
    return s.clone({ ...s.def, element: loose(s.element as z.ZodType) }) as never
  if (s instanceof z.ZodOptional || s instanceof z.ZodNullable) {
    return s.clone({ ...s.def, innerType: loose(s.unwrap() as z.ZodType) } as never) as never
  }
  if (s instanceof z.ZodRecord) {
    return s.clone({ ...s.def, valueType: loose(s.valueType as z.ZodType) }) as never
  }
  if (s instanceof z.ZodUnion) {
    return s.clone({ ...s.def, options: s.options.map((o) => loose(o as z.ZodType)) }) as never
  }
  return schema
}

const looseRows = <T extends Record<string, z.ZodType>>(schemas: T): T =>
  Object.fromEntries(Object.entries(schemas).map(([table, s]) => [table, loose(s)])) as T

/**
 * The shape of each synced table's rows. Rows coming from the server are checked against it, and
 * the server checks what devices push: one damaged or hostile row can't reach a device's tables.
 * A key it doesn't name is kept as it came (`loose`); a table or enum value it doesn't know is
 * refused, which stops sync until the app is updated.
 */
export const rowSchemas = looseRows({
  settings: z.object({ id, value: z.json() }),
  noteTypes: noteTypeSnapshot.extend(live),
  notes: noteSnapshot.extend(live),
  cards: cardSnapshot.extend({
    ...live,
    createdHlc: hlc,
    createdPosition: z.number().int().min(0),
    tags: z.array(z.string()),
    order: z.object({ hlc, position: z.number().int().min(0) }).optional(),
  }),
  decks: deckSnapshot.extend(live),
  presets: presetSnapshot.extend(live),
  topics: topicSnapshot.extend({ ...live, updatedAt: z.number() }),
  reviews: z.object({ ...reviewFields, ...ordered }),
  scheduleChanges: z.union(
    scheduleChange.options.map((option) => {
      const { changeId: _changeId, ...fields } = option.shape
      return z.object({ ...fields, ...ordered })
    }),
  ),
  materials: materialSnapshot.extend(live),
  highlights: highlightSnapshot.extend({ ...live, cardIds: z.array(id) }),
  proposals: z.object({
    id,
    status: z.enum(proposalStatuses),
    source: z.object({
      actor: z.enum(['ai', 'mcp']),
      chatId: z.string().nullable(),
      client: z.string().max(200).optional(),
      /**
       * The task of the chat whose answer made it (`fix`, `deck`…), kept on the row: what its
       * review shows it as (a fix that splits a card) on any device, the chat or not.
       */
      task: z.string().max(40).optional(),
    }),
    items: z.array(proposalItem),
    createdAt: z.number(),
    closedAt: z.number().nullable(),
    /** Closed by the AI or MCP client that made it (`proposal.withdraw`), not by the user. */
    withdrawn: z.boolean().optional(),
  }),
  imports: z.object({
    id,
    blobId: id,
    name: z.string(),
    generation: z.enum(['legacy1', 'legacy2', 'latest']),
    sourceDecks: z.array(z.number().int()),
    decks: z.record(z.string(), id),
    status: z.enum(['running', 'finished', 'aborted']),
    startedHlc: hlc,
    totals: importTotals,
    done: importTotals,
    steps: z.array(z.string()),
    next: z.object({
      media: z.number().int().nullable(),
      notes: z.number().int().nullable(),
      notesDone: z.boolean(),
    }),
    created: importCreated,
    renamed: z.record(z.string(), z.string()),
    startedAt: z.number(),
    endedAt: z.number().nullable(),
  }),
  media: mediaFile.extend(live),
} satisfies { [T in SyncedTable]: z.ZodType })

export class RowError extends Error {
  override name = 'RowError'
}

/**
 * A synced row checked against its table's shape, as this app reads it; a removal (null) stays
 * one. Throws `RowError` for a table this app doesn't know or a row that isn't one.
 */
export function checkRow(table: string, row: unknown): Row<SyncedTable> | null {
  if (!Object.hasOwn(rowSchemas, table)) throw new RowError(`Unknown table: ${table}`)
  if (row === null) return null
  const parsed = rowSchemas[table as SyncedTable].safeParse(row)
  if (!parsed.success) throw new RowError(`Invalid ${table} row: ${parsed.error.message}`)
  return parsed.data as Row<SyncedTable>
}
