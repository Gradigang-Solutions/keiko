import type { CommandId, QueryId } from '../registry.ts'
import {
  AiError,
  chatTask,
  deckTask,
  editTask,
  explainTask,
  fixTask,
  highlightsTask,
  materialTask,
  runAgent,
  sessionTask,
  tagsTask,
  trendTask,
  weakSpotsTask,
  type Ai,
  type AgentTools,
  type Feature,
  type Model,
  type Reasoning,
  type Task,
  type Tool,
} from '@keiko/ai'
import type { ChatTask, DeviceChats } from '@keiko/data'
import { z } from 'zod'
import {
  defineCommand,
  defineQuery,
  type AvailabilityContext,
  type CommandContext,
  type Services,
} from '../define.ts'
import { CommandError } from '../errors.ts'
import { asksPage, asPage, compareIds, pageOf, pageParams, type PageOrder } from '../paging.ts'
import type { AnswerEnd, AnswerRun, Answers } from './answers.ts'
import {
  contextItem,
  conversationOf,
  filesOf,
  sameItem,
  titleOf,
  type ChatEntry,
  type ChatIntent,
  type ContextItem,
} from './conversation.ts'
import { contextDetails } from './details.ts'
import { userLanguage } from './language.ts'

const id = z.string().min(1).max(100)
const chatId = id

/** Chats need AI turned on; off, they stay readable (architecture/ai.md §5). */
export const aiOn = async (ctx: AvailabilityContext) =>
  (await ctx.settings.get('ai.enabled')) === true

export function chatsOf(services: Services): DeviceChats {
  if (!services.chats) throw new CommandError('unavailable', 'Chats aren’t available here')
  return services.chats
}

export function needs(services: Services): { ai: Ai; chats: DeviceChats; answers: Answers } {
  if (!services.ai || !services.answers || !services.agentTools)
    throw new CommandError('unavailable', 'AI isn’t available here')
  return { ai: services.ai, chats: chatsOf(services), answers: services.answers }
}

export async function chatOrFail(chats: DeviceChats, chat: string) {
  const found = await chats.chat(chat)
  if (!found) throw new CommandError('notFound', `No chat ${chat}`)
  return found
}

/**
 * What an answer is, by its chat's task: its instructions, the kind of work it is (its model and
 * effort on this device) and the tools it offers, the same on every request of a chat (a thinking
 * block is bound to them). An explanation reads and may propose a card (its instructions keep it
 * to when it's asked); a fix rewrites and splits notes; a generator proposes what it makes; Ask AI
 * may call anything. `replies`: it may end an answer with quick replies. `continues`: its answers
 * add to the chat's pending proposal (a deck drafted in parts is one proposal).
 */
interface Profile {
  task: Task
  feature: Exclude<Feature, 'test'>
  /** What the request log says it is. */
  label: string
  /**
   * The tools loaded from the start (what the task uses most); the others it offers are deferred,
   * found with tool search when needed, so they cost nothing until then.
   */
  core: readonly (CommandId | QueryId)[]
  include?: (id: string, kind: 'query' | 'proposed' | 'direct') => boolean
  replies?: boolean
  continues?: boolean
}

const reads = (_command: string, kind: string) => kind === 'query'

/** Reads, the commands given (proposed), and withdrawing what it proposed. */
const readsAnd =
  (...ids: CommandId[]) =>
  (command: string, kind: 'query' | 'proposed' | 'direct') =>
    reads(command, kind) ||
    (ids as readonly string[]).includes(command) ||
    command === ('proposal.withdraw' satisfies CommandId)

