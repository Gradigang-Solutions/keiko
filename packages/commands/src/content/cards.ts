import {
  cardOrdinals,
  cardTypes,
  clozeNumbers,
  nextStudyDayStart,
  type CardRow,
  type CardType,
} from '@keiko/core'
import { z } from 'zod'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { undoByRevert } from '../undo.ts'
import {
  cardSnapshotOf,
  entityId,
  requireCard,
  requireCards,
  requireDeck,
  newId,
  topicPath,
  unlessDeleted,
} from './lookup.ts'
import { ensureTopics } from './topics.ts'

const cardType = z.enum(cardTypes)
const cardIdList = z.array(entityId).min(1)
const tagList = z.array(topicPath)

const NO_CLOZE = 'A cloze card needs at least one {{c1::…}} deletion'
const hasCloze = (type: CardType, front: string) =>
  type !== 'cloze' || clozeNumbers(front).length > 0

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)]
}

/**
 * Whether a card asks the same question (and so keeps its history) once its note has `type`:
 * always within a type; across types, only the front-to-back card of basic and basicReverse.
 * A reverse card and a cloze card share ordinal 1 but ask different things.
 */
function keepsQuestion(card: CardRow, type: CardType): boolean {
  if (card.type === type) return true
  return card.ord === 0 && card.type !== 'cloze' && type !== 'cloze'
}

/**
 * Brings a note's cards in line with its type and front: creates the cards for new ordinals
 * (a reverse side, a new cloze number) and deletes the ones that no longer exist.
 */
async function reconcileSiblings(ctx: CommandContext, noteId: string, template: CardRow) {
  const siblings = (await ctx.store.where('cards', 'noteId', noteId)).filter(
    (card) => !card.deleted,
  )
  const wanted = cardOrdinals(template.type, template.front)
  for (const card of siblings) {
    if (!wanted.includes(card.ord)) {
      await ctx.store.emit('CardDeleted', card.id, { card: cardSnapshotOf(card) })
    }
  }
  // Notes created with a chosen id keep `<noteId>.<ord>` card ids for every card they get.
  const derived =
    siblings.length > 0 && siblings.every((card) => card.id === `${noteId}.${card.ord}`)
  for (const ord of wanted) {
    if (siblings.some((card) => card.ord === ord)) continue
    await ctx.store.emit(
      'CardCreated',
      derived ? `${noteId}.${ord}` : ctx.ids.next(`card:${ord}`),
      {
        position: ctx.clock.order(),
        card: {
          ...cardSnapshotOf(template),
          ord,
          flagged: false,
          suspended: false,
          buriedUntil: null,
          createdAt: ctx.clock.now(),
        },
      },
    )
  }
}

export const cardCreate = defineCommand({
  id: 'card.create',
  title: 'New card',
  schema: z
    .object({
      deckId: entityId,
      type: cardType,
      front: z.string().trim().min(1),
      back: z.string(),
      tags: tagList,
      /**
       * Chosen by the caller to make retries safe; the cards get `<noteId>.<ord>` ids, so later
       * changes (or proposal items) can refer to them. Generated otherwise.
       */
      noteId: newId.optional(),
      /** Where the card came from, e.g. "Make card" on a document highlight. */
      source: z.object({ highlightId: entityId }).optional(),
    })
    .refine((p) => hasCloze(p.type, p.front), { message: NO_CLOZE, path: ['front'] }),
  flags: ['S', 'U', 'P'],
  keys: 'Mod+Enter',
  keysScope: 'cardForm',
  async execute({ deckId, type, front, back, tags, source, noteId: requested }, ctx) {
    if (requested) {
      const made = (await ctx.store.where('cards', 'noteId', requested)).filter(
        (card) => !card.deleted,
      )
      if (made.length > 0) {
        return {
          cardIds: made.toSorted((a, b) => a.ord - b.ord).map((card) => card.id),
          createdTopicIds: [],
        }
      }
    }
    await requireDeck(ctx.store, deckId)
    const cardTags = unique(tags).toSorted()
    const createdTopicIds = await ensureTopics(ctx, cardTags)
    const noteId = requested ?? ctx.ids.next('note')
    const cardIds: string[] = []
    for (const ord of cardOrdinals(type, front)) {
      const cardId = requested ? `${requested}.${ord}` : ctx.ids.next(`card:${ord}`)
      cardIds.push(cardId)
      await ctx.store.emit('CardCreated', cardId, {
        position: ctx.clock.order(),
        card: {
          noteId,
          deckId,
          type,
          ord,
          front,
          back,
          tags: cardTags,
          flagged: false,
          suspended: false,
          buriedUntil: null,
          createdAt: ctx.clock.now(),
        },
      })
    }
    if (source) {
      const highlight = await ctx.store.get('highlights', source.highlightId)
      if (!highlight || highlight.deleted) {
        throw new CommandError('notFound', `No highlight ${source.highlightId}`)
      }
      for (const cardId of cardIds) {
        await ctx.store.emit('HighlightCardLinked', source.highlightId, { cardId, linked: true })
      }
    }
    return { cardIds, createdTopicIds }
  },
  undo: undoByRevert,
})

