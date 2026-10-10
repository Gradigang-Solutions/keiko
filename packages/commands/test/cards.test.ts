import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

describe('card', () => {
  test('card.create makes both cards of a reverse note and the missing topics with their ancestors', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Physics', color: 'blue' })

    const result = await bus.execute('card.create', {
      deckId,
      type: 'basicReverse',
      front: 'Speed of light',
      back: '299 792 458 m/s',
      tags: ['Physics :: Light Waves'],
    })

    expect(result.cardIds).toHaveLength(2)
    expect(result.createdTopicIds).toHaveLength(2)
    const { cards } = await bus.query('card.search', { query: 'tag:physics' })
    expect(cards.map((card) => [card.ord, card.tags])).toEqual(
      expect.arrayContaining([
        [0, ['physics::light-waves']],
        [1, ['physics::light-waves']],
      ]),
    )
    expect(await bus.query('topic.tree.get', {})).toMatchObject([
      { path: 'physics', cards: 2, children: [{ path: 'physics::light-waves', cards: 2 }] },
    ])
  })

  test('card.create refuses a cloze card without deletions', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Physics', color: 'blue' })

    await expect(
      bus.execute('card.create', {
        deckId,
        type: 'cloze',
        front: 'No deletions',
        back: '',
        tags: [],
      }),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    expect(await bus.query('card.count', { query: '' })).toBe(0)
  })

  test('card.update edits every card of the note', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.update', { cardId: ids.cards.acid[1]!, back: '7 at 25 °C' })

    for (const cardId of ids.cards.acid) {
      expect(await bus.query('card.get', { cardId })).toMatchObject({ back: '7 at 25 °C' })
    }
  })

  test('card.update on a cloze note adds and removes cards to match its deletions', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.update', {
      cardId: ids.cards.cloze[0]!,
      front: 'The {{c1::mitochondrion}} runs the {{c3::Krebs cycle}}.',
    })

    const { cards } = await bus.query('card.search', { query: 'mitochondrion' })
    expect(cards.map((card) => card.ord).toSorted()).toEqual([1, 3])
  })

  test('card.tags.update adds and removes tags and creates the missing topics', async () => {
    const { bus, ids } = await seededApp()
    const cardIds = [ids.cards.krebs, ids.cards.cloze[0]!]

    const { createdTopicIds } = await bus.execute('card.tags.update', {
      cardIds,
      add: ['biology::metabolism'],
      remove: ['biology::krebs-cycle'],
    })

    expect(createdTopicIds).toHaveLength(1)
    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
      tags: ['biology::metabolism'],
    })
    expect(await bus.query('card.get', { cardId: ids.cards.cloze[0]! })).toMatchObject({
      tags: ['biology::cell', 'biology::metabolism'],
    })
  })

  test('card.move moves cards to a deck', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.move', { cardIds: ids.cards.cloze, deckId: ids.decks.chemistry })

    expect(await bus.query('card.count', { query: 'deck:chemistry' })).toBe(4)
  })

  test('card.deck.set moves one card through card.move, and one undo reverts it', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.deck.set', { cardId: ids.cards.krebs, deckId: ids.decks.chemistry })
    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
      deckId: ids.decks.chemistry,
    })

    await bus.execute('app.undo')
    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
      deckId: ids.decks.molecular,
    })
  })

  test('card.delete needs confirmation, then deletes', async () => {
    const { bus, ids } = await seededApp()

    await expect(bus.execute('card.delete', { cardIds: [ids.cards.krebs] })).rejects.toMatchObject({
      code: 'confirmationRequired',
    })
    expect(await bus.query('card.count', { query: '' })).toBe(5)

    await bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })
    expect(await bus.query('card.count', { query: '' })).toBe(4)
    await expect(bus.query('card.get', { cardId: ids.cards.krebs })).rejects.toMatchObject({
      code: 'notFound',
    })
  })

  test('card.suspend suspends cards', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.suspend', { cardIds: ids.cards.acid })

    expect(await bus.query('card.count', { query: 'is:suspended' })).toBe(2)
  })

  test('card.unsuspend unsuspends cards', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('card.suspend', { cardIds: ids.cards.acid })

    await bus.execute('card.unsuspend', { cardIds: [ids.cards.acid[0]!] })

    expect(await bus.query('card.count', { query: 'is:suspended' })).toBe(1)
  })

  test('card.bury hides a card until the next study day starts in the user’s time zone', async () => {
    // 09:00 UTC is 10:00 in Paris; the next study day starts at 04:00 Paris = 03:00 UTC.
    const { bus, ids, clock } = await seededApp()

    await bus.execute('card.bury', { cardIds: [ids.cards.krebs] })
    expect(await bus.query('card.count', { query: 'is:buried' })).toBe(1)

    clock.advance(18 * 60 * 60 * 1000 - 1)
    expect(await bus.query('card.count', { query: 'is:buried' })).toBe(1)
    clock.advance(1)
    expect(await bus.query('card.count', { query: 'is:buried' })).toBe(0)
  })

  test('card.flag flags and unflags cards', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.flag', { cardIds: ids.cards.cloze, flagged: true })
    await bus.execute('card.flag', { cardIds: [ids.cards.cloze[0]!], flagged: false })

    expect(await bus.query('card.count', { query: 'is:flagged' })).toBe(1)
  })
})