export function profileOf(task: ChatTask | undefined): Profile {
  switch (task) {
    case 'explain':
      return {
        task: explainTask,
        feature: 'explain',
        label: 'Explain',
        core: ['card.get', 'topic.material.list', 'topic.material.get', 'note.create'],
        include: readsAnd('note.create'),
      }
    case 'fix':
      return {
        task: fixTask,
        feature: 'generation',
        label: 'Fix',
        core: ['card.get', 'topic.material.get', 'note.update', 'note.create'],
        include: readsAnd('note.update', 'note.create'),
      }
    case 'deck':
      return {
        task: deckTask,
        feature: 'generation',
        label: 'Build a deck',
        core: [
          'deck.list',
          'topic.list',
          'card.search',
          'deck.create',
          'topic.create',
          'topic.summary.update',
          'topic.material.add',
          'note.create',
        ],
        include: readsAnd(
          'deck.create',
          'topic.create',
          'topic.summary.update',
          'topic.material.add',
          'note.create',
        ),
        replies: true,
        continues: true,
      }
    case 'material':
      return {
        task: materialTask,
        feature: 'generation',
        label: 'Draft material',
        core: [
          'topic.get',
          'topic.material.list',
          'topic.material.get',
          'card.search',
          'topic.summary.update',
          'topic.material.add',
          'topic.material.update',
        ],
        include: readsAnd('topic.summary.update', 'topic.material.add', 'topic.material.update'),
        replies: true,
      }
    case 'highlights':
      return {
        task: highlightsTask,
        feature: 'generation',
        label: 'Draft cards',
        core: ['topic.material.get', 'card.search', 'note.create'],
        include: readsAnd('note.create'),
      }
    case 'edit':
      return {
        task: editTask,
        feature: 'generation',
        label: 'Edit with AI',
        core: ['card.get', 'card.search', 'note.update', 'note.create', 'note.tags.update'],
        include: readsAnd(
          'note.update',
          'note.create',
          'note.tags.update',
          'card.move',
          'card.suspend',
        ),
        replies: true,
      }
    case 'session':
      return {
        task: sessionTask,
        feature: 'chat',
        label: 'Analyze session',
        core: [
          'card.get',
          'card.search',
          'topic.material.get',
          'note.update',
          'note.create',
          'card.suspend',
        ],
        include: readsAnd('note.update', 'note.create', 'note.tags.update', 'card.suspend'),
        replies: true,
      }
    case 'weakSpots':
      return {
        task: weakSpotsTask,
        feature: 'chat',
        label: 'Ask AI why',
        core: [
          'card.get',
          'card.search',
          'topic.material.get',
          'note.update',
          'note.create',
          'topic.material.add',
        ],
        include: readsAnd(
          'note.update',
          'note.create',
          'note.tags.update',
          'card.suspend',
          'topic.material.add',
        ),
        replies: true,
      }
    case 'trend':
      return {
        task: trendTask,
        feature: 'chat',
        label: 'Explain a trend',
        core: [
          'stats.byDeck.get',
          'stats.byTopic.get',
          'deck.settings.update',
          'preset.update',
          'settings.review.retention.set',
        ],
        include: readsAnd(
          'deck.settings.update',
          'deck.preset.set',
          'preset.update',
          'settings.review.retention.set',
        ),
        replies: true,
      }
    case 'tags':
      return {
        task: tagsTask,
        feature: 'chat',
        label: 'Clean up my tags',
        core: ['topic.list', 'topic.get', 'card.search', 'topic.merge', 'topic.rename'],
        include: readsAnd('topic.merge', 'topic.rename', 'topic.update', 'note.tags.update'),
        replies: true,
      }
    default:
      return {
        task: chatTask,
        feature: 'chat',
        label: 'Chat',
        core: ['deck.list', 'topic.list', 'card.search', 'card.get', 'note.create', 'note.update'],
        replies: true,
      }
  }
}

/** The tool that ends an answer with quick replies for the user to pick (09 §5). */
export const QUICK_REPLIES = 'offer_replies'

const quickReplies: Tool = {
  name: QUICK_REPLIES,
  description:
    'Ends your answer with replies the user can pick with one tap, when your question has a few likely answers. Call it last, after your question; the user’s pick (or their own words) comes as their next message.',
  parameters: {
    type: 'object',
    properties: {
      replies: {
        type: 'array',
        items: { type: 'string', minLength: 1, maxLength: 60 },
        minItems: 1,
        maxItems: 4,
      },
    },
    required: ['replies'],
    additionalProperties: false,
  },
}

