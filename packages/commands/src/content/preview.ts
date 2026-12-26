import {
  cardSlots,
  mediaNamesIn,
  templateFieldNames,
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
import {
  problemsIn,
  tellProblems,
  type CardProblem,
  type ChangedRow,
  type Scope,
} from './problems.ts'
import { cardContents } from './render.ts'
import type { Renderer } from './renderer.ts'
import { itemsIn, through } from './asApplied.ts'
import { readCards, searchIn } from './cardQueries.ts'
import { searchQuery } from './search.ts'

const SHOWN = 6
const MAX_NOTES = 20
const MAX_CARDS = 5000
const TEXT = 500

const imageSizes = z.record(z.string(), z.tuple([z.number(), z.number()]))

export type ImageSizes = z.output<typeof imageSizes>

/** @public Named in the declarations emitted for what returns it. */
export interface PreviewCard {
  noteId: string
  card: string
  front: string
  back: string
  face: {
    card: Pick<CardRow, 'slot' | 'flag'>
    note: Pick<NoteRow, 'fields' | 'tags'>
    noteType: NoteType
    deckPath: string
  }
  files: Record<string, string>
}

/** @public Named in the declarations emitted for what returns it. */
export interface CardPreview {
  cards: PreviewCard[]
  problems: CardProblem[]
  cardsRead: number
  more?: true
  moreProblems?: number
  cardsChecked?: number
  notFound?: string[]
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
    query: searchQuery.optional(),
    picked: z
      .array(z.object({ noteId: entityId, card: z.string() }))
      .max(SHOWN)
      .optional(),
    imageSizes: imageSizes.optional(),
  })
  .refine((p) => p.proposalId || p.deckId || p.noteIds || p.query !== undefined || p.picked, {
    message: 'Give a proposalId, a deckId, noteIds or a query',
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
  matches: readonly CardRow[] | null,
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
  } else if (!deckId) for (const { noteId } of matches ?? []) byNote.set(noteId, undefined)
  const matched = matches && new Set(matches.map((card) => card.id))
  for (const [noteId, rows] of byNote) {
    if (found.length >= MAX_CARDS) return { found, more: true }
    const cards = await cardsOf(noteId, rows)
    found.push(...(matched ? cards.filter(({ row }) => matched.has(row.id)) : cards))
  }
  return { found, more: false }
}

const lengthOf = ({ note }: Candidate) =>
  Object.values(note.fields).reduce((total, value) => total + value.length, 0)

function bothWays(found: readonly Candidate[], shown: readonly Candidate[], room: number) {
  const names = new Map<string, string[]>()
  const waysOf = ({ note, noteType, row }: Candidate) => {
    const { template } = templateOf(noteType, row.slot)!
    const key = `${noteType.id}/${template.id}`
    if (!names.has(key)) {
      const used = new Set([
        ...templateFieldNames(template.front),
        ...templateFieldNames(template.back),
      ])
      names.set(
        key,
        noteType.fields.flatMap(({ id, name }) => (used.has(name) ? [id] : [])),
      )
    }
    return names
      .get(key)!
      .map((id) => `${key}/${id}/${(note.fields[id] ?? '').trim() === '' ? 'empty' : 'filled'}`)
  }
  const ways = new Map(found.map((candidate) => [candidate, waysOf(candidate)]))
  const missing = new Set([...ways.values()].flat())
  const see = (candidate: Candidate) => {
    for (const way of ways.get(candidate)!) missing.delete(way)
  }
  shown.forEach(see)
  const picked: Candidate[] = []
  while (missing.size > 0 && picked.length < room) {
    const adds = (candidate: Candidate) =>
      ways.get(candidate)!.filter((way) => missing.has(way)).length
    const best = found.reduce((most, next) => (adds(next) > adds(most) ? next : most))
    see(best)
    picked.push(best)
  }
  return picked
}

