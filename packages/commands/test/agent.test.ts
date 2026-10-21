import {
  fakeTurn,
  runAgent,
  STEP_LIMIT,
  type AgentEvent,
  type Message,
  type Signal,
} from '@keiko/ai'
import { describe, expect, test } from 'vitest'
import { agentTools } from '../src/index.ts'
import { seededApp } from './fixture.ts'

const ask = (text: string): Message[] => [{ role: 'user', parts: [{ type: 'text', text }] }]

const physicsId = '6f1d2c0e-8a4b-4c3d-9e2f-1a2b3c4d5e6f'

async function connectedApp() {
  const app = await seededApp()
  await app.bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-good' })
  const tools = agentTools(app.bus, { chatId: 'chat-1' })
  /** One answer to `messages`; its events, and the conversation after it. */
  const answer = async (
    messages: Message[],
    options: { signal?: Signal; onEvent?: (event: AgentEvent) => void } = {},
  ) => {
    const events: AgentEvent[] = []
    const conversation = [...messages]
    for await (const event of runAgent(app.ai.service, {
      feature: 'chat',
      model: 'claude-haiku-5-5',
      task: { id: 'chat', version: 1, instructions: 'Help the user.' },
      messages,
      tools,
      context: 'Chat · test',
      ...(options.signal ? { signal: options.signal } : {}),
    })) {
      events.push(event)
      if (event.type === 'message') conversation.push(event.message)
      options.onEvent?.(event)
    }
    return { events, conversation, end: events.at(-1) }
  }
  return { ...app, tools, answer, provider: app.ai.providers.anthropic }
}

/** The proposal and item a proposed change's reply names. */
const proposalOf = (content: string) => /proposal ([\w-]+), item ([\w-]+)/.exec(content)!

const physicsCard = (back: string) => ({
  deckId: physicsId,
  noteTypeId: 'basic',
  fields: { Front: 'Speed of light in a vacuum?', Back: back },
  tags: [],
})