const repliesInput = z.object({ replies: z.array(z.string().trim().min(1).max(60)).min(1).max(4) })

/** An answer's tools, with quick replies when its task offers them. */
function withReplies(tools: AgentTools, offered: boolean): AgentTools {
  if (!offered) return tools
  return {
    definitions: [...tools.definitions, quickReplies],
    run: (call, signal) => {
      if (call.name !== QUICK_REPLIES) return tools.run(call, signal)
      const parsed = repliesInput.safeParse(call.input)
      return Promise.resolve(
        parsed.success
          ? { content: 'Shown to the user, whose reply comes next.', end: true }
          : { content: 'Give 1 to 4 replies, each at most 60 characters.', error: true },
      )
    },
  }
}

/** The model a kind of work uses on this device; refused without a connected provider. */
export async function modelOf(
  ai: Ai,
  feature: Profile['feature'],
  ctx: CommandContext,
): Promise<Model> {
  const model = await ai.modelFor(feature, await ctx.settings.get('ai.model'))
  if (!model) throw new CommandError('failed', 'Connect an AI provider in Settings first')
  return model
}

/** The effort chosen, when the model takes it (models may offer fewer levels); else medium. */
const effortFor = (model: Model, chosen: Reasoning): Reasoning =>
  model.efforts.includes(chosen) ? chosen : 'medium'

const entriesOf = async (chats: DeviceChats, chat: string) =>
  (await chats.messages(chat)).map((message) => message.body as ChatEntry)

/**
 * One answer in a chat: the agent loop over the chat's messages, each piece streamed to the
 * screens, each message the loop adds kept in the chat as it comes. An answer that doesn't simply
 * finish (stopped, paused at the step limit, failed) ends with a status, and the proposal it
 * made, if any, follows it.
 */
async function answer(
  chat: string,
  model: Model,
  profile: Profile,
  run: AnswerRun,
  ctx: CommandContext,
) {
  const { ai, chats } = needs(ctx.services)
  const entries = await entriesOf(chats, chat)
  // A task drafting in parts adds to the proposal its chat has pending.
  const open = profile.continues
    ? entries.findLast((entry) => entry.role === 'proposal')?.proposalId
    : undefined
  const pending = open && (await ctx.store.get('proposals', open))?.status === 'pending'
  const info = await chatOrFail(chats, chat)
  const tools = ctx.services.agentTools!({
    chatId: chat,
    ...(info.task ? { task: info.task } : {}),
    ...(profile.include ? { include: profile.include } : {}),
    ...(open && pending ? { proposalId: open } : {}),
    core: profile.core,
  })
  let reason: AnswerEnd = 'done'
  let error: string | undefined
  // The pieces of the round under way: they go with its message.
  let round = {
    text: '',
    reasoning: '',
    sources: [] as { url: string; title: string }[],
    searches: [] as string[],
  }
  const save = async (entry: ChatEntry) => {
    const messageId = ctx.ids.next()
    await chats.append(chat, [
      { id: messageId, at: ctx.clock.now(), files: filesOf(entry), body: entry },
    ])
    run.push({ type: 'saved', messageId })
  }
  try {
    for await (const event of runAgent(ai, {
      feature: profile.feature,
      model: model.id,
      task: profile.task,
      messages: await conversationOf(entries, ctx.services),
      tools: withReplies(tools, profile.replies === true),
      ...(info.search ? { webSearch: true } : {}),
      reasoning: effortFor(model, (await ctx.settings.get('ai.effort'))[profile.feature]),
      maxSteps: await ctx.settings.get('ai.stepLimit'),
      context: `${profile.label} · ${info.title}`,
      chatId: chat,
      signal: run.signal,
    })) {
      if (ctx.signal.aborted) run.stop()
      switch (event.type) {
        case 'message': {
          const { message } = event
          const entry: ChatEntry =
            message.role === 'assistant'
              ? {
                  role: 'assistant',
                  parts: message.parts,
                  ...(round.reasoning ? { reasoning: round.reasoning } : {}),
                  ...(round.sources.length > 0 ? { sources: round.sources } : {}),
                  ...(round.searches.length > 0 ? { searches: round.searches } : {}),
                  ...(event.usage ? { usage: event.usage } : {}),
                }
              : {
                  role: 'user',
                  parts: message.parts as Extract<ChatEntry, { role: 'user' }>['parts'],
                }
          await save(entry)
          round = { text: '', reasoning: '', sources: [], searches: [] }
          break
        }
        case 'end':
          reason = event.reason
          break
        default:
          if (event.type === 'text') round.text += event.text
          if (event.type === 'reasoning') round.reasoning += event.text
          if (event.type === 'source') round.sources.push({ url: event.url, title: event.title })
          if (event.type === 'search') round.searches.push(event.query)
          run.push(event)
      }
    }
  } catch (caught) {
    if (!(caught instanceof AiError)) throw caught
    reason = 'failed'
    error = caught.message
    // What the failed request wrote stays, as a stopped answer's does.
    if (round.text) await save({ role: 'assistant', parts: [{ type: 'text', text: round.text }] })
  }
  if (reason !== 'done') await save({ role: 'status', end: reason, ...(error ? { error } : {}) })
  const proposalId = tools.proposalId()
  if (proposalId) await save({ role: 'proposal', proposalId })
  return { end: reason, ...(error ? { error } : {}), proposalId }
}

