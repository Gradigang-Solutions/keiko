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
      ['nav.more.open', { screen: 'more' }],
      ['nav.settings.open', { screen: 'settings' }],
      ['nav.home.open', { screen: 'home' }],
    ] as const
    for (const [id, route] of screens) {
      await app.bus.execute(id, undefined)
      expect(app.ui.current()).toEqual(route)
    }
    await app.bus.execute('nav.settings.open', { section: 'shortcuts' })
    expect(app.ui.current()).toEqual({ screen: 'settings', section: 'shortcuts' })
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

test('ui.home.deckSort.set sorts Home’s decks on this device', async () => {
  const app = createTestApp()
  await app.bus.execute('ui.home.deckSort.set', { sort: 'studied' })
  expect(app.ui.views).toEqual({ 'home.deckSort': 'studied' })
})

test('ui.* commands hand what was asked to the screen', async () => {
  const app = createTestApp()
  const card = '00000000-0000-7000-8000-000000000001'
  const asked = [
    ['ui.newCard.open', { deckId: card }, { type: 'newCard.open', deckId: card }],
    ['ui.newDeck.open', undefined, { type: 'newDeck.open' }],
    ['ui.newTopic.open', { parentId: card }, { type: 'newTopic.open', parentId: card }],
    ['ui.cardEditor.open', { cardId: card }, { type: 'cardEditor.open', cardId: card }],
    ['ui.cardEditor.close', undefined, { type: 'cardEditor.close' }],
    ['ui.editor.preview.set', { mode: 'split' }, { type: 'editor.preview.set', mode: 'split' }],
    ['ui.pageFilter.focus', undefined, { type: 'pageFilter.focus' }],
    ['ui.decks.filter.set', { text: 'bio' }, { type: 'decks.filter.set', text: 'bio' }],
    ['ui.browse.query.set', { query: 'is:due' }, { type: 'browse.query.set', query: 'is:due' }],
    ['ui.browse.filter.add', { term: 'tag:x' }, { type: 'browse.filter.add', term: 'tag:x' }],
    ['ui.browse.filter.remove', { term: 'tag:x' }, { type: 'browse.filter.remove', term: 'tag:x' }],
    ['ui.browse.filter.clear', undefined, { type: 'browse.filter.clear' }],
    ['ui.browse.sort.set', { by: 'due' }, { type: 'browse.sort.set', by: 'due' }],
    [
      'ui.browse.columns.set',
      { columns: ['front', 'due', 'front'] },
      { type: 'browse.columns.set', columns: ['front', 'due'] },
    ],
    ['ui.browse.selection.set', undefined, { type: 'browse.selection.set' }],
    ['ui.browse.selection.all', undefined, { type: 'browse.selection.all' }],
    ['ui.browse.selection.clear', undefined, { type: 'browse.selection.clear' }],
    ['ui.browse.active.set', { step: -1 }, { type: 'browse.active.set', step: -1 }],
    ['ui.browse.editor.set', { open: false }, { type: 'browse.editor.set', open: false }],
    ['ui.browse.editor.resize', { width: 520 }, { type: 'browse.editor.resize', width: 520 }],
    ['ui.browse.editor.maximize', undefined, { type: 'browse.editor.maximize' }],
    ['ui.topics.filter.set', { text: 'bio' }, { type: 'topics.filter.set', text: 'bio' }],
    [
      'ui.topics.materialFilter.set',
      { filter: 'with' },
      { type: 'topics.materialFilter.set', filter: 'with' },
    ],
    [
      'ui.topics.sort.set',
      { by: 'due', descending: true },
      { type: 'topics.sort.set', by: 'due', descending: true },
    ],
    ['ui.topics.view.set', undefined, { type: 'topics.view.set' }],
    [
      'ui.topicTree.node.set',
      { topicId: card, open: true },
      { type: 'topicTree.node.set', topicId: card, open: true },
    ],
    ['ui.sidePanel.set', { open: false }, { type: 'sidePanel.set', open: false }],
    ['ui.sidePanel.resize', { width: 320 }, { type: 'sidePanel.resize', width: 320 }],
    ['ui.sidebar.set', { expanded: false }, { type: 'sidebar.set', expanded: false }],
    ['ui.doc.page.set', { page: 16 }, { type: 'doc.page.set', page: 16 }],
    ['ui.doc.zoom.set', { step: -1 }, { type: 'doc.zoom.set', step: -1 }],
    ['ui.doc.search.set', { open: false }, { type: 'doc.search.set', open: false }],
    ['ui.doc.highlights.set', undefined, { type: 'doc.highlights.set' }],
    ['ui.stats.range.set', { range: '3m' }, { type: 'stats.range.set', range: '3m' }],
    ['ui.import.open', undefined, { type: 'import.open' }],
    ['ui.export.open', undefined, { type: 'export.open' }],
    ['ui.search.open', { query: 'krebs' }, { type: 'search.open', query: 'krebs' }],
    ['ui.search.close', undefined, { type: 'search.close' }],
    ['ui.search.query.set', { query: 'atp' }, { type: 'search.query.set', query: 'atp' }],
    ['ui.search.filter.set', undefined, { type: 'search.filter.set' }],
    ['ui.search.result.open', undefined, { type: 'search.result.open' }],
    ['ui.palette.open', undefined, { type: 'palette.open' }],
    ['ui.palette.close', undefined, { type: 'palette.close' }],
    [
      'ui.settingPreview.set',
      { key: 'appearance.theme', value: 'keikoOled' },
      { type: 'settingPreview.set', key: 'appearance.theme', value: 'keikoOled' },
    ],
    ['ui.settingPreview.clear', undefined, { type: 'settingPreview.clear' }],
    ['ui.stats.scope.set', { topicId: card }, { type: 'stats.scope.set', topicId: card }],
  ] as const
  const execute = app.bus.execute as (id: string, params: unknown) => Promise<unknown>
  for (const [id, params] of asked) await execute(id, params)
  expect(app.ui.actions).toEqual(asked.map(([, , action]) => action))
})
