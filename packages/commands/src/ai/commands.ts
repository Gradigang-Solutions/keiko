import {
  AiError,
  costOf,
  prefixChange,
  PRICES_AS_OF,
  providerIds,
  type Ai,
  type LoggedRequest,
} from '@keiko/ai'
import { z } from 'zod'
import { defineCommand, defineQuery, type Services } from '../define.ts'
import { CommandError } from '../errors.ts'
import { csvText } from '../export/csv.ts'

const provider = z.enum(providerIds)

/** The AI on this device; refused where there's none (MCP, a server). */
function aiOf(services: Services): Ai {
  if (!services.ai) throw new CommandError('unavailable', 'AI isn’t available here')
  return services.ai
}

/** Runs a call to the AI, turning its refusals into command errors with their message. */
async function calling<T>(services: Services, call: (ai: Ai) => Promise<T>): Promise<T> {
  try {
    return await call(aiOf(services))
  } catch (error) {
    if (error instanceof AiError) throw new CommandError('failed', error.message)
    throw error
  }
}

const DAY_MS = 24 * 60 * 60 * 1000

export const aiProviderConnect = defineCommand({
  id: 'ai.provider.connect',
  title: 'Connect provider',
  schema: z.object({ provider, key: z.string().min(1).max(500) }),
  // The key stays on this device: checked with the provider, never synced (architecture/ai.md §2).
  writes: false,
  ai: 'never',
  long: true,
  execute: ({ provider: id, key }, ctx) => calling(ctx.services, (ai) => ai.connect(id, key)),
})

export const aiProviderDisconnect = defineCommand({
  id: 'ai.provider.disconnect',
  title: 'Disconnect provider',
  schema: z.object({ provider }),
  writes: false,
  confirm: true,
  ai: 'never',
  execute: ({ provider: id }, ctx) => calling(ctx.services, (ai) => ai.disconnect(id)),
})

export const aiProviderTest = defineCommand({
  id: 'ai.provider.test',
  title: 'Test connection',
  schema: z.object({ provider }),
  // A tiny request to the provider's cheapest model: its answer, or why it failed.
  writes: false,
  ai: 'never',
  long: true,
  execute: ({ provider: id }, ctx) =>
    calling(ctx.services, async (ai) => {
      const model = await ai.modelFor('test', {}, id)
      if (!model) throw new CommandError('failed', 'Connect this provider first')
      let text = ''
      for await (const event of ai.stream(
        'test',
        {
          model: model.id,
          instructions: 'You check that a connection works.',
          messages: [
            { role: 'user', parts: [{ type: 'text', text: 'Reply with the single word OK.' }] },
          ],
          reasoning: 'low',
          maxOutputTokens: 200,
        },
        { context: 'Test connection', ...(ctx.signal ? { signal: ctx.signal } : {}) },
      )) {
        if (event.type === 'text') text += event.text
      }
      return { model: model.id, answer: text.trim() }
    }),
})

export const aiProviderList = defineQuery({
  id: 'ai.provider.list',
  title: 'AI providers',
  ai: 'never',
  run: (_params, ctx) => calling(ctx.services, (ai) => ai.connections()),
})

export const aiModelList = defineQuery({
  id: 'ai.model.list',
  title: 'AI models',
  ai: 'never',
  /** The models of the providers connected here, and the one each kind of work uses here. */
  run: (_params, ctx) =>
    calling(ctx.services, async (ai) => {
      const chosen = await ctx.settings.get('ai.model')
      const used = async (feature: 'explain' | 'chat' | 'generation') =>
        (await ai.modelFor(feature, chosen))?.id ?? null
      return {
        models: await ai.models(),
        used: {
          explain: await used('explain'),
          chat: await used('chat'),
          generation: await used('generation'),
        },
      }
    }),
})

const since = z.object({ days: z.number().int().min(1).max(366).nullable() })

/**
 * What requests cost at list prices (`PRICES_AS_OF`), in USD, by what they were charged for, and
 * how many were on a model Keiko no longer prices (left out).
 */
function costs(requests: readonly LoggedRequest[]) {
  const cost = { input: 0, write: 0, read: 0, output: 0, total: 0, unpriced: 0 }
  for (const request of requests) {
    const one = costOf(request.model, request.usage)
    if (!one) {
      cost.unpriced++
      continue
    }
    cost.input += one.input
    cost.write += one.write
    cost.read += one.read
    cost.output += one.output
    cost.total += one.input + one.write + one.read + one.output
  }
  return cost
}

/** How long a conversation stays in the provider's cache after its last request. */
const CACHE_MS = 5 * 60 * 1000

/**
 * Why a request read less from the cache than the one before it in its chat could have left
 * there: what it sent differently (tools, instructions, model settings, a message of the history,
 * from 0), or the cache expired between them; null when it only added to what was sent before.
 */
function cacheNoteOf(request: LoggedRequest, before: LoggedRequest | undefined) {
  if (!before?.fingerprint || !request.fingerprint) return null
  const change = prefixChange(before.fingerprint, request.fingerprint)
  if (change) return change
  const gap = request.at - before.at
  return gap > CACHE_MS ? { part: 'expired' as const, minutes: Math.round(gap / 60_000) } : null
}

/** A request with what it cost (null on a model Keiko no longer prices). */
const priced = (request: LoggedRequest) => {
  const one = costOf(request.model, request.usage)
  return { ...request, cost: one ? one.input + one.write + one.read + one.output : null }
}

