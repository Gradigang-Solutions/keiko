import { cardSlots, type NoteRow, type NoteType } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { undoByRevert } from '../undo.ts'
import {
  cardSnapshotOf,
  cardsOfNote,
  entityId,
  newId,
  noteSnapshotOf,
  requireDeck,
  requireNote,
  requireNotes,
  requireNoteType,
  topicPath,
  unlessDeleted,
} from './lookup.ts'
import { noteProblem } from './checks.ts'
import { ensureTopics } from './topics.ts'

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
 * create, an import run again, a re-created note's redo). If a card of the note ever had that id
 * (`taken`), the new one is a different card with a generated id: the old one keeps its history
 * for an undo. Generated ids are recorded with the run, so a replay or a redo gets the same one,
 * whatever arrived from other devices meanwhile.
 */
function cardIdFor(
  ctx: CommandContext,
  noteId: string,
  slot: string,
  taken: readonly { id: string }[],
): string {
  const id = `${noteId}.${slot}`
  if (!taken.some((card) => card.id === id)) return id
  return `${id}.${ctx.ids.next(`card:${noteId}:${slot}`)}`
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
      if (!slots.includes(card.slot)) {
        await ctx.store.emit('CardDeleted', card.id, { card: cardSnapshotOf(card) })
      }
    }
  }
  const deckId = options.deckId ?? live[0]?.deckId
  const created: string[] = []
  for (const slot of slots) {
    if (live.some((card) => card.slot === slot)) continue
    if (!deckId) throw new CommandError('failed', `Note ${note.id} has no deck to add cards to`)
    const id = cardIdFor(ctx, note.id, slot, options.recreated ? live : all)
    created.push(id)
    await ctx.store.emit('CardCreated', id, {
      position: ctx.clock.order(),
      card: {
        noteId: note.id,
        deckId,
        slot,
        flag: null,
        suspended: false,
        buriedUntil: null,
        createdAt: ctx.clock.now(),
      },
    })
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
  flags: ['S', 'U', 'P'],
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
    const noteType = await requireNoteType(ctx.store, noteTypeId)
    const values = valuesById(noteType, fields)
    const noteTags = unique(tags).toSorted()
    const createdTopicIds = await ensureTopics(ctx, noteTags)
    const noteId = requested ?? ctx.ids.next('note')
    // A note made again (a redo of its creation): its cards come back under their own ids.
    const recreated = (await ctx.store.get('notes', noteId))?.deleted === true
    await ctx.store.emit('NoteCreated', noteId, {
      note: {
        noteTypeId: noteType.id,
        fields: values,
        tags: noteTags,
        source: null,
        createdAt: ctx.clock.now(),
      },
    })
    const cardIds = await reconcileCards(ctx, { id: noteId, fields: values }, noteType, {
      deckId,
      recreated,
    })
    if (source) {
      const highlight = await ctx.store.get('highlights', source.highlightId)
      if (!highlight || highlight.deleted) {
        throw new CommandError('notFound', `No highlight ${source.highlightId}`)
      }
      for (const cardId of cardIds) {
        await ctx.store.emit('HighlightCardLinked', source.highlightId, { cardId, linked: true })
      }
    }
    return { noteId, cardIds, createdTopicIds }
  },
  checkProposal: async (_params, result, read) =>
    result ? noteProblem(read, result.noteId) : null,
  undo: undoByRevert,
})

export const noteUpdate = defineCommand({
  id: 'note.update',
  title: 'Edit note',
  schema: z
    .object({ noteId: entityId, fields: fieldValues })
    .refine((p) => Object.keys(p.fields).length > 0, 'Nothing to update'),
  flags: ['S', 'U', 'P'],
  keys: 'Mod+S',
  keysScope: 'cardEditor',
  async execute({ noteId, fields }, ctx) {
    const note = await requireNote(ctx.store, noteId)
    const noteType = await requireNoteType(ctx.store, note.noteTypeId)
    const changes: Record<string, string> = {}
    const previous: Record<string, string> = {}
    for (const [id, value] of Object.entries(valuesById(noteType, fields))) {
      if ((note.fields[id] ?? '') === value) continue
      changes[id] = value
      previous[id] = note.fields[id] ?? ''
    }
    if (Object.keys(changes).length === 0) return
    await ctx.store.emit('NoteFieldsUpdated', noteId, { fields: changes, previous })
    // New cloze numbers or newly filled templates add cards; gone ones remove theirs.
    await reconcileCards(ctx, { id: noteId, fields: { ...note.fields, ...changes } }, noteType)
  },
  checkProposal: ({ noteId }, _result, read) => noteProblem(read, noteId),
  undo: undoByRevert,
})

