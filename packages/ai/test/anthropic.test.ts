import { describe, expect, test } from 'vitest'
import { anthropicBody, type Message } from '../src/index.ts'

const assistant = (blocks: unknown[]): Message => ({
  role: 'assistant',
  parts: [{ type: 'opaque', provider: 'anthropic', data: blocks }],
})

describe('anthropic requests', () => {
  test('a server tool’s result whose call was cut from a long chat is left out', () => {
    const search = {
      type: 'server_tool_use',
      id: 'srv-1',
      name: 'tool_search_tool_bm25',
      input: {},
    }
    const result = { type: 'tool_search_tool_result', tool_use_id: 'srv-1', content: {} }
    const text = { type: 'text', text: 'Done.' }
    const body = (messages: Message[]) =>
      anthropicBody({ model: 'claude-haiku-5-5', instructions: '', messages }).messages as {
        content: { type: string }[]
      }[]

    // The call's message was cut: its result goes too.
    const cut = body([
      { role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
      assistant([result, text]),
    ])
    expect(cut[1]!.content.map((block) => block.type)).toEqual(['text'])

    // With its call in an earlier message, it stays.
    const whole = body([
      { role: 'user', parts: [{ type: 'text', text: 'Hi' }] },
      assistant([search]),
      { role: 'user', parts: [{ type: 'text', text: 'Go on' }] },
      assistant([result, text]),
    ])
    expect(whole[3]!.content.map((block) => block.type)).toEqual([
      'tool_search_tool_result',
      'text',
    ])
  })
})
