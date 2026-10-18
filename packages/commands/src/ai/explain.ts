import { stripHtml } from '@keiko/core'
import { z } from 'zod'
import { liveDecks } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { aiOn, answering, chatOrFail, chatsOf, modelOf, needs, profileOf } from './chat.ts'
import { filesOf, fixReasons, titleOf, type ChatEntry, type FixReason } from './conversation.ts'

const id = z.string().min(1).max(100)

/** A card face as one line of plain text. */
const plain = (html: string) => stripHtml(html).replace(/\s+/g, ' ').trim()

/** A card's question and answer as plain text, for the model and for titles. */
async function cardText(ctx: CommandContext, cardId: string) {
  const card = await ctx.store.get('cards', cardId)
  if (!card || card.deleted) throw new CommandError('notFound', `No card ${cardId}`)
  const decks = new Map((await liveDecks(ctx.store)).map((deck) => [deck.id, deck]))
  const { front, back } = await cardContents(ctx.store, decks)(card)
  return { card, front: plain(front), back: plain(back) }
}

/** Keeps the user's message (or a screen's request for them) in a chat, then answers it. */
async function ask(
  ctx: CommandContext,
  chat: string,
  entry: Extract<ChatEntry, { role: 'user' }>,
  options: { cards?: boolean; messageId?: string } = {},
) {
  const { chats } = needs(ctx.services)
  await chats.append(chat, [
    {
      id: options.messageId ?? ctx.ids.next(),
      at: ctx.clock.now(),
      files: filesOf(entry),
      body: entry,
    },
  ])
  return answering(chat, ctx, options.cards ? { cards: true } : {})
}

/** An explanation's chat for a card: one per card, so it's shown again when it's explained again. */
export const explanationOf = (cardId: string) => `explain-${cardId}`

export const aiCardExplain = defineCommand({
  id: 'ai.card.explain',
  title: 'Explain with AI',
  schema: z.object({ cardId: id }),
  writes: false,
  ai: 'never',
  long: true,
  keys: 'E',
  keysScope: 'review',
  isEnabled: aiOn,
  /**
   * Explains a card (02 §5.1), grounded in its topics' material: in a chat of the card's own,
   * kept out of Ask AI's list. A card explained already shows its explanation again, with no
   * request; one whose explanation failed is asked again.
   */
  async execute({ cardId }, ctx) {
    const { ai, chats } = needs(ctx.services)
    const chat = explanationOf(cardId)
    const here = await chats.chat(chat)
    const answered = here
      ? (await chats.messages(chat)).some(
          (message) => (message.body as ChatEntry).role === 'assistant',
        )
      : false
    if (answered) return { chatId: chat, cached: true, end: null }
    await modelOf(ai, profileOf('explain').feature, ctx)
    const { card, front, back } = await cardText(ctx, cardId)
    if (!here)
      await chats.create(chat, ctx.clock.now(), {
        task: 'explain',
        listed: false,
        title: titleOf(front || cardId),
      })
    const text = `Explain this card (card id ${cardId}, note id ${card.noteId}).\nQuestion: ${front}\nAnswer: ${back}`
    const result = await ask(ctx, chat, {
      role: 'user',
      parts: [{ type: 'text', text }],
      context: [{ kind: 'cards', ids: [cardId], label: (front || cardId).slice(0, 200) }],
      intent: { kind: 'explain' },
    })
    return { chatId: chat, cached: false, end: result.end }
  },
})

