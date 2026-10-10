import { deckColors, deckSettings, type DeckRow, type DeckSettings } from '@keiko/core'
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
  liveDecks,
  requireDeck,
} from './lookup.ts'

const deckName = z.string().trim().min(1).max(100)
const deckColor = z.enum(deckColors)

/** A new deck inherits everything; a subdeck inherits from its parent. */
export function defaultDeckSettings(parentId: string | null): DeckSettings {
  return {
    newPerDay: null,
    maxReviewsPerDay: null,
    scheduler: null,
    desiredRetention: null,
    order: null,
    inheritFromParent: parentId !== null,
  }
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

/** Emits the settings fields that differ from the deck's current ones. */
async function updateSettings(
  ctx: CommandContext,
  deck: DeckRow,
  next: { [K in keyof DeckSettings]?: DeckSettings[K] | undefined },
) {
  const settings: Partial<DeckSettings> = {}
  const previous: Partial<DeckSettings> = {}
  for (const key of Object.keys(next) as (keyof DeckSettings)[]) {
    if (next[key] === undefined || next[key] === deck.settings[key]) continue
    Object.assign(settings, { [key]: next[key] })
    Object.assign(previous, { [key]: deck.settings[key] })
  }
  if (Object.keys(settings).length > 0) {
    await ctx.store.emit('DeckSettingsUpdated', deck.id, { settings, previous })
  }
}

export const deckCreate = defineCommand({
  id: 'deck.create',
  title: 'New deck',
  schema: z.object({
    name: deckName,
    color: deckColor,
    parentId: entityId.optional(),
    /** Where the interface goes next (`import.run` / `ai.deck.draft`); the deck starts empty. */
    start: z.enum(['empty', 'import', 'ai']).optional(),
  }),
  flags: ['S', 'U', 'P'],
  async execute({ name, color, parentId }, ctx) {
    if (parentId) await requireDeck(ctx.store, parentId)
    await assertNameFree(ctx, name, parentId ?? null)
    const deckId = ctx.ids.next()
    await ctx.store.emit('DeckCreated', deckId, {
      deck: {
        name,
        color,
        parentId: parentId ?? null,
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
    await requireDeck(ctx.store, deckId)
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

const settingsPatch = deckSettings
  .extend({
    newPerDay: z.number().int().min(0).max(9999),
    maxReviewsPerDay: z.number().int().min(0).max(99999),
    scheduler: z.enum(['fsrs', 'sm2']),
    desiredRetention: z.number().min(0.7).max(0.99),
    order: z.enum(['reviewsFirst', 'newFirst', 'mixed']),
  })
  .partial()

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
  undo: undoByRevert,
})

export const deckSettingsReset = defineCommand({
  id: 'deck.settings.reset',
  title: 'Reset to defaults',
  schema: z.object({ deckId: entityId }),
  flags: ['S', 'U'],
  async execute({ deckId }, ctx) {
    const deck = await requireDeck(ctx.store, deckId)
    await updateSettings(ctx, deck, defaultDeckSettings(deck.parentId))
  },
  undo: undoByRevert,
})
