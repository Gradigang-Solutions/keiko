import type {
  CardSnapshot,
  DeckSnapshot,
  NoteSnapshot,
  PresetSnapshot,
  TopicSnapshot,
} from './schemas/content.ts'
import type { NoteTypeSnapshot } from './domain/notes.ts'
import type { HighlightSnapshot, MaterialSnapshot } from './schemas/material.ts'
import type { ProposalItem } from './schemas/proposal.ts'
import type { ImportCreated, ImportTotals, MediaFile } from './schemas/import.ts'
import type { CustomStudy, ReviewData, ReviewKind, ReviewScope } from './schemas/review.ts'
import { formatHlc, parseHlc } from './hlc.ts'
import type { JsonValue } from './json.ts'
import type { ScheduledChange, SchedulingState } from './scheduling/types.ts'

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
 * Deleted entities stay as tombstones (`deleted: true`) so sync can propagate the delete. A card
 * keeps a copy of its note's tags, kept in step by `derive`, so topic reads and
 * stats read cards alone.
 */
export type CardRow = {
  id: string
  deleted: boolean
  /** HLC of the run that created the card (kept when it's deleted and restored). */
  createdHlc: string
  /** Its place among the cards created in the same command run. */
  createdPosition: number
  /** Its note's tags. */
  tags: string[]
  /**
   * Its place among new cards when it isn't its creation's: an imported card's, kept from its
   * source (the import's start, then its position there, so cards imported over many runs keep
   * the source's order), or where `card.reposition` put it (`frontOrderHlc`). Absent otherwise.
   */
  order?: { hlc: string; position: number }
} & CardSnapshot
/** A user note type (built-in ones aren't rows: see `builtInNoteTypes`). */
export type NoteTypeRow = { id: string; deleted: boolean } & NoteTypeSnapshot
/** A note; tombstones keep their values (a restore brings them back). */
export type NoteRow = { id: string; deleted: boolean } & NoteSnapshot
export type DeckRow = { id: string; deleted: boolean } & DeckSnapshot
export type PresetRow = { id: string; deleted: boolean } & PresetSnapshot
/** A topic; `updatedAt` (ms): its own last change (title, description, summary, path). */
export type TopicRow = { id: string; deleted: boolean; updatedAt: number } & TopicSnapshot

/** One grade. `id` is the review id; `hlc`, then `index` (its position in its run), order reviews. */
export type ReviewRow = { id: string; cardId: string; hlc: string; index: number } & Omit<
  ReviewData,
  'reviewId'
>
/** A forget or due-date change to a card's schedule. `id` is the change id. */
export type ScheduleChangeRow = { cardId: string } & ScheduledChange

/**
 * A card's schedule: the replay of its reviews (since it was created) through its deck's
 * scheduler. `id` is the card id; deleted cards keep theirs, as their history still counts.
 */
export interface ScheduleRow {
  id: string
  /** The card's deck, for per-deck range reads. */
  deckId: string
  /** Null for a card never reviewed. */
  state: SchedulingState | null
  /**
   * A crammed learning card is held back until this (`crammedUntil`): the next study day, or its
   * step when crammed ahead of it (then it isn't learned ahead). The due fields below count from
   * it, so every reader agrees. Null otherwise.
   */
  heldUntil: number | null
  /** When it's next due; null for a new, suspended or deleted card (so it's never read as due). */
  due: number | null
  /**
   * The card's burial (`CardRow.buriedUntil`), so reads of the schedules alone know it
   * (`scheduleAvailability`); null for a deleted card.
   */
  buriedUntil: number | null
  /** `due` of a card in the review state, null otherwise: the queue reads reviews up to a limit. */
  reviewDue: number | null
  /** `due` of a card in learning or relearning, null otherwise: all of today's are read. */
  learningDue: number | null
  /**
   * A new card's place in the new-card order (`newCardOrder`). Null otherwise, or while
   * suspended or deleted (so the new-card index holds only cards the queue can take). The same
   * on every device.
   */
  newOrder: string | null
  /**
   * The newest entry replayed (a review or a schedule change, by replay order), and the latest
   * time the replay reached: a review arriving after it extends the state one step instead of
   * replaying the card's whole history. Null for a card with neither.
   */
  last: { hlc: string; index: number; id: string } | null
  lastAt: number | null
  /**
   * When the card was last reviewed, negated (so the earliest in the `deckRecent` index is the
   * deck's latest); null for a card never reviewed, or deleted.
   */
  recency: number | null
  /** What the card adds to its deck's counts (`deckCounts`); null for a deleted card. */
  counted: CardCount | null
  /** The topic paths its history counts in (`topicBuckets`): each path its tags reach, sorted. */
  topics: string[]
}

