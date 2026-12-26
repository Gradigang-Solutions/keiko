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
  asKept,
  filesNamed,
  filesOfTemplates,
  imagesShown,
  renamedOf,
  settled,
  toldImages,
  type NoteFile,
} from './files.ts'
import { deckName, deckPaths } from './decks.ts'
import { entityId, requireNote, noteTypeOf, requireNoteType, topicPath } from './lookup.ts'
import { mediaNameFor } from './media.ts'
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

const withFiles = (files: readonly NoteFile[]) => (files.length > 0 ? { files: [...files] } : {})

async function correction(
  read: ReadTables,
  { noteId, fields, deckId, deck, noteTypeId, tags }: Params['notes'][number] & { noteId: string },
  files: readonly NoteFile[],
): Promise<{ noteType: NoteType; params: JsonValue | null }> {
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
  const values = await asKept(read, valuesById(noteType, fields), files)
  const held = await Promise.all(files.map(({ name, hash }) => mediaNameFor(read, name, hash)))
  const same =
    held.every((file) => file.held) &&
    Object.entries(values).every(([id, value]) => (note.fields[id] ?? '') === value)
  return { noteType, params: same ? null : { noteId, fields, ...withFiles(files) } }
}

async function expand(
  params: Params,
  ctx: Pick<CommandContext, 'store' | 'ids'>,
  sent: readonly NoteFile[] = [],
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
  const available = new Map(sent.map((file) => [file.name, file]))
  const used = new Set<string>()
  const shown = new Set<string>()
  const see = (noteType: NoteType, fields: Record<string, string>) => {
    for (const name of imagesShown(noteType, valuesById(noteType, fields))) shown.add(name)
  }
  const types = new Map<string, NoteType>()
  const corrected = new Map<string, number>()
  for (const [at, note] of params.notes.entries()) {
    try {
      const sentWith = filesNamed(note.fields, available)
      for (const file of sentWith.files) used.add(file.name)
      const { values: fields, files } = await settled(read, sentWith.values, sentWith.files)
      if (note.noteId !== undefined) {
        const first = corrected.get(note.noteId)
        if (first !== undefined)
          throw new CommandError('failed', `The same note as notes.${first}: give it once`)
        corrected.set(note.noteId, at)
        const change = await correction(read, { ...note, noteId: note.noteId, fields }, files)
        types.set(change.noteType.id, change.noteType)
        see(change.noteType, sentWith.values)
        if (change.params) batch.calls.push({ at, commandId: 'note.update', params: change.params })
        continue
      }
      const deckId = await deckOf(note.deckId || note.deck ? note : params)
      const noteTypeId = note.noteTypeId ?? params.noteTypeId
      const missing = [...(deckId ? [] : ['deck or deckId']), ...(noteTypeId ? [] : ['noteTypeId'])]
      if (!deckId || !noteTypeId)
        throw new CommandError('failed', `Needs ${missing.join(' and ')}, its own or the batch's`)
      const noteType = types.get(noteTypeId) ?? (await noteTypeOf(read, noteTypeId))
      if (noteType) {
        types.set(noteTypeId, noteType)
        see(noteType, sentWith.values)
      }
      batch.calls.push({
        at,
        commandId: 'note.create',
        params: {
          deckId,
          noteTypeId,
          fields,
          tags: note.tags ?? params.tags ?? [],
          ...withFiles(files),
        },
      })
    } catch (error) {
      if (!(error instanceof CommandError)) throw error
      batch.problems.push(problemOf(at, error))
    }
  }
  const inNotes = new Set(used)
  const kept = new Set<string>()
  for (const noteType of types.values()) {
    if (noteType.builtIn) continue
    const files: NoteFile[] = []
    for (const { file, shows, taken, settled } of await filesOfTemplates(
      read,
      noteType.templates,
      sent,
    )) {
      if (shows === 'no') continue
      used.add(file.name)
      if (shows === 'renamed' || settled) continue
      if (taken && inNotes.has(file.name)) kept.add(file.name)
      else files.push(file)
    }
    if (files.length > 0)
      batch.calls.push({
        at: place(),
        commandId: 'noteType.update',
        params: { noteTypeId: noteType.id, files },
      })
  }
  const renamed = renamedOf(
    await Promise.all(
      sent
        .filter((file) => used.has(file.name))
        .map(async (file) => ({
          file,
          name: (await mediaNameFor(read, file.name, file.hash)).name,
        })),
    ),
  )
  const unknown = [...shown].filter((name) => !available.has(name))
  const known = new Set(
    unknown.length > 0
      ? (await read.all('media')).flatMap((row) => (row.deleted ? [] : [row.name.normalize('NFC')]))
      : [],
  )
  const unusedImages = [...available.keys()].filter((name) => !used.has(name))
  const missingImages = unknown.filter((name) => !known.has(name))
  batch.told = {
    ...toldImages({
      unused: unusedImages,
      missing: missingImages,
      renamed,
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
  renamedImages?: Record<string, string>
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
  batch: { expand: (params, ctx, files) => expand(params, ctx, files), answer },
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
