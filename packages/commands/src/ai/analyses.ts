import type { ChatTask } from '@keiko/core'
import { WEAK_SPOT_DAYS } from '@keiko/core'
import { z } from 'zod'
import { deckPath, liveDecks, requireDeck, requireTopic } from '../content/lookup.ts'
import { defineCommand, type CommandContext } from '../define.ts'
import { statsRanges } from '../ui/types.ts'
import { CommandError } from '../errors.ts'
import { reviewSessionGet } from '../review/queries.ts'
import { aiOn, modelOf, needs, post, profileOf } from './chat.ts'
import { sameItem, type ChatIntent, type ContextItem } from './conversation.ts'
import { readsOf, tagsDigest, trendDigest, weakSpotsDigest } from './digests.ts'

const id = z.string().min(1).max(100)
const title = z.string().trim().min(1).max(200).optional()

/** What they fix are proposals, so none of them writes. */

interface Opening {
  context: Exclude<ContextItem, { kind: 'file' }>[]
  text: string
  intent: ChatIntent
  title: string
  details?: string
}

/** A chat with messages is left as it is, so starting again changes nothing. */
async function analysis(
  ctx: CommandContext,
  chat: string,
  task: ChatTask,
  opening: () => Promise<Opening>,
) {
  const { ai, chats } = needs(ctx.services)
  const info = await chats.chat(chat)
  if (info && (await chats.messages(chat)).length > 0)
    return { chatId: chat, end: null, proposalId: null }
  await modelOf(ai, profileOf(task).feature, ctx)
  const { context, ...message } = await opening()
  const at = ctx.clock.now()
  if (!info) await chats.create(chat, at, { task, context })
  else {
    const kept = info.context as ContextItem[]
    await chats.update(
      chat,
      {
        task,
        listed: true,
        context: [...kept, ...context.filter((item) => !kept.some((k) => sameItem(k, item)))],
      },
      at,
    )
  }
  return { chatId: chat, ...(await post(ctx, chat, message)) }
}

const aiSessionAnalyze = defineCommand({
  id: 'ai.session.analyze',
  title: 'Analyze session',
  schema: z.object({
    chatId: id,
    sessionId: z.union([z.literal('latest'), id]),
    label: z.string().trim().min(1).max(200).optional(),
    title,
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  async execute({ chatId: chat, sessionId, label, title: named }, ctx) {
    return analysis(ctx, chat, 'session', async () => {
      const session = await reviewSessionGet.run({ sessionId }, readsOf(ctx))
      const chip = label ?? `Session · ${session.date}`
      return {
        context: [{ kind: 'session', id: session.id, label: chip }],
        text: `Analyze my review session of ${session.date} (id ${session.id}).`,
        intent: { kind: 'analyzeSession' },
        title: named ?? chip,
      }
    })
  },
})

const aiTopicAnalyze = defineCommand({
  id: 'ai.topic.analyze',
  title: 'Ask AI why',
  schema: z.object({
    chatId: id,
    topicId: id.optional(),
    title,
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  async execute({ chatId: chat, topicId, title: named }, ctx) {
    return analysis(ctx, chat, 'weakSpots', async () => {
      const topic = topicId ? await requireTopic(ctx.store, topicId) : null
      const digest = await weakSpotsDigest(readsOf(ctx), topic?.id ?? null)
      if (digest.failed === 0)
        throw new CommandError(
          'failed',
          `No card was answered Again in the last ${WEAK_SPOT_DAYS} days`,
        )
      return {
        context: topic ? [{ kind: 'topic', id: topic.id, label: topic.path }] : [],
        text: topic
          ? `Why do I keep failing these cards in the topic ${topic.path}?`
          : 'Why do I keep failing these cards?',
        intent: { kind: 'analyzeWeakSpots', topic: topic?.path ?? null },
        title: named ?? (topic ? `Why I fail ${topic.path}` : 'Why I fail these cards'),
        details: digest.text,
      }
    })
  },
})

const aiStatsExplain = defineCommand({
  id: 'ai.stats.explain',
  title: 'Explain a trend',
  schema: z.object({
    chatId: id,
    range: z.enum(statsRanges),
    scope: z.object({ deckId: id.optional(), topicId: id.optional() }).optional(),
    title,
  }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  async execute({ chatId: chat, range, scope = {}, title: named }, ctx) {
    return analysis(ctx, chat, 'trend', async () => {
      const deck = scope.deckId ? await requireDeck(ctx.store, scope.deckId) : null
      const topic = scope.topicId ? await requireTopic(ctx.store, scope.topicId) : null
      const decks = new Map((await liveDecks(ctx.store)).map((row) => [row.id, row]))
      const what = deck ? deckPath(decks, deck.id) : (topic?.path ?? null)
      const digest = await trendDigest(readsOf(ctx), range, {
        ...(deck ? { deckId: deck.id } : {}),
        ...(topic ? { topicId: topic.id } : {}),
      })
      return {
        context: deck
          ? [{ kind: 'deck', id: deck.id, label: what! }]
          : topic
            ? [{ kind: 'topic', id: topic.id, label: topic.path }]
            : [],
        text: `Explain the trend in my stats${what ? ` for ${what}` : ''} (range ${range}).`,
        intent: {
          kind: 'explainStats',
          range,
          scope: what,
          goal: await ctx.settings.get('review.retention'),
          bucket: digest.bucket,
          chart: digest.chart,
        },
        title: named ?? `Stats trend${what ? ` · ${what}` : ''}`,
        details: digest.text,
      }
    })
  },
})

const aiTagsCleanup = defineCommand({
  id: 'ai.tags.cleanup',
  title: 'Clean up my tags',
  schema: z.object({ chatId: id, title }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  async execute({ chatId: chat, title: named }, ctx) {
    return analysis(ctx, chat, 'tags', async () => ({
      context: [],
      text: 'Clean up my topics (tags).',
      intent: { kind: 'cleanUpTags' },
      title: named ?? 'Clean up my tags',
      details: await tagsDigest(readsOf(ctx)),
    }))
  },
})

export const commands = [aiSessionAnalyze, aiTopicAnalyze, aiStatsExplain, aiTagsCleanup] as const
