import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { nextReviewId } from './study.ts'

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
      // Anki's cloze markers are case-insensitive.
      front: 'The {{c1::mitochondrion}} runs the {{C3::Krebs cycle}}.',
    })

    const { cards } = await bus.query('card.search', { query: 'mitochondrion' })
    expect(cards.map((card) => card.ord).toSorted()).toEqual([1, 3])
  })

  test('changing a note’s type keeps only the cards that ask the same question', async () => {
    const app = createTestApp()
    const { bus } = app
    const { deckId } = await bus.execute('deck.create', { name: 'Physics', color: 'blue' })
    const { cardIds } = await bus.execute('card.create', {
      deckId,
      type: 'basicReverse',
      front: 'Speed of light',
      back: '299 792 458 m/s',
      tags: [],
    })
    const [forward] = cardIds as [string, string]
    for (const cardId of cardIds) {
      await bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId,
        rating: 'good',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })
    }
    const { noteId } = await bus.query('card.get', { cardId: forward })
    const live = async () =>
      (await app.store.where('cards', 'noteId', noteId)).filter((card) => !card.deleted)

    // Basic and its reverse share the front-to-back card, history and all.
    await bus.execute('card.update', { cardId: forward, type: 'basic' })
    await bus.execute('card.update', { cardId: forward, type: 'basicReverse' })
    expect((await live()).map((card) => card.id)).toContain(forward)
    expect(await bus.query('card.get', { cardId: forward })).toMatchObject({ reps: 1 })

    // A cloze deletion is a different question from either side.
    const before = (await live()).map((card) => card.id)
    await bus.execute('card.update', { cardId: forward, type: 'cloze', front: '{{c1::c}} is fast' })
    const [cloze, ...others] = await live()
    expect(others).toEqual([])
    expect(before).not.toContain(cloze!.id)
    expect(await bus.query('card.get', { cardId: cloze!.id })).toMatchObject({
      state: 'new',
      reps: 0,
    })
    expect(await bus.query('stats.summary.get', { range: 'all' })).toMatchObject({ reviews: 2 })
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
