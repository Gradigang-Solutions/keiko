import { z } from 'zod'
import { CardCreated, CardRestored, NoteCreated, NoteRestored } from './content.ts'
import { defineEvent } from './define.ts'
import { ReviewRecorded, reviewData, scheduleChange, ScheduleChanged } from './review.ts'

const id = z.string().min(1)
const count = z.number().int().min(0)

/**
 * Imports (import.md §6). An import runs as steps, each its own command run: a setup step, then
 * media and notes in batches, then the finish. Until it finishes it can be aborted, which removes
 * what it brought; a finished import is ordinary data.
 */

/** What an import created that wasn't there before: an abort removes it if nothing else uses it. */
export const importCreated = z.object({
  noteTypes: z.array(id),
  decks: z.array(id),
  presets: z.array(id),
  topics: z.array(id),
})
export type ImportCreated = z.infer<typeof importCreated>

export const importTotals = z.object({ notes: count, cards: count, reviews: count, media: count })
export type ImportTotals = z.infer<typeof importTotals>

/** How far replayed due dates are from the source's: cards compared, within a day, furthest off. */
export const importDrift = z.object({
  compared: count,
  withinDay: count,
  furthest: z.array(z.object({ cardId: id, days: z.number() })),
})
export type ImportDrift = z.infer<typeof importDrift>

/** The setup step: the file, what it holds, what the setup created. Entity is the import. */
export const ImportStarted = defineEvent({
  type: 'ImportStarted',
  entity: 'import',
  schema: z.object({
    /** The uploaded package. */
    blobId: id,
    /** Its file name, to show. */
    name: z.string(),
    generation: z.enum(['legacy1', 'legacy2', 'latest']),
    /** The source decks chosen (Anki deck ids). */
    sourceDecks: z.array(z.number().int()),
    /** Where each source deck's cards go: its Keiko deck (one it made, or one of the same name). */
    decks: z.record(z.string(), id),
    /** What the file holds, for progress. */
    totals: importTotals,
    created: importCreated,
    startedAt: z.number(),
  }),
})

/**
 * A media or notes step done: what it covered, what it brought and created, and its cards'
 * drift. Media steps go by file index; notes steps by source note id (`from` null: the first).
 */
export const ImportStepDone = defineEvent({
  type: 'ImportStepDone',
  entity: 'import',
  schema: z.object({
    kind: z.enum(['media', 'notes']),
    from: z.number().int().nullable(),
    /** Where the next step starts; null when this kind is done. */
    next: z.number().int().nullable(),
    done: importTotals,
    created: importCreated,
    drift: importDrift,
    /**
     * Media steps: files kept under a name of their own because theirs holds other content
     * (source name → name), whether this step or an earlier import stored them.
     */
    renamed: z.record(z.string(), z.string()),
  }),
})

export const ImportFinished = defineEvent({
  type: 'ImportFinished',
  entity: 'import',
  schema: z.object({ at: z.number() }),
})

export const ImportAborted = defineEvent({
  type: 'ImportAborted',
  entity: 'import',
  schema: z.object({ at: z.number() }),
})

/**
 * An aborted import's history removed from a card: the reviews and schedule changes it brought,
 * carried so stats can take them back out. Entity is the card.
 */
export const ImportedHistoryRemoved = defineEvent({
  type: 'ImportedHistoryRemoved',
  entity: 'card',
  schema: z.object({
    importId: id,
    reviews: z.array(reviewData),
    changes: z.array(scheduleChange),
  }),
})

/**
 * A media file fields refer to by name, as in Anki's media folder. Entity id is derived from the
 * name. An import renames a file whose name is taken by other content (`sourceName` keeps the
 * name its fields use, rewritten as they're imported).
 */
const mediaFile = z.object({
  name: z.string().min(1),
  blobId: id,
  /** In bytes: small files come down in batches, chosen by it (server.md §5). */
  size: z.number().int().min(0),
  sourceName: z.string().min(1).optional(),
  importId: id.optional(),
})
export type MediaFile = z.infer<typeof mediaFile>

export const MediaAdded = defineEvent({
  type: 'MediaAdded',
  entity: 'media',
  schema: z.object({ media: mediaFile }),
})

export const MediaRemoved = defineEvent({
  type: 'MediaRemoved',
  entity: 'media',
  schema: z.object({ media: mediaFile }),
})

/** About how much row data an import batch event holds, in bytes of JSON (storage.md §4). */
export const BATCH_EVENT_BYTES = 1_000_000

/** The row events an import batch holds (`ImportBatchAdded`), with their schemas. */
const batchRowEvents = [
  NoteCreated,
  NoteRestored,
  CardCreated,
  CardRestored,
  ScheduleChanged,
  ReviewRecorded,
] as const
export type BatchRowType = (typeof batchRowEvents)[number]['type']
export const batchRowTypes: ReadonlySet<string> = new Set(batchRowEvents.map((event) => event.type))

/** A row of a batch: its row event's type, entity, position in the run (`meta.index`) and data. */
const rowOf = <const T extends string, S extends z.ZodType>(event: { type: T; schema: S }) =>
  z.object({
    type: z.literal(event.type),
    /** The entity the row is about (a note, a card). */
    id,
    /** Its position in the run, as the row event's `meta.index`: replays order by it. */
    index: count,
    data: event.schema,
  })

const batchRow = z.discriminatedUnion('type', [
  rowOf(NoteCreated),
  rowOf(NoteRestored),
  rowOf(CardCreated),
  rowOf(CardRestored),
  rowOf(ScheduleChanged),
  rowOf(ReviewRecorded),
])

/**
 * Many rows of an import in one event (storage.md §4): the notes, cards, reviews and schedule
 * changes a step brings, about a megabyte at most, instead of an event each. It stands for the
 * row events it holds, in order (`batchRows`): projecting it reaches the state projecting them
 * would, and projections may do it in bulk. Not undone (an import is aborted, by its import id).
 */
export const ImportBatchAdded = defineEvent({
  type: 'ImportBatchAdded',
  entity: 'import',
  schema: z.object({ rows: z.array(batchRow).min(1) }),
})