/** What one card adds to its deck's counts. */
export interface CardCount {
  deckId: string
  new: boolean
  mature: boolean
  tags: string[]
}

/**
 * A deck's own cards, counted (its subdecks' not included), kept as cards and their schedules
 * change, so the deck list never reads every card. `id` is the deck id. Deleted cards aren't
 * counted; suspended ones are, but not as new.
 */
export interface DeckCountRow {
  id: string
  cards: number
  /** Never reviewed, or forgotten, and not suspended: the new cards that can be studied. */
  new: number
  /** In review, with an interval of `MATURE_DAYS` or more. */
  mature: number
  /** Cards by tag (of their note), each tag present at least once. */
  tags: Record<string, number>
}

/**
 * The scheduler a deck's cards were last scheduled with (`id`: the deck), as a key of its
 * parameters: a change to decks, presets or settings recalculates only the decks whose key it
 * changes.
 */
export interface DeckSchedulerRow {
  id: string
  params: string
}

/**
 * Reviews in one 15-minute UTC bucket, for stats over all time: the same on every device (no
 * time zone or day start); readers roll buckets up into their study days. `id` is the bucket's
 * start, as a string.
 */
export interface ReviewBucketRow {
  id: string
  /** Bucket start, ms (a multiple of 15 minutes). */
  start: number
  reviews: number
  durationMs: number
  /** Reviews by previous state, then by rating. */
  counts: Record<string, Record<string, number>>
}

/**
 * A review bucket for one deck's cards (deleted ones' too: their history counts), by the deck a
 * card is in now: moving a card moves its history. `id` is the deck id and the bucket's start.
 */
export type DeckBucketRow = ReviewBucketRow & { deckId: string }

/**
 * A review bucket for one topic's cards (deleted ones' too, under the tags they had): a card
 * counts once in each topic its tags reach (`a::b` reaches `a::b` and `a`), however many of its
 * tags lead there; retagging a card moves its history. `id` is the bucket's start and the path.
 */
export type TopicBucketRow = ReviewBucketRow & { path: string }

/**
 * How a review counts (`ReviewKind`) as the replay of its card's history has it, where that isn't
 * what the review row says: the row's `previousState` is the grading device's view, which a review
 * made offline on another device, arriving later, or a change to learning steps makes wrong (two
 * devices grading one new card: only the first is the card's first review). Only a scheduled review
 * since its card's creation has one; every other review counts as its row says (imported ones
 * included, until their card is replayed). `id` is the review id.
 */
export interface ReviewKindRow {
  id: string
  cardId: string
  kind: ReviewKind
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
  /** A custom session's preset and reschedule switch; absent for today's queue. */
  custom?: CustomStudy | undefined
  endedAt: number | null
  /** The answer showing for the card at this position. */
  revealed: { cardId: string; position: number; at: number } | null
}

export type MaterialRow = { id: string; deleted: boolean } & MaterialSnapshot
/**
 * A highlight. `cardIds`: the cards made from it, as the app kept them before notes named their
 * highlight (a note's `source`); read, never written any more (new highlights hold none), and
 * left for older apps.
 */
export type HighlightRow = { id: string; deleted: boolean; cardIds: string[] } & HighlightSnapshot

