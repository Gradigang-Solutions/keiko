import type { JsonValue, NoteType, PreviewChange, ReadTables } from '@keiko/core'
import { z } from 'zod'
import {
  defineCommand,
  type Batch,
  type BatchItem,
  type BatchProblem,
  type CommandContext,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  filesParam,
  imagesOf,
  imagesOfTemplates,
  imagesShown,
  missingOf,
  toldImages,
  unusedOf,
  withImages,
  type Images,
  type NoteFile,
} from './files.ts'
import { deckName, deckPaths } from './decks.ts'
import { entityId, requireNote, noteTypeOf, requireNoteType, topicPath } from './lookup.ts'
import { hasMedia } from './media.ts'
import { shownIn, valuesById } from './notes.ts'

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
          deck: deckName.optional(),
          noteTypeId: entityId.optional(),
          tags: z.array(topicPath).optional(),
        }),
      )
      .min(1),
    deckId: entityId.optional().describe('For the new notes that name none.'),
    deck: deckName
      .optional()
      .describe(
        'In place of deckId, here or in a note: a path (Europe::France). Each deck along it is found by name, or made in the same proposal.',
      ),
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
  { noteId, fields, deckId, deck, noteTypeId, tags }: Params['notes'][number] & { noteId: string },
  images: Images,
): Promise<{
  noteType: NoteType
  values: Record<string, string>
  files: NoteFile[]
  params: JsonValue | null
}> {
  const elsewhere = [
    ...(deckId || deck ? ['its deck with card.move'] : []),
    ...(noteTypeId ? ['its note type with note.type.set'] : []),
    ...(tags ? ['its tags with note.tags.update'] : []),
  ]
  if (elsewhere.length > 0)
    throw new CommandError(
      'failed',
      `A correction changes a note's fields only; change ${elsewhere.join(', ')}`,
    )
  const note = await requireNote(read, noteId)
  const noteType = await requireNoteType(read, note.noteTypeId)
  const { values, files } = await withImages(read, fields, images, shownIn(noteType, note))
  const held = await Promise.all(files.map(({ name }) => hasMedia(read, name)))
  const same =
    held.every(Boolean) &&
    Object.entries(valuesById(noteType, values)).every(
      ([id, value]) => (note.fields[id] ?? '') === value,
    )
  return {
    noteType,
    values,
    files,
    params: same ? null : { noteId, fields: values, ...filesParam(files) },
  }
}

