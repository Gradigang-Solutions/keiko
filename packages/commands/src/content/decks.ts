import {
  sameJson,
  currentFsrsWeights,
  DECK_SEPARATOR,
  deckColors,
  deckNameKey,
  deckPathNames,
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

/**
 * A deck's name; with `::`, a path (`Japanese::Grammar`): the decks along it are found or made, as
 * Anki's. Normalized on the way in: each name trimmed and composed (NFC), empty ones left out.
 */
const deckName = z.string().transform((value, ctx) => {
  const names = deckPathNames(value)
  if (names.length === 0 || names.some((name) => name.length > 100)) {
    ctx.addIssue({ code: 'custom', message: 'A deck name has 1 to 100 characters' })
    return z.NEVER
  }
  return names.join(DECK_SEPARATOR)
})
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
      deckNameKey(deck.name) === deckNameKey(name),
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
    })
    .refine((p) => p.color !== undefined || (p.parentId ?? null) !== null, {
      message: 'A top-level deck needs a colour',
      path: ['color'],
    })
    .describe(
      'A name with :: is a path (Japanese::Grammar), from parentId or the top: each deck along it is found by name or made, and the reply is the last one. Creating a deck that exists there returns it.',
    ),
  writes: true,
  ai: 'propose',
  impact: { kind: 'create', creates: 'decks' },
  async execute({ name, color, parentId, deckId: requested }, ctx) {
    const existing = requested ? await ctx.store.get('decks', requested) : undefined
    if (existing && !existing.deleted) return { deckId: existing.id }
    let parent = parentId ? await requireDeck(ctx.store, parentId) : null
    // A path makes (or finds) each deck along it; the caller's id is the last one's.
    const names = name.split(DECK_SEPARATOR)
    for (const [i, part] of names.entries()) {
      const last = i === names.length - 1
      parent = await deckNamed(ctx, part, parent, color, last ? requested : undefined)
    }
    return { deckId: parent!.id }
  },
})

/**
 * The deck named `name` in `parent` (the top level for null), made when there's none. A deck is
 * identified by its name within its parent: making one that exists finds it (two devices making
 * "Spanish" agree), like topic.create by path. A new one takes `color`, or its parent's.
 */
async function deckNamed(
  ctx: CommandContext,
  name: string,
  parent: DeckRow | null,
  color: DeckRow['color'] | undefined,
  requested?: string,
): Promise<DeckRow> {
  const parentId = parent?.id ?? null
  const key = deckNameKey(name)
  const same = (await ctx.store.where('decks', 'parentId', parentId)).find(
    (d) => !d.deleted && deckNameKey(d.name) === key,
  )
  if (same) return same
  // Made on two devices, it's one deck once they sync: its id comes from its parent and name.
  const deckId =
    requested ??
    (await namedId(
      ctx,
      'decks',
      `${parentId ?? ''}/${key}`,
      (deck) => deck.parentId === parentId && deckNameKey(deck.name) === key,
    ))
  const deck: DeckRow = {
    id: deckId,
    deleted: false,
    name,
    color: color ?? parent!.color,
    parentId,
    presetId: null,
    settings: defaultDeckSettings(parentId),
    createdAt: ctx.clock.now(),
  }
  await ctx.store.put('decks', deck)
  return deck
}

/**
 * Where `deck.rename` with a path puts the deck, as far as the library has the decks along it:
 * the deepest one found (null for none). Decks it would make take everything from their parent,
 * so for its scheduler the deck is under that one.
 */
async function deepestOnPath(read: ReadTables, names: readonly string[]): Promise<string | null> {
  let parentId: string | null = null
  for (const part of names) {
    const key = deckNameKey(part)
    const found: DeckRow | undefined = (await read.where('decks', 'parentId', parentId)).find(
      (d) => !d.deleted && deckNameKey(d.name) === key,
    )
    if (!found) break
    parentId = found.id
  }
  return parentId
}

export const deckRename = defineCommand({
  id: 'deck.rename',
  title: 'Rename deck',
  schema: z
    .object({ deckId: entityId, name: deckName })
    .describe(
      'A name without :: renames the deck where it is. A name with :: is its full path from the top, as in Anki (Japanese::Grammar): the deck moves under the decks along it, found by name or made.',
    ),
  writes: true,
  ai: 'propose',
  impact: { kind: 'rename' },
  async execute({ deckId, name }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    const names = name.split(DECK_SEPARATOR)
    if (names.length === 1) {
      if (deck.name === name) return
      await assertNameFree(ctx, name, deck.parentId, deckId)
      await ctx.store.put('decks', { ...deck, name })
      return
    }
    const inside = new Set(deckSubtree(await liveDecks(ctx.store), deckId).map((d) => d.id))
    let parent: DeckRow | null = null
    for (const part of names.slice(0, -1)) {
      parent = await deckNamed(ctx, part, parent, deck.color)
      if (inside.has(parent.id)) {
        throw new CommandError('failed', `Can't move "${deck.name}" inside itself`)
      }
    }
    const leaf = names.at(-1)!
    if (deck.name === leaf && deck.parentId === parent!.id) return
    await assertNameFree(ctx, leaf, parent!.id, deckId)
    await ctx.store.put('decks', { ...deck, name: leaf, parentId: parent!.id })
  },
  reschedules: async ({ deckId, name }, read) => {
    const names = name.split(DECK_SEPARATOR)
    if (names.length === 1) return {}
    return deckWith(read, deckId, { parentId: await deepestOnPath(read, names.slice(0, -1)) })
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
  // Its notes' media and material files may go with it.
  effects: ['freesFiles'],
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
  impact: { kind: 'setting' },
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
  impact: { kind: 'setting' },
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
  impact: { kind: 'setting' },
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
