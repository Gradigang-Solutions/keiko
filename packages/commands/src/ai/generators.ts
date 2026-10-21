import { deckColors, isWithinTopic, plainLine } from '@keiko/core'
import { z } from 'zod'
import {
  deckPath,
  highlightCards,
  liveCards,
  liveDecks,
  requireDeck,
  requireTopic,
} from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { aiOn, chatsOf, modelOf, needs, post, profileOf } from './chat.ts'
import { CONTEXT_CARDS_MAX, titleOf } from './conversation.ts'

const id = z.string().min(1).max(100)

/**
 * The generators (A6, architecture/ai.md §10): each starts a chat with a task of its own (its
 * instructions, its tools) whose changes are proposals. Nothing is written until the user applies
 * them, so none of them writes.
 */

export const aiDeckDraft = defineCommand({
  id: 'ai.deck.draft',
  title: 'Build a deck with AI',
  schema: z.object({
    /** Chosen by the caller: a new chat, or one of Ask AI's that becomes the deck's. */
    chatId: id,
    /** The deck New deck named: the AI proposes it, so discarding the proposal leaves nothing. */
    deck: z
      .object({
        name: z.string().trim().min(1).max(100),
        parentId: id.optional(),
        color: z.enum(deckColors).optional(),
      })
      .optional(),
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /**
   * Makes a chat one that builds a deck with the user (architecture/ai.md §10): a few questions,
   * then the deck a topic at a time, into one proposal. Given the deck New deck named, it asks
   * its first question at once; else the user's first message starts it.
   */
  async execute({ chatId: chat, deck }, ctx) {
    const { ai, chats } = needs(ctx.services)
    const at = ctx.clock.now()
    const info = (await chats.chat(chat)) ?? (await chats.create(chat, at, { task: 'deck' }))
    if (info.task !== 'deck') await chats.update(chat, { task: 'deck', listed: true }, at)
    if (!deck || (await chats.messages(chat)).length > 0)
      return { chatId: chat, end: null, proposalId: null }
    await modelOf(ai, profileOf('deck').feature, ctx)
    const decks = new Map((await liveDecks(ctx.store)).map((row) => [row.id, row]))
    if (deck.parentId) await requireDeck(ctx.store, deck.parentId)
    const inside = deck.parentId
      ? ` inside the deck ${deckPath(decks, deck.parentId)} (id ${deck.parentId})`
      : ' at the top level'
    const color = deck.color ? `, colour ${deck.color}` : ''
    const result = await post(ctx, chat, {
      text: `Help me build a new deck named “${deck.name}”${inside}${color}.`,
      intent: { kind: 'buildDeck', name: deck.name },
      title: deck.name,
    })
    return { chatId: chat, ...result }
  },
})

export const aiTopicMaterialDraft = defineCommand({
  id: 'ai.topic.material.draft',
  title: 'Draft material with AI',
  schema: z.object({ topicId: id, chatId: id }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /**
   * Drafts a topic's material in an Ask AI chat (03, 04): its summary when it has none, notes
   * when it needs them; the user steers it there. Applied, they show as drafted with AI until
   * the user edits them.
   */
  async execute({ topicId, chatId: chat }, ctx) {
    const { ai, chats } = needs(ctx.services)
    const topic = await requireTopic(ctx.store, topicId)
    if (await chats.chat(chat)) return { chatId: chat, end: null, proposalId: null }
    await modelOf(ai, profileOf('material').feature, ctx)
    await chats.create(chat, ctx.clock.now(), {
      task: 'material',
      context: [{ kind: 'topic', id: topic.id, label: topic.path }],
    })
    const result = await post(ctx, chat, {
      text: `Draft material for the topic ${topic.path} (id ${topic.id}).`,
      intent: { kind: 'draftMaterial', topic: topic.path },
      title: titleOf(topic.title ?? topic.path),
    })
    return { chatId: chat, ...result }
  },
})

export const aiCardDraftFromHighlights = defineCommand({
  id: 'ai.card.draftFromHighlights',
  title: 'Draft cards from highlights',
  schema: z.object({
    materialId: id,
    /** The highlights to draft from; those without a card yet when left out. */
    highlightIds: z.array(id).min(1).max(100).optional(),
    /** The deck the cards go to; the one holding most of the topic's cards when left out. */
    deckId: id.optional(),
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /**
   * Drafts cards from a document's highlights (04b), each tagged with its topic and linked to its
   * highlight: a proposal that waits in Pending changes, its chat kept out of Ask AI's list.
   */
  async execute({ materialId, highlightIds, deckId }, ctx) {
    const { ai, chats } = needs(ctx.services)
    const material = await ctx.store.get('materials', materialId)
    if (!material || material.deleted)
      throw new CommandError('notFound', `No material ${materialId}`)
    const topic = await requireTopic(ctx.store, material.topicId)
    const live = (await ctx.store.where('highlights', 'materialId', materialId)).filter(
      (h) => !h.deleted,
    )
    const made = await highlightCards(ctx.store, live)
    const highlights = live
      .filter((h) =>
        highlightIds ? highlightIds.includes(h.id) : (made.get(h.id) ?? []).length === 0,
      )
      .toSorted((a, b) => a.page - b.page || a.range.start - b.range.start)
    if (highlights.length === 0)
      throw new CommandError('failed', 'Every highlight has its card already')
    const deck = deckId ? await requireDeck(ctx.store, deckId) : await deckOfTopic(ctx, topic.path)
    if (!deck) throw new CommandError('failed', 'Choose a deck for the cards')
    await modelOf(ai, profileOf('highlights').feature, ctx)
    const decks = new Map((await liveDecks(ctx.store)).map((row) => [row.id, row]))
    const chat = ctx.ids.next()
    await chats.create(chat, ctx.clock.now(), {
      task: 'highlights',
      listed: false,
      context: [{ kind: 'material', id: materialId, label: material.title.slice(0, 200) }],
    })
    const passages = highlights.map(
      (h) =>
        `- highlight ${h.id} (page ${h.page}): “${h.text}”${h.note ? ` (the user's note: ${h.note})` : ''}`,
    )
    const result = await post(ctx, chat, {
      text: `Draft cards from my highlights in “${material.title}” (material id ${materialId}), topic ${topic.path}. Put them in the deck ${deckPath(decks, deck.id)} (id ${deck.id}).\n\n${passages.join('\n')}`,
      intent: { kind: 'draftFromHighlights', count: highlights.length },
      title: titleOf(material.title),
    })
    return { chatId: chat, ...result }
  },
})

/** The deck holding most of a topic's cards (its subtopics' included); null when it has none. */
async function deckOfTopic(ctx: { store: Parameters<typeof liveCards>[0] }, path: string) {
  const counts = new Map<string, number>()
  for (const card of await liveCards(ctx.store)) {
    if (card.tags.some((tag) => isWithinTopic(tag, path)))
      counts.set(card.deckId, (counts.get(card.deckId) ?? 0) + 1)
  }
  const [best] = [...counts].toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return best ? await ctx.store.get('decks', best[0]) : null
}

/** A card's question as one line of plain text; null for a card that isn't there. */
async function cardQuestion(ctx: CommandContext, cardId: string): Promise<string | null> {
  const card = await ctx.store.get('cards', cardId)
  if (!card || card.deleted) return null
  const decks = new Map((await liveDecks(ctx.store)).map((deck) => [deck.id, deck]))
  const { front } = await cardContents(ctx.store, decks)(card)
  return plainLine(front) || null
}

export const aiCardEdit = defineCommand({
  id: 'ai.card.edit',
  title: 'Edit with AI',
  schema: z.object({ chatId: id, cardIds: z.array(id).min(1).max(CONTEXT_CARDS_MAX) }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  /**
   * An Ask AI chat about the cards selected (06), to change them as the user asks: their first
   * message carries the cards' notes (architecture/ai.md §10).
   */
  async execute({ chatId: chat, cardIds }, ctx) {
    const chats = chatsOf(ctx.services)
    if (await chats.chat(chat)) return { chatId: chat }
    const ids = [...new Set(cardIds)]
    // One card's chip shows its question; several, their count (in the user's language).
    const label =
      ids.length === 1 ? ((await cardQuestion(ctx, ids[0]!)) ?? ids[0]!) : `${ids.length} cards`
    await chats.create(chat, ctx.clock.now(), {
      task: 'edit',
      context: [{ kind: 'cards', ids, label: label.slice(0, 200) }],
    })
    return { chatId: chat }
  },
})