/** Runs an answer in a chat, one at a time per chat, as its task has it; it always ends, whatever happens. */
export async function answering(chat: string, ctx: CommandContext) {
  const { ai, chats, answers } = needs(ctx.services)
  const profile = profileOf((await chatOrFail(chats, chat)).task)
  const model = await modelOf(ai, profile.feature, ctx)
  const run = answers.start(chat)
  if (!run) throw new CommandError('failed', 'An answer is being written in this chat')
  let end: AnswerEnd = 'failed'
  try {
    const result = await answer(chat, model, profile, run, ctx)
    end = result.end
    return result
  } finally {
    run.finish(end)
  }
}

export const aiChatNew = defineCommand({
  id: 'ai.chat.new',
  title: 'New chat',
  schema: z.object({ chatId: id.optional() }).optional(),
  // Chats live in the chat store, outside the library (architecture/ai.md §7).
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  async execute(params, ctx) {
    const chat = await chatsOf(ctx.services).create(
      params?.chatId ?? ctx.ids.next(),
      ctx.clock.now(),
    )
    return { chatId: chat.id }
  },
})

export const aiChatSend = defineCommand({
  id: 'ai.chat.send',
  // The proposal an answer makes shows as it's made.
  liveChanges: true,
  title: 'Send message',
  schema: z.object({
    chatId,
    /** Chosen by the caller: sending it again changes nothing. */
    messageId: id.optional(),
    text: z.string().trim().min(1).max(50_000),
  }),
  writes: false,
  ai: 'never',
  long: true,
  keys: 'Mod+Enter',
  keysScope: 'askAi',
  isEnabled: aiOn,
  /**
   * Adds the user's message with the chat's context (its attachments and what it points at),
   * which then leaves the composer, as an attachment does: it's in the message, shown above it.
   * Titles a new chat after it, and runs the answer.
   */
  async execute({ chatId: chat, messageId, text }, ctx) {
    const { ai, chats } = needs(ctx.services)
    const at = ctx.clock.now()
    const info = (await chats.chat(chat)) ?? (await chats.create(chat, at))
    if (messageId && (await chats.messages(chat)).some((message) => message.id === messageId))
      return { end: null, proposalId: null }
    // Refused before the message is kept, when no provider is connected.
    await modelOf(ai, profileOf(info.task).feature, ctx)
    return post(ctx, chat, { text, ...(messageId ? { messageId } : {}) })
  },
})

/**
 * Sends a message in a chat and answers it: the user's words (or a screen's request for them,
 * `intent`) with the chat's context, its attachments and what it points at (the cards' notes
 * detailed), which then leave the composer, as an attachment does: they're in the message, shown
 * above it. Titles a new chat after it (or `title`).
 */
