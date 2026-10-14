import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import {
  anthropicEvents,
  openaiEvents,
  serverEvents,
  type FetchResponse,
  type StreamEvent,
} from '../src/index.ts'

/** A recorded stream (see fixtures/), fed in small chunks as a network would. */
function recorded(name: string): FetchResponse {
  const bytes = new TextEncoder().encode(
    readFileSync(new URL(`fixtures/${name}.sse`, import.meta.url), 'utf8'),
  )
  let at = 0
  return {
    ok: true,
    status: 200,
    text: async () => '',
    body: {
      getReader: () => ({
        read: async () => {
          if (at >= bytes.length) return { done: true }
          const value = bytes.slice(at, at + 97)
          at += 97
          return { done: false, value }
        },
      }),
    },
  }
}

async function replay(
  name: string,
  parse: (events: AsyncIterable<{ data: string }>) => AsyncIterable<StreamEvent>,
) {
  const events: StreamEvent[] = []
  for await (const event of parse(serverEvents(recorded(name)))) events.push(event)
  const text = events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('')
  const of = <T extends StreamEvent['type']>(type: T) =>
    events.filter((event): event is Extract<StreamEvent, { type: T }> => event.type === type)
  return { events, text, of }
}

// Real streams, recorded once with cheap models (Claude Haiku 5.5; GPT-5.6 Luna, and GPT-6 Luna for
// the PDF): each provider's mapping reads them into the same events.
describe.each([
  ['anthropic', anthropicEvents],
  ['openai', openaiEvents],
] as const)('%s', (provider, parse) => {
  test('reads answers, tool calls, searches with their sources, and documents', async () => {
    const text = await replay(`${provider}-text`, parse)
    expect(text.text).toMatch(/blue/i)
    expect(text.of('end')).toEqual([{ type: 'end', reason: 'done' }])
    expect(text.of('usage')[0]!.usage.output).toBeGreaterThan(0)
    // The answer goes back in the next request as the provider wrote it.
    expect(text.of('message')[0]!.message.parts.at(-1)).toMatchObject({ type: 'opaque', provider })

    const tool = await replay(`${provider}-tool`, parse)
    expect(tool.of('toolCall')).toMatchObject([{ name: 'get_card', input: { cardId: 'k1' } }])
    expect(tool.of('end')).toEqual([{ type: 'end', reason: 'toolCalls' }])
    // Its result sent back (with the provider's own items), the answer uses it.
    expect((await replay(`${provider}-tool-result`, parse)).text).toMatch(/cytoplasm/i)

    const search = await replay(`${provider}-search`, parse)
    expect(search.of('search')[0]!.query).toMatch(/australia/i)
    expect(search.of('source').length).toBeGreaterThan(0)
    expect(search.text).toMatch(/canberra/i)

    expect((await replay(`${provider}-pdf`, parse)).text).toMatch(/mitochondria/i)
  })
})
