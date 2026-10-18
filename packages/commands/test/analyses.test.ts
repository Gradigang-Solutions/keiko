import { fakeTurn } from '@keiko/ai'
import { describe, expect, test } from 'vitest'
import type { TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, studyAll } from './study.ts'

async function askAi(app: TestApp) {
  await app.bus.execute('settings.ai.enabled.set', { value: true })
  await app.bus.execute('ai.provider.connect', { provider: 'anthropic', key: 'sk-ant-good' })
  return app.ai.providers.anthropic
}

const toolNames = (request: { tools?: { name: string }[] }) =>
  (request.tools ?? []).map((tool) => tool.name)

/** What the first request's first message said: the user's words and what came with them. */
const firstMessage = (provider: Awaited<ReturnType<typeof askAi>>) =>
  JSON.parse(JSON.stringify(provider.requests[0]!.messages[0])) as {
    parts: { type: string; text?: string }[]
  }
const textOf = (message: ReturnType<typeof firstMessage>) =>
  message.parts.flatMap((part) => (part.text ? [part.text] : [])).join('\n')

const call = (id: string, name: string, input: unknown) => ({ id, name, input })

/** A session: the Krebs card Easy, the first acid card Again, the rest Good. */
async function studied() {
  const app = await seededApp()
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  await studyAll(app, ['easy', 'again'])
  return app
}

describe('analyses', () => {
  test('Analyze session sends the session’s digest and offers the tools that fix cards', async () => {
    const app = await studied()
    const provider = await askAi(app)
    provider.queue(fakeTurn({ text: 'A short session: one card slipped.' }))

    await app.bus.execute('ai.session.analyze', { chatId: 'chat-session', sessionId: 'latest' })

    const text = textOf(firstMessage(provider))
    expect(text).toContain("Grades by the card's state before the answer")
    expect(text).toContain('Again per 20 cards, in order:')
    expect(text).toMatch(new RegExp(`card ${app.ids.cards.acid[0]} .*Again 1×`))
    expect(toolNames(provider.requests[0]!)).toEqual(
      expect.arrayContaining(['note_update', 'note_create', 'card_suspend']),
    )
    expect(await app.bus.query('ai.chat.get', { chatId: 'chat-session' })).toMatchObject({
      chat: { task: 'session' },
    })
  })

  test('Ask AI why sends the topic’s weak cards; a rewrite becomes a proposal', async () => {
    const app = await studied()
    const provider = await askAi(app)
    const { cards, notes, topics } = app.ids
    provider.queue(
      fakeTurn({
        toolCalls: [
          call('rewrite', 'note_update', {
            noteId: notes.acid,
            fields: { Front: 'pH of pure water at 25 °C', Back: '7' },
          }),
        ],
      }),
      fakeTurn({ text: 'The cue allowed more than one answer; I rewrote it.' }),
    )

    const result = await app.bus.execute('ai.topic.analyze', {
      chatId: 'chat-weak',
      topicId: topics.acids,
    })

    const text = textOf(firstMessage(provider))
    expect(text).toContain('in the topic chemistry::acids')
    expect(text).toMatch(new RegExp(`card ${cards.acid[0]} .*Again 1× in 3 answers`))
    expect(text).not.toContain(cards.krebs)
    expect(await app.bus.query('proposal.get', { proposalId: result.proposalId! })).toMatchObject({
      items: [{ commandId: 'note.update' }],
    })
  })

  test('Explain a trend compares the range with the period before it', async () => {
    const app = await studied()
    app.clock.advance(35 * DAY)
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const recent = await studyAll(app)
    const provider = await askAi(app)
    await app.bus.execute('settings.general.language.set', { value: 'fr' })
    provider.queue(fakeTurn({ text: 'You reviewed less than a month ago.' }))
    const summary = await app.bus.query('stats.summary.get', { range: '1m' })

    await app.bus.execute('ai.stats.explain', { chatId: 'chat-trend', range: '1m' })

    const text = textOf(firstMessage(provider))
    expect(text).toContain(`- This period: ${recent} reviews`)
    expect(text).toContain(`The 30 days before: ${summary.previousReviews} reviews`)
    expect(summary.previousReviews).toBeGreaterThan(0)
    // Worded in English for the model, the request names the language to answer in.
    expect(text).toContain('answer in French')
    // The chart the user sees is the retention the model was given.
    const { messages } = (await app.bus.query('ai.chat.get', { chatId: 'chat-trend' }))!
    expect(messages[0]!.entry).toMatchObject({
      intent: { kind: 'explainStats', range: '1m', bucket: 'week', chart: expect.any(Array) },
    })
  })

  test('Clean up my tags names likely duplicates, and a proposed merge applies', async () => {
    const app = await seededApp()
    const provider = await askAi(app)
    await app.bus.execute('note.create', {
      deckId: app.ids.decks.molecular,
      noteTypeId: 'basic',
      fields: { Front: 'Where does the Krebs cycle run?', Back: 'In the mitochondrial matrix' },
      tags: ['biology::krebs_cycles'],
    })
    const duplicate = (await app.bus.query('topic.list', {})).find(
      (topic) => topic.path === 'biology::krebs_cycles',
    )!
    provider.queue(
      fakeTurn({
        toolCalls: [
          call('merge', 'topic_merge', { sourceId: duplicate.id, targetId: app.ids.topics.krebs }),
        ],
      }),
      fakeTurn({ text: 'One merge: the same topic written two ways.' }),
    )

    const result = await app.bus.execute('ai.tags.cleanup', { chatId: 'chat-tags' })

    expect(textOf(firstMessage(provider))).toContain(
      'one name but for separators, accents or plural: biology::krebs_cycles · biology::krebs-cycle',
    )
    await app.bus.execute('proposal.apply', { proposalId: result.proposalId! })
    expect(await app.bus.query('card.count', { query: 'tag:biology::krebs-cycle' })).toBe(2)
    expect((await app.bus.query('topic.list', {})).map((topic) => topic.path)).not.toContain(
      'biology::krebs_cycles',
    )
  })
})
