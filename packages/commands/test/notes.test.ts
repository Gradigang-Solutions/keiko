import { describe, expect, test } from 'vitest'
import { createTestApp, type TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { nextReviewId } from './study.ts'

async function deckOf(app: TestApp) {
  return (await app.bus.execute('deck.create', { name: 'Physics', color: 'blue' })).deckId
}

async function slots(app: TestApp, noteId: string) {
  return (await app.store.where('cards', 'noteId', noteId))
    .filter((card) => !card.deleted)
    .map((card) => card.slot)
    .toSorted()
}

describe('note', () => {
  test('note.create makes both cards of a reverse note and the missing topics with their ancestors', async () => {
    const app = createTestApp()
    const deckId = await deckOf(app)

    const result = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basicReverse',
      fields: { Front: 'Speed of light', Back: '299 792 458 m/s' },
      tags: ['Physics :: Light Waves'],
    })

    expect(result.cardIds).toHaveLength(2)
    expect(result.createdTopicIds).toHaveLength(2)
    const { cards } = await app.bus.query('card.search', { query: 'tag:physics' })
    expect(cards.map((card) => [card.slot, card.tags])).toEqual(
      expect.arrayContaining([
        ['card1', ['physics::light-waves']],
        ['card2', ['physics::light-waves']],
      ]),
    )
    expect(cards.find((card) => card.slot === 'card2')).toMatchObject({
      front: '299 792 458 m/s',
    })
    expect(await app.bus.query('topic.tree.get', {})).toMatchObject([
      { path: 'physics', cards: 2, children: [{ path: 'physics::light-waves', cards: 2 }] },
    ])
  })

  test('note.create refuses a note that would have no card', async () => {
    const app = createTestApp()
    const deckId = await deckOf(app)

    for (const [noteTypeId, fields] of [
      ['cloze', { Text: 'No deletions' }],
      ['basic', { Back: 'Nothing on the front' }],
    ] as const) {
      await expect(
        app.bus.execute('note.create', { deckId, noteTypeId, fields, tags: [] }),
      ).rejects.toMatchObject({ code: 'failed' })
    }
    expect(await app.bus.query('card.count', { query: '' })).toBe(0)
  })

  test('an agent’s note is judged on whether it works, not on its style', async () => {
    const { bus, ids } = await seededApp()
    const propose = (noteTypeId: string, fields: Record<string, string>) =>
      bus.call('mcp', 'note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId,
        fields,
        tags: [],
      })
    const sanMarino = {
      Front: 'Quelle est la capitale de Saint-Marin ?',
      Back: 'Saint-Marin, Saint-Marin',
    }

    const proposed = [
      await propose('basic', {
        Front: 'Which country has this flag?',
        Back: `Ireland\n\n${'Not to be confused with the flag of Ivory Coast, '.repeat(3)}`,
      }),
      await propose('basic', {
        Front: 'What are the noble gases?',
        Back: '- helium\n- neon\n- argon\n- krypton',
      }),
      await propose('basic', sanMarino),
      await propose('basic', sanMarino),
      await propose('cloze', { Text: '{{c1::a {{c2::b::hint}}}}' }),
    ]

    expect(proposed.map((outcome) => outcome.status)).toEqual(Array(5).fill('proposed'))
  })

  test('cloze syntax shown as code is text; an unclosed deletion is refused, saying so', async () => {
    const { bus, ids } = await seededApp()
    const note = (noteTypeId: string, fields: Record<string, string>) => ({
      deckId: ids.decks.chemistry,
      noteTypeId,
      fields,
      tags: [],
    })
    const propose = (noteTypeId: string, fields: Record<string, string>) =>
      bus.call('mcp', 'note.create', note(noteTypeId, fields))
    const Front = 'How does Anki write a cloze?'

    for (const [type, fields] of [
      ['basic', { Front, Back: '`{{c1::answer}}`' }],
      ['basic', { Front, Back: '```\n{{c1::answer}}\n```' }],
      [
        'cloze',
        { Text: 'The sky is {{c1::blue}}', 'Back Extra': 'Written `{{c1::word}}`, `{{c1::`' },
      ],
    ] as const)
      expect(await propose(type, fields)).toMatchObject({ status: 'proposed' })

    await expect(propose('cloze', { Text: 'The sky is {{c1::blue' })).rejects.toThrow(
      /isn’t closed/,
    )
    await expect(propose('cloze', { Text: '{{c1::a}} {{c2::b' })).rejects.toThrow(/c2/)
    await expect(propose('basic', { Front, Back: '{{c1::x}}' })).rejects.toThrow(/Card 1/)

    const open = await bus.execute('note.create', note('cloze', { Text: '{{c1::a}} {{c2::b' }))
    const reversed = await bus.execute('note.create', note('basicReverse', { Front: '{{c1::x}}' }))
    for (const [noteId, fields] of [
      [open.noteId, { Text: '{{c1::a}} {{c3::c}} {{c2::b' }],
      [reversed.noteId, { Back: 'fine' }],
    ] as const)
      expect(await bus.call('mcp', 'note.update', { noteId, fields })).toMatchObject({
        status: 'proposed',
      })
  })

  test('an edit isn’t refused for cloze syntax the note held before it added a card', async () => {
    const { bus, ids } = await seededApp()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Optional',
      fields: [{ name: 'Word' }, { name: 'Add' }, { name: 'Extra' }],
      templates: [
        { name: 'C1', front: '{{Word}}', back: 'z' },
        { name: 'C2', front: '{{#Add}}{{Word}}{{/Add}}', back: '{{Extra}}' },
      ],
    })
    const fields = { Word: 'a', Extra: '{{c1::x}}' }
    const note = { deckId: ids.decks.chemistry, noteTypeId, fields, tags: [] }
    const { noteId } = await bus.execute('note.create', note)

    expect(await bus.call('mcp', 'note.update', { noteId, fields: { Add: 'y' } })).toMatchObject({
      status: 'proposed',
    })
    expect(await bus.call('mcp', 'note.create', note)).toMatchObject({ status: 'proposed' })
    await expect(
      bus.call('mcp', 'note.create', { ...note, fields: { ...fields, Add: 'y' } }),
    ).rejects.toThrow(/C2/)
  })

  test('a note type’s templates decide its cards: one per template whose front shows something', async () => {
    const app = createTestApp()
    const deckId = await deckOf(app)
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Vocabulary',
      fields: [{ name: 'Word' }, { name: 'Meaning' }, { name: 'Audio' }],
      templates: [
        { name: 'Recognise', front: '{{Word}}', back: '{{FrontSide}}<hr>{{Meaning}}' },
        { name: 'Recall', front: '{{Meaning}}', back: '{{FrontSide}}<hr>{{Word}}' },
        { name: 'Listen', front: '{{#Audio}}{{Audio}}{{/Audio}}', back: '{{Word}}' },
      ],
    })

    const { noteId } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId,
      fields: { Word: 'chat', Meaning: 'cat' },
      tags: [],
    })
    expect(await slots(app, noteId)).toEqual(['t1', 't2'])

    await app.bus.execute('note.update', { noteId, fields: { Audio: '[sound:chat.mp3]' } })
    await app.bus.execute('note.update', { noteId, fields: { Meaning: '' } })
    expect(await slots(app, noteId)).toEqual(['t1', 't3'])
  })

  test('a deletion with several numbers, as Anki writes {{c1,2::…}}, is hidden on each of their cards', async () => {
    const app = createTestApp()
    const { noteId } = await app.bus.execute('note.create', {
      deckId: await deckOf(app),
      noteTypeId: 'cloze',
      fields: { Text: '{{c1,2::Paris}} is the capital of {{c2::France}}.' },
      tags: [],
    })

    expect(await slots(app, noteId)).toEqual(['c1', 'c2'])
    for (const slot of ['c1', 'c2']) {
      const card = await app.bus.query('card.get', { cardId: `${noteId}.${slot}` })
      expect(card.front).toContain('<span class="cloze">[...]</span> is the capital')
      expect(card.back).toContain('<span class="cloze">Paris</span>')
    }
  })

  test('note.update edits every card of the note, and cloze numbers add and remove cards', async () => {
    const app = await seededApp()
    // The c2 card has a review.
    const c2 = `${app.ids.notes.cloze}.c2`
    await app.bus.execute('review.grade', {
      sessionId: nextReviewId(),
      cardId: c2,
      rating: 'good',
      durationMs: 1000,
      revealMs: 500,
      reviewId: nextReviewId(),
    })

    await app.bus.execute('note.update', {
      noteId: app.ids.notes.acid,
      fields: { Back: '7 at 25 °C' },
    })
    for (const cardId of app.ids.cards.acid) {
      expect(await app.bus.query('card.get', { cardId })).toMatchObject({
        back: expect.stringContaining('7 at 25 °C'),
      })
    }

    await app.bus.execute('note.update', {
      noteId: app.ids.notes.cloze,
      // Anki's cloze markers are case-insensitive.
      fields: { Text: 'The {{c1::mitochondrion}} runs the {{C3::Krebs cycle}}.' },
    })
    expect(await slots(app, app.ids.notes.cloze)).toEqual(['c1', 'c3'])
    expect(await app.bus.query('card.get', { cardId: `${app.ids.notes.cloze}.c3` })).toMatchObject({
      front: expect.stringContaining('<span class="cloze">[...]</span>'),
    })
    await app.bus.execute('note.update', {
      noteId: app.ids.notes.cloze,
      fields: { Text: 'The {{c1::mitochondrion}} makes {{c2::ATP}}.' },
    })
    const remade = (await app.store.where('cards', 'noteId', app.ids.notes.cloze)).find(
      (card) => !card.deleted && card.slot === 'c2',
    )!
    expect(remade.id).not.toBe(c2)
    expect(await app.bus.query('card.get', { cardId: remade.id })).toMatchObject({ reps: 0 })
    await app.bus.execute('app.undo')
    await app.bus.execute('app.undo')
    expect(await app.bus.query('card.get', { cardId: c2 })).toMatchObject({ reps: 1 })
    await app.bus.execute('app.redo')
    await app.bus.execute('app.redo')
    expect(await slots(app, app.ids.notes.cloze)).toEqual(['c1', 'c2'])
    expect(await app.bus.query('card.get', { cardId: remade.id })).toMatchObject({ reps: 0 })
  })

  test('changing a note’s type keeps the cards it maps, with their history, and replaces the rest', async () => {
    const app = createTestApp()
    const deckId = await deckOf(app)
    const { noteId, cardIds } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basicReverse',
      fields: { Front: 'Speed of light', Back: '299 792 458 m/s' },
      tags: [],
    })
    const [forward] = cardIds as [string, string]
    for (const cardId of cardIds) {
      await app.bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId,
        rating: 'good',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })
    }

    await app.bus.execute('note.type.set', { noteIds: [noteId], noteTypeId: 'basic' })
    await app.bus.execute('note.type.set', { noteIds: [noteId], noteTypeId: 'basicReverse' })
    expect(await app.bus.query('card.get', { cardId: forward })).toMatchObject({ reps: 1 })
    expect(await slots(app, noteId)).toEqual(['card1', 'card2'])

    // Each old field and card goes to one new one at most, and an explicit mapping comes first:
    // Extra doesn't copy Back again, and First doesn't take Card 1 from Second.
    const other = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basicReverse',
      fields: { Front: 'F', Back: 'B' },
      tags: [],
    })
    const { noteTypeId: mixed } = await app.bus.execute('noteType.create', {
      name: 'Mixed',
      fields: [{ name: 'Back' }, { name: 'Extra' }],
      templates: [
        { name: 'First', front: '{{Back}}', back: '{{Extra}}' },
        { name: 'Second', front: '{{Back}}!', back: '{{Extra}}' },
      ],
    })
    await app.bus.execute('note.type.set', {
      noteIds: [other.noteId],
      noteTypeId: mixed,
      templateMap: { Second: 'Card 1' },
    })
    expect(await app.bus.query('card.get', { cardId: other.cardIds[0]! })).toMatchObject({
      slot: 't2',
      fields: { Back: 'B', Extra: '' },
    })

    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Physics',
      fields: [{ name: 'Quantity' }, { name: 'Value' }],
      templates: [{ name: 'Value', front: '{{Value}}', back: '{{Quantity}}' }],
    })
    await app.bus.execute('note.type.set', {
      noteIds: [noteId],
      noteTypeId,
      fieldMap: { Quantity: 'Front', Value: 'Back' },
      templateMap: { Value: 'Card 1' },
    })
    expect(await slots(app, noteId)).toEqual(['t1'])
    expect(await app.bus.query('card.get', { cardId: forward })).toMatchObject({
      reps: 1,
      front: '299 792 458 m/s',
    })

    // A text with no deletion would leave the note without cards.
    await expect(
      app.bus.execute('note.type.set', {
        noteIds: [noteId],
        noteTypeId: 'cloze',
        fieldMap: { Text: 'Quantity' },
      }),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(await slots(app, noteId)).toEqual(['t1'])
  })

  test('note.type.set changes several notes of one type at once, and refuses a mix of types', async () => {
    const app = createTestApp()
    const deckId = await deckOf(app)
    const make = async (noteTypeId: string, front: string) =>
      (
        await app.bus.execute('note.create', {
          deckId,
          noteTypeId,
          fields: { Front: front, Back: 'back' },
          tags: [],
        })
      ).noteId
    const [one, two] = [await make('basic', 'one'), await make('basic', 'two')]
    await app.bus.execute('note.type.set', { noteIds: [one, two], noteTypeId: 'basicReverse' })
    expect([await slots(app, one), await slots(app, two)]).toEqual([
      ['card1', 'card2'],
      ['card1', 'card2'],
    ])
    const three = await make('basic', 'three')
    await expect(
      app.bus.execute('note.type.set', { noteIds: [one, three], noteTypeId: 'cloze' }),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(await slots(app, three)).toEqual(['card1'])
  })

  test('tags are the note’s: retagging a note retags its cards, and topics and search follow', async () => {
    const app = await seededApp()

    const { createdTopicIds } = await app.bus.execute('note.tags.update', {
      noteIds: [app.ids.notes.krebs, app.ids.notes.cloze],
      add: ['biology::metabolism'],
      remove: ['biology::krebs-cycle'],
    })

    expect(createdTopicIds).toHaveLength(1)
    expect(await app.bus.query('card.get', { cardId: app.ids.cards.krebs })).toMatchObject({
      tags: ['biology::metabolism'],
    })
    for (const cardId of app.ids.cards.cloze) {
      expect(await app.bus.query('card.get', { cardId })).toMatchObject({
        tags: ['biology::cell', 'biology::metabolism'],
      })
    }
    expect(await app.bus.query('card.count', { query: 'tag:biology::metabolism' })).toBe(3)
    await app.bus.execute('topic.rename', {
      topicId: app.ids.topics.cell,
      path: 'biology::cells',
    })
    expect(await app.bus.query('card.count', { query: 'tag:biology::cells' })).toBe(2)
  })

  test('note.delete deletes the note and its cards; deleting a note’s last card deletes it too', async () => {
    const app = await seededApp()

    await app.bus.execute('note.delete', { noteIds: [app.ids.notes.acid] }, { confirmed: true })
    expect(await app.bus.query('card.count', { query: 'deck:chemistry' })).toBe(0)
    await app.bus.execute('card.delete', { cardIds: [app.ids.cards.krebs] }, { confirmed: true })
    expect(await app.store.get('notes', app.ids.notes.krebs)).toMatchObject({ deleted: true })

    await app.bus.execute('app.undo')
    await app.bus.execute('app.undo')
    expect(await app.bus.query('card.count', { query: '' })).toBe(5)
  })
})
