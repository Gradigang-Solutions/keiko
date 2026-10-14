import { daysBetween, flagColors, nextStudyDayStart, studyDay, studyDayStart } from '@keiko/core'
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

/**
 * Schedule changes are facts, like grades: each card named gets one, whatever this device sees of
 * its schedule now. Another device may have reviewed it since, and the change must still hold
 * after sync, in HLC order. A call that names `changeId` is safe to retry: each card's change is
 * `<changeId>:<cardId>`, and one already recorded isn't made again. Without one, every call is a
 * new change (the schedule comes out the same).
 */
async function changeIdFor(
  ctx: CommandContext,
  change: { kind: 'forget' } | { kind: 'due'; due: number; day: string; interval: number | null },
  changeId: string | undefined,
  cardId: string,
): Promise<string | null> {
  if (changeId === undefined) return ctx.ids.next(`${change.kind}:${cardId}`)
  const id = `${changeId}:${cardId}`
  const made = await ctx.store.get('scheduleChanges', id)
  if (!made) return id
  // A retry is the same change; the id reused for another one is refused, as a review id is. A
  // due date is the same day asked for (its time moves with the time zone or day start).
  const same =
    made.kind === change.kind &&
    (change.kind === 'forget' ||
      (made.kind === 'due' &&
        (made.day === undefined ? made.due === change.due : made.day === change.day) &&
        made.interval === change.interval))
  if (!same) throw new CommandError('failed', `Change ${changeId} was already made otherwise`)
  return null
}

/** Chosen by the caller to make retries safe. */
const changeIdParam = newId.optional()

export const cardForget = defineCommand({
  id: 'card.forget',
  title: 'Reset cards to new',
  schema: z.object({ cardIds: cardIdList, changeId: changeIdParam }),
  flags: ['S', 'U', 'P'],
  // Back to new, at their place in creation order. Their reviews stay (stats, history) but no
  // longer schedule them; review and lapse counts start over. A card already new (as this device
  // sees it) is left alone: nothing to reset, and nothing for other devices to hear about.
  async execute({ cardIds, changeId }, ctx) {
    for (const card of await requireKnownCards(ctx.store, cardIds)) {
      const state = (await ctx.store.get('schedules', card.id))?.state?.state ?? 'new'
      if (state === 'new') continue
      const id = await changeIdFor(ctx, { kind: 'forget' }, changeId, card.id)
      if (id === null) continue
      await ctx.store.emit('ScheduleChanged', card.id, {
        change: { changeId: id, kind: 'forget', at: ctx.clock.now() },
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
    changeId: changeIdParam,
  }),
  flags: ['S', 'U', 'P'],
  // Makes the cards review cards due that day, as Anki does: new and learning ones too. Their
  // memory state stays (a new card's comes from the interval).
  async execute({ cardIds, day, interval = null, changeId }, ctx) {
    const dayStart = await ctx.settings.get('general.dayStart')
    const now = ctx.clock.now()
    const { timeZone } = ctx.clock
    const days = daysBetween(studyDay(now, timeZone, dayStart), day)
    const due = studyDayStart(day, timeZone, dayStart)
    // Retries first: a call repeated once its day has passed is the same change, and changes
    // nothing. Only a change still to make needs a day ahead.
    const toChange: { cardId: string; id: string }[] = []
    for (const card of await requireKnownCards(ctx.store, cardIds)) {
      const id = await changeIdFor(ctx, { kind: 'due', due, day, interval }, changeId, card.id)
      if (id !== null) toChange.push({ cardId: card.id, id })
    }
    if (toChange.length === 0) return
    if (days < 0) throw new CommandError('failed', `${day} has passed`)
    if (days > 36500) throw new CommandError('failed', `${day} is more than 100 years away`)
    for (const { cardId, id } of toChange) {
      await ctx.store.emit('ScheduleChanged', cardId, {
        change: {
          changeId: id,
          kind: 'due',
          at: now,
          due,
          day,
          days,
          interval,
        },
      })
    }
  },
  undo: undoByRevert,
})
