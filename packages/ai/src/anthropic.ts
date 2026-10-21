import { failure, globalFetch, isAbort, send, serverEvents } from './sse.ts'
import {
  AiError,
  type EndReason,
  type Fetch,
  type Message,
  type Part,
  type Provider,
  type Request,
  type StreamEvent,
} from './types.ts'

const API = 'https://api.anthropic.com/v1'

const headers = (key: string) => ({
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  'anthropic-dangerous-direct-browser-access': 'true',
  'content-type': 'application/json',
})

/** What `thinking.block_binding` needs. */
const messagesHeaders = (key: string) => ({
  ...headers(key),
  'anthropic-beta': 'thinking-binding-controls-2026-08-01',
})

type Block = Record<string, unknown> & { type: string }

function blocksOf(message: Message): Block[] {
  const opaque = message.parts.find(
    (part): part is Extract<Part, { type: 'opaque' }> =>
      part.type === 'opaque' && part.provider === 'anthropic',
  )
  // Its own blocks back verbatim, thinking and search results included.
  if (opaque) return opaque.data as Block[]
  return message.parts.flatMap((part): Block[] => {
    switch (part.type) {
      case 'text':
        return [{ type: 'text', text: part.text }]
      case 'image':
        return [
          {
            type: 'image',
            source: { type: 'base64', media_type: part.mediaType, data: part.data },
          },
        ]
      case 'document':
        return [
          {
            type: 'document',
            title: part.title,
            source: { type: 'base64', media_type: 'application/pdf', data: part.data },
          },
        ]
      case 'toolCall':
        return [{ type: 'tool_use', id: part.id, name: part.name, input: part.input }]
      case 'toolResult':
        return [
          {
            type: 'tool_result',
            tool_use_id: part.id,
            content: part.content,
            ...(part.error ? { is_error: true } : {}),
          },
        ]
      case 'opaque':
        return []
    }
  })
}

// The API refuses a server tool's result whose call isn't in the conversation (cut from a long chat,
// or in the message before).
function withoutOrphanResults(messages: { role: string; content: Block[] }[]) {
  const calls = new Set<string>()
  return (
    messages
      .map((message) => ({
        ...message,
        content: message.content.filter((block) => {
          if (block.type === 'server_tool_use') calls.add(block.id as string)
          const result = block.type !== 'tool_result' && block.type.endsWith('_tool_result')
          return !result || calls.has(block.tool_use_id as string)
        }),
      }))
      // A message that held nothing else is left out: the API refuses an empty one.
      .filter((message) => message.content.length > 0)
  )
}

export function anthropicBody(request: Request): Record<string, unknown> {
  const tools: Block[] = (request.tools ?? []).map((tool) => ({
    type: 'custom',
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters,
    ...(tool.deferred ? { defer_loading: true } : {}),
  }))
  // Found deferred tools join the conversation, so the cached prefix stays the same.
  if (tools.some((tool) => tool.defer_loading))
    tools.unshift({ type: 'tool_search_tool_bm25_20251119', name: 'tool_search_tool_bm25' })
  if (request.webSearch)
    tools.push({ type: 'web_search_20250305', name: 'web_search', max_uses: 5 })
  return {
    model: request.model,
    max_tokens: request.maxOutputTokens ?? 16_000,
    stream: true,
    // Tools and instructions are cached for an hour, across chats; the conversation's 5-minute mark must
    // come after the longer one.
    system: [
      {
        type: 'text',
        text: request.instructions,
        cache_control: { type: 'ephemeral', ttl: '1h' },
      },
    ],
    messages: withoutOrphanResults(
      request.messages.map((message, i) => {
        const content = blocksOf(message)
        // Cached up to the last message: each round reads what came before.
        const last = content.at(-1)
        if (i === request.messages.length - 1 && message.role === 'user' && last)
          content[content.length - 1] = { ...last, cache_control: { type: 'ephemeral' } }
        return { role: message.role, content }
      }),
    ),
    // A thinking block written before the instructions, tools or messages changed is left out, not
    // refused (`messagesHeaders`).
    thinking: {
      type: 'adaptive',
      display: 'summarized',
      block_binding: { prefix_mismatch_behavior: 'drop_block' },
    },
    output_config: { effort: request.reasoning ?? 'medium' },
    ...(tools.length > 0 ? { tools } : {}),
  }
}

const endReasons: Record<string, EndReason> = {
  end_turn: 'done',
  stop_sequence: 'done',
  tool_use: 'toolCalls',
  max_tokens: 'maxTokens',
  refusal: 'refused',
  pause_turn: 'paused',
}

/** `input` counts cache reads and writes too. */
const usageOf = (counts: Record<string, number>) => ({
  input:
    (counts.input_tokens ?? 0) +
    (counts.cache_read_input_tokens ?? 0) +
    (counts.cache_creation_input_tokens ?? 0),
  output: counts.output_tokens ?? 0,
  cached: counts.cache_read_input_tokens ?? 0,
  cacheWrite: counts.cache_creation_input_tokens ?? 0,
  ...(counts.cache_write_hour ? { cacheWriteHour: counts.cache_write_hour } : {}),
})

