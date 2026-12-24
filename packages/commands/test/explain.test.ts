import { fakeTurn } from '@keiko/ai'
import { describe, expect, test } from 'vitest'
import type { TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

async function askAi(app: TestApp) {
  await app.bus.execute('settings.ai.enabled.set', { value: true })
  await app.bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-good' })
  return app.ai.providers.anthropic
}

const toolNames = (request: { tools?: { name: string }[] }) =>
  (request.tools ?? []).map((tool) => tool.name)

describe('explain and fix', () => {
  test('a card is explained once: again it shows, a follow-up answers, Propose a card proposes', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const cardId = app.ids.cards.krebs
    provider.queue(
      fakeTurn({ text: 'Each turn oxidises acetyl-CoA.\n\nMemory hook: 3-1-1.' }),
      fakeTurn({ text: 'Think of a mill turning once.' }),
      fakeTurn({
        toolCalls: [
          {
            id: 'call-1',
            name: 'note_create',
            input: {
              deckId: app.ids.decks.molecular,
              noteTypeId: 'basic',
              fields: { Front: 'How many GTP does one turn of the Krebs cycle make?', Back: '1' },
              tags: ['biology::krebs-cycle'],
            },
          },
        ],
      }),
      fakeTurn({ text: 'I proposed one card: it waits for you to accept it.' }),
    )

    const first = await app.bus.execute('ai.card.explain', { cardId })
    expect(first).toMatchObject({ cached: false, end: 'done' })
    const request = provider.requests[0]!
    expect(JSON.stringify(request.messages[0])).toContain('What does one turn of the Krebs cycle')
    expect(toolNames(request)).toEqual(expect.arrayContaining(['card_get', 'note_create']))
    expect(toolNames(request)).not.toContain('deck_create')

    expect(await app.bus.execute('ai.card.explain', { cardId })).toMatchObject({
      chatId: first.chatId,
      cached: true,
    })
    expect(provider.requests).toHaveLength(1)

    await app.bus.execute('ai.explanation.followUp', { chatId: first.chatId, text: 'An analogy?' })
    const proposed = await app.bus.execute('ai.card.propose', { chatId: first.chatId })
    // Every request of the chat offers the same tools: its thinking stays valid (it's bound to them).
    for (const later of provider.requests) expect(toolNames(later)).toEqual(toolNames(request))
    const proposal = await app.bus.query('proposal.get', { proposalId: proposed.proposalId! })
    expect(proposal).toMatchObject({
      source: { chatId: first.chatId },
      items: [{ commandId: 'note.create' }],
    })
    expect(await app.bus.query('ai.chat.list')).toEqual([])
    await app.bus.execute('ai.chat.keep', { chatId: first.chatId })
    expect(await app.bus.query('ai.chat.list')).toMatchObject([{ id: first.chatId }])
  })

  test('a card that is only an image is explained by its name, which its chat’s title leaves out', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const { cardIds } = await app.bus.execute('note.create', {
      deckId: app.ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: '![](map.png)', Back: 'Europe' },
      tags: [],
    })
    provider.queue(fakeTurn({ text: 'It shows Europe.' }))

    const { chatId } = await app.bus.execute('ai.card.explain', { cardId: cardIds[0]! })

    expect(JSON.stringify(provider.requests[0]!.messages[0])).toContain('[image: map.png]')
    const { chat, messages } = (await app.bus.query('ai.chat.get', { chatId }))!
    expect(chat.title).not.toContain('map.png')
    expect(messages[0]!.entry).toMatchObject({ context: [{ ids: cardIds, label: cardIds[0] }] })
  })

  test('a passage of the user’s material is explained in a chat of its own', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const { materialId } = await app.bus.execute('topic.material.add', {
      topicId: app.ids.topics.krebs,
      kind: 'note',
      title: 'Yield bookkeeping',
      markdown: 'NADH gives about 2.5 ATP; FADH2 about 1.5.',
    })
    provider.queue(fakeTurn({ text: 'FADH2 enters later.\n\nMemory hook: later entry, less ATP.' }))

    const result = await app.bus.execute('ai.selection.explain', {
      materialId,
      text: 'FADH2 about 1.5',
    })

    expect(result.end).toBe('done')
    expect(JSON.stringify(provider.requests[0]!.messages[0])).toContain('FADH2 about 1.5')
    const chat = await app.bus.query('ai.chat.get', { chatId: result.chatId })
    expect(chat!.messages[0]!.entry).toMatchObject({
      intent: { kind: 'explainSelection' },
      context: [{ kind: 'material', id: materialId }],
    })
  })

  test('a fix splitting a card is proposed as a split of that card', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const { cards, notes, decks } = app.ids
    const card = (front: string, back: string) => ({
      deckId: decks.molecular,
      noteTypeId: 'basic',
      fields: { Front: front, Back: back },
      tags: ['biology::krebs-cycle'],
    })
    provider.queue(
      fakeTurn({
        toolCalls: [
          {
            id: 'call-1',
            name: 'note_update',
            input: {
              noteId: notes.krebs,
              fields: { Front: 'How many NADH does one turn of the Krebs cycle make?', Back: '3' },
            },
          },
          {
            id: 'call-2',
            name: 'note_create',
            input: card('How many FADH2 does one turn of the Krebs cycle make?', '1'),
          },
        ],
      }),
      fakeTurn({ text: 'I split it into one card per carrier.' }),
    )

    const result = await app.bus.execute('ai.card.fix', { cardId: cards.krebs, reason: 'tooLong' })

    expect(toolNames(provider.requests[0]!)).toEqual(
      expect.arrayContaining(['note_update', 'note_create']),
    )
    expect(toolNames(provider.requests[0]!)).not.toContain('deck_create')
    const impact = await app.bus.query('proposal.impact.get', { proposalId: result.proposalId! })
    expect(impact.split).toMatchObject({ noteId: notes.krebs, added: [expect.any(String)] })
  })
})
