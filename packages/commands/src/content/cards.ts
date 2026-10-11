import {
  addDays,
  flagColors,
  intervalAfterDueChange,
  nextStudyDayStart,
  studyDay,
  studyDayStart,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { undoByRevert } from '../undo.ts'
import {
  cardSnapshotOf,
  cardsOfNote,
  entityId,
  noteSnapshotOf,
  requireCards,
  requireKnownCards,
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

/** The cards among these that have been studied: what a schedule change can apply to. */
async function studied(ctx: CommandContext, cardIds: readonly string[]) {
  const cards = await requireKnownCards(ctx.store, cardIds)
  const rows = await Promise.all(cards.map((card) => ctx.store.get('schedules', card.id)))
  return cards.flatMap((card, i) => (rows[i]?.state ? [{ card, state: rows[i].state }] : []))
}

export const cardForget = defineCommand({
  id: 'card.forget',
  title: 'Reset cards to new',
  schema: z.object({ cardIds: cardIdList }),
  flags: ['S', 'U', 'P'],
  // Back to new, at their place in creation order. Their reviews stay (stats, history) but no
  // longer schedule them; review and lapse counts start over. New cards change nothing.
  async execute({ cardIds }, ctx) {
    for (const { card } of await studied(ctx, cardIds)) {
      await ctx.store.emit('ScheduleChanged', card.id, {
        change: {
          changeId: ctx.ids.next(`forget:${card.id}`),
          kind: 'forget',
          at: ctx.clock.now(),
        },
      })
    }
  },
  undo: undoByRevert,
})

export const cardDueDateSet = defineCommand({
  id: 'card.dueDate.set',
  title: 'Set due date',
  schema: z.object({
    cardIds: cardIdList,
    /** Study days from today: 0 is today, 1 tomorrow. */
    days: z.number().int().min(0).max(36500),
    /** Also make a review card's interval that many days (Anki's `!`). */
    setInterval: z.boolean().optional(),
  }),
  flags: ['S', 'U', 'P'],
  // Makes the cards review cards due that day, as Anki does: new and learning ones too. Their
  // memory state stays (a new card's comes from the interval).
  async execute({ cardIds, days, setInterval = false }, ctx) {
    const cards = await requireKnownCards(ctx.store, cardIds)
    const rows = await Promise.all(cards.map((card) => ctx.store.get('schedules', card.id)))
    const dayStart = await ctx.settings.get('general.dayStart')
    const now = ctx.clock.now()
    const { timeZone } = ctx.clock
    // The start of the study day `days` from today: the same for every repeat within a day.
    const today = studyDay(now, timeZone, dayStart)
    const due = studyDayStart(addDays(today, days), timeZone, dayStart)
    for (const [i, card] of cards.entries()) {
      const state = rows[i]?.state
      // What the change would give: nothing new when it's already so.
      const unchanged =
        state?.state === 'review' &&
        state.due === due &&
        state.interval === intervalAfterDueChange(state, days, setInterval)
      if (unchanged) continue
      await ctx.store.emit('ScheduleChanged', card.id, {
        change: {
          changeId: ctx.ids.next(`due:${card.id}`),
          kind: 'due',
          at: now,
          due,
          days,
          setInterval,
        },
      })
    }
  },
  undo: undoByRevert,
})
