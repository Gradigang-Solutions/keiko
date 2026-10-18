import {
  AiError,
  type Part,
  type Provider,
  type ProviderId,
  type Request,
  type StreamEvent,
} from './types.ts'

/** A whole answer as a provider streams it: its text, then its tool calls, its message and usage. */
export function fakeTurn(answer: {
  text?: string
  toolCalls?: { id: string; name: string; input: unknown }[]
}): StreamEvent[] {
  const calls = answer.toolCalls ?? []
  const parts: Part[] = [
    ...(answer.text ? [{ type: 'text' as const, text: answer.text }] : []),
    ...calls.map((call) => ({ type: 'toolCall' as const, ...call })),
  ]
  return [
    ...(answer.text ? [{ type: 'text' as const, text: answer.text }] : []),
    ...calls.map((call) => ({ type: 'toolCall' as const, ...call })),
    { type: 'message', message: { role: 'assistant', parts } },
    { type: 'usage', usage: { input: 12, output: 1, cached: 0, cacheWrite: 0 } },
    { type: 'end', reason: calls.length > 0 ? 'toolCalls' : 'done' },
  ]
}

/**
 * A provider in memory, for tests: accepts the keys given, and answers each request with the
 * next turn queued (`queue`), else the events `answer` gives for it (a plain "OK" by default). A
 * stop is honoured between events.
 */
export function createFakeProvider(
  id: ProviderId,
  options: {
    keys?: readonly string[]
    answer?: (request: Request) => StreamEvent[]
  } = {},
): Provider & { requests: Request[]; queue(...turns: StreamEvent[][]): void } {
  const requests: Request[] = []
  const queued: StreamEvent[][] = []
  const answer = options.answer ?? ((): StreamEvent[] => fakeTurn({ text: 'OK' }))
  return {
    id,
    requests,
    queue(...turns) {
      queued.push(...turns)
    },
    async check(key) {
      if (!(options.keys ?? ['good-key']).includes(key)) {
        throw new AiError('key', 'Invalid API key', 401)
      }
    },
    async *stream(_key, request, signal) {
      requests.push(JSON.parse(JSON.stringify(request)) as typeof request)
      for (const event of queued.shift() ?? answer(request)) {
        if (signal?.aborted) {
          yield { type: 'end', reason: 'stopped' }
          return
        }
        yield event
        // Lets a caller stop between events, as a real stream would.
        await Promise.resolve()
      }
    },
  }
}