export const aiRequestList = defineQuery({
  id: 'ai.request.list',
  title: 'Request log',
  schema: since,
  ai: 'never',
  /** This device's requests in the last `days` (null: all it keeps), newest first. */
  run: ({ days }, ctx) =>
    calling(ctx.services, (ai) => ai.requests(days === null ? 0 : ctx.now - days * DAY_MS)),
})

export const aiRequestGroupList = defineQuery({
  id: 'ai.request.group.list',
  title: 'Request log by chat',
  schema: since.extend({
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  ai: 'never',
  /**
   * This device's requests in the last `days` (null: all it keeps) by chat, the chat with the most
   * recent request first, `limit` of them from `offset`: each with its requests (newest first) and
   * their totals. A request outside a chat (Test connection), or logged before requests named
   * their chat, goes with those of the same context.
   */
  run: ({ days, offset = 0, limit = 20 }, ctx) =>
    calling(ctx.services, async (ai) => {
      const requests = await ai.requests(days === null ? 0 : ctx.now - days * DAY_MS)
      const groups = new Map<string, typeof requests>()
      for (const request of requests) {
        const key = request.chatId ? `chat:${request.chatId}` : `context:${request.context}`
        groups.set(key, [...(groups.get(key) ?? []), request])
      }
      const listed = [...groups].map(([key, list]) => {
        const latest = list[0]!
        const sum = (pick: (r: (typeof list)[number]) => number) =>
          list.reduce((total, r) => total + pick(r), 0)
        return {
          key,
          chatId: latest.chatId ?? null,
          /** What its latest request was about (a chat's title as it was then). */
          context: latest.context,
          at: latest.at,
          feature: latest.feature,
          model: latest.model,
          // Each compared with the one before it (they come newest first).
          requests: list.map((request, i) => ({
            ...priced(request),
            cacheNote: cacheNoteOf(request, list[i + 1]),
          })),
          cost: costs(list).total,
          errors: list.filter((r) => r.outcome === 'error').length,
          stopped: list.filter((r) => r.outcome === 'stopped').length,
          usage: {
            input: sum((r) => r.usage.input),
            output: sum((r) => r.usage.output),
            cached: sum((r) => r.usage.cached),
            cacheWrite: sum((r) => r.usage.cacheWrite ?? 0),
          },
        }
      })
      // Requests come newest first, so groups are in order of their latest one already.
      const page = listed.slice(offset, offset + limit)
      // Whether Ask AI can open its chat: one in its list, still on this device.
      const opens = async (chatId: string | null) => {
        const chat = chatId ? await ctx.services.chats?.chat(chatId) : undefined
        return Boolean(chat && chat.listed !== false && chat.title !== '')
      }
      return {
        total: listed.length,
        offset,
        groups: await Promise.all(
          page.map(async (group) => ({ ...group, opens: await opens(group.chatId) })),
        ),
      }
    }),
})

export const aiUsageGet = defineQuery({
  id: 'ai.usage.get',
  title: 'AI usage',
  schema: since,
  ai: 'never',
  /** Requests and tokens in the last `days` on this device, as the providers reported them. */
  run: ({ days }, ctx) =>
    calling(ctx.services, async (ai) => {
      const requests = await ai.requests(days === null ? 0 : ctx.now - days * DAY_MS)
      const sum = (pick: (r: (typeof requests)[number]) => number) =>
        requests.reduce((total, r) => total + pick(r), 0)
      return {
        requests: requests.length,
        errors: requests.filter((r) => r.outcome === 'error').length,
        stopped: requests.filter((r) => r.outcome === 'stopped').length,
        input: sum((r) => r.usage.input),
        output: sum((r) => r.usage.output),
        cached: sum((r) => r.usage.cached),
        // Requests logged before cache writes were recorded have none.
        cacheWrite: sum((r) => r.usage.cacheWrite ?? 0),
        /** An estimate at list prices, by what was charged for: the providers bill the real one. */
        cost: costs(requests),
        pricesAsOf: PRICES_AS_OF,
      }
    }),
})

/** A CSV field: quoted when it holds a comma, a quote or a line break. */
const field = (value: string | number) => {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export const aiLogExport = defineCommand({
  id: 'ai.log.export',
  title: 'Export request log',
  writes: false,
  ai: 'never',
  long: true,
  /** The device's whole request log as CSV, a file for the interface to hand over. */
  execute: (_params, ctx) =>
    calling(ctx.services, async (ai) => {
      if (!ctx.services.exports)
        throw new CommandError('unavailable', 'Exports aren’t available here')
      const rows = (await ai.requests(0)).map((r) =>
        [
          new Date(r.at).toISOString(),
          r.feature,
          r.provider,
          r.model,
          r.context,
          r.task ?? '',
          r.usage.input,
          r.usage.output,
          r.usage.cached,
          r.usage.cacheWrite ?? 0,
          r.durationMs,
          priced(r).cost?.toFixed(6) ?? '',
          r.outcome,
          r.error ?? '',
        ]
          .map(field)
          .join(','),
      )
      const header =
        'time,feature,provider,model,context,task,input_tokens,output_tokens,cached_tokens,cache_write_tokens,duration_ms,estimated_cost_usd,outcome,error'
      return ctx.services.exports.text(
        csvText([header, ...rows].join('\n')),
        'keiko-ai-requests.csv',
        'text/csv',
      )
    }),
})
