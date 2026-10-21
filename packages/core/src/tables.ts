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

export interface SettingRow {
  id: string
  value: JsonValue
}

export interface ShortcutRow {
  id: string
  keys: string
}

export type CardRow = {
  id: string
  deleted: boolean
  createdHlc: string
  createdPosition: number
  tags: string[]
  order?: { hlc: string; position: number }
} & CardSnapshot
export type NoteTypeRow = { id: string; deleted: boolean } & NoteTypeSnapshot
export type NoteRow = { id: string; deleted: boolean } & NoteSnapshot
export type DeckRow = { id: string; deleted: boolean } & DeckSnapshot
export type PresetRow = { id: string; deleted: boolean } & PresetSnapshot
export type TopicRow = { id: string; deleted: boolean; updatedAt: number } & TopicSnapshot

export type ReviewRow = { id: string; cardId: string; hlc: string; index: number } & Omit<
  ReviewData,
  'reviewId'
>
export type ScheduleChangeRow = { cardId: string } & ScheduledChange

export interface ScheduleRow {
  id: string
  deckId: string
  state: SchedulingState | null
  heldUntil: number | null
  due: number | null
  buriedUntil: number | null
  reviewDue: number | null
  learningDue: number | null
  /** Null while suspended or deleted, so the new-card index holds only cards the queue can take. */
  newOrder: string | null
  /** A review arriving after it extends the state one step instead of a full replay. */
  last: { hlc: string; index: number; id: string } | null
  lastAt: number | null
  /** Negated, so the earliest in the `deckRecent` index is the deck's latest. */
  recency: number | null
  counted: CardCount | null
  topics: string[]
}

export interface CardCount {
  deckId: string
  new: boolean
  mature: boolean
  tags: string[]
}

export interface DeckCountRow {
  id: string
  cards: number
  new: number
  mature: number
  tags: Record<string, number>
}

export interface DeckSchedulerRow {
  id: string
  params: string
}

export interface ReviewBucketRow {
  id: string
  start: number
  reviews: number
  durationMs: number
  counts: Record<string, Record<string, number>>
}

export type DeckBucketRow = ReviewBucketRow & { deckId: string }

export type TopicBucketRow = ReviewBucketRow & { path: string }

// A review row's `previousState` is the grading device's view, which offline grading or changed
// steps can make wrong; this is the replay's.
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

export interface SessionRow {
  id: string
  scope: ReviewScope
  queue: string[]
  startedAt: number
  custom?: CustomStudy | undefined
  endedAt: number | null
  revealed: { cardId: string; position: number; at: number } | null
}

export type MaterialRow = { id: string; deleted: boolean } & MaterialSnapshot
// `cardIds` is read, never written any more; left for older apps.
export type HighlightRow = { id: string; deleted: boolean; cardIds: string[] } & HighlightSnapshot

export interface ProposalRow {
  id: string
  status: 'pending' | 'applied' | 'discarded'
  source: {
    actor: 'ai' | 'mcp'
    chatId: string | null
    client?: string
    task?: string
  }
  items: ProposalItem[]
  createdAt: number
  closedAt: number | null
  withdrawn?: boolean
}

export interface ImportRow {
  id: string
  blobId: string
  name: string
  generation: 'legacy1' | 'legacy2' | 'latest'
  sourceDecks: number[]
  decks: Record<string, string>
  status: 'running' | 'finished' | 'aborted'
  startedHlc: string
  totals: ImportTotals
  done: ImportTotals
  steps: string[]
  next: { media: number | null; notes: number | null; notesDone: boolean }
  created: ImportCreated
  renamed: Record<string, string>
  startedAt: number
  endedAt: number | null
}

export type MediaRow = { id: string; deleted: boolean } & MediaFile

// `libraryUserId` is set by the first sign-in and kept after signing out, so another account
// can't take the library over.
export interface AccountRow {
  id: 'device'
  userId: string | null
  name: string | null
  email: string | null
  image: string | null
  libraryUserId: string | null
  offline: boolean
}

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

// Parents before children, so a pull usually meets a card's deck and note first. Nothing
// depends on it.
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

// Kept in step by `derive`, not the row's own data: what a step changed is judged without them.
const derivedFields: { readonly [T in SyncedTable]?: readonly (keyof Row<T> & string)[] } = {
  cards: ['tags'],
}

export function ownFields(table: TableName, row: object | null): object | null {
  const fields = isSynced(table)
    ? (derivedFields[table] as readonly string[] | undefined)
    : undefined
  if (!row || !fields) return row
  const own: Record<string, unknown> = { ...row }
  for (const field of fields) delete own[field]
  return own
}

export interface RowChange<T extends TableName = TableName> {
  table: T
  id: string
  before: Row<T> | null
  after: Row<T> | null
  hlc: string | null
}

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

export type RangeValue = number | string

export interface RangeOptions {
  prefix?: string
  from?: RangeValue
  to?: RangeValue
  after?: { value: RangeValue; id: string }
  limit?: number
}

export function inRange(value: unknown, from?: RangeValue, to?: RangeValue): boolean {
  return (
    (typeof value === 'number' || typeof value === 'string') &&
    (from === undefined || value >= from) &&
    (to === undefined || value < to)
  )
}

const flipped = (value: number, digits: number) =>
  String(value)
    .padStart(digits, '0')
    .replace(/\d/g, (digit) => String(9 - Number(digit)))

// An HLC at time 0 holding the run's HLC complemented: before every run's, a later
// repositioning before an earlier one, and valid on devices that predate it.
export function frontOrderHlc(runHlc: string): string {
  const { ms, counter, node } = parseHlc(runHlc)
  return formatHlc({
    ms: 0,
    counter: 0,
    node: `front.${flipped(ms, 15)}${flipped(counter, 5)}.${node}`,
  })
}

export interface ReadTables {
  get<T extends TableName>(table: T, id: string): Promise<Row<T> | undefined>
  getMany<T extends TableName>(table: T, ids: readonly string[]): Promise<(Row<T> | undefined)[]>
  all<T extends TableName>(table: T): Promise<Row<T>[]>
  where<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    value: string | null,
  ): Promise<Row<T>[]>
  whereMany<T extends IndexedTable>(
    table: T,
    field: IndexedField<T>,
    values: readonly (string | null)[],
  ): Promise<Row<T>[][]>
  range<T extends RangedTable>(
    table: T,
    index: RangeIndex<T>,
    options: RangeOptions,
  ): Promise<Row<T>[]>
}

export interface WriteTables extends ReadTables {
  put<T extends TableName>(table: T, row: Row<T>): Promise<void>
  putMany<T extends TableName>(table: T, rows: readonly Row<T>[]): Promise<void>
  delete<T extends TableName>(table: T, id: string): Promise<void>
}
