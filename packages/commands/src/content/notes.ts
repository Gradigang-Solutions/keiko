import { cardSlots, type NoteRow, type NoteType } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  cardsOfNote,
  entityId,
  highlightSource,
  newId,
  requireDeck,
  requireNote,
  requireNotes,
  requireNoteType,
  topicPath,
  unlessDeleted,
} from './lookup.ts'
import { noteProblems } from './checks.ts'
import { searchQuery } from './search.ts'
import {
  countOf,
  firstOf,
  firstSpan,
  inFirstOrder,
  proposable,
  selectedCards,
  selectionView,
  type Selection,
} from './selection.ts'
import { ensureTopics } from './topics.ts'
import { createCard, markDeleted } from './writes.ts'

const noteIdList = z.array(entityId).min(1)
const tagList = z.array(topicPath)
/** Field values by field name (case-insensitive), as templates and people name them. */
const fieldValues = z.record(z.string(), z.string())

const lower = (name: string) => name.trim().toLowerCase()

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)]
}

/** Values by field id, from values by field name; a name the note type doesn't have is refused. */
export function valuesById(
  noteType: NoteType,
  byName: Readonly<Record<string, string>>,
): Record<string, string> {
  const values: Record<string, string> = {}
  for (const [name, value] of Object.entries(byName)) {
    const field = noteType.fields.find((f) => f.name.toLowerCase() === name.trim().toLowerCase())
    if (!field) {
      throw new CommandError('failed', `${noteType.name} has no field "${name}"`)
    }
    values[field.id] = value
  }
  return values
}

/**
 * A new card's id: `<noteId>.<slot>`, so a note's first cards always get the same ids (a retried
 * create, an import run again, a re-created note). If a card of the note ever had that id
 * (`taken`), the new one is a different card with a generated id: the old one keeps its history
 * for an undo.
 */
function cardIdFor(
  ctx: CommandContext,
  noteId: string,
  slot: string,
  taken: readonly { id: string }[],
): string {
  const id = `${noteId}.${slot}`
  if (!taken.some((card) => card.id === id)) return id
  return `${id}.${ctx.ids.next()}`
}

/**
 * Brings a note's cards in line with what its note type makes of its values: creates the missing
 * ones (in `deckId`, or the deck of the note's first card) and, unless `keep`, deletes those its
 * values no longer make. Refuses to leave a note without cards.
 */
export async function reconcileCards(
  ctx: CommandContext,
  note: Pick<NoteRow, 'id' | 'fields'>,
  noteType: NoteType,
  options: { deckId?: string; keep?: boolean; recreated?: boolean } = {},
): Promise<string[]> {
  const slots = cardSlots(noteType, note.fields)
  const all = await ctx.store.where('cards', 'noteId', note.id)
  const live = all.filter((card) => !card.deleted)
  if (slots.length === 0 && !(options.keep && live.length > 0)) {
    throw new CommandError(
      'failed',
      noteType.kind === 'cloze'
        ? 'A cloze note needs at least one {{c1::…}} deletion'
        : `This ${noteType.name} note would have no card: fill in a field its cards show`,
    )
  }
  if (!options.keep) {
    for (const card of live) {
      if (!slots.includes(card.slot)) await markDeleted(ctx.store, 'cards', card)
    }
  }
  const deckId = options.deckId ?? live[0]?.deckId
  const created: string[] = []
  for (const slot of slots) {
    if (live.some((card) => card.slot === slot)) continue
    if (!deckId) throw new CommandError('failed', `Note ${note.id} has no deck to add cards to`)
    const id = cardIdFor(ctx, note.id, slot, options.recreated ? live : all)
    created.push(id)
    await createCard(
      ctx,
      id,
      {
        noteId: note.id,
        deckId,
        slot,
        flag: null,
        suspended: false,
        buriedUntil: null,
        createdAt: ctx.clock.now(),
      },
      { position: ctx.clock.order() },
    )
  }
  return created
}