describe('agent', () => {
  test('an answer reads through queries and proposes its changes as one proposal', async () => {
    const app = await connectedApp()
    app.provider.queue(
      fakeTurn({ toolCalls: [{ id: 'call-1', name: 'deck_list', input: {} }] }),
      fakeTurn({
        text: 'You have no physics deck yet.',
        toolCalls: [
          {
            id: 'call-2',
            name: 'deck_create',
            input: { name: 'Physics', color: 'amber', deckId: physicsId },
          },
          { id: 'call-3', name: 'note_create', input: physicsCard('About 300 000 km/s') },
        ],
      }),
      fakeTurn({ text: 'I proposed a Physics deck with one card.' }),
    )

    const { end } = await app.answer(ask('Start a physics deck'))

    expect(end).toEqual({ type: 'end', reason: 'done' })
    // What the query read went back to the model.
    const read = app.provider.requests[1]!.messages.at(-1)!.parts[0]
    expect(read).toMatchObject({ type: 'toolResult', id: 'call-1' })
    expect(JSON.stringify(read)).toContain('Chemistry')
    // Nothing applied: one proposal holds both changes, the card in the proposed deck.
    expect((await app.bus.query('deck.list')).map((deck) => deck.name)).not.toContain('Physics')
    const proposal = await app.bus.query('proposal.get', { proposalId: app.tools.proposalId()! })
    expect(proposal).toMatchObject({
      source: { actor: 'ai', chatId: 'chat-1' },
      items: [{ commandId: 'deck.create' }, { commandId: 'note.create' }],
    })
    expect(await app.ai.service.requests(0)).toMatchObject([
      { task: 'chat@1' },
      { task: 'chat@1' },
      { task: 'chat@1' },
    ])
  })

  test('a card that fails a check goes back to the model, and only its fix is proposed', async () => {
    const app = await connectedApp()
    const long =
      'Light travels through empty space at almost three hundred thousand kilometres each second, which nothing else can match'
    app.provider.queue(
      fakeTurn({
        toolCalls: [
          {
            id: 'call-1',
            name: 'deck_create',
            input: { name: 'Physics', color: 'amber', deckId: physicsId },
          },
        ],
      }),
      fakeTurn({ toolCalls: [{ id: 'call-2', name: 'note_create', input: physicsCard(long) }] }),
      fakeTurn({
        toolCalls: [
          { id: 'call-3', name: 'note_create', input: physicsCard('About 300 000 km/s') },
        ],
      }),
      fakeTurn({ text: 'Done.' }),
    )

    await app.answer(ask('Add a card on the speed of light'))

    expect(app.provider.requests[2]!.messages.at(-1)!.parts[0]).toMatchObject({
      type: 'toolResult',
      error: true,
      content: expect.stringContaining('one fact per card'),
    })
    const proposal = await app.bus.query('proposal.get', { proposalId: app.tools.proposalId()! })
    expect(proposal!.items.map((item) => item.params)).toEqual([
      { name: 'Physics', color: 'amber', deckId: physicsId },
      physicsCard('About 300 000 km/s'),
    ])
  })

  test('an answer pauses at the step limit, and Continue picks it up', async () => {
    const app = await connectedApp()
    app.provider.queue(
      ...Array.from({ length: STEP_LIMIT }, (_, i) =>
        fakeTurn({
          toolCalls: [{ id: `call-${i}`, name: 'card_search', input: { query: 'light' } }],
        }),
      ),
    )

    const paused = await app.answer(ask('Find my cards on light'))

    expect(paused.end).toEqual({ type: 'end', reason: 'stepLimit' })
    expect(app.provider.requests).toHaveLength(STEP_LIMIT)
    app.provider.queue(fakeTurn({ text: 'You have no cards on light.' }))
    const resumed = await app.answer(paused.conversation)
    expect(resumed.end).toEqual({ type: 'end', reason: 'done' })
    // It went on from the last results, without asking again.
    expect(app.provider.requests.at(-1)!.messages.at(-1)!.parts[0]).toMatchObject({
      type: 'toolResult',
      id: `call-${STEP_LIMIT - 1}`,
    })
  })

  test('Stop during a round of tools: the calls not yet run propose nothing', async () => {
    const app = await connectedApp()
    // The bus's stop signal is a plain object the interface sets.
    const signal = { aborted: false }
    app.provider.queue(
      fakeTurn({
        toolCalls: [
          { id: 'call-1', name: 'deck_list', input: {} },
          {
            id: 'call-2',
            name: 'deck_create',
            input: { name: 'Physics', color: 'amber', deckId: physicsId },
          },
        ],
      }),
    )

    const { end, conversation } = await app.answer(ask('Start a physics deck'), {
      signal,
      // The user presses Stop while the first call runs.
      onEvent: (event) => event.type === 'toolResult' && (signal.aborted = true),
    })

    expect(end).toEqual({ type: 'end', reason: 'stopped' })
    expect(app.tools.proposalId()).toBeNull()
    expect(await app.bus.query('proposal.list', {})).toEqual([])
    // Every call still has its result, so the chat can go on.
    expect(conversation.at(-1)!.parts).toMatchObject([
      { type: 'toolResult', id: 'call-1' },
      { type: 'toolResult', id: 'call-2', error: true },
    ])
  })

  test("withdrawing the answer's last change lets its next change start a new proposal", async () => {
    const app = await connectedApp()
    const run = async (id: string, name: string, input: unknown) =>
      (await app.tools.run({ id, name, input })).content
    const card = { ...physicsCard('About 300 000 km/s'), deckId: app.ids.decks.chemistry }

    const [, first, item] = proposalOf(await run('call-1', 'note_create', card))
    await run('call-2', 'proposal_item_withdraw', { proposalId: first, itemId: item })
    const next = await run('call-3', 'note_create', card)

    expect(next).toMatch(/^Proposed/)
    const [, second] = proposalOf(next)
    expect(second).not.toBe(first)
    expect(app.tools.proposalId()).toBe(second)
    expect(await app.bus.query('proposal.get', { proposalId: first! })).toMatchObject({
      status: 'discarded',
      withdrawn: true,
    })
  })
})
