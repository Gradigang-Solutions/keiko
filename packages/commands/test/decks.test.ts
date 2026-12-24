import { deckColors } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { createTestApp, createTestServer } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { grade } from './study.ts'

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

  test('deck.create picks the colour of a top-level deck made without one', async () => {
    const { bus } = createTestApp()
    const { deckId } = await bus.execute('deck.create', { name: 'Europe::France' })
    const [europe] = await bus.query('deck.list')
    expect(deckColors).toContain(europe!.color)
    expect(await bus.query('deck.get', { deckId })).toMatchObject({ color: europe!.color })
  })

  test('a deck is identified by its name within its parent', async () => {
    const { bus, ids } = await seededApp()

    expect(await bus.execute('deck.create', { name: 'chemistry', color: 'teal' })).toEqual({
      deckId: ids.decks.chemistry,
    })
    await expect(
      bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Biology' }),
    ).rejects.toMatchObject({ code: 'failed' })
    const { deckId } = await bus.execute('deck.create', {
      name: 'Chemistry',
      color: 'teal',
      parentId: ids.decks.biology,
    })
    expect(deckId).not.toBe(ids.decks.chemistry)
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

  test('deck.delete deletes the cards and their notes, keeping the history stats count', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.biology } })
    await grade(app, 'good')

    await bus.execute(
      'deck.delete',
      { deckId: ids.decks.biology, cards: 'delete' },
      { confirmed: true },
    )

    expect(await app.store.get('notes', ids.notes.krebs)).toMatchObject({ deleted: true })
    expect(await app.store.get('notes', ids.notes.cloze)).toMatchObject({ deleted: true })
    expect(await bus.query('stats.summary.get', { range: 'all' })).toMatchObject({ reviews: 1 })
  })

  test('deck.purge removes the deck with everything in it, for good: no undo brings any of it back', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.biology } })
    await grade(app, 'good')

    await bus.execute('deck.purge', { deckId: ids.decks.biology }, { confirmed: true })

    expect(await bus.query('stats.summary.get', { range: 'all' })).toMatchObject({ reviews: 0 })
    expect(await app.store.all('reviews')).toEqual([])
    expect(await app.store.get('notes', ids.notes.krebs)).toBeUndefined()
    expect(await app.store.get('cards', ids.cards.krebs)).toBeUndefined()
    expect(await app.store.get('decks', ids.decks.molecular)).toBeUndefined()
    expect(await app.store.get('notes', ids.notes.acid)).toMatchObject({ deleted: false })
    expect((await bus.query('deck.list')).map((deck) => deck.name)).toEqual(['Chemistry'])
    await expect(bus.execute('app.undo')).rejects.toMatchObject({ code: 'unavailable' })
  })

  test('deleting or purging a deck removes the topics its cards leave with nothing', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('topic.update', { topicId: ids.topics.cell, title: 'The cell' })
    await bus.execute('topic.create', { path: 'physics', title: 'Physics' })
    const paths = async () => (await bus.query('topic.paths.list')).map((topic) => topic.path)

    await bus.execute(
      'deck.delete',
      { deckId: ids.decks.biology, cards: 'delete' },
      { confirmed: true },
    )
    expect(await paths()).toEqual([
      'biology',
      'biology::cell',
      'chemistry',
      'chemistry::acids',
      'physics',
    ])
    await bus.execute('app.undo')
    expect(await paths()).toContain('biology::krebs-cycle')

    await bus.execute('deck.purge', { deckId: ids.decks.chemistry }, { confirmed: true })
    expect(await paths()).toEqual(['biology', 'biology::cell', 'biology::krebs-cycle', 'physics'])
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

  test('deck overrides for steps, maximum interval and FSRS weights shape that deck’s intervals', async () => {
    const { bus, ids } = await seededApp()
    const minute = 1 / 1440
    const before = await bus.query('review.intervals.get', { cardId: ids.cards.krebs })

    await bus.execute('deck.settings.update', {
      deckId: ids.decks.chemistry,
      learningSteps: ['5m', '1h'],
      maxInterval: 2,
    })
    // Lower initial stability for Easy; Molecular inherits it from Biology.
    const weights = [
      0.212, 1.2931, 2.3065, 2, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835,
      0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
    ]
    await bus.execute('deck.settings.update', { deckId: ids.decks.biology, fsrsWeights: weights })

    const acid = await bus.query('review.intervals.get', { cardId: ids.cards.acid[0]! })
    expect(acid.again).toBeCloseTo(5 * minute)
    expect(acid.good).toBeCloseTo(60 * minute)
    expect(acid.easy).toBe(2)
    expect(
      (await bus.query('review.intervals.get', { cardId: ids.cards.krebs })).easy,
    ).toBeLessThan(before.easy)
    expect(await bus.query('deck.get', { deckId: ids.decks.molecular })).toMatchObject({
      settings: { fsrsWeights: null },
      effective: { fsrsWeights: weights, learningSteps: ['1m', '10m'] },
    })
    // Learning steps of its own give Molecular its own relearning step, not Biology's default.
    await bus.execute('deck.settings.update', {
      deckId: ids.decks.molecular,
      learningSteps: ['5m', '1h'],
    })
    expect(await bus.query('deck.get', { deckId: ids.decks.molecular })).toMatchObject({
      effective: { relearningSteps: ['1h'] },
    })
  })

  test('deck overrides refuse malformed steps and FSRS weights', async () => {
    const { bus, ids } = await seededApp()
    const deckId = ids.decks.chemistry

    for (const patch of [
      { learningSteps: ['10'] },
      { learningSteps: [] },
      { fsrsWeights: [1, 2, 3] },
    ]) {
      await expect(bus.execute('deck.settings.update', { deckId, ...patch })).rejects.toMatchObject(
        {
          code: 'invalidParams',
        },
      )
    }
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

  test('deck.create takes a name with :: as a path, finding or making each deck along it', async () => {
    const { bus, ids } = await seededApp()

    const { deckId } = await bus.execute('deck.create', {
      name: 'biology :: Molecular::Enzymes',
      color: 'teal',
    })

    expect(await bus.query('deck.get', { deckId })).toMatchObject({
      name: 'Enzymes',
      parentId: ids.decks.molecular,
      path: 'Biology::Molecular::Enzymes',
    })
    expect(
      await bus.execute('deck.create', { name: 'Biology::Molecular::Enzymes', color: 'teal' }),
    ).toEqual({ deckId })
    expect((await bus.query('deck.list')).map((deck) => deck.name)).toEqual([
      'Biology',
      'Chemistry',
    ])
  })

  test('deck.rename with a path moves the deck under it, from the top', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Science::Chem' })
    await bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Science::Chem' })

    expect(await bus.query('deck.get', { deckId: ids.decks.chemistry })).toMatchObject({
      name: 'Chem',
      path: 'Science::Chem',
    })
    expect(await bus.query('card.count', { query: 'deck:Science' })).toBe(2)
    await expect(
      bus.execute('deck.rename', { deckId: ids.decks.biology, name: 'Biology::Molecular::Bio' }),
    ).rejects.toMatchObject({ code: 'failed' })
  })

  test('decks two devices moved under each other offline read as one tree, the same on both', async () => {
    const server = createTestServer()
    const mac = createTestApp({ server, deviceId: 'mac' })
    const { deckId: a } = await mac.bus.execute('deck.create', { name: 'A', color: 'blue' })
    const { deckId: b } = await mac.bus.execute('deck.create', { name: 'B', color: 'blue' })
    await mac.bus.execute('sync.run')
    const phone = createTestApp({ server, deviceId: 'phone' })
    await phone.bus.execute('sync.run')

    await mac.bus.execute('deck.move', { deckId: a, parentId: b })
    await phone.bus.execute('deck.move', { deckId: b, parentId: a })
    for (const device of [mac, phone, mac]) await device.bus.execute('sync.run')

    // The deck with the smaller id is the top one.
    const [top, sub] = a < b ? ['A', 'B'] : ['B', 'A']
    for (const device of [mac, phone]) {
      const tree = await device.bus.query('deck.list')
      expect(tree.map((deck) => [deck.name, deck.children.map((child) => child.path)])).toEqual([
        [top, [`${top}::${sub}`]],
      ])
      expect((await device.bus.query('deck.get', { deckId: a < b ? b : a })).path).toBe(
        `${top}::${sub}`,
      )
    }
  })
})
