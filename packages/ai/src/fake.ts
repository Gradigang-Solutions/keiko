import { AiError, type Provider, type ProviderId, type Request, type StreamEvent } from './types.ts'

/**
 * A provider in memory, for tests: accepts the keys given, and answers each request with the
 * events `answer` gives for it (a plain answer by default). A stop is honoured between events.
 */
export function createFakeProvider(
  id: ProviderId,
  options: {
    keys?: readonly string[]
    answer?: (request: Request) => StreamEvent[]
  } = {},
): Provider & { requests: Request[] } {
  const requests: Request[] = []
  const answer =
    options.answer ??
    ((): StreamEvent[] => [
      { type: 'text', text: 'OK' },
      { type: 'message', message: { role: 'assistant', parts: [{ type: 'text', text: 'OK' }] } },
      { type: 'usage', usage: { input: 12, output: 1, cached: 0 } },
      { type: 'end', reason: 'done' },
    ])
  return {
    id,
    requests,
    async check(key) {
      if (!(options.keys ?? ['good-key']).includes(key)) {
        throw new AiError('key', 'Invalid API key', 401)
      }
    },
    async *stream(_key, request, signal) {
      requests.push(JSON.parse(JSON.stringify(request)) as typeof request)
      for (const event of answer(request)) {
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
