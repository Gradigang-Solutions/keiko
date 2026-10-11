import { flagColors, nextStudyDayStart } from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { undoByRevert } from '../undo.ts'
import {
  cardSnapshotOf,
  cardsOfNote,
  entityId,
  noteSnapshotOf,
  requireCards,
  requireDeck,
  unlessDeleted,
} from './lookup.ts'

const cardIdList = z.array(entityId).min(1)

export const cardMove = defineCommand({
  id: 'card.move',
  title: 'Move cards to deck',
  schema: z.object({ cardIds: cardIdList, deckId: entityId }),
  flags: ['S', 'U', 'P'],
  async execute({ cardIds, deckId }, ctx) {
    await requireDeck(ctx.store, deckId)
    for (const card of await requireCards(ctx.store, cardIds)) {
      if (card.deckId !== deckId) {
        await ctx.store.emit('CardMoved', card.id, { deckId, previous: card.deckId })
      }
    }
  },
  undo: undoByRevert,
})

export const cardDeckSet = defineCommand({
  id: 'card.deck.set',
  title: 'Change card deck',
  schema: z.object({ cardId: entityId, deckId: entityId }),
  flags: ['S', 'U', 'P'],
  async execute({ cardId, deckId }, ctx) {
    // No idScope: card.move creates nothing. A nested command that creates must be given one.
    await ctx.execute('card.move', { cardIds: [cardId], deckId })
  },
})

export const cardDelete = defineCommand({
  id: 'card.delete',
  title: 'Delete cards',
  schema: z.object({ cardIds: cardIdList }),
  flags: ['S', 'U', 'D'],
  keys: 'Backspace',
  keysScope: 'browse',
  async execute({ cardIds }, ctx) {
    const notes = new Set<string>()
    for (const id of new Set(cardIds)) {
      const card = await unlessDeleted(ctx.store, 'cards', id)
      if (!card) continue
      await ctx.store.emit('CardDeleted', id, { card: cardSnapshotOf(card) })
      notes.add(card.noteId)
    }
    // A note whose last card goes goes with it.
    for (const noteId of notes) {
      const note = await ctx.store.get('notes', noteId)
      if (note && !note.deleted && (await cardsOfNote(ctx.store, noteId)).length === 0) {
        await ctx.store.emit('NoteDeleted', noteId, { note: noteSnapshotOf(note) })
      }
    }
  },
  undo: undoByRevert,
})

async function setSuspended(ctx: CommandContext, ids: readonly string[], suspended: boolean) {
  for (const card of await requireCards(ctx.store, ids)) {
    if (card.suspended !== suspended) await ctx.store.emit('CardSuspended', card.id, { suspended })
  }
}

export const cardSuspend = defineCommand({
  id: 'card.suspend',
  title: 'Suspend cards',
  schema: z.object({ cardIds: cardIdList }),
  flags: ['S', 'U', 'P'],
  execute: ({ cardIds }, ctx) => setSuspended(ctx, cardIds, true),
  undo: undoByRevert,
})

export const cardUnsuspend = defineCommand({
  id: 'card.unsuspend',
  title: 'Unsuspend cards',
  schema: z.object({ cardIds: cardIdList }),
  flags: ['S', 'U', 'P'],
  execute: ({ cardIds }, ctx) => setSuspended(ctx, cardIds, false),
  undo: undoByRevert,
})

export const cardBury = defineCommand({
  id: 'card.bury',
  title: 'Bury until tomorrow',
  schema: z.object({ cardIds: cardIdList }),
  flags: ['S', 'U', 'P'],
  async execute({ cardIds }, ctx) {
    const dayStart = await ctx.settings.get('general.dayStart')
    const buriedUntil = nextStudyDayStart(ctx.clock.now(), ctx.clock.timeZone, dayStart)
    for (const card of await requireCards(ctx.store, cardIds)) {
      if (card.buriedUntil !== buriedUntil) {
        await ctx.store.emit('CardBuried', card.id, { buriedUntil, previous: card.buriedUntil })
      }
    }
  },
  undo: undoByRevert,
})

export const cardFlag = defineCommand({
  id: 'card.flag',
  title: 'Flag cards',
  /** One of seven colours, as in Anki; null clears the flag. */
  schema: z.object({ cardIds: cardIdList, flag: z.enum(flagColors).nullable() }),
  flags: ['S', 'U', 'P'],
  async execute({ cardIds, flag }, ctx) {
    for (const card of await requireCards(ctx.store, cardIds)) {
      if (card.flag !== flag) {
        await ctx.store.emit('CardFlagged', card.id, { flag, previous: card.flag })
      }
    }
  },
  undo: undoByRevert,
})