export interface ProposalRow {
  id: string
  status: 'pending' | 'applied' | 'discarded'
  /** Who proposed it: the AI (from a chat), or an MCP client, by the name it registered with. */
  source: {
    actor: 'ai' | 'mcp'
    chatId: string | null
    client?: string
    /** The task of the chat whose answer made it (`fix`): what its review shows it as. */
    task?: string
  }
  items: ProposalItem[]
  createdAt: number
  /** When it was applied or discarded. */
  closedAt: number | null
  /** Closed by the AI or MCP client that made it (`proposal.withdraw`), not by the user. */
  withdrawn?: boolean
}

/** An import (import.md §6): what it holds, how far it got, what it created. `id` is the import id. */
export interface ImportRow {
  id: string
  blobId: string
  name: string
  generation: 'legacy1' | 'legacy2' | 'latest'
  sourceDecks: number[]
  /** Source deck id → Keiko deck. */
  decks: Record<string, string>
  status: 'running' | 'finished' | 'aborted'
  /** The setup run's HLC: imported new cards sort by it, then their source position. */
  startedHlc: string
  totals: ImportTotals
  done: ImportTotals
  /** Steps done (`media:<from>`, `notes:<from>`), so a repeat isn't counted twice. */
  steps: string[]
  /**
   * Where to resume: the next media file (null once all are in), and the last source note id
   * imported (null: none yet) until the notes are done.
   */
  next: { media: number | null; notes: number | null; notesDone: boolean }
  created: ImportCreated
  /** Media its fields name that are kept under another name (source name → name). */
  renamed: Record<string, string>
  startedAt: number
  endedAt: number | null
}

/** A media file by name. `id` is derived from the name. */
export type MediaRow = { id: string; deleted: boolean } & MediaFile

/**
 * Who uses this device (device-only, one row: `device`). `libraryUserId` is the account its
 * library belongs to: set by the first sign-in, kept after signing out, so another account
 * can't take it over.
 */
export interface AccountRow {
  id: 'device'
  /** The account signed in now; null when signed out or never signed in. */
  userId: string | null
  name: string | null
  email: string | null
  image: string | null
  libraryUserId: string | null
  /** Chose to use the device without an account. */
  offline: boolean
}

/** Every table and its row type. Every row has a string `id`. */
export interface TableRows {
  settings: SettingRow
  shortcuts: ShortcutRow
  noteTypes: NoteTypeRow
  notes: NoteRow
  cards: CardRow
  decks: DeckRow
  presets: PresetRow
  topics: TopicRow
  reviews: ReviewRow
  scheduleChanges: ScheduleChangeRow
  interactions: InteractionRow
  sessions: SessionRow
  materials: MaterialRow
  highlights: HighlightRow
  proposals: ProposalRow
  schedules: ScheduleRow
  reviewBuckets: ReviewBucketRow
  deckCounts: DeckCountRow
  deckBuckets: DeckBucketRow
  topicBuckets: TopicBucketRow
  deckSchedulers: DeckSchedulerRow
  reviewKinds: ReviewKindRow
  imports: ImportRow
  media: MediaRow
  account: AccountRow
  deviceSettings: SettingRow
}

export type TableName = keyof TableRows
export type Row<T extends TableName> = TableRows[T]

export const tableNames: readonly TableName[] = [
  'settings',
  'shortcuts',
  'noteTypes',
  'notes',
  'cards',
  'decks',
  'presets',
  'topics',
  'reviews',
  'scheduleChanges',
  'interactions',
  'sessions',
  'materials',
  'highlights',
  'proposals',
  'schedules',
  'reviewBuckets',
  'deckCounts',
  'deckBuckets',
  'topicBuckets',
  'deckSchedulers',
  'reviewKinds',
  'imports',
  'media',
  'account',
  'deviceSettings',
]

/**
 * What a table holds, which decides what happens to its writes:
 * - `synced`: the user's data. Each row carries the HLC of its last write and syncs; the newest
 *   write of a row wins everywhere.
 * - `device`: this device's alone (its sessions, account, shortcuts, device settings). Never
 *   synced, never in a library file.
 * - `derived`: computed from synced rows on each device (schedules, counts, stats buckets, review
 *   kinds), so never synced either; `derive` keeps them in step and `rebuildDerived` recomputes them.
 */
export type TableKind = 'synced' | 'device' | 'derived'