export const noteTagsUpdate = defineCommand({
  id: 'note.tags.update',
  title: 'Retag notes',
  schema: z
    .object({
      noteIds: noteIdList,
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
    ),
  flags: ['S', 'U', 'P'],
  async execute({ noteIds, add = [], remove = [], set }, ctx) {
    const notes = await requireNotes(ctx.store, noteIds)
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
    for (const change of changes) {
      if (change.add.length === 0 && change.remove.length === 0) continue
      await ctx.store.emit('NoteTagsChanged', change.note.id, {
        add: change.add,
        remove: change.remove,
      })
    }
    return { createdTopicIds }
  },
  undo: undoByRevert,
})

/** Deletes a note's live cards, then the note (its reviews stay, and count in stats). */
export async function deleteNote(ctx: CommandContext, note: NoteRow) {
  for (const card of await cardsOfNote(ctx.store, note.id)) {
    await ctx.store.emit('CardDeleted', card.id, { card: cardSnapshotOf(card) })
  }
  await ctx.store.emit('NoteDeleted', note.id, { note: noteSnapshotOf(note) })
}

export const noteDelete = defineCommand({
  id: 'note.delete',
  title: 'Delete notes',
  schema: z.object({ noteIds: noteIdList }),
  flags: ['S', 'U', 'D'],
  async execute({ noteIds }, ctx) {
    for (const id of new Set(noteIds)) {
      const note = await unlessDeleted(ctx.store, 'notes', id)
      if (note) await deleteNote(ctx, note)
    }
  },
  undo: undoByRevert,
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
    noteId: entityId,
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
  flags: ['S', 'U', 'P'],
  async execute({ noteId, noteTypeId, fieldMap = {}, templateMap = {} }, ctx) {
    const note = await requireNote(ctx.store, noteId)
    if (note.noteTypeId === noteTypeId) return
    const from = await requireNoteType(ctx.store, note.noteTypeId)
    const to = await requireNoteType(ctx.store, noteTypeId)
    // Each old field gives its value to one new field at most.
    const fieldSources = match(
      from.fields,
      to.fields,
      fieldMap,
      (name) => `${from.name} has no field "${name}"`,
      true,
    )
    const fields: Record<string, string> = {}
    for (const [toId, fromId] of fieldSources) {
      const value = note.fields[fromId]
      if (value) fields[toId] = value
    }
    // Which old card each new slot takes over (each old card goes to one slot at most).
    const takeover = new Map<string, string>()
    if (from.kind === 'normal' && to.kind === 'normal') {
      const templateSources = match(
        from.templates,
        to.templates,
        templateMap,
        (name) => `${from.name} has no card template "${name}"`,
        false,
      )
      for (const [toId, fromId] of templateSources) takeover.set(fromId, toId)
    } else if (from.kind === 'cloze' && to.kind === 'cloze') {
      for (const card of await cardsOfNote(ctx.store, noteId)) takeover.set(card.slot, card.slot)
    }
    await ctx.store.emit('NoteRetyped', noteId, {
      noteTypeId: to.id,
      fields,
      previous: { noteTypeId: from.id, fields: note.fields },
    })
    const deckId = (await cardsOfNote(ctx.store, noteId))[0]?.deckId
    for (const card of await cardsOfNote(ctx.store, noteId)) {
      const slot = takeover.get(card.slot)
      if (slot === undefined) {
        await ctx.store.emit('CardDeleted', card.id, { card: cardSnapshotOf(card) })
      } else if (slot !== card.slot) {
        await ctx.store.emit('CardSlotChanged', card.id, { slot, previous: card.slot })
      }
    }
    await reconcileCards(ctx, { id: noteId, fields }, to, deckId ? { deckId } : {})
  },
  undo: undoByRevert,
})