async function expand(
  params: Params,
  ctx: Pick<CommandContext, 'store' | 'ids' | 'renderer'>,
  images: Images = imagesOf([]),
  idOf: (id: string) => string = (id) => id,
): Promise<Batch> {
  const read = ctx.store
  const batch: Batch = { calls: [], problems: [] }
  const place = () => params.notes.length + batch.calls.length
  const along = await deckPaths(ctx)
  const deckOf = async ({ deckId, deck }: Pick<Params, 'deckId' | 'deck'>) => {
    if (deckId && deck) throw new CommandError('failed', 'Give deckId or deck, not both')
    if (!deck) return deckId
    const found = await along(deck)
    for (const made of found.missing)
      batch.calls.push({ at: place(), commandId: 'deck.create', params: made })
    return found.deckId
  }
  const used = new Set<string>()
  const shown = new Set<string>()
  const use = (files: readonly NoteFile[]) => {
    for (const file of files) used.add(file.name)
  }
  const see = async (noteType: NoteType, fields: Record<string, string>) => {
    for (const name of await imagesShown(ctx.renderer, noteType, valuesById(noteType, fields)))
      shown.add(name)
  }
  const types = new Map<string, NoteType>()
  const corrected = new Map<string, number>()
  for (const [at, note] of params.notes.entries()) {
    try {
      if (note.noteId !== undefined) {
        const first = corrected.get(note.noteId)
        if (first !== undefined)
          throw new CommandError('failed', `The same note as notes.${first}: give it once`)
        corrected.set(note.noteId, at)
        const change = await correction(read, { ...note, noteId: note.noteId }, images)
        types.set(change.noteType.id, change.noteType)
        use(change.files)
        await see(change.noteType, change.values)
        if (change.params) batch.calls.push({ at, commandId: 'note.update', params: change.params })
        continue
      }
      const deckId = await deckOf(note.deckId || note.deck ? note : params)
      const noteTypeId = note.noteTypeId ?? params.noteTypeId
      const missing = [...(deckId ? [] : ['deck or deckId']), ...(noteTypeId ? [] : ['noteTypeId'])]
      if (!deckId || !noteTypeId)
        throw new CommandError('failed', `Needs ${missing.join(' and ')}, its own or the batch's`)
      const { values: fields, files } = await withImages(read, note.fields, images)
      use(files)
      const typeId = idOf(noteTypeId)
      const noteType = types.get(typeId) ?? (await noteTypeOf(read, typeId))
      if (noteType) {
        types.set(typeId, noteType)
        await see(noteType, fields)
      }
      batch.calls.push({
        at,
        commandId: 'note.create',
        params: {
          deckId,
          noteTypeId,
          fields,
          tags: note.tags ?? params.tags ?? [],
          ...filesParam(files),
        },
      })
    } catch (error) {
      if (!(error instanceof CommandError)) throw error
      batch.problems.push(problemOf(at, error))
    }
  }
  const inNotes = new Set(used)
  const kept = new Set<string>()
  for (const noteType of images.sent.length > 0 ? types.values() : []) {
    if (noteType.builtIn) continue
    const found = await imagesOfTemplates(read, noteType.templates, images, {
      replace: (file) => !inNotes.has(file.name),
    })
    for (const file of found.files) used.add(file.name)
    for (const name of found.kept) kept.add(name)
    const held = await Promise.all(found.files.map(({ name }) => hasMedia(read, name)))
    const needed = found.images.some(({ from, to }) => from !== to || images.isPending(to))
    if (needed || held.includes(false))
      batch.calls.push({
        at: place(),
        commandId: 'noteType.update',
        params: { noteTypeId: noteType.id, ...filesParam(found.files), images: found.images },
      })
  }
  const missing = await missingOf(read, images, shown)
  batch.told = {
    ...toldImages({
      unused: unusedOf(images, used, missing),
      missing,
      kept: [...kept],
    }),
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
  decksAdded?: number
  added: number
  changed: number
  unchanged?: number
  leftOut?: number
  cards?: number
  cardsRemoved?: number
  unusedImages?: string[]
  missingImages?: string[]
  keptInTemplates?: string[]
} {
  const noteIds = params.notes.map((note) => note.noteId ?? null)
  const ofNotes = items.filter((item) => item.at < params.notes.length)
  const decks = items.filter((item) => item.commandId === 'deck.create' && !item.leftOut).length
  const kept = ofNotes.filter((item) => !item.leftOut)
  const count = (change: 'made' | 'removed') =>
    kept.reduce((total, item) => total + cardsIn(item.preview, change), 0)
  for (const { at, params: made } of kept)
    noteIds[at] = (made as { noteId?: string }).noteId ?? noteIds[at] ?? null
  const changed = kept.filter((item) => item.commandId === 'note.update').length
  const known = !retried || kept.every((item) => item.preview.length > 0)
  return {
    noteIds,
    ...(decks > 0 ? { decksAdded: decks } : {}),
    added: kept.length - changed,
    changed,
    ...(retried
      ? { leftOut: ofNotes.length - kept.length }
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
  looks: true,
  impact: { kind: 'note' },
  batch: { expand, answer },
  async execute(params, ctx) {
    const { calls, problems } = await expand(params, ctx)
    const items: BatchItem[] = []
    const cardsOf = async (noteId: string) =>
      (await ctx.store.where('cards', 'noteId', noteId)).filter((card) => !card.deleted)
    for (const call of calls) {
      const corrected = (call.params as { noteId?: string }).noteId
      try {
        if (call.at >= params.notes.length) {
          await ctx.execute(call.commandId, call.params)
          items.push({ ...call, preview: [] })
          continue
        }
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
