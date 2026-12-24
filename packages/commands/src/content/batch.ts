import type { JsonValue, PreviewChange, ReadTables } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type Batch, type BatchItem, type BatchProblem } from '../define.ts'
import { CommandError } from '../errors.ts'
import { entityId, requireNote, requireNoteType, topicPath } from './lookup.ts'
import { valuesById } from './notes.ts'

const LISTED_PROBLEMS = 50
const LISTED_IDS = 50

const schema = z
  .object({
    notes: z
      .array(
        z.object({
          fields: z.record(z.string(), z.string()),
          noteId: entityId
            .optional()
            .describe(
              'To correct that note: only the fields given change, and the cards that remain keep their history.',
            ),
          deckId: entityId.optional(),
          noteTypeId: entityId.optional(),
          tags: z.array(topicPath).optional(),
        }),
      )
      .min(1),
    deckId: entityId.optional().describe('For the new notes that name none.'),
    noteTypeId: entityId.optional().describe('For the new notes that name none.'),
    tags: z.array(topicPath).optional().describe('For the new notes that give none.'),
  })
  .describe(
    "Adds and corrects many notes in one call, hundreds if need be: use it for more than a few. When a note can't work, nothing is written and every problem is listed by the note's place (notes.0 is the first): fix them and send the batch again.",
  )

type Params = z.output<typeof schema>

export function refusedBatch(problems: readonly BatchProblem[], total: number): CommandError {
  const lines = problems
    .toSorted((a, b) => a.at - b.at)
    .slice(0, LISTED_PROBLEMS)
    .map(({ at, message }) => `notes.${at}: ${message}`)
  const more = problems.length - lines.length
  return new CommandError(
    'failed',
    `Nothing was written: ${problems.length} problem${problems.length === 1 ? '' : 's'} in ${total} note${total === 1 ? '' : 's'}`,
    more > 0 ? [...lines, `and ${more} more`] : lines,
  )
}

export const problemOf = (at: number, error: CommandError): BatchProblem => ({
  at,
  message: [error.message, ...error.issues].join('; '),
})

async function correction(
  read: ReadTables,
  { noteId, fields, deckId, noteTypeId, tags }: Params['notes'][number] & { noteId: string },
): Promise<JsonValue | null> {
  const elsewhere = [
    ...(deckId ? ['its deck with card.move'] : []),
    ...(noteTypeId ? ['its note type with note.type.set'] : []),
    ...(tags ? ['its tags with note.tags.update'] : []),
  ]
  if (elsewhere.length > 0)
    throw new CommandError(
      'failed',
      `A correction changes a note's fields only; change ${elsewhere.join(', ')}`,
    )
  const note = await requireNote(read, noteId)
  const values = valuesById(await requireNoteType(read, note.noteTypeId), fields)
  const same = Object.entries(values).every(([id, value]) => (note.fields[id] ?? '') === value)
  return same ? null : { noteId, fields }
}

async function expand(params: Params, read: ReadTables): Promise<Batch> {
  const batch: Batch = { calls: [], problems: [] }
  const corrected = new Map<string, number>()
  for (const [at, note] of params.notes.entries()) {
    try {
      if (note.noteId !== undefined) {
        const first = corrected.get(note.noteId)
        if (first !== undefined)
          throw new CommandError('failed', `The same note as notes.${first}: give it once`)
        corrected.set(note.noteId, at)
        const change = await correction(read, { ...note, noteId: note.noteId })
        if (change) batch.calls.push({ at, commandId: 'note.update', params: change })
        continue
      }
      const deckId = note.deckId ?? params.deckId
      const noteTypeId = note.noteTypeId ?? params.noteTypeId
      const missing = [...(deckId ? [] : ['deckId']), ...(noteTypeId ? [] : ['noteTypeId'])]
      if (!deckId || !noteTypeId)
        throw new CommandError('failed', `Needs ${missing.join(' and ')}, its own or the batch's`)
      batch.calls.push({
        at,
        commandId: 'note.create',
        params: { deckId, noteTypeId, fields: note.fields, tags: note.tags ?? params.tags ?? [] },
      })
    } catch (error) {
      if (!(error instanceof CommandError)) throw error
      batch.problems.push(problemOf(at, error))
    }
  }
  return batch
}

const gone = (row: unknown) => row === null || (row as { deleted?: boolean }).deleted === true

const cardsIn = (preview: readonly PreviewChange[], change: 'made' | 'removed') =>
  preview.filter(
    ({ table, before, after }) =>
      table === 'cards' &&
      (change === 'made' ? gone(before) && !gone(after) : !gone(before) && gone(after)),
  ).length

function answer(
  params: Params,
  items: readonly BatchItem[],
  retried = false,
): {
  noteIds: (string | null)[]
  added: number
  changed: number
  unchanged?: number
  leftOut?: number
  cards?: number
  cardsRemoved?: number
} {
  const noteIds = params.notes.map((note) => note.noteId ?? null)
  const kept = items.filter((item) => !item.leftOut)
  const count = (change: 'made' | 'removed') =>
    kept.reduce((total, item) => total + cardsIn(item.preview, change), 0)
  for (const { at, params: made } of kept)
    noteIds[at] = (made as { noteId?: string }).noteId ?? noteIds[at] ?? null
  const changed = kept.filter((item) => item.commandId === 'note.update').length
  const known = !retried || kept.every((item) => item.preview.length > 0)
  return {
    noteIds,
    added: kept.length - changed,
    changed,
    ...(retried
      ? { leftOut: items.length - kept.length }
      : { unchanged: params.notes.filter((note) => note.noteId !== undefined).length - changed }),
    ...(known ? { cards: count('made'), cardsRemoved: count('removed') } : {}),
  }
}

const noteBatchWrite = defineCommand({
  id: 'note.batch.write',
  title: 'Write notes',
  schema,
  writes: true,
  ai: 'propose',
  impact: { kind: 'note' },
  batch: { expand: (params, ctx) => expand(params, ctx.store), answer },
  async execute(params, ctx) {
    const { calls, problems } = await expand(params, ctx.store)
    const items: BatchItem[] = []
    const cardsOf = async (noteId: string) =>
      (await ctx.store.where('cards', 'noteId', noteId)).filter((card) => !card.deleted)
    for (const call of calls) {
      const corrected = (call.params as { noteId?: string }).noteId
      try {
        const before = corrected ? await cardsOf(corrected) : []
        const made = (await ctx.execute(call.commandId, call.params)) as
          { noteId: string } | undefined
        const noteId = corrected ?? made!.noteId
        const after = await cardsOf(noteId)
        const without = (cards: typeof after, others: typeof after) =>
          cards.filter((card) => !others.some((other) => other.id === card.id))
        items.push({
          ...call,
          params: { noteId },
          preview: [
            ...without(after, before).map((card) => ({
              table: 'cards' as const,
              id: card.id,
              before: null,
              after: { ...card },
            })),
            ...without(before, after).map((card) => ({
              table: 'cards' as const,
              id: card.id,
              before: { ...card },
              after: null,
            })),
          ],
        })
      } catch (error) {
        if (!(error instanceof CommandError)) throw error
        problems.push(problemOf(call.at, error))
      }
    }
    if (problems.length > 0) throw refusedBatch(problems, params.notes.length)
    return answer(params, items)
  },
  forAi: ({ noteIds, ...counts }) =>
    noteIds.length > LISTED_IDS
      ? { ...counts, ids: 'proposal_get lists each change with its note, a page at a time' }
      : { noteIds, ...counts },
})

export const commands = [noteBatchWrite] as const
