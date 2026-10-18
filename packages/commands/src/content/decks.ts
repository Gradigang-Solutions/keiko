import {
  sameJson,
  currentFsrsWeights,
  deckColors,
  deckSettingsPatch,
  presetSettings,
  type DeckRow,
  type DeckSettings,
  type PresetSettings,
  type ReadTables,
  type SchedulingChange,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import {
  cardsOfNote,
  deckSubtree,
  entityId,
  liveCards,
  newId,
  liveDecks,
  requireDeck,
  unlessDeleted,
} from './lookup.ts'
import { removeTopicsLeftBy } from './topics.ts'
import { markDeleted, namedId } from './writes.ts'

const deckName = z.string().trim().min(1).max(100)
const deckColor = z.enum(deckColors)

/** Every study setting unset: what falls back (to a preset, a parent, the global settings). */
export function unsetStudySettings(): PresetSettings {
  return Object.fromEntries(
    Object.keys(presetSettings.shape).map((key) => [key, null]),
  ) as PresetSettings
}

/** A new deck inherits everything; a subdeck inherits from its parent. */
export function defaultDeckSettings(parentId: string | null): DeckSettings {
  return { ...unsetStudySettings(), inheritFromParent: parentId !== null }
}

/** Deck names are unique among siblings (case-insensitive). */
async function assertNameFree(
  ctx: CommandContext,
  name: string,
  parentId: string | null,
  exceptId?: string,
) {
  const taken = (await liveDecks(ctx.store)).some(
    (deck) =>
      deck.id !== exceptId &&
      deck.parentId === parentId &&
      deck.name.toLowerCase() === name.toLowerCase(),
  )
  if (taken) throw new CommandError('failed', `A deck named "${name}" already exists there`)
}

/**
 * The settings in `next` that differ from `current`; null when none does. Older FSRS weights are
 * converted on the way in.
 */
export function settingsChanges<S extends Record<string, unknown>>(
  current: S,
  next: { [K in keyof S]?: S[K] | undefined },
): Partial<S> | null {
  const settings: Partial<S> = {}
  for (const key of Object.keys(next) as (keyof S & string)[]) {
    const raw = next[key]
    const value =
      key === 'fsrsWeights' && Array.isArray(raw) ? currentFsrsWeights(raw as number[]) : raw
    // By value: steps and FSRS weights are arrays, so a repeat must compare their contents.
    if (value === undefined || sameJson(value, current[key])) continue
    Object.assign(settings, { [key]: value })
  }
  return Object.keys(settings).length > 0 ? settings : null
}

/** A deck's settings after a change: what `reschedules` hands on. */
async function deckWithSettings(
  read: ReadTables,
  deckId: string,
  next: (deck: DeckRow) => { [K in keyof DeckSettings]?: DeckSettings[K] | undefined },
): Promise<SchedulingChange> {
  const deck = await read.get('decks', deckId)
  if (!deck) return {}
  const changes = settingsChanges(deck.settings, next(deck))
  return { decks: [{ ...deck, settings: { ...deck.settings, ...changes } }] }
}

/** A deck after a change to its other fields (its parent, its preset). */
async function deckWith(
  read: ReadTables,
  deckId: string,
  fields: Partial<DeckRow>,
): Promise<SchedulingChange> {
  const deck = await read.get('decks', deckId)
  return deck ? { decks: [{ ...deck, ...fields }] } : {}
}

/** Writes the settings fields that differ from the deck's current ones. */
async function updateSettings(
  ctx: CommandContext,
  deck: DeckRow,
  next: { [K in keyof DeckSettings]?: DeckSettings[K] | undefined },
) {
  const changes = settingsChanges(deck.settings, next)
  if (changes) await ctx.store.put('decks', { ...deck, settings: { ...deck.settings, ...changes } })
}

export const deckCreate = defineCommand({
  id: 'deck.create',
  title: 'New deck',
  schema: z
    .object({
      name: deckName,
      /** A subdeck takes its parent's colour when none is given. */
      color: deckColor.optional(),
      /** Null or left out: a top-level deck (null lets a proposed deck's edit move it there). */
      parentId: entityId.nullable().optional(),
      /** Chosen by the caller to make retries safe (and to refer to it in a proposal). */
      deckId: newId.optional(),
      /** Where the interface goes next (`import.run` / `ai.deck.draft`); the deck starts empty. */
      start: z.enum(['empty', 'import', 'ai']).optional(),
    })
    .refine((p) => p.color !== undefined || (p.parentId ?? null) !== null, {
      message: 'A top-level deck needs a colour',
      path: ['color'],
    }),
  writes: true,
  ai: 'propose',
  async execute({ name, color, parentId, deckId: requested }, ctx) {
    const existing = requested ? await ctx.store.get('decks', requested) : undefined
    if (existing && !existing.deleted) return { deckId: existing.id }
    const parent = parentId ? await requireDeck(ctx.store, parentId) : null
    // A deck is identified by its name within its parent: creating one that exists returns it
    // (two devices creating "Spanish" agree), like topic.create by path.
    const lower = name.toLowerCase()
    const same = (await ctx.store.where('decks', 'parentId', parentId ?? null)).find(
      (d) => !d.deleted && d.name.toLowerCase() === lower,
    )
    if (same) return { deckId: same.id }
    // Made on two devices, it's one deck once they sync: its id comes from its parent and name.
    const deckId =
      requested ??
      (await namedId(
        ctx,
        'decks',
        `${parentId ?? ''}/${lower}`,
        (deck) => deck.parentId === (parentId ?? null) && deck.name.toLowerCase() === lower,
      ))
    await ctx.store.put('decks', {
      id: deckId,
      deleted: false,
      name,
      color: color ?? parent!.color,
      parentId: parentId ?? null,
      presetId: null,
      settings: defaultDeckSettings(parentId ?? null),
      createdAt: ctx.clock.now(),
    })
    return { deckId }
  },
})

export const deckRename = defineCommand({
  id: 'deck.rename',
  title: 'Rename deck',
  schema: z.object({ deckId: entityId, name: deckName }),
  writes: true,
  ai: 'propose',
  async execute({ deckId, name }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (deck.name === name) return
    await assertNameFree(ctx, name, deck.parentId, deckId)
    await ctx.store.put('decks', { ...deck, name })
  },
})

export const deckColorSet = defineCommand({
  id: 'deck.color.set',
  title: 'Change deck colour',
  schema: z.object({ deckId: entityId, color: deckColor }),
  writes: true,
  ai: 'propose',
  async execute({ deckId, color }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (deck.color !== color) await ctx.store.put('decks', { ...deck, color })
  },
})

export const deckMove = defineCommand({
  id: 'deck.move',
  title: 'Move deck',
  schema: z.object({ deckId: entityId, parentId: entityId.nullable() }),
  writes: true,
  ai: 'propose',
  async execute({ deckId, parentId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (deck.parentId === parentId) return
    if (parentId) {
      await requireDeck(ctx.store, parentId)
      const inside = deckSubtree(await liveDecks(ctx.store), deckId).some((d) => d.id === parentId)
      if (inside) throw new CommandError('failed', `Can't move "${deck.name}" inside itself`)
    }
    await assertNameFree(ctx, deck.name, parentId, deckId)
    await ctx.store.put('decks', { ...deck, parentId })
  },
  reschedules: ({ deckId, parentId }, read) => deckWith(read, deckId, { parentId }),
})

export const deckDelete = defineCommand({
  id: 'deck.delete',
  title: 'Delete deck',
  schema: z
    .object({
      deckId: entityId,
      cards: z.enum(['delete', 'moveTo']),
      targetDeckId: entityId.optional(),
    })
    .refine((p) => p.cards !== 'moveTo' || p.targetDeckId !== undefined, {
      message: 'Moving the cards needs a target deck',
      path: ['targetDeckId'],
    }),
  writes: true,
  confirm: true,
  ai: 'never',
  async execute({ deckId, cards, targetDeckId }, ctx) {
    if (!(await unlessDeleted(ctx.store, 'decks', deckId))) return
    const doomed = deckSubtree(await liveDecks(ctx.store), deckId)
    const doomedIds = new Set(doomed.map((deck) => deck.id))
    if (cards === 'moveTo') {
      await requireDeck(ctx.store, targetDeckId!)
      if (doomedIds.has(targetDeckId!)) {
        throw new CommandError('failed', 'The target deck is being deleted too')
      }
    }
    const notes = new Set<string>()
    const tags: string[] = []
    for (const card of await liveCards(ctx.store)) {
      if (!doomedIds.has(card.deckId)) continue
      if (cards === 'moveTo') await ctx.store.put('cards', { ...card, deckId: targetDeckId! })
      else {
        await markDeleted(ctx.store, 'cards', card)
        notes.add(card.noteId)
        tags.push(...card.tags)
      }
    }
    // A note whose last card goes goes with it, as with `card.delete`.
    for (const noteId of notes) {
      const note = await ctx.store.get('notes', noteId)
      if (note && !note.deleted && (await cardsOfNote(ctx.store, noteId)).length === 0) {
        await markDeleted(ctx.store, 'notes', note)
      }
    }
    for (const deck of doomed.toReversed()) await markDeleted(ctx.store, 'decks', deck)
    await removeTopicsLeftBy(ctx, tags)
  },
})

/**
 * Deletes a deck for good, as Anki deletes one: the deck and its subdecks, every card in them
 * (deleted ones too), those cards' reviews and schedule changes, and the notes left without any
 * card are removed in bulk, nothing kept; stats no longer count them. A note with cards in other
 * decks stays (deleted when none of those is live), and the topics left with nothing go too. It can't be undone, and empties the undo
 * history, which could otherwise bring some of it back; a repeat finds no deck.
 */
export const deckPurge = defineCommand({
  id: 'deck.purge',
  title: 'Delete deck and its history',
  schema: z.object({ deckId: entityId }),
  writes: true,
  undo: false,
  confirm: true,
  ai: 'never',
  long: true,
  async execute({ deckId }, ctx) {
    await requireDeck(ctx.store, deckId)
    // Deleted subdecks too: their cards' history counted under them.
    const doomedIds = deckSubtree(await ctx.store.all('decks'), deckId).map((deck) => deck.id)
    const cards = (await ctx.store.whereMany('cards', 'deckId', doomedIds)).flat()
    const cardIds = cards.map((card) => card.id)
    const reviews = await ctx.store.removeAll('reviews', 'cardId', cardIds)
    await ctx.store.removeAll('scheduleChanges', 'cardId', cardIds)
    await ctx.store.removeAll('cards', 'deckId', doomedIds)
    const noteIds = [...new Set(cards.map((card) => card.noteId))]
    const left = await ctx.store.whereMany('cards', 'noteId', noteIds)
    const notes = await ctx.store.getMany('notes', noteIds)
    const gone: string[] = []
    for (const [i, note] of notes.entries()) {
      if (!note) continue
      if (left[i]!.length === 0) gone.push(note.id)
      else if (!note.deleted && left[i]!.every((card) => card.deleted)) {
        await markDeleted(ctx.store, 'notes', note)
      }
    }
    await ctx.store.removeAll('notes', 'id', gone)
    await ctx.store.removeAll('decks', 'id', doomedIds)
    await removeTopicsLeftBy(
      ctx,
      cards.flatMap((card) => card.tags),
    )
    ctx.history.clear()
    return { cards: cards.length, reviews }
  },
})

/** Each field: a value overrides, `null` goes back to inheriting, absent leaves it alone. */
const settingsPatch = deckSettingsPatch

export const deckSettingsUpdate = defineCommand({
  id: 'deck.settings.update',
  title: 'Deck study settings',
  schema: settingsPatch
    .extend({ deckId: entityId })
    .refine((p) => Object.keys(p).length > 1, 'Nothing to update'),
  writes: true,
  ai: 'propose',
  async execute({ deckId, ...patch }, ctx) {
    await updateSettings(ctx, await requireDeck(ctx.store, deckId), patch)
  },
  reschedules: ({ deckId, ...patch }, read) => deckWithSettings(read, deckId, () => patch),
})

export const deckSettingsReset = defineCommand({
  id: 'deck.settings.reset',
  title: 'Reset to defaults',
  schema: z.object({ deckId: entityId }),
  writes: true,
  ai: 'propose',
  async execute({ deckId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    await updateSettings(ctx, deck, defaultDeckSettings(deck.parentId))
  },
  reschedules: ({ deckId }, read) =>
    deckWithSettings(read, deckId, (deck) => defaultDeckSettings(deck.parentId)),
})

export const deckPresetSet = defineCommand({
  id: 'deck.preset.set',
  title: 'Use preset',
  /** null: no preset (the parent's settings when inheriting, else the global ones). */
  schema: z.object({ deckId: entityId, presetId: entityId.nullable() }),
  writes: true,
  ai: 'propose',
  async execute({ deckId, presetId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (presetId !== null) {
      const preset = await ctx.store.get('presets', presetId)
      if (!preset || preset.deleted) throw new CommandError('notFound', `No preset ${presetId}`)
    }
    if (deck.presetId === presetId) return
    await ctx.store.put('decks', { ...deck, presetId })
  },
  reschedules: ({ deckId, presetId }, read) => deckWith(read, deckId, { presetId }),
})
