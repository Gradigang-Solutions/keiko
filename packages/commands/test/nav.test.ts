import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

describe('nav', () => {
  test('the nav.*.open commands without an item show their screen', async () => {
    const app = createTestApp()
    const screens = [
      ['nav.decks.open', { screen: 'decks' }],
      ['nav.topics.open', { screen: 'topics' }],
      ['nav.browse.open', { screen: 'browse' }],
      ['nav.stats.open', { screen: 'stats' }],
      ['nav.settings.open', { screen: 'settings' }],
      ['nav.home.open', { screen: 'home' }],
    ] as const
    for (const [id, route] of screens) {
      await app.bus.execute(id, undefined)
      expect(app.ui.current()).toEqual(route)
    }
    await app.bus.execute('nav.browse.open', { query: 'deck:Biology' })
    expect(app.ui.current()).toEqual({ screen: 'browse', query: 'deck:Biology' })
  })

  test('opening a deck, topic or material shows it; an unknown or deleted one is refused', async () => {
    const app = await seededApp()
    app.files.upload('blob-krebs', ['Page one'])
    const { materialId } = await app.bus.execute('topic.material.add', {
      topicId: app.ids.topics.krebs,
      kind: 'document',
      title: 'Lehninger ch. 16',
      blobId: 'blob-krebs',
    })

    await app.bus.execute('nav.deck.open', { deckId: app.ids.decks.chemistry })
    await app.bus.execute('nav.topic.open', { topicId: app.ids.topics.krebs })
    await app.bus.execute('nav.material.open', { materialId })
    expect(app.ui.history.slice(1)).toEqual([
      { screen: 'deck', deckId: app.ids.decks.chemistry },
      { screen: 'topic', topicId: app.ids.topics.krebs },
      { screen: 'material', materialId },
    ])

    await app.bus.execute(
      'deck.delete',
      { deckId: app.ids.decks.chemistry, cards: 'delete' },
      { confirmed: true },
    )
    await expect(
      app.bus.execute('nav.deck.open', { deckId: app.ids.decks.chemistry }),
    ).rejects.toMatchObject({ code: 'notFound' })
    await expect(app.bus.execute('nav.topic.open', { topicId: 'nope' })).rejects.toMatchObject({
      code: 'notFound',
    })
    expect(app.ui.history).toHaveLength(4)
  })

  test('nav.back shows the previous screen, and is unavailable at the first one', async () => {
    const app = createTestApp()
    await expect(app.bus.execute('nav.back', undefined)).rejects.toMatchObject({
      code: 'unavailable',
    })
    await app.bus.execute('nav.stats.open', undefined)
    await app.bus.execute('nav.back', undefined)
    expect(app.ui.history).toEqual([{ screen: 'home' }])
  })
})

test('ui.syncSummary.open shows what the last sync brought', async () => {
  const app = createTestApp()
  await app.bus.execute('ui.syncSummary.open')
  expect(app.ui.opened).toEqual(['syncSummary'])
})

test('ui.home.deckSort.set sorts Home’s decks on this device', async () => {
  const app = createTestApp()
  await app.bus.execute('ui.home.deckSort.set', { sort: 'studied' })
  expect(app.ui.views).toEqual({ 'home.deckSort': 'studied' })
})
