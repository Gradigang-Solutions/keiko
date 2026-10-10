import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

describe('deck', () => {
  test('deck.create nests a subdeck that inherits its parent’s settings', async () => {
    const { bus } = createTestApp()
    const { deckId: parentId } = await bus.execute('deck.create', {
      name: 'Languages',
      color: 'rose',
    })

    const { deckId } = await bus.execute('deck.create', {
      name: 'Japanese',
      color: 'rose',
      parentId,
    })

    expect(await bus.query('deck.list')).toMatchObject([
      { name: 'Languages', children: [{ id: deckId, path: 'Languages::Japanese' }] },
    ])
    expect(await bus.query('deck.get', { deckId })).toMatchObject({
      settings: { inheritFromParent: true, newPerDay: null },
    })
  })

  test('deck names are unique among siblings', async () => {
    const { bus, ids } = await seededApp()

    await expect(
      bus.execute('deck.create', { name: 'chemistry', color: 'teal' }),
    ).rejects.toMatchObject({ code: 'failed' })
    await expect(
      bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Biology' }),
    ).rejects.toMatchObject({ code: 'failed' })
    await bus.execute('deck.create', {
      name: 'Chemistry',
      color: 'teal',
      parentId: ids.decks.biology,
    })
  })

  test('deck.rename renames a deck', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('deck.rename', { deckId: ids.decks.molecular, name: 'Molecular Biology' })

    expect(await bus.query('card.count', { query: 'deck:"Biology::Molecular Biology"' })).toBe(3)
  })

  test('deck.color.set changes a deck’s colour', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('deck.color.set', { deckId: ids.decks.chemistry, color: 'violet' })

    expect(await bus.query('deck.get', { deckId: ids.decks.chemistry })).toMatchObject({
      color: 'violet',
    })
  })

  test('deck.move re-parents a deck but never inside itself', async () => {
    const { bus, ids } = await seededApp()

    await expect(
      bus.execute('deck.move', { deckId: ids.decks.biology, parentId: ids.decks.molecular }),
    ).rejects.toMatchObject({ code: 'failed' })
    await bus.execute('deck.move', { deckId: ids.decks.molecular, parentId: null })

    expect((await bus.query('deck.list')).map((deck) => deck.name)).toEqual([
      'Biology',
      'Chemistry',
      'Molecular',
    ])
  })

  test('deck.delete removes the deck and its subdecks, moving their cards to the target', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute(
      'deck.delete',
      { deckId: ids.decks.biology, cards: 'moveTo', targetDeckId: ids.decks.chemistry },
      { confirmed: true },
    )

    expect(await bus.query('deck.list')).toMatchObject([
      { name: 'Chemistry', total: 5, children: [] },
    ])
  })

  test('deck.delete moving cards needs a target deck', async () => {
    const { bus, ids } = await seededApp()

    await expect(
      bus.execute(
        'deck.delete',
        { deckId: ids.decks.biology, cards: 'moveTo' },
        { confirmed: true },
      ),
    ).rejects.toMatchObject({ code: 'invalidParams' })
  })

  test('deck.settings.update overrides study settings', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('deck.settings.update', {
      deckId: ids.decks.chemistry,
      newPerDay: 5,
      order: 'newFirst',
    })

    expect(await bus.query('deck.get', { deckId: ids.decks.chemistry })).toMatchObject({
      settings: { newPerDay: 5, order: 'newFirst', maxReviewsPerDay: null },
    })
  })

  test('deck.settings.update clears one override back to inheriting', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('deck.settings.update', {
      deckId: ids.decks.chemistry,
      newPerDay: 5,
      order: 'newFirst',
    })

    await bus.execute('deck.settings.update', { deckId: ids.decks.chemistry, newPerDay: null })

    expect(await bus.query('deck.get', { deckId: ids.decks.chemistry })).toMatchObject({
      settings: { newPerDay: null, order: 'newFirst' },
    })
  })

  test('a subdeck takes its parent’s colour unless given one', async () => {
    const { bus, ids } = await seededApp()

    const { deckId } = await bus.execute('deck.create', {
      name: 'Organic',
      parentId: ids.decks.chemistry,
    })

    expect(await bus.query('deck.get', { deckId })).toMatchObject({ color: 'amber' })
  })

  test('deck.settings.reset goes back to inheriting everything', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('deck.settings.update', {
      deckId: ids.decks.molecular,
      newPerDay: 5,
      inheritFromParent: false,
    })

    await bus.execute('deck.settings.reset', { deckId: ids.decks.molecular })

    expect(await bus.query('deck.get', { deckId: ids.decks.molecular })).toMatchObject({
      settings: { newPerDay: null, inheritFromParent: true },
    })
  })
})
