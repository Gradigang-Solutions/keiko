import { describe, expect, test } from 'vitest'
import { formatHlc } from '@keiko/core'
import { seededApp } from './fixture.ts'

async function withDocument() {
  const app = await seededApp()
  app.files.upload('blob-krebs', [
    'Page one: glycolysis.',
    'Page two: acetyl-CoA.',
    'Page three: the cycle.',
  ])
  const { materialId } = await app.bus.execute('topic.material.add', {
    topicId: app.ids.topics.krebs,
    kind: 'document',
    title: 'Lehninger ch. 16',
    blobId: 'blob-krebs',
  })
  return { ...app, materialId }
}

describe('material', () => {
  test('topic.material.add attaches notes, links and uploaded documents to a topic', async () => {
    const { bus, ids, materialId } = await withDocument()

    await bus.execute('topic.material.add', {
      topicId: ids.topics.krebs,
      kind: 'note',
      markdown: '# Yield',
    })
    await bus.execute('topic.material.add', {
      topicId: ids.topics.krebs,
      kind: 'link',
      url: 'https://example.org/krebs',
    })

    expect(
      (await bus.query('topic.material.list', { topicId: ids.topics.krebs })).map((m) => [
        m.kind,
        m.title,
      ]),
    ).toEqual([
      ['document', 'Lehninger ch. 16'],
      ['note', 'Note'],
      ['link', 'https://example.org/krebs'],
    ])
    expect(materialId).toBeTruthy()
    expect(await bus.query('topic.list', { filter: 'with' })).toMatchObject([
      { path: 'biology::krebs-cycle', materials: 3 },
    ])
  })

  test('topic.material.add refuses a document that was never uploaded', async () => {
    const { bus, ids } = await seededApp()

    await expect(
      bus.execute('topic.material.add', { topicId: ids.topics.krebs, kind: 'document' }),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    await expect(
      bus.execute('topic.material.add', {
        topicId: ids.topics.krebs,
        kind: 'document',
        blobId: 'missing',
      }),
    ).rejects.toMatchObject({ code: 'failed' })
  })

  test('topic.material.update edits a note', async () => {
    const { bus, ids } = await seededApp()
    const { materialId } = await bus.execute('topic.material.add', {
      topicId: ids.topics.cell,
      kind: 'note',
      markdown: 'v1',
    })

    await bus.execute('topic.material.update', { materialId, markdown: 'v2' })

    expect(await bus.query('topic.material.get', { materialId })).toMatchObject({ markdown: 'v2' })
  })

  test('topic.material.rename renames material', async () => {
    const { bus, ids, materialId } = await withDocument()

    await bus.execute('topic.material.rename', { materialId, title: 'Chapter 16' })

    expect(await bus.query('topic.material.list', { topicId: ids.topics.krebs })).toMatchObject([
      { title: 'Chapter 16' },
    ])
  })

  test('topic.material.move moves material to another topic', async () => {
    const { bus, ids, materialId } = await withDocument()

    await bus.execute('topic.material.move', { materialId, topicId: ids.topics.cell })

    expect(await bus.query('topic.material.list', { topicId: ids.topics.krebs })).toEqual([])
    expect(await bus.query('topic.material.list', { topicId: ids.topics.cell })).toMatchObject([
      { id: materialId },
    ])
  })

  test('topic.material.remove removes material with its highlights', async () => {
    const { bus, ids, materialId } = await withDocument()
    await bus.execute('doc.highlight.create', {
      materialId,
      page: 1,
      range: { start: 0, end: 4 },
      text: 'Page',
    })

    await bus.execute('topic.material.remove', { materialId }, { confirmed: true })

    expect(await bus.query('topic.material.list', { topicId: ids.topics.krebs })).toEqual([])
    expect(await bus.query('doc.highlight.list', { materialId })).toEqual([])
  })

  test('doc.highlight.create highlights text on a page', async () => {
    const { bus, materialId } = await withDocument()

    const { highlightId } = await bus.execute('doc.highlight.create', {
      materialId,
      page: 2,
      range: { start: 10, end: 20 },
      text: 'acetyl-CoA',
    })

    expect(await bus.query('doc.highlight.list', { materialId })).toEqual([
      expect.objectContaining({
        id: highlightId,
        page: 2,
        text: 'acetyl-CoA',
        note: null,
        cardIds: [],
      }),
    ])
  })

  test('doc.highlight.update adds a note to a highlight', async () => {
    const { bus, materialId } = await withDocument()
    const { highlightId } = await bus.execute('doc.highlight.create', {
      materialId,
      page: 1,
      range: { start: 0, end: 4 },
      text: 'Page',
    })

    await bus.execute('doc.highlight.update', { highlightId, note: 'Check this' })

    expect(await bus.query('doc.highlight.list', { materialId })).toMatchObject([
      { note: 'Check this' },
    ])
  })

  test('doc.highlight.delete removes a highlight', async () => {
    const { bus, materialId } = await withDocument()
    const { highlightId } = await bus.execute('doc.highlight.create', {
      materialId,
      page: 1,
      range: { start: 0, end: 4 },
      text: 'Page',
    })

    await bus.execute('doc.highlight.delete', { highlightId })

    expect(await bus.query('doc.highlight.list', { materialId })).toEqual([])
  })

  test('topic.material.get returns a document’s text for a page range', async () => {
    const { bus, materialId } = await withDocument()

    expect(await bus.query('topic.material.get', { materialId, pages: [2, 3] })).toMatchObject({
      pageCount: 3,
      pages: [
        { page: 2, text: 'Page two: acetyl-CoA.' },
        { page: 3, text: 'Page three: the cycle.' },
      ],
    })
  })

  test('doc.highlight.list marks the cards made from each highlight', async () => {
    const { bus, ids, materialId } = await withDocument()
    const { highlightId } = await bus.execute('doc.highlight.create', {
      materialId,
      page: 2,
      range: { start: 10, end: 20 },
      text: 'acetyl-CoA',
    })

    const { cardIds } = await bus.execute('note.create', {
      deckId: ids.decks.molecular,
      noteTypeId: 'basic',
      fields: { Front: 'What enters the Krebs cycle?', Back: 'Acetyl-CoA' },
      tags: ['biology::krebs-cycle'],
      source: { highlightId },
    })

    expect(await bus.query('doc.highlight.list', { materialId })).toMatchObject([
      { id: highlightId, cardIds },
    ])
  })

  test("a highlight's cards follow its notes: cards added later count, deleted ones don't, and those an older app listed stay", async () => {
    const app = await withDocument()
    const { bus, ids, materialId } = app
    const highlight = (text: string) =>
      bus.execute('doc.highlight.create', {
        materialId,
        page: 2,
        range: { start: 10, end: 20 },
        text,
      })
    const { highlightId } = await highlight('acetyl-CoA')
    const { noteId, cardIds } = await bus.execute('note.create', {
      deckId: ids.decks.molecular,
      noteTypeId: 'cloze',
      fields: { Text: '{{c1::Acetyl-CoA}} enters the cycle.' },
      tags: ['biology::krebs-cycle'],
      source: { highlightId },
    })
    await bus.execute('note.update', {
      noteId,
      fields: { Text: '{{c1::Acetyl-CoA}} enters the {{c2::Krebs}} cycle.' },
    })
    const first = cardIds[0]!
    const added = (await app.store.where('cards', 'noteId', noteId)).find(
      (card) => card.id !== first,
    )!.id
    expect(await bus.query('doc.highlight.list', { materialId })).toMatchObject([
      { id: highlightId, cardIds: [first, added].toSorted() },
    ])
    await bus.execute('card.delete', { cardIds: [first] }, { confirmed: true })
    expect(await bus.query('doc.highlight.list', { materialId })).toMatchObject([
      { id: highlightId, cardIds: [added] },
    ])

    // A highlight an older app made a card from: the row lists the card, the note names nothing.
    const { highlightId: older } = await highlight('the cycle')
    await app.store.transaction(
      (tx) => tx.patch('highlights', older, { cardIds: [ids.cards.krebs] }),
      { hlc: formatHlc({ ms: app.clock.now(), counter: 0, node: 'older' }) },
    )
    expect(await bus.query('doc.highlight.list', { materialId })).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: older, cardIds: [ids.cards.krebs] })]),
    )
  })

  test('doc.card.create opens New card with the selection, tagged with the topic', async () => {
    const { bus, ids, ui, materialId } = await withDocument()
    const { highlightId } = await bus.execute('doc.highlight.create', {
      materialId,
      page: 2,
      range: { start: 10, end: 20 },
      text: 'acetyl-CoA',
    })

    await bus.execute('doc.card.create', { materialId, text: 'acetyl-CoA', highlightId })

    expect(ui.actions).toEqual([
      {
        type: 'newCard.open',
        topicIds: [ids.topics.krebs],
        front: 'acetyl-CoA',
        highlightId,
      },
    ])
  })

  test('material follows its topic through a merge and goes with it on delete', async () => {
    const { bus, ids, materialId } = await withDocument()
    // A topic with nothing in it and no card isn't listed: it's named by the id it was made with.
    const moved = await bus.execute('topic.create', { path: 'chemistry::krebs-cycle' })
    await bus.execute('topic.material.move', { materialId, topicId: moved.topicId })

    await bus.execute(
      'topic.merge',
      { sourceId: ids.topics.chemistry, targetId: ids.topics.biology },
      { confirmed: true },
    )
    expect(await bus.query('topic.material.list', { topicId: ids.topics.krebs })).toMatchObject([
      { id: materialId },
    ])

    await bus.execute(
      'topic.delete',
      { topicId: ids.topics.biology, untagNotes: false },
      { confirmed: true },
    )
    await expect(bus.query('topic.material.get', { materialId })).rejects.toMatchObject({
      code: 'notFound',
    })
  })
})
