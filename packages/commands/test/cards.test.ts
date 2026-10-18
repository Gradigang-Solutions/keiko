import { describe, expect, test } from 'vitest'
import { seededApp } from './fixture.ts'

describe('card', () => {
  test('note: finds the cards of a note type, by its name', async () => {
    const { bus } = await seededApp()
    const count = (query: string) => bus.query('card.count', { query })

    expect(await count('note:basic')).toBe(1)
    expect(await count('note:"Basic (and reversed card)"')).toBe(2)
    expect(await count('note:basic*')).toBe(3)
    expect(await count('-note:cloze deck:biology')).toBe(1)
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

  test("card.get given a note's id names the note's cards", async () => {
    const { bus, ids } = await seededApp()

    await expect(bus.query('card.get', { cardId: ids.notes.acid })).rejects.toMatchObject({
      code: 'notFound',
      message: expect.stringContaining(ids.cards.acid.join(', ')),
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

  test('card.flag flags cards in one of seven colours, and clears them', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('card.flag', { cardIds: ids.cards.cloze, flag: 'red' })
    await bus.execute('card.flag', { cardIds: [ids.cards.cloze[0]!], flag: 'turquoise' })
    await bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: 'purple' })
    await bus.execute('card.flag', { cardIds: [ids.cards.krebs], flag: null })

    // `is:flagged` matches any colour.
    expect(await bus.query('card.count', { query: 'is:flagged' })).toBe(2)
    expect(await bus.query('card.get', { cardId: ids.cards.cloze[0]! })).toMatchObject({
      flag: 'turquoise',
    })
    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({ flag: null })
  })
})
