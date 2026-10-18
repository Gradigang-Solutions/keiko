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

const call = (id: string, name: string, input: unknown) => ({ id, name, input })

describe('generators', () => {
  test('a deck is built in parts after a question with quick replies, as one proposal', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const deckId = '0193a5b0-0000-7000-8000-000000000001'
    const topicId = '0193a5b0-0000-7000-8000-000000000002'
    const card = (n: number, front: string, back: string) =>
      call(`card-${n}`, 'note_create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: front, Back: back },
        tags: ['physics::optics'],
      })
    provider.queue(
      fakeTurn({
        text: 'What is the deck for?',
        toolCalls: [call('ask', 'offer_replies', { replies: ['An exam', 'Curiosity'] })],
      }),
    )

    const first = await app.bus.execute('ai.deck.draft', {
      chatId: 'chat-deck',
      deck: { name: 'Physics', color: 'blue' },
    })

    // The question ends the answer: the user's pick comes next, with no request in between.
    expect(first.end).toBe('done')
    expect(provider.requests).toHaveLength(1)
    expect(toolNames(provider.requests[0]!)).toEqual(
      expect.arrayContaining(['deck_create', 'note_create', 'offer_replies']),
    )
    expect(toolNames(provider.requests[0]!)).not.toContain('card_suspend')

    provider.queue(
      fakeTurn({
        toolCalls: [
          call('deck', 'deck_create', { name: 'Physics', color: 'blue', deckId }),
          call('topic', 'topic_create', {
            path: 'physics::optics',
            topicId,
            summary: 'Light bends where its speed changes.',
          }),
          card(1, 'What bends light passing from air into water?', 'Refraction'),
        ],
      }),
      fakeTurn({ text: 'The first part is proposed.' }),
      fakeTurn({ toolCalls: [card(2, 'What is the speed of light in a vacuum?', '300,000 km/s')] }),
      fakeTurn({ text: 'Optics is done.' }),
    )
    const part1 = await app.bus.execute('ai.chat.send', { chatId: 'chat-deck', text: 'An exam' })
    const part2 = await app.bus.execute('ai.chat.send', { chatId: 'chat-deck', text: 'Continue' })

    // Both parts went into one proposal, shown as the deck it makes.
    expect(part2.proposalId).toBe(part1.proposalId)
    const impact = await app.bus.query('proposal.impact.get', { proposalId: part1.proposalId! })
    expect(impact.deck).toMatchObject({
      name: 'Physics',
      topics: [{ path: 'physics::optics', new: true, summary: true, notes: 2 }],
    })
    await app.bus.execute('proposal.apply', { proposalId: part1.proposalId! })
    expect(await app.bus.query('card.count', { query: 'deck:Physics' })).toBe(2)
  })

  test('drafted material is marked until the user edits it', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const topicId = app.ids.topics.krebs
    provider.queue(
      fakeTurn({
        toolCalls: [
          call('summary', 'topic_summary_update', {
            topicId,
            markdown: 'The cycle oxidises acetyl-CoA to CO₂.',
          }),
          call('note', 'topic_material_add', {
            topicId,
            kind: 'note',
            title: 'Yields',
            markdown: 'Per turn: 3 NADH, 1 FADH₂, 1 GTP.',
          }),
        ],
      }),
      fakeTurn({ text: 'I proposed a summary and a note on yields.' }),
    )

    const draft = await app.bus.execute('ai.topic.material.draft', {
      topicId,
      chatId: 'chat-material',
    })
    // The review shows what each writes: the summary and the note, as Markdown.
    const impact = await app.bus.query('proposal.impact.get', { proposalId: draft.proposalId! })
    expect(impact.items).toMatchObject([
      {
        kind: 'summary',
        text: {
          topic: 'biology::krebs-cycle',
          before: null,
          after: expect.stringContaining('CO₂'),
        },
      },
      { kind: 'material', text: { title: 'Yields', after: expect.stringContaining('3 NADH') } },
    ])
    await app.bus.execute('proposal.apply', { proposalId: draft.proposalId! })

    expect(await app.bus.query('topic.get', { topicId })).toMatchObject({ summaryDrafted: true })
    const [note] = await app.bus.query('topic.material.list', { topicId })
    expect(note).toMatchObject({ title: 'Yields', drafted: true })

    await app.bus.execute('topic.summary.update', { topicId, markdown: 'My own words.' })
    await app.bus.execute('topic.material.update', { materialId: note!.id, markdown: 'Mine.' })
    expect(await app.bus.query('topic.get', { topicId })).toMatchObject({ summaryDrafted: false })
    expect(await app.bus.query('topic.material.list', { topicId })).toMatchObject([
      { drafted: false },
    ])
  })

  test('cards drafted from highlights are linked to them once applied', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    app.files.upload('blob-krebs', ['Each turn of the cycle releases two CO₂.'])
    const { materialId } = await app.bus.execute('topic.material.add', {
      topicId: app.ids.topics.krebs,
      kind: 'document',
      title: 'Lehninger ch. 16',
      blobId: 'blob-krebs',
    })
    const { highlightId } = await app.bus.execute('doc.highlight.create', {
      materialId,
      page: 1,
      range: { start: 0, end: 41 },
      text: 'Each turn of the cycle releases two CO₂.',
    })
    provider.queue(
      fakeTurn({
        toolCalls: [
          call('card', 'note_create', {
            deckId: app.ids.decks.molecular,
            noteTypeId: 'basic',
            fields: { Front: 'How many CO₂ does one turn of the Krebs cycle release?', Back: '2' },
            tags: ['biology::krebs-cycle'],
            source: { highlightId },
          }),
        ],
      }),
      fakeTurn({ text: 'One card, for your one highlight.' }),
    )

    const draft = await app.bus.execute('ai.card.draftFromHighlights', { materialId })

    // The deck holding the topic's cards, and the highlight, went with the request.
    const asked = JSON.stringify(provider.requests[0]!.messages[0])
    expect(asked).toContain(highlightId)
    expect(asked).toContain(app.ids.decks.molecular)
    expect(await app.bus.query('ai.chat.list')).toEqual([])
    await app.bus.execute('proposal.apply', { proposalId: draft.proposalId! })
    const [highlight] = await app.bus.query('doc.highlight.list', { materialId })
    expect(highlight!.cardIds).toHaveLength(1)
  })

  test('Edit with AI sends the selected notes with the first message', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    const { cards, notes } = app.ids
    provider.queue(
      fakeTurn({
        toolCalls: [
          call('edit', 'note_update', {
            noteId: notes.krebs,
            fields: { Front: 'Krebs cycle: yield of one turn?', Back: '3 NADH, 1 FADH2, 1 GTP' },
          }),
        ],
      }),
      fakeTurn({ text: 'I shortened one question.' }),
    )

    await app.bus.execute('ai.card.edit', { chatId: 'chat-edit', cardIds: [cards.krebs] })
    const sent = await app.bus.execute('ai.chat.send', {
      chatId: 'chat-edit',
      text: 'Make the questions shorter',
    })

    const request = provider.requests[0]!
    const asked = JSON.stringify(request.messages[0])
    expect(asked).toContain(`note ${notes.krebs}`)
    expect(asked).toContain('Front: What does one turn of the Krebs cycle yield?')
    expect(toolNames(request)).toEqual(expect.arrayContaining(['note_update', 'note_tags_update']))
    expect(toolNames(request)).not.toContain('deck_create')
    expect(await app.bus.query('proposal.get', { proposalId: sent.proposalId! })).toMatchObject({
      items: [{ commandId: 'note.update' }],
    })
  })
})
