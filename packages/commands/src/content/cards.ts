import {
  daysBetween,
  flagColors,
  intervalAfterDueChange,
  nextStudyDayStart,
  studyDay,
  studyDayStart,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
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

/** The cards (deleted ones included: schedule changes are facts) with their schedules. */
async function withSchedules(ctx: CommandContext, cardIds: readonly string[]) {
  const cards = await requireKnownCards(ctx.store, cardIds)
  const rows = await Promise.all(cards.map((card) => ctx.store.get('schedules', card.id)))
  return cards.map((card, i) => ({ card, state: rows[i]?.state ?? null }))
}

/** The cards among these that have been studied: what forgetting can apply to. */
async function studied(ctx: CommandContext, cardIds: readonly string[]) {
  return (await withSchedules(ctx, cardIds)).filter((entry) => entry.state !== null)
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
    /**
     * The study day it becomes due (`YYYY-MM-DD`), today or later: a date, not a count of days, so
     * a proposal accepted or a call retried another day still means the same day.
     */
    day: z.iso.date(),
    /**
     * The interval it takes, in days (Anki's `!` gives the days from today to then). Without it,
     * a review card keeps its own and others take the days from today to then.
     */
    interval: z.number().int().min(1).max(36500).optional(),
  }),
  flags: ['S', 'U', 'P'],
  // Makes the cards review cards due that day, as Anki does: new and learning ones too. Their
  // memory state stays (a new card's comes from the interval).
  async execute({ cardIds, day, interval = null }, ctx) {
    const dayStart = await ctx.settings.get('general.dayStart')
    const now = ctx.clock.now()
    const { timeZone } = ctx.clock
    const days = daysBetween(studyDay(now, timeZone, dayStart), day)
    if (days < 0) throw new CommandError('failed', `${day} has passed`)
    if (days > 36500) throw new CommandError('failed', `${day} is more than 100 years away`)
    const due = studyDayStart(day, timeZone, dayStart)
    for (const { card, state } of await withSchedules(ctx, cardIds)) {
      // What the change would give: nothing new when it's already so.
      const unchanged =
        state?.state === 'review' &&
        state.due === due &&
        state.interval === intervalAfterDueChange(state, days, interval)
      if (unchanged) continue
      await ctx.store.emit('ScheduleChanged', card.id, {
        change: {
          changeId: ctx.ids.next(`due:${card.id}`),
          kind: 'due',
          at: now,
          due,
          days,
          interval,
        },
      })
    }
  },
  undo: undoByRevert,
})
