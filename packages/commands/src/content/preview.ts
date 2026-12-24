import {
  cardSlots,
  mediaNamesIn,
  renderCard,
  templateOf,
  type CardRow,
  type NoteRow,
  type NoteType,
  type ProposalRow,
  type ReadTables,
} from '@keiko/core'
import { z } from 'zod'
import { faceText } from '../ai/views.ts'
import { defineQuery, type DraftItem, type QueryContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { groupBy } from '../groupBy.ts'
import { imagesShown } from './files.ts'
import {
  cardsOfNote,
  deckPath,
  deckSubtree,
  entityId,
  liveDecks,
  noteTypeOf,
  requireNotes,
} from './lookup.ts'
import { cardProblems, type CardProblem, type ChangedRow } from './problems.ts'
import { cardContents } from './render.ts'

const SHOWN = 6
const MAX_NOTES = 20
const MAX_CARDS = 5000
const TEXT = 500

/** @public Named in the declarations emitted for what returns it. */
export interface PreviewCard {
  noteId: string
  /** Its template's name, or `c1` for a cloze: ids change when a proposal is worked out again. */
  card: string
  front: string
  back: string
  face: {
    card: Pick<CardRow, 'slot' | 'flag'>
    note: Pick<NoteRow, 'fields' | 'tags'>
    noteType: NoteType
    deckPath: string
  }
  /** The files it shows: the name it gives them, and their content's hash. */
  files: Record<string, string>
}

/** @public Named in the declarations emitted for what returns it. */
export interface CardPreview {
  cards: PreviewCard[]
  problems: CardProblem[]
  cardsRead: number
  more?: true
  closed?: 'discarded' | 'withdrawn'
}

interface Candidate {
  row: CardRow
  note: NoteRow
  noteType: NoteType
  card: string
}

const schema = z
  .object({
    proposalId: entityId.optional(),
    deckId: entityId.optional(),
    noteIds: z.array(entityId).min(1).max(MAX_NOTES).optional(),
    picked: z
      .array(z.object({ noteId: entityId, card: z.string() }))
      .max(SHOWN)
      .optional(),
  })
  .refine((p) => p.proposalId || p.deckId || p.noteIds || p.picked, {
    message: 'Give a proposalId, a deckId or noteIds',
  })
  .refine((p) => !(p.proposalId && p.deckId), {
    message: 'Give a proposalId or a deckId, not both',
  })

type Params = z.output<typeof schema>

function reader(read: ReadTables) {
  const types = new Map<string, Promise<NoteType | undefined>>()
  const typeOf = (id: string) => {
    if (!types.has(id)) types.set(id, noteTypeOf(read, id))
    return types.get(id)!
  }
  return async (noteId: string, rows?: readonly CardRow[]): Promise<Candidate[]> => {
    const note = await read.get('notes', noteId)
    const noteType = note && !note.deleted ? await typeOf(note.noteTypeId) : undefined
    if (!note || !noteType) return []
    const cards = rows ?? (await cardsOfNote(read, noteId))
    return cardSlots(noteType, note.fields).flatMap((slot) => {
      const row = cards.find((card) => card.slot === slot && !card.deleted)
      const card = noteType.kind === 'cloze' ? slot : templateOf(noteType, slot)?.template.name
      return row && card !== undefined ? [{ row, note, noteType, card }] : []
    })
  }
}

async function changedNotes(read: ReadTables, changes: readonly ChangedRow[]): Promise<string[]> {
  const ids = new Set<string>()
  for (const { table, id, after } of changes) {
    const row = after as { deleted?: boolean; noteId?: string } | null
    if (!row || row.deleted) continue
    if (table === 'notes') ids.add(id)
    if (table === 'cards' && row.noteId) ids.add(row.noteId)
    if (table === 'noteTypes')
      for (const note of await read.where('notes', 'noteTypeId', id))
        if (!note.deleted) ids.add(note.id)
  }
  return [...ids]
}

async function candidates(
  read: ReadTables,
  { deckId, noteIds, picked }: Params,
  changes: readonly ChangedRow[] | null,
): Promise<{ found: Candidate[]; more: boolean }> {
  const cardsOf = reader(read)
  const found: Candidate[] = []
  if (picked) {
    for (const { noteId, card } of picked)
      found.push(...(await cardsOf(noteId)).filter((candidate) => candidate.card === card))
    return { found, more: false }
  }
  const byNote = new Map<string, CardRow[] | undefined>()
  if (deckId) {
    const decks = await liveDecks(read)
    if (!decks.some((deck) => deck.id === deckId))
      throw new CommandError(
        'notFound',
        `No deck ${deckId} in the library. One that is only proposed is seen through its proposalId`,
      )
    for (const deck of deckSubtree(decks, deckId))
      for (const card of await read.where('cards', 'deckId', deck.id))
        if (!card.deleted) byNote.set(card.noteId, [...(byNote.get(card.noteId) ?? []), card])
  }
  if (noteIds) {
    if (!changes) await requireNotes(read, noteIds)
    for (const id of byNote.keys()) if (!noteIds.includes(id)) byNote.delete(id)
    if (!deckId) for (const id of noteIds) byNote.set(id, undefined)
  } else if (changes) {
    for (const id of await changedNotes(read, changes)) byNote.set(id, undefined)
  }
  for (const [noteId, rows] of byNote) {
    if (found.length >= MAX_CARDS) return { found, more: true }
    found.push(...(await cardsOf(noteId, rows)))
  }
  return { found, more: false }
}

const lengthOf = ({ note }: Candidate) =>
  Object.values(note.fields).reduce((total, value) => total + value.length, 0)

function chosen(found: readonly Candidate[], problems: readonly CardProblem[]): Candidate[] {
  if (found.length <= SHOWN) return [...found]
  const groups = [
    ...groupBy(found, ({ noteType, card }) =>
      JSON.stringify([noteType.id, noteType.kind === 'cloze' ? null : card]),
    ).values(),
  ]
  const wrong = groups.map((group) =>
    group.find(({ note, noteType, card }) =>
      problems.some(
        (problem) =>
          problem.noteType === noteType.name &&
          problem.noteIds?.includes(note.id) &&
          (problem.template === undefined ||
            noteType.kind === 'cloze' ||
            problem.template === card),
      ),
    ),
  )
  const longest = groups.map((group) =>
    group.reduce((most, next) => (lengthOf(next) > lengthOf(most) ? next : most)),
  )
  const all = [...groups.map((group) => group[0]), ...wrong, ...longest]
  return [...new Set(all.filter((card) => card !== undefined))].slice(0, SHOWN)
}

const FONT_FACE = /@font-face\s*\{[^{}]*\}/gi
const URL_NAME = /\burl\(\s*["']?([^"'()]+)/gi

const fontFiles = (css: string) =>
  [...css.matchAll(FONT_FACE)].flatMap(([rule]) =>
    [...rule.matchAll(URL_NAME)].map((match) => match[1]!.trim()),
  )

async function drawn(read: ReadTables, shown: readonly Candidate[]): Promise<PreviewCard[]> {
  if (shown.length === 0) return []
  const decks = new Map((await read.all('decks')).map((deck) => [deck.id, deck]))
  const contentOf = cardContents(read, decks)
  const hashes = new Map(
    (await read.all('media')).flatMap((row) =>
      row.deleted ? [] : [[row.name.normalize('NFC'), row.blobId] as const],
    ),
  )
  return Promise.all(
    shown.map(async ({ row, note, noteType, card }) => {
      const path = deckPath(decks, row.deckId)
      const content = await contentOf(row)
      const { question, back } = renderCard({
        noteType,
        values: note.fields,
        slot: row.slot,
        tags: note.tags,
        deckPath: path,
        flag: row.flag,
      })
      const names = [...mediaNamesIn(`${question}\n${back}`), ...fontFiles(noteType.css)]
      return {
        noteId: note.id,
        card,
        front: faceText(content.front, TEXT),
        back: faceText(content.back, TEXT),
        face: {
          card: { slot: row.slot, flag: row.flag },
          note: { fields: note.fields, tags: note.tags },
          noteType,
          deckPath: path,
        },
        files: Object.fromEntries(
          names.flatMap((name) => {
            const hash = hashes.get(name.normalize('NFC'))
            return hash ? [[name, hash]] : []
          }),
        ),
      }
    }),
  )
}

async function missingFiles(read: ReadTables, found: readonly Candidate[]): Promise<CardProblem[]> {
  const known = new Set(
    (await read.all('media')).flatMap((row) => (row.deleted ? [] : [row.name.normalize('NFC')])),
  )
  const missing = (names: Iterable<string>) =>
    [...names].filter((name) => !known.has(name.normalize('NFC')))
  const inNotes = new Map<string, string[]>()
  const seen = new Map<string, Set<string>>()
  const problems = new Map<string, CardProblem & { cards: number }>()
  const tell = (name: string, noteType: NoteType, template?: string) => {
    const key = JSON.stringify([name, noteType.id, template])
    const problem = problems.get(key) ?? {
      problem: `${name} is neither in the library nor sent`,
      noteType: noteType.name,
      ...(template === undefined ? {} : { template }),
      cards: 0,
    }
    problems.set(key, problem)
    problem.cards++
    return key
  }
  for (const { row, note, noteType } of found) {
    const { name, front, back } = templateOf(noteType, row.slot)!.template
    for (const file of missing(mediaNamesIn(`${front}\n${back}`))) tell(file, noteType, name)
    const own = inNotes.get(note.id) ?? missing(imagesShown(noteType, note.fields))
    inNotes.set(note.id, own)
    for (const file of own) {
      const key = tell(file, noteType)
      const ids = seen.get(key) ?? new Set()
      seen.set(key, ids.add(note.id))
    }
  }
  return [...problems].map(([key, problem]) => ({
    ...problem,
    ...(seen.has(key) ? { noteIds: [...seen.get(key)!].slice(0, 5) } : {}),
  }))
}

const asChanges = (found: readonly Candidate[]): ChangedRow[] => {
  const notes = new Map(found.map(({ note }) => [note.id, note]))
  const types = new Map(found.map(({ noteType }) => [noteType.id, noteType]))
  return [
    ...[...types].flatMap(([id, type]) =>
      type.builtIn ? [] : [{ table: 'noteTypes', id, before: type, after: type }],
    ),
    ...[...notes].map(([id, note]) => ({ table: 'notes', id, before: null, after: note })),
  ]
}

async function preview(
  read: ReadTables,
  params: Params,
  drafts: readonly DraftItem[] | null,
  proposal: ProposalRow | null,
): Promise<CardPreview> {
  const changes = drafts?.flatMap((draft) => draft.changes) ?? null
  const { found, more } = await candidates(read, params, changes)
  if (params.picked)
    return { cards: await drawn(read, found), problems: [], cardsRead: found.length }
  const { problems = [] } = await cardProblems(read, asChanges(found))
  problems.push(...(await missingFiles(read, found)))
  const failed = (drafts ?? []).flatMap(({ itemId, error }) => {
    const item = proposal?.items.find((one) => one.itemId === itemId)
    return error ? [{ problem: `${item?.commandId} (${itemId}) can't be applied: ${error}` }] : []
  })
  return {
    cards: await drawn(read, chosen(found, problems)),
    problems: [...failed, ...problems],
    cardsRead: found.length,
    ...(more ? { more } : {}),
  }
}

async function run(params: Params, ctx: QueryContext): Promise<CardPreview> {
  if (!params.proposalId) return preview(ctx.store, params, null, null)
  const proposal = await ctx.store.get('proposals', params.proposalId)
  if (!proposal) throw new CommandError('notFound', `No proposal ${params.proposalId}`)
  if (proposal.status === 'pending')
    return ctx.inProposal(proposal, (read, drafts) => preview(read, params, drafts, proposal))
  if (proposal.status === 'applied') {
    if (!params.picked && !params.noteIds)
      throw new CommandError(
        'failed',
        `Proposal ${proposal.id} was applied: give the deckId or noteIds, now in the library`,
      )
    return preview(ctx.store, params, null, null)
  }
  return {
    cards: [],
    problems: [],
    cardsRead: 0,
    closed: proposal.withdrawn ? 'withdrawn' : 'discarded',
  }
}

const cardPreviewGet = defineQuery({
  id: 'card.preview.get',
  title: 'Card preview',
  schema,
  ai: 'never',
  run,
})

export const queries = [cardPreviewGet] as const