export const noteCreate = defineCommand({
  id: 'note.create',
  title: 'New note',
  schema: z.object({
    deckId: entityId,
    noteTypeId: entityId,
    fields: fieldValues,
    tags: tagList,
    /**
     * Chosen by the caller to make retries safe; its cards get `<noteId>.<slot>` ids, so later
     * changes (or proposal items) can refer to them. Generated otherwise.
     */
    noteId: newId.optional(),
    /** Where the note came from, e.g. "Make card" on a document highlight. */
    source: z.object({ highlightId: entityId }).optional(),
  }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'note', creates: 'notes' },
  keys: 'Mod+Enter',
  keysScope: 'cardForm',
  async execute({ deckId, noteTypeId, fields, tags, source, noteId: requested }, ctx) {
    if (requested) {
      const made = await ctx.store.get('notes', requested)
      if (made && !made.deleted) {
        const cards = await cardsOfNote(ctx.store, requested)
        return { noteId: requested, cardIds: cards.map((card) => card.id), createdTopicIds: [] }
      }
    }
    await requireDeck(ctx.store, deckId)
    if (source) {
      const highlight = await ctx.store.get('highlights', source.highlightId)
      if (!highlight || highlight.deleted) {
        throw new CommandError('notFound', `No highlight ${source.highlightId}`)
      }
    }
    const noteType = await requireNoteType(ctx.store, noteTypeId)
    const values = valuesById(noteType, fields)
    const noteTags = unique(tags).toSorted()
    const createdTopicIds = await ensureTopics(ctx, noteTags)
    const noteId = requested ?? ctx.ids.next()
    // A note made again (a create retried after it was deleted): its cards come back under ids
    // of their own.
    const recreated = (await ctx.store.get('notes', noteId))?.deleted === true
    await ctx.store.put('notes', {
      id: noteId,
      deleted: false,
      noteTypeId: noteType.id,
      fields: values,
      tags: noteTags,
      // The note names its highlight; the highlight's cards are read from the notes
      // (`highlightCards`), so they never go stale.
      source: source ? highlightSource(source.highlightId) : null,
      createdAt: ctx.clock.now(),
    })
    const cardIds = await reconcileCards(ctx, { id: noteId, fields: values }, noteType, {
      deckId,
      recreated,
    })
    return { noteId, cardIds, createdTopicIds }
  },
  checkProposal: async (_params, result, read) => (result ? noteProblems(read, result.noteId) : []),
})

export const noteUpdate = defineCommand({
  id: 'note.update',
  title: 'Save note',
  schema: z
    .object({ noteId: entityId, fields: fieldValues })
    .refine((p) => Object.keys(p.fields).length > 0, 'Nothing to update'),
  writes: true,
  ai: 'propose',
  impact: { kind: 'note' },
  async execute({ noteId, fields }, ctx) {
    const note = await requireNote(ctx.store, noteId)
    const noteType = await requireNoteType(ctx.store, note.noteTypeId)
    const changes: Record<string, string> = {}
    for (const [id, value] of Object.entries(valuesById(noteType, fields))) {
      if ((note.fields[id] ?? '') !== value) changes[id] = value
    }
    if (Object.keys(changes).length === 0) return
    await ctx.store.put('notes', { ...note, fields: { ...note.fields, ...changes } })
    // New cloze numbers or newly filled templates add cards; gone ones remove theirs.
    await reconcileCards(ctx, { id: noteId, fields: { ...note.fields, ...changes } }, noteType)
  },
  checkProposal: ({ noteId }, _result, read) => noteProblems(read, noteId),
})

/**
 * The notes a query's cards belong to, and those cards: with `first`, the first count notes in its
 * order (position by default), each note at its first card's place.
 */
async function queriedNotes(ctx: CommandContext, query: string, first: Selection['first']) {
  const view = await selectionView(ctx)
  const found = await selectedCards(ctx, { query }, { view })
  if (!first) {
    return { cards: found, noteIds: [...new Set(found.map((card) => card.noteId))], span: '' }
  }
  // Each note at its first card's place, in the order asked.
  const seen = new Set<string>()
  const ordered = (await inFirstOrder(ctx, view, found, first.sort)).filter(
    (card) => !seen.has(card.noteId) && seen.add(card.noteId),
  )
  const noteIds = ordered.slice(0, first.count).map((card) => card.noteId)
  const kept = new Set(noteIds)
  return {
    cards: found.filter((card) => kept.has(card.noteId)),
    noteIds,
    span: await firstSpan(ctx, view, ordered, first.count),
  }
}

