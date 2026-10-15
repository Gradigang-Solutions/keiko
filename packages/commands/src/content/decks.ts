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
import { undoByRevert } from '../undo.ts'
import {
  cardSnapshotOf,
  deckSnapshotOf,
  deckSubtree,
  entityId,
  liveCards,
  newId,
  liveDecks,
  requireDeck,
  unlessDeleted,
} from './lookup.ts'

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
 * The settings in `next` that differ from `current`, with their current values: what a settings
 * event carries. Older FSRS weights are converted on the way in.
 */
export function settingsChanges<S extends Record<string, unknown>>(
  current: S,
  next: { [K in keyof S]?: S[K] | undefined },
): { settings: Partial<S>; previous: Partial<S> } | null {
  const settings: Partial<S> = {}
  const previous: Partial<S> = {}
  for (const key of Object.keys(next) as (keyof S & string)[]) {
    const raw = next[key]
    const value =
      key === 'fsrsWeights' && Array.isArray(raw) ? currentFsrsWeights(raw as number[]) : raw
    // By value: steps and FSRS weights are arrays, so a repeat must compare their contents.
    if (value === undefined || sameJson(value, current[key])) continue
    Object.assign(settings, { [key]: value })
    Object.assign(previous, { [key]: current[key] })
  }
  return Object.keys(settings).length > 0 ? { settings, previous } : null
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
  return { decks: [{ ...deck, settings: { ...deck.settings, ...changes?.settings } }] }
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

/** Emits the settings fields that differ from the deck's current ones. */
async function updateSettings(
  ctx: CommandContext,
  deck: DeckRow,
  next: { [K in keyof DeckSettings]?: DeckSettings[K] | undefined },
) {
  const changes = settingsChanges(deck.settings, next)
  if (changes) await ctx.store.emit('DeckSettingsUpdated', deck.id, changes)
}

export const deckCreate = defineCommand({
  id: 'deck.create',
  title: 'New deck',
  schema: z
    .object({
      name: deckName,
      /** A subdeck takes its parent's colour when none is given. */
      color: deckColor.optional(),
      parentId: entityId.optional(),
      /** Chosen by the caller to make retries safe (and to refer to it in a proposal). */
      deckId: newId.optional(),
      /** Where the interface goes next (`import.run` / `ai.deck.draft`); the deck starts empty. */
      start: z.enum(['empty', 'import', 'ai']).optional(),
    })
    .refine((p) => p.color !== undefined || p.parentId !== undefined, {
      message: 'A top-level deck needs a colour',
      path: ['color'],
    }),
  flags: ['S', 'U', 'P'],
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
    const deckId = requested ?? ctx.ids.next('deck')
    await ctx.store.emit('DeckCreated', deckId, {
      deck: {
        name,
        color: color ?? parent!.color,
        parentId: parentId ?? null,
        presetId: null,
        settings: defaultDeckSettings(parentId ?? null),
        createdAt: ctx.clock.now(),
      },
    })
    return { deckId }
  },
  undo: undoByRevert,
})

export const deckRename = defineCommand({
  id: 'deck.rename',
  title: 'Rename deck',
  schema: z.object({ deckId: entityId, name: deckName }),
  flags: ['S', 'U', 'P'],
  async execute({ deckId, name }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (deck.name === name) return
    await assertNameFree(ctx, name, deck.parentId, deckId)
    await ctx.store.emit('DeckRenamed', deckId, { name, previous: deck.name })
  },
  undo: undoByRevert,
})

export const deckColorSet = defineCommand({
  id: 'deck.color.set',
  title: 'Change deck colour',
  schema: z.object({ deckId: entityId, color: deckColor }),
  flags: ['S', 'U', 'P'],
  async execute({ deckId, color }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (deck.color !== color) {
      await ctx.store.emit('DeckColorChanged', deckId, { color, previous: deck.color })
    }
  },
  undo: undoByRevert,
})

export const deckMove = defineCommand({
  id: 'deck.move',
  title: 'Move deck',
  schema: z.object({ deckId: entityId, parentId: entityId.nullable() }),
  flags: ['S', 'U', 'P'],
  async execute({ deckId, parentId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (deck.parentId === parentId) return
    if (parentId) {
      await requireDeck(ctx.store, parentId)
      const inside = deckSubtree(await liveDecks(ctx.store), deckId).some((d) => d.id === parentId)
      if (inside) throw new CommandError('failed', `Can't move "${deck.name}" inside itself`)
    }
    await assertNameFree(ctx, deck.name, parentId, deckId)
    await ctx.store.emit('DeckMoved', deckId, { parentId, previous: deck.parentId })
  },
  reschedules: ({ deckId, parentId }, read) => deckWith(read, deckId, { parentId }),
  undo: undoByRevert,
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
  flags: ['S', 'U', 'D'],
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
    for (const card of await liveCards(ctx.store)) {
      if (!doomedIds.has(card.deckId)) continue
      if (cards === 'moveTo') {
        await ctx.store.emit('CardMoved', card.id, { deckId: targetDeckId!, previous: card.deckId })
      } else {
        await ctx.store.emit('CardDeleted', card.id, { card: cardSnapshotOf(card) })
      }
    }
    for (const deck of doomed.toReversed()) {
      await ctx.store.emit('DeckDeleted', deck.id, { deck: deckSnapshotOf(deck) })
    }
  },
  undo: undoByRevert,
})

/** Each field: a value overrides, `null` goes back to inheriting, absent leaves it alone. */
const settingsPatch = deckSettingsPatch

export const deckSettingsUpdate = defineCommand({
  id: 'deck.settings.update',
  title: 'Deck study settings',
  schema: settingsPatch
    .extend({ deckId: entityId })
    .refine((p) => Object.keys(p).length > 1, 'Nothing to update'),
  flags: ['S', 'U', 'P'],
  async execute({ deckId, ...patch }, ctx) {
    await updateSettings(ctx, await requireDeck(ctx.store, deckId), patch)
  },
  reschedules: ({ deckId, ...patch }, read) => deckWithSettings(read, deckId, () => patch),
  undo: undoByRevert,
})

export const deckSettingsReset = defineCommand({
  id: 'deck.settings.reset',
  title: 'Reset to defaults',
  schema: z.object({ deckId: entityId }),
  flags: ['S', 'U', 'P'],
  async execute({ deckId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    await updateSettings(ctx, deck, defaultDeckSettings(deck.parentId))
  },
  reschedules: ({ deckId }, read) =>
    deckWithSettings(read, deckId, (deck) => defaultDeckSettings(deck.parentId)),
  undo: undoByRevert,
})

export const deckPresetSet = defineCommand({
  id: 'deck.preset.set',
  title: 'Use preset',
  /** null: no preset (the parent's settings when inheriting, else the global ones). */
  schema: z.object({ deckId: entityId, presetId: entityId.nullable() }),
  flags: ['S', 'U', 'P'],
  async execute({ deckId, presetId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    if (presetId !== null) {
      const preset = await ctx.store.get('presets', presetId)
      if (!preset || preset.deleted) throw new CommandError('notFound', `No preset ${presetId}`)
    }
    if (deck.presetId === presetId) return
    await ctx.store.emit('DeckPresetSet', deckId, { presetId, previous: deck.presetId })
  },
  reschedules: ({ deckId, presetId }, read) => deckWith(read, deckId, { presetId }),
  undo: undoByRevert,
})