export const tableKinds = {
  settings: 'synced',
  shortcuts: 'device',
  noteTypes: 'synced',
  notes: 'synced',
  cards: 'synced',
  decks: 'synced',
  presets: 'synced',
  topics: 'synced',
  reviews: 'synced',
  scheduleChanges: 'synced',
  interactions: 'device',
  sessions: 'device',
  materials: 'synced',
  highlights: 'synced',
  proposals: 'synced',
  schedules: 'derived',
  reviewBuckets: 'derived',
  deckCounts: 'derived',
  deckBuckets: 'derived',
  topicBuckets: 'derived',
  deckSchedulers: 'derived',
  reviewKinds: 'derived',
  imports: 'synced',
  media: 'synced',
  account: 'device',
  deviceSettings: 'device',
} as const satisfies Record<TableName, TableKind>

type KindOf<K extends TableKind> = {
  [T in TableName]: (typeof tableKinds)[T] extends K ? T : never
}[TableName]
export type SyncedTable = KindOf<'synced'>
export type DeviceTable = KindOf<'device'>
export type DerivedTable = KindOf<'derived'>

/**
 * The synced tables, parents before children: rows go to the server in this order, so a device
 * pulling a push usually meets a card's deck and note before the card. Nothing depends on it.
 */
export const syncedTables: readonly SyncedTable[] = [
  'settings',
  'noteTypes',
  'presets',
  'decks',
  'topics',
  'notes',
  'cards',
  'reviews',
  'scheduleChanges',
  'materials',
  'highlights',
  'media',
  'imports',
  'proposals',
]

export const isSynced = (table: TableName): table is SyncedTable => tableKinds[table] === 'synced'
export const isDerived = (table: TableName): table is DerivedTable =>
  tableKinds[table] === 'derived'

/**
 * Fields of a synced row that `derive` keeps in step with other rows (a card's copy of its note's
 * tags): not the row's own data. They change outside any step, so what a step changed is judged
 * without them (`ownFields`).
 */
export const derivedFields: { readonly [T in SyncedTable]?: readonly (keyof Row<T> & string)[] } = {
  cards: ['tags'],
}

/** A row without its derived fields (`derivedFields`); null stays null. */
export function ownFields(table: TableName, row: object | null): object | null {
  const fields = isSynced(table)
    ? (derivedFields[table] as readonly string[] | undefined)
    : undefined
  if (!row || !fields) return row
  const own: Record<string, unknown> = { ...row }
  for (const field of fields) delete own[field]
  return own
}

/**
 * A row a write changed: what it held before and after (null: no row). `hlc` is the write's for
 * a synced row (the run's, or the one it came with from the server); null otherwise.
 */
export interface RowChange<T extends TableName = TableName> {
  table: T
  id: string
  before: Row<T> | null
  after: Row<T> | null
  hlc: string | null
}

/** The fields backends index, for `where` lookups (every backend must support exactly these). */
export const tableIndexes = {
  notes: ['noteTypeId', 'source', 'importId'],
  cards: ['deckId', 'noteId'],
  decks: ['parentId'],
  topics: ['path'],
  reviews: ['cardId', 'sessionId', 'importId'],
  scheduleChanges: ['cardId', 'importId'],
  interactions: ['sessionId', 'cardId'],
  materials: ['topicId'],
  highlights: ['materialId'],
  media: ['name', 'importId'],
} as const satisfies { [T in TableName]?: readonly (keyof Row<T> & string)[] }

export type IndexedTable = keyof typeof tableIndexes
export type IndexedField<T extends IndexedTable> = (typeof tableIndexes)[T][number]

/**
 * Ordered indexes for `range` reads, by name: a numeric `field`, optionally after an equality
 * `prefix` field (a compound index). Every backend supports exactly these.
 */