export const noteTagsUpdate = defineCommand({
  id: 'note.tags.update',
  title: 'Retag notes',
  schema: z
    .object({
      noteIds: noteIdList.optional(),
      query: searchQuery
        .optional()
        .describe(
          `Instead of noteIds: the notes of the cards this search finds. Proposed, it's resolved at once to the notes it finds then: the user accepts exactly those. ${searchQuery.description}`,
        ),
      first: firstOf('notes'),
      add: tagList.optional(),
      remove: tagList.optional(),
      set: tagList.optional(),
    })
    .refine((p) => p.set === undefined || (p.add === undefined && p.remove === undefined), {
      message: 'Use either set, or add and remove',
    })
    .refine(
      (p) => p.set !== undefined || p.add !== undefined || p.remove !== undefined,
      'Nothing to update',
    )
    .refine((p) => (p.noteIds === undefined) !== (p.query === undefined), {
      message: 'Name the notes (noteIds) or search for their cards (query): one of the two',
    })
    .refine((p) => p.first === undefined || p.query !== undefined, {
      message: 'first goes with query',
    })
    .describe(
      "Tags are topics (a::b nests b under a): adding a tag no note has yet creates its topic, which the reply names (createdTopicIds); removing a topic's last use removes the topic, unless it keeps material, a summary, a title or a pin.",
    ),
  writes: true,
  ai: 'propose',
  impact: { kind: 'retag' },
  // A query becomes the notes of the cards it finds now.
  async freeze({ query, first, ...params }, ctx) {
    if (query === undefined) return { params }
    const { cards, noteIds, span } = await queriedNotes(ctx, query, first)
    proposable(cards, query)
    return {
      params: { ...params, noteIds },
      summary: `The query matched ${countOf(cards.length, 'card')}, of ${countOf(noteIds.length, 'note')}${first ? ` (its first ${countOf(first.count, 'note')})` : ''}.${span}`,
    }
  },
  async execute({ noteIds, query, first, add = [], remove = [], set }, ctx) {
    const ids = noteIds ?? (await queriedNotes(ctx, query ?? '', first)).noteIds
    const notes = await requireNotes(ctx.store, ids)
    const changes = notes.map((note) => {
      const target = set
        ? unique(set)
        : unique([...note.tags.filter((tag) => !remove.includes(tag)), ...add])
      return {
        note,
        add: target.filter((tag) => !note.tags.includes(tag)),
        remove: note.tags.filter((tag) => !target.includes(tag)),
      }
    })
    const createdTopicIds = await ensureTopics(ctx, unique(changes.flatMap((change) => change.add)))
    for (const { note, add: added, remove: removed } of changes) {
      if (added.length === 0 && removed.length === 0) continue
      // Tags are a set, kept sorted.
      const tags = unique([...note.tags.filter((tag) => !removed.includes(tag)), ...added])
      await ctx.store.put('notes', { ...note, tags: tags.toSorted() })
    }
    return { createdTopicIds }
  },
})

/** Deletes a note's live cards, then the note (its reviews stay, and count in stats). */
export async function deleteNote(ctx: CommandContext, note: NoteRow) {
  for (const card of await cardsOfNote(ctx.store, note.id)) {
    await markDeleted(ctx.store, 'cards', card)
  }
  await markDeleted(ctx.store, 'notes', note)
}

export const noteDelete = defineCommand({
  id: 'note.delete',
  title: 'Delete notes',
  schema: z.object({ noteIds: noteIdList }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ noteIds }, ctx) {
    for (const id of new Set(noteIds)) {
      const note = await unlessDeleted(ctx.store, 'notes', id)
      if (note) await deleteNote(ctx, note)
    }
  },
})

/**
 * Which old item (field, template) each new one takes, by new id: the explicit map first (null:
 * none), then the same name (`byName`), then the same position; an old item is taken once.
 */