export const cardUpdate = defineCommand({
  id: 'card.update',
  title: 'Edit card',
  schema: z
    .object({
      cardId: entityId,
      front: z.string().trim().min(1).optional(),
      back: z.string().optional(),
      type: cardType.optional(),
    })
    .refine(
      (p) => p.front !== undefined || p.back !== undefined || p.type !== undefined,
      'Nothing to update',
    ),
  flags: ['S', 'U', 'P'],
  keys: 'Mod+S',
  keysScope: 'cardEditor',
  async execute({ cardId, ...fields }, ctx) {
    const found = await ctx.store.get('cards', cardId)
    if (found?.deleted) {
      // A repeat of an update that removed this card (reverse to basic, a cloze number taken
      // out): its note's remaining cards already have the fields, so there's nothing to do.
      const live = (await ctx.store.where('cards', 'noteId', found.noteId)).filter(
        (c) => !c.deleted,
      )
      const applied = (c: (typeof live)[number]) =>
        (fields.front ?? c.front) === c.front &&
        (fields.back ?? c.back) === c.back &&
        (fields.type ?? c.type) === c.type
      if (live.length > 0 && live.every(applied)) return
    }
    const card = await requireCard(ctx.store, cardId)
    const next = {
      front: fields.front ?? card.front,
      back: fields.back ?? card.back,
      type: fields.type ?? card.type,
    }
    // Depends on the card's current type, so it's a refusal rather than a schema rule.
    if (!hasCloze(next.type, next.front)) throw new CommandError('failed', NO_CLOZE)
    const siblings = (await ctx.store.where('cards', 'noteId', card.noteId)).filter(
      (c) => !c.deleted,
    )
    for (const sibling of siblings) {
      // A card whose question changes with the type goes; its replacement starts new, and its
      // reviews stay with it (they still count in stats).
      if (!keepsQuestion(sibling, next.type)) {
        await ctx.store.emit('CardDeleted', sibling.id, { card: cardSnapshotOf(sibling) })
        continue
      }
      const changes: Partial<typeof next> = {}
      const previous: Partial<typeof next> = {}
      for (const key of ['front', 'back', 'type'] as const) {
        if (next[key] === sibling[key]) continue
        Object.assign(changes, { [key]: next[key] })
        Object.assign(previous, { [key]: sibling[key] })
      }
      if (Object.keys(changes).length > 0) {
        await ctx.store.emit('CardFieldsUpdated', sibling.id, { ...changes, previous })
      }
    }
    await reconcileSiblings(ctx, card.noteId, { ...card, ...next })
  },
  undo: undoByRevert,
})

export const cardTagsUpdate = defineCommand({
  id: 'card.tags.update',
  title: 'Retag cards',
  schema: z
    .object({
      cardIds: cardIdList,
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
  async execute({ cardIds, add = [], remove = [], set }, ctx) {
    const cards = await requireCards(ctx.store, cardIds)
    const changes = cards.map((card) => {
      const target = set
        ? unique(set)
        : unique([...card.tags.filter((tag) => !remove.includes(tag)), ...add])
      return {
        card,
        add: target.filter((tag) => !card.tags.includes(tag)),
        remove: card.tags.filter((tag) => !target.includes(tag)),
      }
    })
    const createdTopicIds = await ensureTopics(ctx, unique(changes.flatMap((change) => change.add)))
    for (const change of changes) {
      if (change.add.length === 0 && change.remove.length === 0) continue
      await ctx.store.emit('CardTagsChanged', change.card.id, {
        add: change.add,
        remove: change.remove,
      })
    }
    return { createdTopicIds }
  },
  undo: undoByRevert,
})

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
    for (const id of new Set(cardIds)) {
      const card = await unlessDeleted(ctx.store, 'cards', id)
      if (card) await ctx.store.emit('CardDeleted', id, { card: cardSnapshotOf(card) })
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
  schema: z.object({ cardIds: cardIdList, flagged: z.boolean() }),
  flags: ['S', 'U', 'P'],
  async execute({ cardIds, flagged }, ctx) {
    for (const card of await requireCards(ctx.store, cardIds)) {
      if (card.flagged !== flagged) await ctx.store.emit('CardFlagged', card.id, { flagged })
    }
  },
  undo: undoByRevert,
})