export const tableRanges = {
  reviews: { at: { field: 'at' } },
  schedules: {
    due: { field: 'due' },
    deckDue: { prefix: 'deckId', field: 'due' },
    deckReview: { prefix: 'deckId', field: 'reviewDue' },
    deckLearning: { prefix: 'deckId', field: 'learningDue' },
    deckNew: { prefix: 'deckId', field: 'newOrder' },
    deckRecent: { prefix: 'deckId', field: 'recency' },
  },
  reviewBuckets: { start: { field: 'start' } },
  deckBuckets: { deckStart: { prefix: 'deckId', field: 'start' } },
  topicBuckets: { pathStart: { prefix: 'path', field: 'start' } },
} as const satisfies {
  [T in TableName]?: Record<
    string,
    { prefix?: keyof Row<T> & string; field: keyof Row<T> & string }
  >
}

export type RangedTable = keyof typeof tableRanges
export type RangeIndex<T extends RangedTable> = keyof (typeof tableRanges)[T] & string

/** Values an ordered index holds: numbers, or strings in code-unit order. */
export type RangeValue = number | string

export interface RangeOptions {
  /** The prefix field's value, for an index with a prefix. */
  prefix?: string
  /** Inclusive lower bound of the field. */
  from?: RangeValue
  /** Exclusive upper bound. */
  to?: RangeValue
  /** Resume after this row (the last of a previous page): many rows can share one value. */
  after?: { value: RangeValue; id: string }
  limit?: number
}

/** Whether `value` is in `[from, to)`; a bound left out is open. Null never is. */
export function inRange(value: unknown, from?: RangeValue, to?: RangeValue): boolean {
  return (
    (typeof value === 'number' || typeof value === 'string') &&
    (from === undefined || value >= from) &&
    (to === undefined || value < to)
  )
}

/** A number's digits complemented (0 ↔ 9), padded: a later value sorts first. */
const flipped = (value: number, digits: number) =>
  String(value)
    .padStart(digits, '0')
    .replace(/\d/g, (digit) => String(9 - Number(digit)))

/**
 * The `order.hlc` of cards `card.reposition` puts at the front of the new cards: shaped as an
 * HLC at time 0, so it comes before every run's, holding the run's own HLC with its digits
 * complemented, so a later repositioning comes before an earlier one. A valid HLC wherever one is
 * checked: the row syncs to devices that predate it, and they order it the same way.
 */
export function frontOrderHlc(runHlc: string): string {
  const { ms, counter, node } = parseHlc(runHlc)
  return formatHlc({
    ms: 0,
    counter: 0,
    node: `front.${flipped(ms, 15)}${flipped(counter, 5)}.${node}`,
  })
}

/** Read access to tables. Shared by every storage backend. */
export interface ReadTables {
  get<T extends TableName>(table: T, id: string): Promise<Row<T> | undefined>
  /**
   * The rows of these ids, in their order (undefined where there's none): one read, however
   * many, where a `get` each would cost a read each.
   */
  getMany<T extends TableName>(table: T, ids: readonly string[]): Promise<(Row<T> | undefined)[]>
  all<T extends TableName>(table: T): Promise<Row<T>[]>
  /** Rows whose indexed `field` equals `value` (tombstones included), without a table scan. */
  where<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    value: string | null,
  ): Promise<Row<T>[]>
  /**
   * `where` for each of `values`, in their order: one read for many (a deck's cards' reviews),
   * where a `where` each would cost a read each.
   */
  whereMany<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    values: readonly (string | null)[],
  ): Promise<Row<T>[][]>
  /**
   * Rows of an ordered index (`tableRanges`) whose field is in `[from, to)` (and whose prefix
   * field equals `prefix`), in order of the field, then id; rows where it's null are never
   * included. `after` and `limit` page through it. Costs what it returns, without a table scan.
   */
  range<T extends RangedTable>(
    table: T,
    index: RangeIndex<T>,
    options: RangeOptions,
  ): Promise<Row<T>[]>
}

/** Write access to tables. */
export interface WriteTables extends ReadTables {
  put<T extends TableName>(table: T, row: Row<T>): Promise<void>
  /** A `put` of each row, in one write where a `put` each would cost a write each. */
  putMany<T extends TableName>(table: T, rows: readonly Row<T>[]): Promise<void>
  delete<T extends TableName>(table: T, id: string): Promise<void>
}