async function extremes(
  read: ReadTables,
  found: readonly Candidate[],
  sizes: ImageSizes,
): Promise<Candidate[]> {
  if (Object.keys(sizes).length === 0) return []
  const known = new Map(
    (await read.all('media')).flatMap((row) => {
      const size = row.deleted ? undefined : sizes[row.blobId]
      return size ? [[row.name.normalize('NFC'), size] as const] : []
    }),
  )
  const images = found.flatMap((candidate) => {
    const { note, noteType, row } = candidate
    const { template } = templateOf(noteType, row.slot)!
    const used = new Set(templateFieldNames(`${template.front}${template.back}`))
    const text = noteType.fields
      .flatMap(({ id, name }) => (used.has(name) ? [note.fields[id] ?? ''] : []))
      .join('\n')
    return [...mediaNamesIn(text)].flatMap((name) => {
      const size = known.get(name.normalize('NFC'))
      return size ? [{ candidate, size, drawn: /\.svg$/i.test(name) }] : []
    })
  })
  type Image = (typeof images)[number]
  const most = (from: readonly Image[], of: (size: Image['size']) => number) =>
    from.length === 0
      ? []
      : [from.reduce((best, next) => (of(next.size) > of(best.size) ? next : best)).candidate]
  return [
    ...most(images, ([width, height]) => width / height),
    ...most(images, ([width, height]) => height / width),
    ...most(
      images.filter(({ drawn }) => !drawn),
      ([width, height]) => -width * height,
    ),
  ]
}

function chosen(
  found: readonly Candidate[],
  problems: readonly CardProblem[],
  everyNote: boolean,
  shapes: readonly Candidate[],
): Candidate[] {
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
  const unique = (...cards: (Candidate | undefined)[]) => [
    ...new Set(cards.filter((card) => card !== undefined)),
  ]
  const first = groups.map((group, i) => {
    const { note } = shapes[i % shapes.length] ?? {}
    return group.find((candidate) => candidate.note === note) ?? group[0]
  })
  const seen = new Set(first.map((candidate) => candidate?.note))
  const unseen = shapes.filter(({ note }) => !seen.has(note))
  if (everyNote) {
    const picked = unique(...first, ...wrong).slice(0, SHOWN)
    const shown = new Set(picked.map(({ note }) => note.id))
    const missing = [...groupBy(found, ({ note }) => note.id)].flatMap(([id, cards], i) =>
      shown.has(id) ? [] : [cards[i % cards.length]],
    )
    return unique(...picked, ...missing)
  }
  const base = unique(...first, ...wrong)
  const kept =
    base.length <= SHOWN
      ? base
      : unique(...unique(...wrong).slice(0, SHOWN / 2), ...first).slice(0, SHOWN)
  const shaped = unique(...kept, ...unseen).slice(0, SHOWN)
  return unique(...shaped, ...bothWays(found, shaped, SHOWN - shaped.length), ...longest).slice(
    0,
    SHOWN,
  )
}

