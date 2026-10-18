import { fakeTurn, STEP_LIMIT, type StreamEvent } from '@keiko/ai'
import { describe, expect, test } from 'vitest'
import type { ChatEntry } from '../src/index.ts'
import { createTestApp, createTestServer, type TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

const physicsId = '6f1d2c0e-8a4b-4c3d-9e2f-1a2b3c4d5e6f'

async function askAi(app: TestApp) {
  await app.bus.execute('settings.ai.enabled.set', { value: true })
  await app.bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-good' })
  return app.ai.providers.anthropic
}

const entries = async (app: TestApp, chatId: string) =>
  (await app.bus.query('ai.chat.get', { chatId }))!.messages.map((message) => message.entry)

describe('chats', () => {
  test('a message gets an answer: tools read, changes become one proposal named after the chat', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const pdf = 'a'.repeat(64)
    app.files.upload(pdf, ['Light is fast.'], new Uint8Array([37, 80, 68, 70]))
    await app.bus.execute('ai.context.add', {
      chatId: 'chat-1',
      items: [
        { kind: 'deck', id: physicsId, label: 'Physics' },
        { kind: 'file', hash: pdf, name: 'Optics.pdf', mediaType: 'application/pdf' },
      ],
    })
    provider.queue(
      fakeTurn({ toolCalls: [{ id: 'call-1', name: 'deck_list', input: {} }] }),
      fakeTurn({
        text: 'I proposed a deck.',
        toolCalls: [
          {
            id: 'call-2',
            name: 'deck_create',
            input: { name: 'Physics', color: 'amber', deckId: physicsId },
          },
        ],
      }),
      fakeTurn({ text: 'Accept it to start.' }),
    )

    const result = await app.bus.execute('ai.chat.send', {
      chatId: 'chat-1',
      text: 'Start a physics deck from this chapter',
    })

    expect(result).toMatchObject({ end: 'done', proposalId: expect.any(String) })
    // The attachment went with the message, as a document, and the deck it points at as context.
    expect(provider.requests[0]!.messages[0]!.parts).toMatchObject([
      { type: 'text', text: expect.stringContaining('deck "Physics"') },
      { type: 'text', text: 'Start a physics deck from this chapter' },
      { type: 'document', title: 'Optics.pdf', data: 'JVBERg==', text: 'Light is fast.' },
    ])
    const chat = await app.bus.query('ai.chat.get', { chatId: 'chat-1' })
    // Both left the composer for the message.
    expect(chat!.chat).toMatchObject({
      title: 'Start a physics deck from this chapter',
      context: [],
    })
    expect(chat!.messages[0]!.entry).toMatchObject({ context: [{ kind: 'deck', id: physicsId }] })
    expect(chat!.messages.map((message) => message.entry.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
      'proposal',
    ])
    // Each answer keeps what its request cost: the next message resends about that much.
    expect(chat!.messages[1]!.entry).toMatchObject({ role: 'assistant', usage: { input: 12 } })
    const proposal = await app.bus.query('proposal.get', { proposalId: result.proposalId! })
    expect(proposal).toMatchObject({
      source: { actor: 'ai', chatId: 'chat-1' },
      items: [{ commandId: 'deck.create' }],
    })
    expect(await app.bus.query('ai.chat.list')).toMatchObject([
      { id: 'chat-1', title: 'Start a physics deck from this chapter' },
    ])
  })

  test('Stop keeps what was written; Continue carries on, and resumes an answer paused at the step limit', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const words: StreamEvent[] = ['Light ', 'is ', 'fast.'].map((text) => ({ type: 'text', text }))
    provider.queue(words)
    // The user presses Stop as the second word arrives.
    let seen = 0
    const unsubscribe = app.answers.subscribe((_chat, _seq, event) => {
      if (event.type === 'text' && ++seen === 2)
        void app.bus.execute('ai.chat.stop', { chatId: 'chat-1' })
    })

    const stopped = await app.bus.execute('ai.chat.send', { chatId: 'chat-1', text: 'Light?' })
    unsubscribe()

    expect(stopped.end).toBe('stopped')
    expect((await entries(app, 'chat-1')).slice(1)).toEqual<ChatEntry[]>([
      { role: 'assistant', parts: [{ type: 'text', text: 'Light is ' }] },
      { role: 'status', end: 'stopped' },
    ])

    provider.queue(
      ...Array.from({ length: STEP_LIMIT }, (_, i) =>
        fakeTurn({ toolCalls: [{ id: `call-${i}`, name: 'deck_list', input: {} }] }),
      ),
    )
    const paused = await app.bus.execute('ai.chat.continue', { chatId: 'chat-1' })
    expect(paused.end).toBe('stepLimit')
    // Retry told the model to carry on after its stopped answer.
    expect(provider.requests[1]!.messages.at(-1)).toEqual({
      role: 'user',
      parts: [{ type: 'text', text: expect.stringContaining('Carry on') }],
    })

    provider.queue(fakeTurn({ text: 'About 300 000 km/s.' }))
    const resumed = await app.bus.execute('ai.chat.continue', { chatId: 'chat-1' })
    expect(resumed.end).toBe('done')
    // It went on from the last results.
    expect(provider.requests.at(-1)!.messages.at(-1)!.parts[0]).toMatchObject({
      type: 'toolResult',
      id: `call-${STEP_LIMIT - 1}`,
    })
    expect((await entries(app, 'chat-1')).at(-1)).toMatchObject({
      role: 'assistant',
      parts: [{ type: 'text', text: 'About 300 000 km/s.' }],
    })
  })

  test('chats sync between devices: messages, the later rename, and deletion', async () => {
    const server = createTestServer()
    const laptop = createTestApp({ server, deviceId: 'laptop' })
    const phone = createTestApp({ server, deviceId: 'phone' })
    await phone.bus.execute('settings.ai.enabled.set', { value: true })
    const provider = await askAi(laptop)
    provider.queue(fakeTurn({ text: 'Por looks back at a cause.' }))
    await laptop.bus.execute('ai.chat.send', { chatId: 'chat-1', text: 'Explain por vs. para' })
    await laptop.bus.execute('ai.chat.sync')

    await phone.bus.execute('ai.chat.sync')
    expect(await phone.bus.query('ai.chat.list')).toMatchObject([
      { id: 'chat-1', title: 'Explain por vs. para' },
    ])
    // Its messages come when it's opened there.
    expect((await phone.bus.query('ai.chat.get', { chatId: 'chat-1' }))!.messages).toHaveLength(2)

    await laptop.bus.execute('ai.chat.rename', { chatId: 'chat-1', title: 'Por and para' })
    phone.clock.advance(1000)
    await phone.bus.execute('ai.chat.rename', { chatId: 'chat-1', title: 'Spanish prepositions' })
    for (const device of [laptop, phone, laptop]) await device.bus.execute('ai.chat.sync')
    for (const device of [laptop, phone])
      expect((await device.bus.query('ai.chat.get', { chatId: 'chat-1' }))!.chat.title).toBe(
        'Spanish prepositions',
      )

    await phone.bus.execute('ai.chat.delete', { chatId: 'chat-1' }, { confirmed: true })
    await phone.bus.execute('ai.chat.sync')
    await laptop.bus.execute('ai.chat.sync')
    expect(await laptop.bus.query('ai.chat.get', { chatId: 'chat-1' })).toBeNull()
    expect(await laptop.bus.query('ai.chat.list')).toEqual([])
  })

  test('the request log groups requests by chat, the latest first, a page at a time', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    provider.queue(
      fakeTurn({ toolCalls: [{ id: 'call-1', name: 'deck_list', input: {} }] }),
      fakeTurn({ text: 'Two decks.' }),
      fakeTurn({ text: 'Light is fast.' }),
    )
    await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'Which decks do I have?' })
    app.clock.advance(1000)
    await app.bus.execute('ai.chat.send', { chatId: 'chat-b', text: 'How fast is light?' })

    const log = await app.bus.query('ai.request.group.list', { days: 1 })
    expect(log).toMatchObject({
      total: 2,
      groups: [
        { chatId: 'chat-b', requests: [{}], opens: true },
        { chatId: 'chat-a', requests: [{}, {}], usage: { input: 24, output: 2 } },
      ],
    })
    expect(
      await app.bus.query('ai.request.group.list', { days: 1, offset: 1, limit: 1 }),
    ).toMatchObject({ total: 2, groups: [{ chatId: 'chat-a' }] })
  })

  test('the request log says what changed when a request couldn’t read the cache', async () => {
    const app = await seededApp()
    await askAi(app)
    await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'Hello' })
    await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'And then?' })
    // Web search changes what's sent before the conversation: nothing of it can be read again.
    await app.bus.execute('ai.chat.search.set', { chatId: 'chat-a', on: true })
    await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'Search it' })

    const { groups } = await app.bus.query('ai.request.group.list', { days: 1 })

    // Newest first: the search turned on, then a request that only added to the one before.
    expect(groups[0]!.requests.map((request) => request.cacheNote)).toEqual([
      { part: 'settings' },
      null,
      null,
    ])
  })

  test('a chat loads the tools it uses most, and the model finds the others when it needs them', async () => {
    const app = await seededApp()
    const provider = await askAi(app)

    await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'Hello' })

    const tools = provider.requests[0]!.tools ?? []
    const loaded = tools.filter((tool) => !tool.deferred).map((tool) => tool.name)
    expect(loaded).toEqual(expect.arrayContaining(['card_search', 'note_create', 'offer_replies']))
    expect(loaded.length).toBeLessThan(10)
    // Every tool is still there to find, and to call once found.
    expect(tools.find((tool) => tool.name === 'stats_summary_get')).toMatchObject({
      deferred: true,
    })
  })

  test('a chat change the server refuses is dropped, and those after it still reach it', async () => {
    const start = Date.UTC(2026, 0, 5, 9)
    let serverNow = start
    const server = createTestServer({ now: () => serverNow })
    const laptop = createTestApp({ server, deviceId: 'laptop' })
    const phone = createTestApp({ server, deviceId: 'phone' })
    await phone.bus.execute('settings.ai.enabled.set', { value: true })
    await askAi(laptop)
    // Two days ahead of the server: what the laptop changes now is refused.
    laptop.clock.advance(2 * 24 * 60 * 60 * 1000)
    await laptop.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'Refused' })
    await laptop.bus.execute('ai.chat.sync')

    serverNow = start + 3 * 24 * 60 * 60 * 1000
    await laptop.bus.execute('ai.chat.send', { chatId: 'chat-b', text: 'Accepted' })
    await laptop.bus.execute('ai.chat.sync')

    await phone.bus.execute('ai.chat.sync')
    expect(await phone.bus.query('ai.chat.list')).toMatchObject([{ id: 'chat-b' }])
  })

  test('a long chat is cut 20 messages at a time, so a request begins as the one before it', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    await app.bus.execute('ai.chat.send', {
      chatId: 'chat-a',
      text: 'First. With a second sentence.',
    })
    for (let i = 2; i <= 13; i++)
      await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: `Message ${i}` })

    // 25 messages sent with the last: none cut yet, so the first is still whole, as before.
    const first = (n: number) => JSON.stringify(provider.requests[n - 1]!.messages[0])
    expect(first(13)).toContain('With a second sentence')
    expect(first(13)).toBe(first(12))
  })

  test('the AI reads cards as plain text, without what only the screens use', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    await app.bus.execute('note.create', {
      deckId: app.ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: {
        Front: '<div class="q">What is <ruby>水<rt>みず</rt></ruby>?</div><script>track()</script>',
        Back: 'Water',
      },
      tags: [],
    })
    provider.queue(
      fakeTurn({ toolCalls: [{ id: 'call-1', name: 'card_search', input: { query: '水' } }] }),
      fakeTurn({ text: 'It is water.' }),
    )

    await app.bus.execute('ai.chat.send', { chatId: 'chat-a', text: 'Find 水' })

    const result = JSON.stringify(provider.requests[1]!.messages.at(-1))
    expect(result).toContain('What is 水(みず)?')
    expect(result).not.toContain('<ruby>')
    expect(result).not.toContain('track()')
  })
})
