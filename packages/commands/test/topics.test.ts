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

  test('topic.summary.update edits the summary note', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute('topic.summary.update', { topicId: ids.topics.cell, markdown: '# Cells\n' })

    expect(await bus.query('topic.get', { topicId: ids.topics.cell })).toMatchObject({
      summary: '# Cells\n',
    })
  })

  test('topic.rename moves the topic with its subtopics and retags their cards', async () => {
    const { bus, ids } = await seededApp()

    const { retaggedCards } = await bus.execute('topic.rename', {
      topicId: ids.topics.biology,
      path: 'science::biology',
    })

    expect(retaggedCards).toBe(3)
    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
      tags: ['science::biology::krebs-cycle'],
    })
    expect(await bus.query('topic.get', { topicId: ids.topics.cell })).toMatchObject({
      path: 'science::biology::cell',
    })
  })

  test('topic.merge folds the source into the target and retags its cards', async () => {
    const { bus, ids } = await seededApp()

    const { retaggedCards } = await bus.execute(
      'topic.merge',
      { sourceId: ids.topics.cell, targetId: ids.topics.krebs },
      { confirmed: true },
    )

    expect(retaggedCards).toBe(2)
    expect(await bus.query('card.count', { query: 'tag:biology::krebs-cycle' })).toBe(3)
    expect((await bus.query('topic.list', {})).map((topic) => topic.path)).toEqual([
      'biology',
      'biology::krebs-cycle',
      'chemistry',
      'chemistry::acids',
    ])
  })

  test('topic.delete removes the topic and its subtopics, untagging their cards', async () => {
    const { bus, ids } = await seededApp()

    await bus.execute(
      'topic.delete',
      { topicId: ids.topics.biology, untagCards: true },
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