export async function post(
  ctx: CommandContext,
  chat: string,
  message: {
    text: string
    intent?: ChatIntent
    title?: string
    messageId?: string
    /** A digest computed for the model (an analysis's), sent with the context's details. */
    details?: string
  },
) {
  const chats = chatsOf(ctx.services)
  const at = ctx.clock.now()
  const info = await chatOrFail(chats, chat)
  const items = info.context as ContextItem[]
  const files = items.filter((item) => item.kind === 'file')
  const pointers = items.filter((item) => item.kind !== 'file')
  const details = await contextDetails(ctx, pointers, message.details)
  // A screen's request is worded in English for the model: it's told the user's language.
  const language = message.intent ? await userLanguage(ctx) : null
  const entry: ChatEntry = {
    role: 'user',
    parts: [
      { type: 'text', text: message.text },
      ...files.map((file) => ({
        type: 'file' as const,
        hash: file.hash,
        name: file.name,
        mediaType: file.mediaType,
      })),
    ],
    ...(pointers.length > 0 ? { context: pointers } : {}),
    ...(details ? { details } : {}),
    ...(message.intent ? { intent: message.intent } : {}),
    ...(language ? { language } : {}),
  }
  await chats.append(chat, [
    { id: message.messageId ?? ctx.ids.next(), at, files: filesOf(entry), body: entry },
  ])
  await chats.update(
    chat,
    {
      ...(info.title === '' ? { title: message.title ?? titleOf(message.text) } : {}),
      ...(items.length > 0 ? { context: [] } : {}),
    },
    at,
  )
  return answering(chat, ctx)
}

export const aiChatContinue = defineCommand({
  id: 'ai.chat.continue',
  liveChanges: true,
  title: 'Continue',
  schema: z.object({ chatId }),
  writes: false,
  ai: 'never',
  long: true,
  isEnabled: aiOn,
  /**
   * Continue (an answer paused at the step limit) and Retry (one stopped or failed): the chat as
   * it is goes back to the model, which carries on from where the answer ended.
   */
  async execute({ chatId: chat }, ctx) {
    const { chats } = needs(ctx.services)
    await chatOrFail(chats, chat)
    if ((await chats.messages(chat)).length === 0)
      throw new CommandError('failed', 'There’s nothing to continue in this chat')
    return answering(chat, ctx)
  },
})

export const aiChatStop = defineCommand({
  id: 'ai.chat.stop',
  title: 'Stop generating',
  schema: z.object({ chatId }),
  writes: false,
  ai: 'never',
  keys: 'Escape',
  keysScope: 'askAi',
  /** What was written stays, marked stopped (architecture/ai.md §4). */
  async execute({ chatId: chat }, ctx) {
    return { stopped: needs(ctx.services).answers.stop(chat) }
  },
})

