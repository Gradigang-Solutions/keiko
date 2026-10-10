import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { CommandError } from '../src/index.ts'
import type { TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

type Ids = Awaited<ReturnType<typeof seededApp>>['ids']
interface Call {
  id: string
  params: unknown
}

const tags = fc.subarray(['biology::krebs-cycle', 'biology::cell', 'physics::optics', 'chemistry'])
const text = fc.constantFrom('Edited', 'Q', 'Another question')

const call = (id: string, params: fc.Arbitrary<unknown>) =>
  params.map((p): Call => ({ id, params: p }))

/** Undoable calls against the seeded library; some are meant to fail (name clashes, cycles…). */
function calls(ids: Ids): fc.Arbitrary<Call> {
  const deck = fc.constantFrom(...Object.values(ids.decks))
  const card = fc.constantFrom(ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze)
  const cards = fc.subarray([ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze], {
    minLength: 1,
  })
  const topic = fc.constantFrom(...Object.values(ids.topics))
  return fc.oneof(
    call(
      'card.create',
      fc
        .record({
          deckId: deck,
          type: fc.constantFrom('basic', 'basicReverse', 'cloze'),
          back: text,
          tags,
        })
        .map((p) => ({
          ...p,
          front: p.type === 'cloze' ? '{{c1::a}} and {{c2::b}}' : 'New question',
        })),
    ),
    call(
      'card.update',
      fc.record({
        cardId: card,
        front: fc.constantFrom('Edited', '{{c1::x}} {{c3::y}}'),
        back: text,
      }),
    ),
    call(
      'card.update',
      fc.record({ cardId: card, type: fc.constantFrom('basic', 'basicReverse') }),
    ),
    call('card.tags.update', fc.record({ cardIds: cards, add: tags, remove: tags })),
    call('card.tags.update', fc.record({ cardIds: cards, set: tags })),
    call('card.move', fc.record({ cardIds: cards, deckId: deck })),
    call('card.deck.set', fc.record({ cardId: card, deckId: deck })),
    call('card.delete', fc.record({ cardIds: cards })),
    call('card.suspend', fc.record({ cardIds: cards })),
    call('card.unsuspend', fc.record({ cardIds: cards })),
    call('card.bury', fc.record({ cardIds: cards })),
    call('card.flag', fc.record({ cardIds: cards, flagged: fc.boolean() })),
    call(
      'deck.create',
      fc
        .record({
          name: fc.constantFrom('Physics', 'Chemistry'),
          color: fc.constantFrom('blue', 'teal'),
          parentId: fc.option(deck, { nil: undefined }),
        })
        .map(({ parentId, ...p }) => (parentId ? { ...p, parentId } : p)),
    ),
    call('deck.rename', fc.record({ deckId: deck, name: fc.constantFrom('Renamed', 'Chemistry') })),
    call('deck.color.set', fc.record({ deckId: deck, color: fc.constantFrom('rose', 'grey') })),
    call('deck.move', fc.record({ deckId: deck, parentId: fc.option(deck, { nil: null }) })),
    call('deck.delete', fc.record({ deckId: deck, cards: fc.constant('delete') })),
    call(
      'deck.delete',
      fc.record({ deckId: deck, cards: fc.constant('moveTo'), targetDeckId: deck }),
    ),
    call(
      'deck.settings.update',
      fc.record({
        deckId: deck,
        newPerDay: fc.integer({ min: 0, max: 50 }),
        inheritFromParent: fc.boolean(),
      }),
    ),
    call('deck.settings.reset', fc.record({ deckId: deck })),
    call(
      'topic.create',
      fc.record({ path: fc.constantFrom('physics::optics', 'biology::cell', 'art'), title: text }),
    ),
    call('topic.update', fc.record({ topicId: topic, title: text })),
    call(
      'topic.summary.update',
      fc.record({ topicId: topic, markdown: fc.constantFrom('# Notes', '') }),
    ),
    call(
      'topic.rename',
      fc.record({
        topicId: topic,
        path: fc.constantFrom('science::biology', 'chemistry::acids', 'acids'),
      }),
    ),
    call('topic.merge', fc.record({ sourceId: topic, targetId: topic })),
    call('topic.delete', fc.record({ topicId: topic, untagCards: fc.boolean() })),
    call('topic.pin', fc.record({ topicId: topic })),
    call('topic.unpin', fc.record({ topicId: topic })),
  )
}

/** Everything a user can see: live rows of every synced table, sorted by id. */
async function visibleState({ store }: TestApp) {
  const live = async (table: 'cards' | 'decks' | 'topics') =>
    (await store.all(table))
      .filter((row) => !row.deleted)
      .toSorted((a, b) => (a.id < b.id ? -1 : 1))
  return { cards: await live('cards'), decks: await live('decks'), topics: await live('topics') }
}

describe('undo', () => {
  test('any sequence of content commands leaves state unchanged on failure and is fully undone', async () => {
    const { ids } = await seededApp()
    await fc.assert(
      fc.asyncProperty(fc.array(calls(ids), { minLength: 1, maxLength: 4 }), async (sequence) => {
        const app = await seededApp()
        const initial = await visibleState(app)
        let succeeded = 0
        const changedOnFailure: string[] = []
        for (const { id, params } of sequence) {
          const before = await visibleState(app)
          try {
            await app.bus.execute(id as never, params as never, { confirmed: true })
            succeeded++
          } catch (error) {
            if (!(error instanceof CommandError) || error.code !== 'failed') throw error
            const after = await visibleState(app)
            if (JSON.stringify(after) !== JSON.stringify(before)) changedOnFailure.push(id)
          }
        }
        expect(changedOnFailure).toEqual([])
        for (let i = 0; i < succeeded; i++) await app.bus.execute('app.undo')
        expect(await visibleState(app)).toEqual(initial)
      }),
      { numRuns: 150 },
    )
  })
})
