import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { CommandError } from '../src/index.ts'
import { seededApp } from './fixture.ts'

type Ids = Awaited<ReturnType<typeof seededApp>>['ids']
const call = (id: string, params: fc.Arbitrary<unknown>) => params.map((p) => ({ id, params: p }))
const uuid = fc.uuid({ version: 7 })

/** Calls that must be safe to repeat: deletes, path- or id-keyed creates, and setters. */
function repeatable(ids: Ids) {
  const card = fc.constantFrom(ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze)
  const cards = fc.subarray([ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze], {
    minLength: 1,
  })
  const deck = fc.constantFrom(...Object.values(ids.decks))
  const topic = fc.constantFrom(...Object.values(ids.topics))
  return fc.oneof(
    call('card.delete', fc.record({ cardIds: cards })),
    call('deck.delete', fc.record({ deckId: deck, cards: fc.constant('delete') })),
    call('topic.delete', fc.record({ topicId: topic, untagCards: fc.boolean() })),
    call(
      'topic.merge',
      fc.record({
        sourceId: fc.constant(ids.topics.cell),
        targetId: fc.constant(ids.topics.krebs),
      }),
    ),
    call('topic.create', fc.record({ path: fc.constantFrom('biology::cell', 'physics::optics') })),
    call(
      'card.create',
      fc.record({
        deckId: deck,
        type: fc.constant('basicReverse'),
        front: fc.constant('Q'),
        back: fc.constant('A'),
        tags: fc.constant(['x']),
        noteId: uuid,
      }),
    ),
    call(
      'deck.create',
      fc.record({ name: fc.constant('Physics'), color: fc.constant('blue'), deckId: uuid }),
    ),
    call(
      'topic.material.add',
      fc.record({
        topicId: topic,
        kind: fc.constant('note'),
        markdown: fc.constant('n'),
        materialId: uuid,
      }),
    ),
    call(
      'card.tags.update',
      fc.record({
        cardIds: cards,
        add: fc.constant(['y']),
        remove: fc.constant(['biology::cell']),
      }),
    ),
    call('card.update', fc.record({ cardId: card, back: fc.constant('B') })),
    call('card.flag', fc.record({ cardIds: cards, flagged: fc.boolean() })),
    call('card.move', fc.record({ cardIds: cards, deckId: deck })),
    call('deck.rename', fc.record({ deckId: deck, name: fc.constant('Renamed') })),
    call('topic.rename', fc.record({ topicId: topic, path: fc.constant('science') })),
    call('topic.pin', fc.record({ topicId: topic })),
    call('settings.appearance.theme.set', fc.record({ value: fc.constant('dark') })),
  )
}

describe('idempotency', () => {
  test('a repeated call is accepted and changes nothing the second time', async () => {
    const { ids } = await seededApp()
    await fc.assert(
      fc.asyncProperty(fc.array(repeatable(ids), { minLength: 1, maxLength: 3 }), async (calls) => {
        const app = await seededApp()
        for (const { id, params } of calls) {
          try {
            await app.bus.execute(id as never, params as never, { confirmed: true })
          } catch (error) {
            // A first call may be refused by the data (a name clash, a deleted target).
            if (error instanceof CommandError && error.code === 'failed') continue
            throw error
          }
          await app.bus.execute(id as never, params as never, { confirmed: true })
          expect({ id, events: app.runs.at(-1)!.events }).toEqual({ id, events: [] })
        }
      }),
      { numRuns: 150 },
    )
  })

  test('a repeat that changes nothing leaves no undo step', async () => {
    const { bus } = await seededApp()
    await bus.execute('topic.create', { path: 'physics' })
    await bus.execute('topic.create', { path: 'physics' })

    await bus.execute('app.undo')

    expect((await bus.query('topic.list', { query: 'physics' })).map((t) => t.path)).toEqual([])
  })

  test('redo recreates what it undid with the same ids, so later redos still apply', async () => {
    const { bus, ids } = await seededApp()
    const { cardIds } = await bus.execute('card.create', {
      deckId: ids.decks.chemistry,
      type: 'basic',
      front: 'Q',
      back: 'A',
      tags: [],
    })
    await bus.execute('card.flag', { cardIds, flagged: true })

    await bus.execute('app.undo')
    await bus.execute('app.undo')
    await bus.execute('app.redo')
    await bus.execute('app.redo')

    expect(await bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({ flagged: true })
  })
})
