import type { CardSnapshot, DeckSnapshot, TopicSnapshot } from '../events/content.ts'
import type { HighlightSnapshot, MaterialSnapshot } from '../events/material.ts'
import type { ProposalItem } from '../events/proposal.ts'
import type { ReviewData, ReviewScope } from '../events/review.ts'
import type { JsonValue } from '../json.ts'
import type { SchedulingState } from '../scheduling/types.ts'

/** Current value of one setting. `id` is the setting key, e.g. `appearance.theme`. */
export interface SettingRow {
  id: string
  value: JsonValue
}

/** A custom shortcut. `id` is the command id; commands without a row use their default keys. */
export interface ShortcutRow {
  id: string
  keys: string
}

/**
 * Deleted entities stay as tombstones (`deleted: true`) so sync can propagate the delete; card
 * tombstones drop their content (review history stays in the log).
 */
export type CardRow = {
  id: string
  deleted: boolean
  /** HLC of the event that created the card (kept when it's deleted and restored). */
  createdHlc: string
} & CardSnapshot
export type DeckRow = { id: string; deleted: boolean } & DeckSnapshot
export type TopicRow = { id: string; deleted: boolean } & TopicSnapshot

/** One grade. `id` is the review id; `hlc` orders reviews for replay. */
export type ReviewRow = { id: string; cardId: string; hlc: string } & Omit<ReviewData, 'reviewId'>

/**
 * A card's schedule: the replay of its reviews (since it was created) through its deck's
 * scheduler. `id` is the card id; deleted cards keep theirs, as their history still counts.
 */
export interface ScheduleRow {
  id: string
  /** Null for a card never reviewed. */
  state: SchedulingState | null
  /** When it's next due; null for a new card. Indexed for range reads. */
  due: number | null
}

export interface InteractionRow {
  id: string
  cardId: string
  sessionId: string
  type: string
  at: number
}

/** A review session on this device (local store). */
export interface SessionRow {
  id: string
  scope: ReviewScope
  /** Cards picked at the start, in order. Learning cards re-enter on top of these. */
  queue: string[]
  startedAt: number
  endedAt: number | null
  /** The answer showing for the card at this position. */
  revealed: { cardId: string; position: number; at: number } | null
}

export type MaterialRow = { id: string; deleted: boolean } & MaterialSnapshot
export type HighlightRow = { id: string; deleted: boolean; cardIds: string[] } & HighlightSnapshot

export interface ProposalRow {
  id: string
  status: 'pending' | 'applied' | 'discarded'
  source: { actor: 'ai' | 'mcp'; chatId: string | null }
  items: ProposalItem[]
  createdAt: number
  /** When it was applied or discarded. */
  closedAt: number | null
}

/** Every projection table and its row type. Every row has a string `id`. */
export interface TableRows {
  settings: SettingRow
  shortcuts: ShortcutRow
  cards: CardRow
  decks: DeckRow
  topics: TopicRow
  reviews: ReviewRow
  interactions: InteractionRow
  sessions: SessionRow
  materials: MaterialRow
  highlights: HighlightRow
  proposals: ProposalRow
  schedules: ScheduleRow
}

export type TableName = keyof TableRows
export type Row<T extends TableName> = TableRows[T]

export const tableNames: readonly TableName[] = [
  'settings',
  'shortcuts',
  'cards',
  'decks',
  'topics',
  'reviews',
  'interactions',
  'sessions',
  'materials',
  'highlights',
  'proposals',
  'schedules',
]

/** The fields backends index, for `where` lookups (every backend must support exactly these). */
export const tableIndexes = {
  cards: ['deckId', 'noteId'],
  decks: ['parentId'],
  topics: ['path'],
  reviews: ['cardId', 'sessionId'],
  interactions: ['sessionId', 'cardId'],
  materials: ['topicId'],
  highlights: ['materialId'],
} as const satisfies { [T in TableName]?: readonly (keyof Row<T> & string)[] }

export type IndexedTable = keyof typeof tableIndexes
export type IndexedField<T extends IndexedTable> = (typeof tableIndexes)[T][number]

/** Numeric fields backends index in order, for `range` reads (every backend supports these). */
export const tableRanges = {
  reviews: ['at'],
  schedules: ['due'],
} as const satisfies { [T in TableName]?: readonly (keyof Row<T> & string)[] }

export type RangedTable = keyof typeof tableRanges
export type RangedField<T extends RangedTable> = (typeof tableRanges)[T][number]

/** Whether `value` is in `[from, to)`; a bound left out is open. Null never is. */
export function inRange(value: unknown, from?: number, to?: number): boolean {
  return (
    typeof value === 'number' &&
    (from === undefined || value >= from) &&
    (to === undefined || value < to)
  )
}

/** Read access to projection tables. Shared by every storage backend. */
export interface ReadTables {
  get<T extends TableName>(table: T, id: string): Promise<Row<T> | undefined>
  all<T extends TableName>(table: T): Promise<Row<T>[]>
  /** Rows whose indexed `field` equals `value` (tombstones included), without a table scan. */
  where<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    value: string | null,
  ): Promise<Row<T>[]>
  /**
   * Rows whose ranged `field` is in `[from, to)` (a bound left out is open; rows where it's null
   * are never included), without a table scan.
   */
  range<T extends RangedTable>(
    table: T,
    field: RangedField<T>,
    bounds: { from?: number; to?: number },
  ): Promise<Row<T>[]>
}

/** Write access, only ever handed to projections while they apply an event. */
export interface WriteTables extends ReadTables {
  put<T extends TableName>(table: T, row: Row<T>): Promise<void>
  delete<T extends TableName>(table: T, id: string): Promise<void>
}