export const aiExplanationFollowUp = defineCommand({
  id: 'ai.explanation.followUp',
  title: 'Ask a follow-up',
  schema: z.object({
    chatId: id,
    /** Chosen by the caller: sending it again changes nothing. */
    messageId: id.optional(),
    text: z.string().trim().min(1).max(10_000),
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /** A question about an explanation (Simpler, Give an analogy, or the user's own). */
  async execute({ chatId: chat, messageId, text }, ctx) {
    const chats = chatsOf(ctx.services)
    await chatOrFail(chats, chat)
    if (messageId && (await chats.messages(chat)).some((message) => message.id === messageId))
      return { end: null, proposalId: null }
    return ask(
      ctx,
      chat,
      { role: 'user', parts: [{ type: 'text', text }] },
      messageId ? { messageId } : {},
    )
  },
})

export const aiCardPropose = defineCommand({
  id: 'ai.card.propose',
  title: 'Propose a card',
  schema: z.object({ chatId: id }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /**
   * From an explanation, a card for the fact the user is missing: a proposal, never a saved card;
   * proposed during a review, it waits in Pending changes for after the session.
   */
  async execute({ chatId: chat }, ctx) {
    await chatOrFail(chatsOf(ctx.services), chat)
    return ask(
      ctx,
      chat,
      {
        role: 'user',
        parts: [{ type: 'text', text: 'Propose one card for the fact I’m missing here.' }],
        intent: { kind: 'propose' },
      },
      { cards: true },
    )
  },
})

export const aiSelectionExplain = defineCommand({
  id: 'ai.selection.explain',
  title: 'Explain selection',
  schema: z.object({
    materialId: id,
    text: z.string().trim().min(1).max(5000),
    /** The page it's on (a document's), from 1. */
    page: z.number().int().min(1).optional(),
    /** Chosen by the caller, to follow the explanation as it's written. */
    chatId: id.optional(),
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /** Explains a passage of the user's material (04b), in a chat of its own kept out of Ask AI's list. */
  async execute({ materialId, text, page, chatId }, ctx) {
    const { ai, chats } = needs(ctx.services)
    const material = await ctx.store.get('materials', materialId)
    if (!material || material.deleted)
      throw new CommandError('notFound', `No material ${materialId}`)
    await modelOf(ai, profileOf('explain').feature, ctx)
    const chat = chatId ?? ctx.ids.next()
    if (!(await chats.chat(chat)))
      await chats.create(chat, ctx.clock.now(), {
        task: 'explain',
        listed: false,
        title: titleOf(text),
      })
    const where = page ? ` (page ${page})` : ''
    const result = await ask(ctx, chat, {
      role: 'user',
      parts: [
        {
          type: 'text',
          text: `Explain this passage from “${material.title}”${where} (material id ${materialId}):\n\n> ${text.replace(/\n/g, '\n> ')}`,
        },
      ],
      context: [
        { kind: 'material', id: materialId, label: material.title.slice(0, 200) || materialId },
      ],
      intent: { kind: 'explainSelection', text: text.slice(0, 500) },
    })
    return { chatId: chat, end: result.end }
  },
})

const reasonText: Record<FixReason, string> = {
  wrong: 'wrong (its answer, or its question, says something false)',
  ambiguous: 'ambiguous (more than one answer fits its question)',
  tooLong: 'too long (it asks for more than one fact, or its answer is long)',
}

export const aiCardFix = defineCommand({
  id: 'ai.card.fix',
  title: 'Fix with AI',
  schema: z.object({ cardId: id, reason: z.enum(fixReasons) }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /**
   * Fixes a card the user marked wrong, ambiguous or too long (architecture/ai.md §10): the same
   * fact, only what fixes it, split into at most 3 cards; a proposal that waits in Pending
   * changes, its chat kept out of Ask AI's list.
   */
  async execute({ cardId, reason }, ctx) {
    const { ai, chats } = needs(ctx.services)
    await modelOf(ai, profileOf('fix').feature, ctx)
    const { card, front, back } = await cardText(ctx, cardId)
    const chat = ctx.ids.next()
    await chats.create(chat, ctx.clock.now(), {
      task: 'fix',
      listed: false,
      title: titleOf(front || cardId),
    })
    const text = `Fix this card (card id ${cardId}, note id ${card.noteId}, deck id ${card.deckId}): it's ${reasonText[reason]}.\nQuestion: ${front}\nAnswer: ${back}`
    const result = await ask(ctx, chat, {
      role: 'user',
      parts: [{ type: 'text', text }],
      context: [{ kind: 'cards', ids: [cardId], label: (front || cardId).slice(0, 200) }],
      intent: { kind: 'fix', reason },
    })
    return { chatId: chat, ...result }
  },
})

export const aiChatKeep = defineCommand({
  id: 'ai.chat.keep',
  title: 'Continue in Ask AI',
  schema: z.object({ chatId: id }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  /** An explanation or a fix becomes an Ask AI chat: listed there, answered as one. */
  async execute({ chatId: chat }, ctx) {
    const chats = chatsOf(ctx.services)
    const info = await chatOrFail(chats, chat)
    if (info.listed !== false && info.task === 'chat') return
    await chats.update(chat, { listed: true, task: 'chat' }, ctx.clock.now())
  },
})