const FONT_FACE = /@font-face\s*\{[^{}]*\}/gi
const URL_NAME = /\burl\(\s*["']?([^"'()]+)/gi

const fontFiles = (css: string) =>
  [...css.matchAll(FONT_FACE)].flatMap(([rule]) =>
    [...rule.matchAll(URL_NAME)].map((match) => match[1]!.trim()),
  )

async function drawn(
  read: ReadTables,
  shown: readonly Candidate[],
  renderer: Renderer,
): Promise<PreviewCard[]> {
  if (shown.length === 0) return []
  const decks = new Map((await read.all('decks')).map((deck) => [deck.id, deck]))
  const contentOf = cardContents(read, decks, renderer)
  const hashes = new Map(
    (await read.all('media')).flatMap((row) =>
      row.deleted ? [] : [[row.name.normalize('NFC'), row.blobId] as const],
    ),
  )
  return Promise.all(
    shown.map(async ({ row, note, noteType, card }) => {
      const path = deckPath(decks, row.deckId)
      const content = await contentOf(row)
      const { front, back } = templateOf(noteType, row.slot)!.template
      const built = renderer.built({
        noteType,
        values: note.fields,
        slot: row.slot,
        tags: note.tags,
        deckPath: path,
        flag: row.flag,
      })
      const written = built
        ? [built.question, built.back]
        : [front, back, ...Object.values(note.fields)]
      const names = [...mediaNamesIn(written.join('\n')), ...fontFiles(noteType.css)]
      return {
        noteId: note.id,
        card,
        front: faceText(content.front, TEXT),
        back: faceText(content.back, TEXT),
        face: shownAlone(noteType, row.slot, note, path, row),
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

async function missingFiles(
  read: ReadTables,
  found: readonly Candidate[],
  renderer: Renderer,
): Promise<CardProblem[]> {
  const known = new Set(
    (await read.all('media')).flatMap((row) => (row.deleted ? [] : [row.name.normalize('NFC')])),
  )
  const missing = (names: Iterable<string>) =>
    [...names].filter((name) => !name.includes('{{') && !known.has(name.normalize('NFC')))
  const inNotes = new Map<string, string[]>()
  const { tell, told } = tellProblems()
  const say = (names: string) => `Neither in the library nor sent: ${names}`
  for (const { row, note, noteType } of found) {
    const { name, front, back } = templateOf(noteType, row.slot)!.template
    const at = { noteType, noteId: note.id, slot: row.slot }
    const byTemplate = missing(mediaNamesIn(`${front}\n${back}`))
    if (byTemplate.length > 0) tell({ say, names: byTemplate }, at, { template: name, own: false })
    const own = inNotes.get(note.id) ?? missing(await imagesShown(renderer, noteType, note.fields))
    inNotes.set(note.id, own)
    if (own.length > 0) tell({ say, names: own }, at)
  }
  return told()
}

const scopeOf = (found: readonly Candidate[]): Scope => ({
  types: [...new Map(found.map(({ noteType }) => [noteType.id, noteType])).values()]
    .filter((noteType) => !noteType.builtIn)
    .map((noteType) => ({ noteType, templates: noteType.templates, css: true })),
  notes: new Map(found.map(({ note }) => [note.id, null])),
})

function shownAlone(noteType: NoteType, slot: string, note: NoteRow, path: string, row: CardRow) {
  const { template } = templateOf(noteType, slot)!
  const written = `${template.front}\n${template.back}`
  const names = new Set([
    ...templateFieldNames(template.front),
    ...templateFieldNames(template.back),
  ])
  const fields = noteType.fields.filter((field) => names.has(field.name))
  const uses = (...special: string[]) =>
    new RegExp(`\\{\\{[^{}]*\\b(?:${special.join('|')})\\s*\\}\\}`).test(written)
  return {
    card: { slot, flag: uses('CardFlag') ? row.flag : null },
    note: {
      fields: Object.fromEntries(fields.map(({ id }) => [id, note.fields[id] ?? ''])),
      tags: uses('Tags') ? note.tags : [],
    },
    noteType: { ...noteType, fields, templates: [template] },
    deckPath: uses('Deck', 'Subdeck') ? path : '',
  }
}

async function preview(
  read: ReadTables,
  params: Params,
  drafts: readonly DraftItem[] | null,
  proposal: ProposalRow | null,
  ctx: QueryContext,
): Promise<CardPreview> {
  const changes = drafts?.flatMap((draft) => draft.changes) ?? null
  const matches = async (query: string) => {
    const within = drafts ? through(ctx, read) : ctx
    const itemsOf = proposal ? itemsIn(proposal, drafts ?? []) : undefined
    return searchIn(within, await readCards(within), query, itemsOf)
  }
  const { found, more } = await candidates(
    read,
    params,
    changes,
    params.query === undefined ? null : await matches(params.query),
  )
  if (params.picked)
    return { cards: await drawn(read, found, ctx.renderer), problems: [], cardsRead: found.length }
  const { problems: wrong = [], ...cut } = await problemsIn(read, scopeOf(found), ctx.renderer)
  const problems = [...wrong, ...(await missingFiles(read, found, ctx.renderer))]
  const seen = new Set(found.map(({ note }) => note.id))
  const notFound = (params.noteIds ?? []).filter((id) => !seen.has(id))
  const failed = (drafts ?? []).flatMap(({ itemId, error }) => {
    const item = proposal?.items.find((one) => one.itemId === itemId)
    return error ? [{ problem: `${item?.commandId} (${itemId}) can't be applied: ${error}` }] : []
  })
  return {
    cards: await drawn(
      read,
      chosen(
        found,
        problems,
        params.noteIds !== undefined,
        await extremes(read, found, params.imageSizes ?? {}),
      ),
      ctx.renderer,
    ),
    problems: [...failed.slice(0, SHOWN), ...problems],
    ...cut,
    ...(notFound.length > 0 ? { notFound } : {}),
    cardsRead: found.length,
    ...(more ? { more } : {}),
  }
}

async function run(params: Params, ctx: QueryContext): Promise<CardPreview> {
  if (!params.proposalId) return preview(ctx.store, params, null, null, ctx)
  const proposal = await ctx.store.get('proposals', params.proposalId)
  if (!proposal) throw new CommandError('notFound', `No proposal ${params.proposalId}`)
  if (proposal.status === 'pending')
    return ctx.inProposal(proposal, (read, drafts) => preview(read, params, drafts, proposal, ctx))
  if (proposal.status === 'applied') {
    if (!params.picked && !params.noteIds && params.query === undefined)
      throw new CommandError(
        'failed',
        `Proposal ${proposal.id} was applied: give the deckId, noteIds or a query, now in the library`,
      )
    return preview(ctx.store, params, null, null, ctx)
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