export async function* anthropicEvents(
  events: AsyncIterable<{ data: string }>,
): AsyncIterable<StreamEvent> {
  /** Sent back verbatim. */
  const blocks: Block[] = []
  /** Partial JSON of tool inputs, by block index. */
  const inputs = new Map<number, string>()
  /** A later event may leave a count out or send it as null. */
  const counts: Record<string, number> = {}
  const count = (next: Record<string, unknown> | undefined) => {
    for (const [name, value] of Object.entries(next ?? {}))
      if (typeof value === 'number') counts[name] = value
    // Writes kept an hour, priced above 5-minute ones.
    const hour = (next?.['cache_creation'] as { ephemeral_1h_input_tokens?: unknown } | undefined)
      ?.ephemeral_1h_input_tokens
    if (typeof hour === 'number') counts['cache_write_hour'] = hour
    usage = usageOf(counts)
  }
  let usage = usageOf(counts)
  let reason: EndReason = 'done'
  try {
    for await (const { data } of events) {
      const event = JSON.parse(data) as Record<string, unknown> & { type: string }
      switch (event.type) {
        case 'message_start': {
          count((event.message as { usage?: Record<string, unknown> }).usage)
          break
        }
        case 'content_block_start': {
          const block = { ...(event.content_block as Block) }
          blocks[event.index as number] = block
          if (block.type === 'tool_use' || block.type === 'server_tool_use') {
            inputs.set(event.index as number, '')
          }
          break
        }
        case 'content_block_delta': {
          const index = event.index as number
          const block = blocks[index]!
          const delta = event.delta as Record<string, unknown> & { type: string }
          if (delta.type === 'text_delta') {
            block.text = `${(block.text as string | undefined) ?? ''}${delta.text as string}`
            yield { type: 'text', text: delta.text as string }
          } else if (delta.type === 'thinking_delta') {
            block.thinking = `${(block.thinking as string | undefined) ?? ''}${delta.thinking as string}`
            if (delta.thinking) yield { type: 'reasoning', text: delta.thinking as string }
          } else if (delta.type === 'signature_delta') {
            block.signature = delta.signature
          } else if (delta.type === 'input_json_delta') {
            inputs.set(index, `${inputs.get(index) ?? ''}${delta.partial_json as string}`)
          } else if (delta.type === 'citations_delta') {
            const citation = delta.citation as { url?: string; title?: string }
            block.citations = [...((block.citations as unknown[] | undefined) ?? []), citation]
            if (citation.url)
              yield { type: 'source', url: citation.url, title: citation.title ?? '' }
          }
          break
        }
        case 'content_block_stop': {
          const index = event.index as number
          const block = blocks[index]!
          if (inputs.has(index)) {
            const json = inputs.get(index)!
            block.input = json ? JSON.parse(json) : {}
            inputs.delete(index)
            if (block.type === 'tool_use') {
              yield {
                type: 'toolCall',
                id: block.id as string,
                name: block.name as string,
                input: block.input,
              }
            } else if (block.type === 'server_tool_use' && block.name === 'web_search') {
              yield { type: 'search', query: (block.input as { query?: string }).query ?? '' }
            }
          }
          break
        }
        case 'message_delta': {
          // Cumulative: the last one holds the totals, input included (a search adds its results).
          count(event.usage as Record<string, unknown> | undefined)
          const stop = (event.delta as { stop_reason?: string | null }).stop_reason
          if (stop) reason = endReasons[stop] ?? 'done'
          break
        }
        case 'error': {
          const error = event.error as { type?: string; message?: string }
          throw new AiError(
            error.type === 'overloaded_error' ? 'overloaded' : 'failed',
            error.message ?? 'The provider stopped with an error',
          )
        }
      }
    }
  } catch (error) {
    // Stopped: what the provider has counted so far (the input, at least) is still spent.
    if (isAbort(error)) yield { type: 'usage', usage }
    throw error
  }
  const parts: Part[] = blocks.flatMap((block): Part[] =>
    block.type === 'tool_use'
      ? [
          {
            type: 'toolCall',
            id: block.id as string,
            name: block.name as string,
            input: block.input,
          },
        ]
      : block.type === 'text'
        ? [{ type: 'text', text: block.text as string }]
        : [],
  )
  yield {
    type: 'message',
    message: {
      role: 'assistant',
      parts: [...parts, { type: 'opaque', provider: 'anthropic', data: blocks }],
    },
  }
  yield { type: 'usage', usage }
  yield { type: 'end', reason }
}

export function createAnthropic(fetch: Fetch = globalFetch): Provider {
  return {
    id: 'anthropic',
    async check(key) {
      const response = await send(fetch, `${API}/models?limit=1`, {
        method: 'GET',
        headers: headers(key),
      })
      if (!response.ok) throw await failure(response, 'Anthropic')
    },
    async *stream(key, request, signal) {
      try {
        const response = await send(fetch, `${API}/messages`, {
          method: 'POST',
          headers: messagesHeaders(key),
          body: JSON.stringify(anthropicBody(request)),
          ...(signal ? { signal } : {}),
        })
        if (!response.ok) throw await failure(response, 'Anthropic')
        yield* anthropicEvents(serverEvents(response, signal))
      } catch (error) {
        if (!isAbort(error, signal)) throw error
        yield { type: 'end', reason: 'stopped' }
      }
    },
  }
}
