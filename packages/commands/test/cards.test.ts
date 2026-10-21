import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { endSession, grade } from './study.ts'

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

  test('card.update saves fields, tags and deck in one run, repeats as a no-op, and one undo reverts all', async () => {
    const { bus, ids } = await seededApp()
    const cardId = ids.cards.krebs
    const before = await bus.query('card.get', { cardId })
    const edit = {
      cardId,
      fields: { Back: '3 NADH' },
      tags: ['biology::krebs-cycle', 'Exam'],
      deckId: ids.decks.chemistry,
    }

    await bus.execute('card.update', edit)
    const saved = await bus.query('card.get', { cardId })
    expect(saved).toMatchObject({
      fields: { ...before.fields, Back: '3 NADH' },
      tags: ['biology::krebs-cycle', 'exam'],
      deckId: ids.decks.chemistry,
    })

    // Saved again, nothing changes: one undo still takes the whole save back.
    await bus.execute('card.update', edit)
    expect(await bus.query('card.get', { cardId })).toEqual(saved)
    await bus.execute('app.undo')
    expect(await bus.query('card.get', { cardId })).toMatchObject({
      fields: before.fields,
      tags: before.tags,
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

  test('card.unbury brings buried cards back to today’s queue', async () => {
    const { bus, ids } = await seededApp()
    const count = (query: string) => bus.query('card.count', { query })
    await bus.execute('card.dueDate.set', { cardIds: ids.cards.acid, day: '2026-01-05' })
    await bus.execute('card.bury', { cardIds: ids.cards.acid })
    expect(await count('deck:Chemistry is:due')).toBe(0)

    // A deck's buried cards, by query, as Anki's Unbury on the deck; again, nothing changes.
    await bus.execute('card.unbury', { query: 'deck:Chemistry is:buried' })
    await bus.execute('card.unbury', { cardIds: ids.cards.acid })

    expect(await count('is:buried')).toBe(0)
    expect(await count('deck:Chemistry is:due')).toBe(2)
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

  test('card.reposition puts new cards first in the order its sort gives; a later call goes before', async () => {
    const app = createTestApp()
    const { bus } = app
    const { deckId } = await bus.execute('deck.create', { name: 'Grammar', color: 'blue' })
    const levels = ['N3', 'N1', 'N5', 'N4', 'N5', 'N2']
    const cardOf = new Map<string, string>()
    for (const [i, level] of levels.entries()) {
      const { cardIds } = await bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: `Sentence ${i + 1}`, Back: level },
        tags: [],
      })
      cardOf.set(`Sentence ${i + 1}`, cardIds[0]!)
    }
    // One N5 card studied already: it keeps its place.
    await bus.execute('card.reposition', { cardIds: [cardOf.get('Sentence 5')!] })
    await bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'easy')
    await endSession(app)

    const params = {
      query: 'deck:Grammar',
      sort: [{ by: 'field:Back', order: ['N5', 'N4', 'N3', 'N2', 'N1'] }],
    }
    const outcome = await bus.call('mcp', 'card.reposition', params)
    if (outcome.status !== 'proposed') throw new Error('expected a proposal')

    expect(outcome.summary).toBe(
      'The query matched 6 cards: 5 new cards go to the front of the new cards, in the order given; 1 card already studied keeps its place.',
    )
    const [impact] = (await bus.query('proposal.impact.get', { proposalId: outcome.proposalId }))
      .items
    expect(impact?.reposition).toEqual({ matched: 6, skipped: 1 })
    expect(impact?.cards.lines.map((line) => [line.now?.position, line.after.position])).toEqual([
      [3, 1],
      [4, 2],
      [1, 3],
      [5, 4],
      [2, 5],
    ])
    await bus.execute('proposal.apply', { proposalId: outcome.proposalId })
    // A later call's cards go before the earlier one's; repeating it changes nothing.
    const first = { cardIds: [cardOf.get('Sentence 2')!] }
    await bus.execute('card.reposition', first)
    expect((await bus.preview('card.reposition', first)).changes).toEqual([])

    await bus.execute('review.start', { scope: { kind: 'all' } })
    const studied: string[] = []
    for (let current = await bus.query('review.current.get'); current?.cardId;) {
      studied.push((await bus.query('card.get', { cardId: current.cardId })).fields['Back']!)
      await grade(app, 'easy')
      current = await bus.query('review.current.get')
    }
    expect(studied).toEqual(['N1', 'N5', 'N4', 'N3', 'N2'])
  })

  test('a random card.reposition shuffles notes: a note’s cards stay together', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Words', color: 'blue' })
    for (let i = 1; i <= 8; i++) {
      await bus.execute('note.create', {
        deckId,
        noteTypeId: 'basicReverse',
        fields: { Front: `Word ${i}`, Back: `Meaning ${i}` },
        tags: [],
      })
    }

    await bus.execute('card.reposition', { query: 'deck:Words', sort: [{ by: 'random' }] })

    const { cards } = await bus.query('card.search', { query: 'deck:Words' })
    const positionsOf = new Map<string, Set<number | null>>()
    for (const card of cards) {
      positionsOf.set(card.noteId, (positionsOf.get(card.noteId) ?? new Set()).add(card.position))
    }
    expect([...positionsOf.values()].map((positions) => positions.size)).toEqual(Array(8).fill(1))
    expect(new Set(cards.map((card) => card.position))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]))
  })
})