function match(
  olds: readonly { id: string; name: string }[],
  news: readonly { id: string; name: string }[],
  explicit: Readonly<Record<string, string | null>>,
  missing: (name: string) => string,
  byName: boolean,
): Map<string, string> {
  const taken = new Map<string, string>()
  const used = new Set<string>()
  const decided = new Set<string>()
  const take = (item: { id: string }, old: { id: string }) => {
    taken.set(item.id, old.id)
    used.add(old.id)
    decided.add(item.id)
  }
  for (const item of news) {
    const entry = Object.entries(explicit).find(([name]) => lower(name) === lower(item.name))
    if (!entry) continue
    decided.add(item.id)
    if (entry[1] === null) continue
    const old = olds.find((o) => lower(o.name) === lower(entry[1]!))
    if (!old) throw new CommandError('failed', missing(entry[1]))
    if (used.has(old.id)) throw new CommandError('failed', `"${old.name}" is mapped twice`)
    take(item, old)
  }
  if (byName) {
    for (const item of news) {
      if (decided.has(item.id)) continue
      const old = olds.find((o) => !used.has(o.id) && lower(o.name) === lower(item.name))
      if (old) take(item, old)
    }
  }
  for (const [i, item] of news.entries()) {
    if (decided.has(item.id)) continue
    const old = olds[i]
    if (old && !used.has(old.id)) take(item, old)
  }
  return taken
}

export const noteTypeSet = defineCommand({
  id: 'note.type.set',
  title: 'Change note type',
  schema: z.object({
    /** The notes, all of one note type: the maps name its fields and templates. */
    noteIds: noteIdList,
    noteTypeId: entityId,
    /**
     * New field name → the old field whose value it takes (null: empty). Unmapped fields take
     * the old field with the same name, else the one at the same position.
     */
    fieldMap: z.record(z.string(), z.string().nullable()).optional(),
    /**
     * New template name → the old template whose card (and history) it takes over (null: a new
     * card). Unmapped templates take the old one at the same position. Cloze to cloze keeps the
     * cards of each cloze number.
     */
    templateMap: z.record(z.string(), z.string().nullable()).optional(),
  }),
  writes: true,
  ai: 'propose',
  async execute({ noteIds, noteTypeId, fieldMap = {}, templateMap = {} }, ctx) {
    const notes = []
    for (const noteId of new Set(noteIds)) notes.push(await requireNote(ctx.store, noteId))
    // Those already of the type change nothing (a repeat).
    const changing = notes.filter((note) => note.noteTypeId !== noteTypeId)
    if (changing.length === 0) return
    if (new Set(changing.map((note) => note.noteTypeId)).size > 1) {
      throw new CommandError(
        'failed',
        'These notes have different note types: change one note type at a time',
      )
    }
    const from = await requireNoteType(ctx.store, changing[0]!.noteTypeId)
    const to = await requireNoteType(ctx.store, noteTypeId)
    // Each old field gives its value to one new field at most.
    const fieldSources = match(
      from.fields,
      to.fields,
      fieldMap,
      (name) => `${from.name} has no field "${name}"`,
      true,
    )
    // Which old card each new slot takes over (each old card goes to one slot at most).
    const templateSources =
      from.kind === 'normal' && to.kind === 'normal'
        ? match(
            from.templates,
            to.templates,
            templateMap,
            (name) => `${from.name} has no card template "${name}"`,
            false,
          )
        : []
    for (const note of changing) {
      const fields: Record<string, string> = {}
      for (const [toId, fromId] of fieldSources) {
        const value = note.fields[fromId]
        if (value) fields[toId] = value
      }
      const cards = await cardsOfNote(ctx.store, note.id)
      const takeover = new Map<string, string>()
      for (const [toId, fromId] of templateSources) takeover.set(fromId, toId)
      if (from.kind === 'cloze' && to.kind === 'cloze') {
        for (const card of cards) takeover.set(card.slot, card.slot)
      }
      await ctx.store.put('notes', { ...note, noteTypeId: to.id, fields })
      const deckId = cards[0]?.deckId
      for (const card of cards) {
        const slot = takeover.get(card.slot)
        if (slot === undefined) await markDeleted(ctx.store, 'cards', card)
        else if (slot !== card.slot) await ctx.store.put('cards', { ...card, slot })
      }
      await reconcileCards(ctx, { id: note.id, fields }, to, deckId ? { deckId } : {})
    }
  },
})
