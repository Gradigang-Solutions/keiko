import {
  byNewOrder,
  type CardRow,
  daysBetween,
  FRONT_POSITIONS,
  flagColors,
  frontOrderHlc,
  isBuried,
  nextStudyDayStart,
  studyDay,
  studyDayStart,
  type StudyView,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { cardsOfNote, entityId, newId, requireDeck, unlessDeleted } from './lookup.ts'
import { cardContents } from './render.ts'
import { repositionSort, sortCards, type SortKey } from './search.ts'
import {
  cardSelection,
  countOf,
  freezeCards,
  oneSelection,
  proposable,
  selectedCards,
  selectionView,
  type Selection,
} from './selection.ts'
import { markDeleted, recordScheduleChange } from './writes.ts'

const cardIdList = z.array(entityId).min(1)

const selecting = <T extends z.ZodRawShape>(shape: T) =>
  z.object({ ...cardSelection, ...shape }).refine(...oneSelection)

const cardMove = defineCommand({
  id: 'card.move',
  title: 'Move cards to deck',
  schema: selecting({ deckId: entityId }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'move' },
  freeze: freezeCards,
  async execute({ deckId, ...selection }, ctx) {
    await requireDeck(ctx.store, deckId)
    for (const card of await selectedCards(ctx, selection)) {
      if (card.deckId !== deckId) await ctx.store.put('cards', { ...card, deckId })
    }
  },
})

const cardDeckSet = defineCommand({
  id: 'card.deck.set',
  title: 'Change card deck',
  schema: z.object({ cardId: entityId, deckId: entityId }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'move' },
  async execute({ cardId, deckId }, ctx) {
    await ctx.execute('card.move', { cardIds: [cardId], deckId })
  },
})

// One run, one undo step; each part changes only what differs from what's stored.
const cardUpdate = defineCommand({
  id: 'card.update',
  title: 'Save card',
  schema: z
    .object({
      cardId: entityId,
      /** Only those given change. */
      fields: z.record(z.string(), z.string()).optional(),
      /** As a whole. */
      tags: z.array(z.string()).optional(),
      deckId: entityId.optional(),
    })
    .refine(
      (p) => p.fields !== undefined || p.tags !== undefined || p.deckId !== undefined,
      'Nothing to update',
    ),
  writes: true,
  // The AI edits through note.update, note.tags.update and card.deck.set.
  ai: 'never',
  keys: 'Mod+S',
  keysScope: 'cardEditor',
  async execute({ cardId, fields, tags, deckId }, ctx) {
    const card = await unlessDeleted(ctx.store, 'cards', cardId)
    if (!card) throw new CommandError('notFound', `No card ${cardId}`)
    if (fields && Object.keys(fields).length > 0) {
      await ctx.execute('note.update', { noteId: card.noteId, fields })
    }
    if (tags) await ctx.execute('note.tags.update', { noteIds: [card.noteId], set: tags })
    if (deckId) await ctx.execute('card.deck.set', { cardId, deckId })
  },
})

const cardDelete = defineCommand({
  id: 'card.delete',
  title: 'Delete cards',
  schema: z.object({ cardIds: cardIdList }),
  writes: true,
  confirm: true,
  ai: 'never',
  keys: 'Backspace',
  keysScope: 'browse',
  async execute({ cardIds }, ctx) {
    const notes = new Set<string>()
    for (const id of new Set(cardIds)) {
      const card = await unlessDeleted(ctx.store, 'cards', id)
      if (!card) continue
      await markDeleted(ctx.store, 'cards', card)
      notes.add(card.noteId)
    }
    // A note whose last card goes goes with it.
    for (const noteId of notes) {
      const note = await ctx.store.get('notes', noteId)
      if (note && !note.deleted && (await cardsOfNote(ctx.store, noteId)).length === 0) {
        await markDeleted(ctx.store, 'notes', note)
      }
    }
  },
})

async function setSuspended(ctx: CommandContext, selection: Selection, suspended: boolean) {
  for (const card of await selectedCards(ctx, selection)) {
    if (card.suspended !== suspended) await ctx.store.put('cards', { ...card, suspended })
  }
}

const cardSuspend = defineCommand({
  id: 'card.suspend',
  title: 'Suspend cards',
  schema: selecting({}),
  writes: true,
  ai: 'propose',
  impact: { kind: 'suspend' },
  freeze: freezeCards,
  execute: (selection, ctx) => setSuspended(ctx, selection, true),
})

const cardUnsuspend = defineCommand({
  id: 'card.unsuspend',
  title: 'Unsuspend cards',
  schema: selecting({}),
  writes: true,
  ai: 'propose',
  impact: { kind: 'unsuspend' },
  freeze: freezeCards,
  execute: (selection, ctx) => setSuspended(ctx, selection, false),
})

const cardBury = defineCommand({
  id: 'card.bury',
  title: 'Bury until tomorrow',
  schema: selecting({}),
  writes: true,
  ai: 'propose',
  impact: { kind: 'bury' },
  freeze: freezeCards,
  async execute(selection, ctx) {
    const dayStart = await ctx.settings.get('general.dayStart')
    const buriedUntil = nextStudyDayStart(ctx.clock.now(), ctx.clock.timeZone, dayStart)
    for (const card of await selectedCards(ctx, selection)) {
      if (card.buriedUntil !== buriedUntil) await ctx.store.put('cards', { ...card, buriedUntil })
    }
  },
})

const cardUnbury = defineCommand({
  id: 'card.unbury',
  title: 'Unbury cards',
  schema: selecting({}),
  writes: true,
  ai: 'propose',
  impact: { kind: 'unbury' },
  freeze: freezeCards,
  async execute(selection, ctx) {
    const now = ctx.clock.now()
    for (const card of await selectedCards(ctx, selection)) {
      if (isBuried(card, now)) await ctx.store.put('cards', { ...card, buriedUntil: null })
    }
  },
})

const cardFlag = defineCommand({
  id: 'card.flag',
  title: 'Flag cards',
  schema: selecting({ flag: z.enum(flagColors).nullable() }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'flag' },
  freeze: freezeCards,
  async execute({ flag, ...selection }, ctx) {
    for (const card of await selectedCards(ctx, selection)) {
      if (card.flag !== flag) await ctx.store.put('cards', { ...card, flag })
    }
  },
})

// Schedule changes are facts, like grades: they must hold after sync, in HLC order, whatever this
// device sees now. With `changeId`, each card's change is `<changeId>:<cardId>`, recorded once;
// without, a card that already has what the change gives is left alone.
async function changeIdFor(
  ctx: CommandContext,
  change: { kind: 'forget' } | { kind: 'due'; due: number; day: string; interval: number | null },
  changeId: string | undefined,
  cardId: string,
): Promise<string | null> {
  if (changeId === undefined) return ctx.ids.next()
  const id = `${changeId}:${cardId}`
  const made = await ctx.store.get('scheduleChanges', id)
  if (!made) return id
  // The id reused for another change is refused, as a review id is. A due date compares the day
  // asked for: its time moves with the time zone or day start.
  const same =
    made.kind === change.kind &&
    (change.kind === 'forget' ||
      (made.kind === 'due' &&
        (made.day === undefined ? made.due === change.due : made.day === change.day) &&
        made.interval === change.interval))
  if (!same) throw new CommandError('failed', `Change ${changeId} was already made otherwise`)
  return null
}

const changeIdParam = newId.optional()

const cardForget = defineCommand({
  id: 'card.forget',
  title: 'Reset cards to new',
  schema: selecting({ changeId: changeIdParam }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'reset' },
  freeze: freezeCards,
  // Reviews stay for stats and history but no longer schedule them. A card already new is left
  // alone: nothing for other devices to hear about.
  async execute({ changeId, ...selection }, ctx) {
    for (const card of await selectedCards(ctx, selection, { known: true })) {
      const state = (await ctx.store.get('schedules', card.id))?.state?.state ?? 'new'
      if (state === 'new') continue
      const id = await changeIdFor(ctx, { kind: 'forget' }, changeId, card.id)
      if (id === null) continue
      await recordScheduleChange(ctx, card.id, {
        changeId: id,
        kind: 'forget',
        at: ctx.clock.now(),
      })
    }
  },
})

const cardDueDateSet = defineCommand({
  id: 'card.dueDate.set',
  title: 'Set due date',
  schema: selecting({
    /** A date, not a count of days, so a retry another day means the same day. */
    day: z.iso.date(),
    /** Without it, a review card keeps its own; others take the days until then. */
    interval: z.number().int().min(1).max(36500).optional(),
    changeId: changeIdParam,
  }),
  writes: true,
  ai: 'propose',
  impact: { kind: 'dueDate' },
  freeze: freezeCards,
  // As Anki does, new and learning cards too; their memory state stays.
  async execute({ day, interval = null, changeId, ...selection }, ctx) {
    const dayStart = await ctx.settings.get('general.dayStart')
    const now = ctx.clock.now()
    const { timeZone } = ctx.clock
    const days = daysBetween(studyDay(now, timeZone, dayStart), day)
    const due = studyDayStart(day, timeZone, dayStart)
    // Retries first: a call repeated after its day has passed changes nothing.
    const toChange: { cardId: string; id: string }[] = []
    for (const card of await selectedCards(ctx, selection, { known: true })) {
      const state = (await ctx.store.get('schedules', card.id))?.state
      if (
        state?.state === 'review' &&
        state.due === due &&
        (interval === null || state.interval === interval)
      )
        continue
      const id = await changeIdFor(ctx, { kind: 'due', due, day, interval }, changeId, card.id)
      if (id !== null) toChange.push({ cardId: card.id, id })
    }
    if (toChange.length === 0) return
    if (days < 0) throw new CommandError('failed', `${day} has passed`)
    if (days > 36500) throw new CommandError('failed', `${day} is more than 100 years away`)
    for (const { cardId, id } of toChange) {
      await recordScheduleChange(ctx, cardId, {
        changeId: id,
        kind: 'due',
        at: now,
        due,
        day,
        days,
        interval,
      })
    }
  },
})

const isNew = (view: StudyView, card: CardRow) =>
  (view.states.get(card.id)?.state ?? 'new') === 'new'

// `random` shuffles by the run's HLC.
async function repositionOrder(
  ctx: CommandContext,
  view: StudyView,
  selection: Selection,
  sort: readonly SortKey[] | undefined,
): Promise<CardRow[]> {
  const cards = await selectedCards(ctx, selection, { view })
  if (sort) {
    return sortCards(view, cardContents(ctx.store, view.decks, ctx.renderer), cards, sort, {
      seed: ctx.clock.hlc,
      tieBreak: byNewOrder,
    })
  }
  return selection.cardIds ? cards : cards.toSorted(byNewOrder)
}

const cardReposition = defineCommand({
  id: 'card.reposition',
  title: 'Reposition new cards',
  schema: selecting({
    sort: repositionSort
      .optional()
      .describe(
        "The order the cards take: each key breaks the ties of the one before, then their current place in the queue (a note's cards stay together). Without it, cardIds keep the order listed and a query's cards their current order.",
      ),
  }).describe(
    "Puts new cards at the front of the new-card queue (they're studied next, within each deck's daily limit), in the order sort gives them. To shuffle one deck, give a query for it and sort random: the cards stay in their decks. Cards already studied keep their place. Each call puts its cards before those of every earlier call: calls stack in reverse, so give a whole order in one call's sort (field:Level with order ['N5','N4','N3'], then random to spread a grammar point's sentences), not one call per level.",
  ),
  writes: true,
  ai: 'propose',
  impact: { kind: 'reposition' },
  // Made exact: the cards in the order they take, with what the sort read then.
  async freeze({ sort, ...selection }, ctx) {
    const view = await selectionView(ctx)
    const cards = await repositionOrder(ctx, view, selection, sort)
    if (selection.query !== undefined) proposable(cards, selection.query)
    const fresh = cards.filter((card) => isNew(view, card)).length
    const studied = cards.length - fresh
    const matched =
      selection.query !== undefined ? `The query matched ${countOf(cards.length, 'card')}: ` : ''
    return {
      params: { cardIds: cards.map((card) => card.id) },
      summary: `${matched}${countOf(fresh, 'new card')} ${fresh === 1 ? 'goes' : 'go'} to the front of the new cards, in the order given${studied > 0 ? `; ${countOf(studied, 'card')} already studied ${studied === 1 ? 'keeps its' : 'keep their'} place` : ''}.`,
    }
  },
  // Before every new card; cards already first in this order are left as they are.
  async execute({ sort, ...selection }, ctx) {
    const view = await selectionView(ctx)
    const cards = await repositionOrder(ctx, view, selection, sort)
    const fresh = cards.filter((card) => isNew(view, card))
    const result = { repositioned: fresh.length, skipped: cards.length - fresh.length }
    const queue = view.cards.filter((card) => isNew(view, card)).toSorted(byNewOrder)
    if (fresh.every((card, i) => queue[i]?.id === card.id)) return result
    // A proposal applies its items in one run: positions count down from an earlier call's, so
    // calls stack the same way.
    const hlc = frontOrderHlc(ctx.clock.hlc)
    let first = FRONT_POSITIONS
    for (const card of view.cards) {
      if (card.order?.hlc === hlc) first = Math.min(first, card.order.position)
    }
    const start = first - fresh.length
    if (start < 0) throw new CommandError('failed', 'Too many cards repositioned in one change')
    for (const [i, card] of fresh.entries()) {
      await ctx.store.put('cards', { ...card, order: { hlc, position: start + i } })
    }
    return result
  },
})

export const commands = [
  cardMove,
  cardDelete,
  cardSuspend,
  cardUnsuspend,
  cardBury,
  cardUnbury,
  cardFlag,
  cardForget,
  cardDueDateSet,
  cardReposition,
  cardDeckSet,
  cardUpdate,
] as const
