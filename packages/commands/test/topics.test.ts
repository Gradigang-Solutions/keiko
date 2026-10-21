import { queryTerm } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, studyAll } from './study.ts'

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

  test("Anki's status tags stay on notes but are never topics", async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Chemistry', color: 'blue' })

    const { createdTopicIds } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: 'pH of pure water', Back: '7' },
      tags: ['chemistry', 'leech', 'Marked'],
    })

    expect(createdTopicIds).toHaveLength(1)
    expect(await app.bus.query('topic.tree.get', {})).toMatchObject([
      { path: 'chemistry', cards: 1 },
    ])
    expect(await app.bus.query('card.count', { query: 'tag:leech tag:marked' })).toBe(1)
    await expect(app.bus.execute('topic.create', { path: 'Leech' })).rejects.toMatchObject({
      code: 'invalidParams',
    })
  })

  test('topic.get says when it last changed and how its mastery moved over the week', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await studyAll(app, [], 'easy')
    app.clock.advance(3 * DAY)
    const edited = app.clock.now()
    await app.bus.execute('topic.summary.update', {
      topicId: app.ids.topics.krebs,
      markdown: 'Three NADH per turn.',
    })
    app.clock.advance(5 * DAY)

    const biology = await app.bus.query('topic.get', { topicId: app.ids.topics.biology })
    // A subtopic's change dates its parent too.
    expect(biology.updatedAt).toBe(edited)
    // A week ago the cards were fresher in memory than now.
    expect(biology.masteryWeekAgo).toBeGreaterThan(biology.mastery)
    expect(biology.mastery).toBeGreaterThan(0)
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

  test('topic.unused.delete removes the listed topics nothing holds any more', async () => {
    const { bus, ids } = await seededApp()
    const { topicId: optics } = await bus.execute('topic.create', { path: 'physics::optics' })
    await bus.execute('topic.create', { path: 'history', title: 'History' })
    expect((await bus.query('topic.unused.list')).map((topic) => topic.path)).toEqual([
      'physics',
      'physics::optics',
    ])

    const { removed } = await bus.execute(
      'topic.unused.delete',
      { topicIds: [optics, ids.topics.acids] },
      { confirmed: true },
    )

    expect(removed).toBe(1)
    expect((await bus.query('topic.paths.list')).map((topic) => topic.path)).toEqual([
      'biology',
      'biology::cell',
      'biology::krebs-cycle',
      'chemistry',
      'chemistry::acids',
      'history',
    ])
  })

  test('a topic is there while a note carries its tag or it holds something of the user’s', async () => {
    const { bus, ids } = await seededApp()
    const paths = async () => (await bus.query('topic.list', {})).map((topic) => topic.path)
    await bus.execute('topic.material.add', {
      topicId: ids.topics.cell,
      kind: 'note',
      markdown: 'Membranes',
    })

    // Its material keeps the cell without cards; acids, with nothing in it, goes with its tag.
    await bus.execute('note.tags.update', {
      noteIds: [ids.notes.cloze, ids.notes.acid],
      remove: ['biology::cell', 'chemistry::acids'],
    })
    expect(await paths()).toEqual(['biology', 'biology::cell', 'biology::krebs-cycle'])
    // Tagged again, it's back as it was.
    await bus.execute('note.tags.update', { noteIds: [ids.notes.acid], add: ['chemistry::acids'] })
    expect(await bus.query('topic.get', { topicId: ids.topics.acids })).toMatchObject({ cards: 2 })

    // Deleting a topic untags its cards and removes its material: it's gone until tagged again.
    await bus.execute('topic.delete', { topicId: ids.topics.cell }, { confirmed: true })
    expect(await paths()).not.toContain('biology::cell')
    await bus.execute('note.tags.update', { noteIds: [ids.notes.cloze], add: ['biology::cell'] })
    expect(await bus.query('topic.get', { topicId: ids.topics.cell })).toMatchObject({
      cards: 2,
      materials: { note: 0 },
    })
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

  test("a topic's search term finds its cards, as its count does, whatever its path holds", async () => {
    const { bus, ids } = await seededApp()
    for (const tag of ['jlpt_n5', 'jlpt-n5', 'jlpt_n5::kanji_1']) {
      await bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: tag, Back: '' },
        tags: [tag],
      })
    }
    const topics = await bus.query('topic.list', {})

    for (const path of ['jlpt_n5', 'jlpt_n5::kanji_1']) {
      const { id } = topics.find((topic) => topic.path === path)!
      const { cards } = (await bus.query('topic.get', { topicId: id }))!
      // `_` is any one character in a search: unescaped, jlpt_n5 found jlpt-n5's card too.
      expect(await bus.query('card.count', { query: queryTerm('tag', path) })).toBe(cards)
    }
  })
})
