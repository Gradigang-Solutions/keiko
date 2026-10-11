import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'

describe('topic', () => {
  test('topic.create normalizes the path and creates missing ancestors', async () => {
    const { bus } = createTestApp()

    const { topicId } = await bus.execute('topic.create', {
      path: 'History :: Edo Period',
      title: 'The Edo period',
    })

    expect(await bus.query('topic.tree.get', {})).toMatchObject([
      { path: 'history', title: null, children: [{ id: topicId, path: 'history::edo-period' }] },
    ])
    expect(await bus.query('topic.get', { topicId })).toMatchObject({ title: 'The Edo period' })
    // An accent typed as a combining mark is the same letter; marks are allowed in any script.
    const precomposed = await bus.execute('topic.create', { path: 'Caf\u00e9 :: İstanbul' })
    const decomposed = await bus.execute('topic.create', { path: 'Cafe\u0301 :: İstanbul' })
    expect(decomposed.topicId).toBe(precomposed.topicId)
    await bus.execute('topic.create', { path: 'हिन्दी' })
  })

  test('topic.create on an existing path fills an empty title but never overwrites one', async () => {
    const { bus, ids } = await seededApp()

    expect(await bus.execute('topic.create', { path: 'biology::cell', title: 'The cell' })).toEqual(
      {
        topicId: ids.topics.cell,
      },
    )
    await bus.execute('topic.create', { path: 'biology::cell', title: 'Cells' })

    expect(await bus.query('topic.get', { topicId: ids.topics.cell })).toMatchObject({
      title: 'The cell',
    })
  })

  test('topic.update edits the title and description', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('topic.update', {
      topicId: ids.topics.krebs,
      title: 'Krebs cycle',
      description: 'Citric acid cycle',
    })

    expect(await bus.query('topic.get', { topicId: ids.topics.krebs })).toMatchObject({
      title: 'Krebs cycle',
      description: 'Citric acid cycle',
    })
  })

  test('redo replays a change as it was sent, even when the schema cleaned it up', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('topic.update', { topicId: ids.topics.krebs, title: 'Krebs' })
    await bus.execute('topic.update', { topicId: ids.topics.krebs, title: '' })

    await bus.execute('app.undo')
    await bus.execute('app.redo')

    expect(await bus.query('topic.get', { topicId: ids.topics.krebs })).toMatchObject({
      title: null,
    })
  })

  test('topic.summary.update edits the summary note', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('topic.summary.update', { topicId: ids.topics.cell, markdown: '# Cells\n' })

    expect(await bus.query('topic.get', { topicId: ids.topics.cell })).toMatchObject({
      summary: '# Cells\n',
    })
  })

  test('topic.rename moves the topic with its subtopics and retags their notes', async () => {
    const { bus, ids } = await seededApp()

    const { retaggedNotes } = await bus.execute('topic.rename', {
      topicId: ids.topics.biology,
      path: 'science::biology',
    })

    // The Krebs note and the cloze note (two cards).
    expect(retaggedNotes).toBe(2)
    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
      tags: ['science::biology::krebs-cycle'],
    })
    expect(await bus.query('topic.get', { topicId: ids.topics.cell })).toMatchObject({
      path: 'science::biology::cell',
    })
  })

  test('topic.merge folds the source into the target and retags its notes', async () => {
    const { bus, ids } = await seededApp()

    const { retaggedNotes } = await bus.execute(
      'topic.merge',
      { sourceId: ids.topics.cell, targetId: ids.topics.krebs },
      { confirmed: true },
    )

    // The cloze note (two cards).
    expect(retaggedNotes).toBe(1)
    expect(await bus.query('card.count', { query: 'tag:biology::krebs-cycle' })).toBe(3)
    expect((await bus.query('topic.list', {})).map((topic) => topic.path)).toEqual([
      'biology',
      'biology::krebs-cycle',
      'chemistry',
      'chemistry::acids',
    ])
  })

  test('topic.merge keeps the source’s title, summary and pin when the target has none', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('topic.update', { topicId: ids.topics.cell, title: 'The cell' })
    await bus.execute('topic.summary.update', { topicId: ids.topics.cell, markdown: '# Cells' })
    await bus.execute('topic.pin', { topicId: ids.topics.cell })

    await bus.execute(
      'topic.merge',
      { sourceId: ids.topics.cell, targetId: ids.topics.krebs },
      { confirmed: true },
    )

    expect(await bus.query('topic.get', { topicId: ids.topics.krebs })).toMatchObject({
      title: 'The cell',
      summary: '# Cells',
      pinned: true,
    })
  })

  test('topic.delete removes the topic and its subtopics, untagging their cards', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute(
      'topic.delete',
      { topicId: ids.topics.biology, untagNotes: true },
      { confirmed: true },
    )

    expect((await bus.query('topic.list', {})).map((topic) => topic.path)).toEqual([
      'chemistry',
      'chemistry::acids',
    ])
    expect(await bus.query('card.count', { query: 'tag:biology' })).toBe(0)
  })

  test('topic.pin pins a topic', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('topic.pin', { topicId: ids.topics.acids })

    expect(await bus.query('topic.get', { topicId: ids.topics.acids })).toMatchObject({
      pinned: true,
    })
  })

  test('topic.unpin unpins a topic', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('topic.pin', { topicId: ids.topics.acids })

    await bus.execute('topic.unpin', { topicId: ids.topics.acids })

    expect(await bus.query('topic.get', { topicId: ids.topics.acids })).toMatchObject({
      pinned: false,
    })
  })
})
