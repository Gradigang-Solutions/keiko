import { modelOf } from './models.ts'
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

const API = 'https://api.openai.com/v1'

const headers = (key: string) => ({
  authorization: `Bearer ${key}`,
  'content-type': 'application/json',
})

/** An input or output item of the Responses API. */
type Item = Record<string, unknown> & { type?: string }

/** Our messages as Responses input items; an assistant's opaque items go back as they came. */
function itemsOf(message: Message, readsFiles: boolean): Item[] {
  const opaque = message.parts.find(
    (part): part is Extract<Part, { type: 'opaque' }> =>
      part.type === 'opaque' && part.provider === 'openai',
  )
  // An answer this provider gave: its output items, reasoning included (store is off).
  if (opaque) return opaque.data as Item[]
  const items: Item[] = []
  const content: Item[] = []
  for (const part of message.parts) {
    switch (part.type) {
      case 'text':
        content.push({
          type: message.role === 'user' ? 'input_text' : 'output_text',
          text: part.text,
        })
        break
      case 'image':
        content.push({
          type: 'input_image',
          image_url: `data:${part.mediaType};base64,${part.data}`,
        })
        break
      case 'document':
        // A model that doesn't read files gets the document's text (architecture/ai.md §3).
        content.push(
          readsFiles
            ? {
                type: 'input_file',
                filename: `${part.title}.pdf`,
                file_data: `data:application/pdf;base64,${part.data}`,
              }
            : { type: 'input_text', text: `Document: ${part.title}\n\n${part.text}` },
        )
        break
      case 'toolCall':
        items.push({
          type: 'function_call',
          call_id: part.id,
          name: part.name,
          arguments: JSON.stringify(part.input),
        })
        break
      case 'toolResult':
        items.push({ type: 'function_call_output', call_id: part.id, output: part.content })
        break
      case 'opaque':
        break
    }
  }
  return content.length > 0 ? [{ role: message.role, content }, ...items] : items
}

/** The request body (Responses API, streamed, nothing stored at OpenAI). */
export function openaiBody(request: Request): Record<string, unknown> {
  const readsFiles = modelOf(request.model)?.files ?? false
  const tools: Item[] = (request.tools ?? []).map((tool) => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
    strict: false,
  }))
  if (request.webSearch) tools.push({ type: 'web_search' })
  return {
    model: request.model,
    instructions: request.instructions,
    input: request.messages.flatMap((message) => itemsOf(message, readsFiles)),
    stream: true,
    // Stateless: earlier output items, reasoning included, are sent back with each request.
    store: false,
    include: ['reasoning.encrypted_content'],
    reasoning: { effort: request.reasoning ?? 'medium', summary: 'auto' },
    max_output_tokens: request.maxOutputTokens ?? 16_000,
    ...(tools.length > 0 ? { tools } : {}),
  }
}

/** The stream of a response, as our events (`events` are its server-sent events, parsed). */
export async function* openaiEvents(
  events: AsyncIterable<{ data: string }>,
): AsyncIterable<StreamEvent> {
  const items: Item[] = []
  let usage = { input: 0, output: 0, cached: 0, cacheWrite: 0 }
  let reason: EndReason = 'done'
  for await (const { data } of events) {
    if (data === '[DONE]') break
    const event = JSON.parse(data) as Record<string, unknown> & { type: string }
    switch (event.type) {
      case 'response.output_text.delta':
        yield { type: 'text', text: event.delta as string }
        break
      case 'response.reasoning_summary_text.delta':
        yield { type: 'reasoning', text: event.delta as string }
        break
      case 'response.output_text.annotation.added': {
        const annotation = event.annotation as { type?: string; url?: string; title?: string }
        if (annotation.type === 'url_citation' && annotation.url) {
          yield { type: 'source', url: annotation.url, title: annotation.title ?? '' }
        }
        break
      }
      case 'response.output_item.done': {
        const item = event.item as Item
        items.push(item)
        if (item.type === 'function_call') {
          const json = item.arguments as string
          yield {
            type: 'toolCall',
            id: item.call_id as string,
            name: item.name as string,
            input: json ? JSON.parse(json) : {},
          }
        } else if (item.type === 'web_search_call') {
          const action = item.action as { query?: string } | undefined
          yield { type: 'search', query: action?.query ?? '' }
        }
        break
      }
      case 'response.completed':
      case 'response.incomplete': {
        const response = event.response as {
          usage?: {
            input_tokens?: number
            output_tokens?: number
            input_tokens_details?: { cached_tokens?: number }
          }
          incomplete_details?: { reason?: string } | null
        }
        usage = {
          input: response.usage?.input_tokens ?? 0,
          output: response.usage?.output_tokens ?? 0,
          cached: response.usage?.input_tokens_details?.cached_tokens ?? 0,
          // OpenAI caches on its own, with no writes to bill.
          cacheWrite: 0,
        }
        if (event.type === 'response.incomplete') {
          reason =
            response.incomplete_details?.reason === 'content_filter' ? 'refused' : 'maxTokens'
        } else if (items.some((item) => item.type === 'function_call')) reason = 'toolCalls'
        break
      }
      case 'response.failed': {
        const error = (event.response as { error?: { message?: string } }).error
        throw new AiError('failed', error?.message ?? 'The provider stopped with an error')
      }
      case 'error':
        throw new AiError(
          'failed',
          (event.message as string | undefined) ?? 'The provider stopped with an error',
        )
    }
  }
  const parts: Part[] = []
  for (const item of items) {
    if (item.type === 'message') {
      const text = ((item.content as { type?: string; text?: string }[] | undefined) ?? [])
        .filter((content) => content.type === 'output_text')
        .map((content) => content.text ?? '')
        .join('')
      if (text) parts.push({ type: 'text', text })
    } else if (item.type === 'function_call') {
      const json = item.arguments as string
      parts.push({
        type: 'toolCall',
        id: item.call_id as string,
        name: item.name as string,
        input: json ? JSON.parse(json) : {},
      })
    }
  }
  yield {
    type: 'message',
    message: {
      role: 'assistant',
      parts: [...parts, { type: 'opaque', provider: 'openai', data: items }],
    },
  }
  yield { type: 'usage', usage }
  yield { type: 'end', reason }
}

/** OpenAI's Responses API (never Chat Completions: architecture/ai.md §3), with the user's key. */
export function createOpenai(fetch: Fetch = globalFetch): Provider {
  return {
    id: 'openai',
    async check(key) {
      const response = await send(fetch, `${API}/models`, { method: 'GET', headers: headers(key) })
      if (!response.ok) throw await failure(response, 'OpenAI')
    },
    async *stream(key, request, signal) {
      try {
        const response = await send(fetch, `${API}/responses`, {
          method: 'POST',
          headers: headers(key),
          body: JSON.stringify(openaiBody(request)),
          ...(signal ? { signal } : {}),
        })
        if (!response.ok) throw await failure(response, 'OpenAI')
        yield* openaiEvents(serverEvents(response, signal))
      } catch (error) {
        if (!isAbort(error, signal)) throw error
        yield { type: 'end', reason: 'stopped' }
      }
    },
  }
}