export const aiChatRename = defineCommand({
  id: 'ai.chat.rename',
  title: 'Rename chat',
  schema: z.object({ chatId, title: z.string().trim().min(1).max(200) }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  async execute({ chatId: chat, title }, ctx) {
    const chats = chatsOf(ctx.services)
    await chatOrFail(chats, chat)
    await chats.update(chat, { title }, ctx.clock.now())
  },
})

export const aiChatDelete = defineCommand({
  id: 'ai.chat.delete',
  title: 'Delete chat',
  schema: z.object({ chatId }),
  writes: false,
  confirm: true,
  ai: 'never',
  isEnabled: aiOn,
  /** Everywhere: other devices drop it when they next look (architecture/ai.md §7). */
  async execute({ chatId: chat }, ctx) {
    ctx.services.answers?.forget(chat)
    await chatsOf(ctx.services).remove(chat)
  },
})

export const aiChatSearchSet = defineCommand({
  id: 'ai.chat.search.set',
  title: 'Search the web',
  schema: z.object({ chatId, on: z.boolean() }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  async execute({ chatId: chat, on }, ctx) {
    const chats = chatsOf(ctx.services)
    const info = await chatOrFail(chats, chat)
    if (info.search !== on) await chats.update(chat, { search: on }, ctx.clock.now())
  },
})

export const aiChatSync = defineCommand({
  id: 'ai.chat.sync',
  title: 'Refresh chats',
  writes: false,
  ai: 'never',
  /** Sends this device's chat changes, then reads those made elsewhere (nothing without an account). */
  async execute(_params, ctx) {
    await chatsOf(ctx.services).sync()
  },
})

export const aiContextAdd = defineCommand({
  id: 'ai.context.add',
  title: 'Add context',
  schema: z.object({ chatId, items: z.array(contextItem).min(1).max(50) }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  blobs: ({ items }) => items.flatMap((item) => (item.kind === 'file' ? [item.hash] : [])),
  /** Starts the chat if it's new; an item already there stays once. */
  async execute({ chatId: chat, items }, ctx) {
    const chats = chatsOf(ctx.services)
    const at = ctx.clock.now()
    const info = (await chats.chat(chat)) ?? (await chats.create(chat, at))
    const context = [...(info.context as ContextItem[])]
    for (const item of items) if (!context.some((here) => sameItem(here, item))) context.push(item)
    if (context.length > 50)
      throw new CommandError('failed', 'A chat holds 50 items of context at most')
    if (context.length !== info.context.length) await chats.update(chat, { context }, at)
  },
})

export const aiContextRemove = defineCommand({
  id: 'ai.context.remove',
  title: 'Remove context',
  schema: z.object({ chatId, item: contextItem }),
  writes: false,
  ai: 'never',
  isEnabled: aiOn,
  async execute({ chatId: chat, item }, ctx) {
    const chats = chatsOf(ctx.services)
    const info = await chatOrFail(chats, chat)
    const context = (info.context as ContextItem[]).filter((here) => !sameItem(here, item))
    if (context.length !== info.context.length)
      await chats.update(chat, { context }, ctx.clock.now())
  },
})

export const aiChatList = defineQuery({
  id: 'ai.chat.list',
  sources: ['chats'],
  title: 'Chats',
  ai: 'run',
  schema: z.object(pageParams('chats, the most recently active first')).optional(),
  /** The chats on this device that have a message, the most recently active first. */
  async run(params = {}, ctx) {
    const rows = (await chatsOf(ctx.services).list())
      // Explanations and fixes stay out of the list until they're continued in Ask AI.
      .filter((chat) => chat.title !== '' && chat.listed !== false)
      .map((chat) => ({
        id: chat.id,
        title: chat.title,
        createdAt: chat.createdAt,
        updatedAt: chat.updatedAt,
      }))
    if (!asksPage(params)) return rows
    // The order the chats come in, by activity; a cursor keeps the last one's place in it.
    const order: PageOrder<(typeof rows)[number]> = {
      compare: (a, b) => b.updatedAt - a.updatedAt || compareIds(a.id, b.id),
      key: (chat) => ({ id: chat.id, updatedAt: chat.updatedAt }),
      scope: 'ai.chat.list',
    }
    const { rows: page, paging } = pageOf(rows, order, params)
    return asPage('chats', page, paging)
  },
})

export const aiChatGet = defineQuery({
  id: 'ai.chat.get',
  sources: ['chats'],
  title: 'Chat',
  schema: z.object({ chatId }),
  ai: 'run',
  /** A chat and its messages, fetched the first time it's opened on this device; null if none. */
  async run({ chatId: chat }, ctx) {
    const chats = chatsOf(ctx.services)
    await chats.open(chat).catch(() => undefined)
    const info = await chats.chat(chat)
    if (!info) return null
    const { fetched: _fetched, ...fields } = info
    return {
      chat: { ...fields, context: info.context as ContextItem[] },
      messages: (await chats.messages(chat)).map((message) => ({
        id: message.id,
        at: message.at,
        entry: message.body as ChatEntry,
      })),
    }
  },
})

export const aiChatAnswerGet = defineQuery({
  id: 'ai.chat.answer.get',
  sources: ['chats'],
  title: 'Answer being written',
  schema: z.object({ chatId }),
  ai: 'never',
  /** The answer being written in a chat, as it stands (the screen then follows its pieces). */
  run: async ({ chatId: chat }, ctx) => ctx.services.answers?.get(chat) ?? null,
})
