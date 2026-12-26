import { plainLine } from '@keiko/core'
import { z } from 'zod'
import { liveDecks, noCard } from '../content/lookup.ts'
import { cardContents } from '../content/render.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { CommandError } from '../errors.ts'
import { aiOn, answering, chatOrFail, chatsOf, modelOf, needs, profileOf } from './chat.ts'
import { aboveAnswer, markedText } from './views.ts'
import { filesOf, fixReasons, titleOf, type ChatEntry, type FixReason } from './conversation.ts'

const id = z.string().min(1).max(100)

const line = (text: string) => text.replaceAll('\n', ' ')

async function cardText(ctx: CommandContext, cardId: string) {
  const card = await ctx.store.get('cards', cardId)
  if (!card || card.deleted) throw await noCard(ctx.store, cardId)
  const decks = new Map((await liveDecks(ctx.store)).map((deck) => [deck.id, deck]))
  const { front, addedAbove, answer } = await cardContents(ctx.store, decks, ctx.renderer)(card)
  const back = [aboveAnswer(front, addedAbove), markedText(answer)].filter(Boolean).join(' ')
  return { card, title: plainLine(front), front: line(markedText(front)), back: line(back) }
}

async function ask(
  ctx: CommandContext,
  chat: string,
  entry: Extract<ChatEntry, { role: 'user' }>,
  options: { messageId?: string } = {},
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
  return answering(chat, ctx)
}

/** One per card, so explaining it again shows the explanation again. */
export const explanationOf = (cardId: string) => `explain-${cardId}`

const aiCardExplain = defineCommand({
  id: 'ai.card.explain',
  title: 'Explain with AI',
  schema: z.object({ cardId: id }),
  writes: false,
  ai: 'never',
  long: true,
  keys: 'E',
  keysScope: 'review',
  isEnabled: aiOn,
  /** An explanation shows again with no request; a failed one is asked again. */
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
    const { card, title, front, back } = await cardText(ctx, cardId)
    if (!here)
      await chats.create(chat, ctx.clock.now(), {
        task: 'explain',
        listed: false,
        title: titleOf(title || cardId),
      })
    const text = `Explain this card (card id ${cardId}, note id ${card.noteId}).\nQuestion: ${front}\nAnswer: ${back}`
    const result = await ask(ctx, chat, {
      role: 'user',
      parts: [{ type: 'text', text }],
      context: [{ kind: 'cards', ids: [cardId], label: (title || cardId).slice(0, 200) }],
      intent: { kind: 'explain' },
    })
    return { chatId: chat, cached: false, end: result.end }
  },
})

const aiExplanationFollowUp = defineCommand({
  id: 'ai.explanation.followUp',
  title: 'Ask a follow-up',
  schema: z.object({
    chatId: id,
    messageId: id.optional(),
    text: z.string().trim().min(1).max(10_000),
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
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

const aiCardPropose = defineCommand({
  id: 'ai.card.propose',
  title: 'Propose a card',
  schema: z.object({ chatId: id }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /** Proposed during a review, it waits in Pending changes for after the session. */
  async execute({ chatId: chat }, ctx) {
    await chatOrFail(chatsOf(ctx.services), chat)
    return ask(ctx, chat, {
      role: 'user',
      parts: [{ type: 'text', text: 'Propose one card for the fact I’m missing here.' }],
      intent: { kind: 'propose' },
    })
  },
})

const aiSelectionExplain = defineCommand({
  id: 'ai.selection.explain',
  title: 'Explain selection',
  schema: z.object({
    materialId: id,
    text: z.string().trim().min(1).max(5000),
    page: z.number().int().min(1).optional(),
    chatId: id.optional(),
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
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

const aiCardFix = defineCommand({
  id: 'ai.card.fix',
  title: 'Fix with AI',
  schema: z.object({ cardId: id, reason: z.enum(fixReasons) }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  async execute({ cardId, reason }, ctx) {
    const { ai, chats } = needs(ctx.services)
    await modelOf(ai, profileOf('fix').feature, ctx)
    const { card, title, front, back } = await cardText(ctx, cardId)
    const chat = ctx.ids.next()
    await chats.create(chat, ctx.clock.now(), {
      task: 'fix',
      listed: false,
      title: titleOf(title || cardId),
    })
    const text = `Fix this card (card id ${cardId}, note id ${card.noteId}, deck id ${card.deckId}): it's ${reasonText[reason]}.\nQuestion: ${front}\nAnswer: ${back}`
    const result = await ask(ctx, chat, {
      role: 'user',
      parts: [{ type: 'text', text }],
      context: [{ kind: 'cards', ids: [cardId], label: (title || cardId).slice(0, 200) }],
      intent: { kind: 'fix', reason },
    })
    return { chatId: chat, ...result }
  },
})

const aiChatKeep = defineCommand({
  id: 'ai.chat.keep',
  title: 'Continue in Ask AI',
  schema: z.object({ chatId: id }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  async execute({ chatId: chat }, ctx) {
    const chats = chatsOf(ctx.services)
    const info = await chatOrFail(chats, chat)
    if (info.listed !== false && info.task === 'chat') return
    await chats.update(chat, { listed: true, task: 'chat' }, ctx.clock.now())
  },
})

export const commands = [
  aiCardExplain,
  aiExplanationFollowUp,
  aiCardPropose,
  aiSelectionExplain,
  aiCardFix,
  aiChatKeep,
] as const
