import { builtInNoteTypes, plainText } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { agentTools, mcpTools } from '../src/index.ts'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, endSession, grade } from './study.ts'

describe('content queries', () => {
  test('card.get returns a card with its deck', async () => {
    const { bus, ids } = await seededApp()

    expect(await bus.query('card.get', { cardId: ids.cards.krebs })).toMatchObject({
      noteTypeId: 'basic',
      deckName: 'Molecular',
      deckPath: 'Biology::Molecular',
      tags: ['biology::krebs-cycle'],
      buried: false,
    })
  })

  test('card.search understands the Browse syntax and pages through results', async () => {
    const { bus } = await seededApp()
    const count = async (query: string) => (await bus.query('card.search', { query })).total

    expect(await count('tag:biology')).toBe(3)
    expect(await count('tag:biology::k*')).toBe(1)
    expect(await count('deck:biology')).toBe(3)
    expect(await count('deck:"Biology::Molecular" -tag:biology::cell')).toBe(1)
    expect(await count('mitochondrion is:new')).toBe(2)
    await expect(count('is:nonsense')).rejects.toMatchObject({ code: 'invalidParams' })
    // As Anki: a name that isn't a search key is a field; a colon in text is escaped.
    expect(await count('c1::mitochondrion')).toBe(0)
    expect(await count('c1\\:\\:mitochondrion')).toBe(2)
    await expect(count('deck:"Molecular Bio')).rejects.toMatchObject({ code: 'invalidParams' })

    const first = await bus.query('card.search', { query: '', limit: 3 })
    const second = await bus.query('card.search', {
      query: '',
      limit: 3,
      cursor: first.nextCursor!,
    })
    expect(second.nextCursor).toBeNull()
    expect(new Set([...first.cards, ...second.cards].map((card) => card.id)).size).toBe(5)
  })

  test('card.count searches a note field by its name, as Anki does', async () => {
    const { bus } = await seededApp()
    const count = (query: string) => bus.query('card.count', { query })

    // The whole field, case-insensitive.
    expect(await count('Back:7')).toBe(2)
    expect(await count('front:"pH of a neutral solution"')).toBe(2)
    expect(await count('Front:neutral')).toBe(0)
    expect(await count('Front:*neutral*')).toBe(2)
    expect(await count('-back:7')).toBe((await count('')) - 2)
    expect(await count('Text:*mitochondrion*')).toBe(2)
    expect(await count('Level:N5')).toBe(0)
  })

  test("card.count takes Anki's numbers and dates: prop:, added:, rated: and nid:", async () => {
    const app = await seededApp()
    const count = (query: string) => app.bus.query('card.count', { query })
    const ids = async (query: string) =>
      (await app.bus.query('card.search', { query, limit: 100 })).cards.map((card) => card.id)
    const all = await count('')
    const positions = await Promise.all([1, 2, 3].map((n) => ids(`prop:pos=${n}`)))

    // Numbered from 1 as Anki does: a note's cards share its position.
    expect(positions.map((found) => found.length)).toEqual([1, 2, 2])
    expect(await count('prop:pos<=2')).toBe(3)
    const byPosition = await app.bus.query('card.search', {
      query: '',
      sort: [{ by: 'position' }],
      limit: 100,
    })
    expect(byPosition.cards.map((card) => card.position)).toEqual([1, 2, 2, 3, 3])
    expect(await count('prop:reps=0 added:1')).toBe(all)
    expect(await count('rated:7')).toBe(0)
    expect(await count(`nid:${app.ids.notes.acid}`)).toBe(2)

    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'again')
    await grade(app, 'good')
    await endSession(app)
    const answered = await ids('rated:1')

    expect(answered).toHaveLength(2)
    expect(await count('rated:1:1')).toBe(1)
    expect(await count('prop:reps>=1 prop:due<=0')).toBe(2)
    for (const [i, found] of positions.entries()) {
      expect(await ids(`prop:pos=${i + 1}`)).toEqual(found)
    }

    app.clock.advance(2 * DAY)
    expect(await count('added:2')).toBe(0)
    expect(await count('added:3')).toBe(all)
    expect(await count('rated:2')).toBe(0)
    expect(await count('rated:3')).toBe(2)
  })

  test("card.count reads Anki's grammar: or, groups, wildcards, words, templates and flags", async () => {
    const { bus } = await seededApp()
    const count = (query: string) => bus.query('card.count', { query })

    expect(await count('tag:biology or tag:chemistry')).toBe(5)
    expect(await count('(tag:biology OR tag:chemistry) -note:cloze')).toBe(3)
    expect(await count('-(tag:biology or deck:chemistry)')).toBe(0)
    expect(await count('note:basic*')).toBe(3)
    expect(await count('card:2')).toBe(2)
    expect(await count('card:"Card 1"')).toBe(2)
    expect(await count('w:cycle')).toBe(1)
    expect(await count('w:cyc')).toBe(0)
    expect(await count('re:N[A-Z]DH')).toBe(1)
    expect(await count('m_tochondrion')).toBe(2)
    expect(await count('Back:_* tag:none')).toBe(0)
    expect(await count('Back:_*')).toBe(3)
    expect(await count('flag:0')).toBe(5)
  })

  test('a card whose sibling was answered today is buried, not due, as the queue has it', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    const count = (query: string) => bus.query('card.count', { query })
    await bus.execute('card.dueDate.set', { cardIds: ids.cards.acid, day: '2026-01-05' })
    expect(await count('deck:Chemistry is:due')).toBe(2)

    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.chemistry } })
    await grade(app, 'good')
    await endSession(app)

    // Bury related is on by default and buries the sibling everywhere, as Anki does.
    expect(await count('deck:Chemistry is:due')).toBe(0)
    expect(await count('deck:Chemistry is:buried')).toBe(1)
    const chemistry = (await bus.query('deck.list')).find((deck) => deck.name === 'Chemistry')
    expect(chemistry?.due).toBe(0)
    expect(
      await bus.query('review.queue.get', { scope: { deckId: ids.decks.chemistry } }),
    ).toMatchObject({ review: 0 })

    await bus.execute('app.undo')
    expect(await count('deck:Chemistry is:buried')).toBe(0)
  })

  test("card.count refuses Anki terms it can't read", async () => {
    const { bus } = await seededApp()
    for (const query of [
      'prop:pos',
      'prop:size>2',
      'prop:ivl>=x',
      'added:0',
      'rated:7:5',
      'flag:9',
      'edited:3',
      'is:buried-sibling',
      '(tag:biology',
    ]) {
      await expect(bus.query('card.count', { query })).rejects.toMatchObject({
        code: 'invalidParams',
      })
    }
  })

  test('card.search orders cards by when they’re due or by their question', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    for (const rating of ['easy', 'good', 'again'] as const) await grade(app, rating)
    await endSession(app)
    const search = async (sort: { by: 'due' | 'front'; descending?: boolean }) =>
      (await app.bus.query('card.search', { query: '', sort })).cards

    const byDue = await search({ by: 'due' })
    const dues = byDue.map((card) => card.due ?? Number.POSITIVE_INFINITY)
    expect(dues).toEqual(dues.toSorted((a, b) => a - b))
    expect(byDue.slice(-2).every((card) => card.state === 'new')).toBe(true)
    const latestFirst = (await search({ by: 'due', descending: true })).map(
      (card) => card.due ?? Number.POSITIVE_INFINITY,
    )
    expect(latestFirst).toEqual(dues.toSorted((a, b) => b - a))
    const { notes } = app.ids
    expect((await search({ by: 'front' })).map((card) => card.noteId)).toEqual([
      notes.acid,
      notes.acid,
      notes.cloze,
      notes.cloze,
      notes.krebs,
    ])
  })

  test('card.search reads a card’s answer below its answer line, one nested in the template too', async () => {
    const { bus, ids } = await seededApp()
    const { noteTypeId } = await bus.execute('noteType.create', { name: 'Boxed', from: 'basic' })
    await bus.execute('noteType.update', {
      noteTypeId,
      templates: [
        { template: 'Card 1', back: '<div class="box">{{FrontSide}}<hr id=answer>{{Back}}</div>' },
      ],
    })
    await bus.execute('note.create', {
      deckId: ids.decks.molecular,
      noteTypeId,
      fields: { Front: 'What does `<div>` do?', Back: 'It groups **content**' },
      tags: [],
    })

    const [card] = (await bus.query('card.search', { query: 'note:Boxed' })).cards
    expect(plainText(card!.front)).toBe('What does <div> do?')
    expect(plainText(card!.answer)).toBe('It groups content')
    expect(card!.answer).toMatch(/^<div class="box">/)
  })

  test('card.search reads an HTML field’s entities as the characters they stand for, invalid ones too', async () => {
    const { bus, ids } = await seededApp()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Imported',
      fields: [
        { name: 'Front', format: 'html' },
        { name: 'Back', format: 'html' },
      ],
      templates: [{ name: 'Card 1', front: '{{text:Front}}', back: '{{Back}}' }],
    })
    await bus.execute('note.create', {
      deckId: ids.decks.molecular,
      noteTypeId,
      fields: { Front: '<b>Caf&eacute;</b> cr&egrave;me', Back: 'Out of range: &#x110000;' },
      tags: [],
    })

    const { cards } = await bus.query('card.search', { query: 'crème' })
    expect(cards.map((card) => card.front)).toEqual(['Café crème'])
  })

  test('the AI reads a card’s images, sounds and drawings as marks, and its fields as written', async () => {
    const { bus, ids } = await seededApp()
    const read = async (name: string, input: unknown) =>
      JSON.parse((await mcpTools().run(bus, name, input)).content)
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Flags',
      fields: [{ name: 'Flag', format: 'html' }, { name: 'Country' }],
      templates: [{ name: 'Card 1', front: '{{Flag}}', back: '{{Country}}' }],
    })
    const add = async (Flag: string) => {
      const { cardIds } = await bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId,
        fields: { Flag, Country: 'France' },
        tags: [],
      })
      return cardIds[0]!
    }
    const flag = '<img src="ug-flag-france.svg">'
    const cardId = await add(flag)

    const [listed] = (await read('card_search', { query: 'note:Flags' })).cards
    expect(listed.front).toBe('[image: ug-flag-france.svg]')
    const [row] = (await read('card_search', { query: 'note:Flags', fields: ['Flag'] })).cards
    expect(row.fields).toEqual({ Flag: flag })
    const flagged = await mcpTools().run(bus, 'card_flag', { cardIds: [cardId], flag: 'red' })
    const proposalId = /proposal (\S+),/.exec(flagged.content)![1]!
    expect((await read('proposal_get', { proposalId })).items[0].cards.cards).toEqual([
      { cardId, front: '[image: ug-flag-france.svg]' },
    ])

    for (const [source, mark] of [
      [flag, '[image: ug-flag-france.svg]'],
      ["<img src='a&amp;b%20c.png'>", '[image: a&b c.png]'],
      ['<img alt="a > b" data-src="no.png" src="x.png">', '[image: x.png]'],
      ['<img src="data:image/png;base64,AAAA">', '[image]'],
      ['<img src="https://example.org/a.png">', '[image: https://example.org/a.png]'],
      ['[sound:hi.mp3]', '[sound: hi.mp3]'],
      ['<svg><text>Rhin</text></svg>', '[drawing] Rhin'],
      ['<!-- <img src="no.png"> -->Rhin', 'Rhin'],
    ] as const)
      expect((await read('card_get', { cardId: await add(source) })).front).toBe(mark)
  })

  test('fields come whole over MCP, and what a template adds above the answer line is read', async () => {
    const { bus, ids } = await seededApp()
    const read = async (name: string, input: unknown) =>
      JSON.parse((await mcpTools().run(bus, name, input)).content)
    const create = (noteTypeId: string, fields: Record<string, string>) =>
      bus.execute('note.create', { deckId: ids.decks.chemistry, noteTypeId, fields, tags: [] })
    const typeWith = async (name: string, from: string, back: string) => {
      const { noteTypeId } = await bus.execute('noteType.create', { name, from })
      if (name === 'Titled') await bus.execute('noteType.field.add', { noteTypeId, name: 'T' })
      const { templates } = (await bus.query('noteType.get', { noteTypeId }))!
      await bus.execute('noteType.update', {
        noteTypeId,
        templates: [{ template: templates[0]!.name, back }],
      })
      return noteTypeId
    }
    const front = 'Which river is this? '.repeat(10).trim()
    const titled = await typeWith('Titled', 'basic', '{{FrontSide}}{{T}}<hr id="answer">{{Back}}')
    await create(titled, { Front: front, T: 'A river of Europe', Back: 'n'.repeat(300) })
    const cloze = await typeWith('Told', 'cloze', '{{cloze:Text}}<hr id=answer>{{Back Extra}}')
    await create(cloze, { Text: 'The {{c1::Rhine}} flows north', 'Back Extra': 'To Rotterdam' })

    const byField = { query: 'note:Titled', fields: ['Back'] }
    const [whole] = (await read('card_search', byField)).cards
    expect(whole.fields.Back).toHaveLength(300)
    expect(whole).not.toHaveProperty('cut')
    const inApp = await agentTools(bus).run({ id: 'a', name: 'card_search', input: byField })
    const [short] = JSON.parse(inApp.content).cards
    expect(short.fields.Back).toHaveLength(200)
    expect(short.cut).toEqual({ Back: 300 })

    const [card] = (await read('card_search', { query: 'note:Titled' })).cards
    expect(card.aboveAnswer).toBe('A river of Europe')
    expect(card.answer).toMatch(/^n+/)
    const [told] = (await read('card_search', { query: 'note:Told' })).cards
    expect(told).toMatchObject({
      aboveAnswer: 'The Rhine flows north',
      answer: 'To Rotterdam',
    })
    expect(await read('card_get', { cardId: told.id })).toMatchObject({
      aboveAnswer: 'The Rhine flows north',
    })
    expect(await read('card_get', { cardId: ids.cards.krebs })).not.toHaveProperty('aboveAnswer')
  })

  test('the text above the answer line is read whole when it only begins like the question', async () => {
    const { bus, ids } = await seededApp()
    const aboveOf = async (name: string, back: string) => {
      const { noteTypeId } = await bus.execute('noteType.create', {
        name,
        fields: [{ name: 'Word' }, { name: 'Form' }, { name: 'Note' }],
        templates: [{ name: 'Card 1', front: '{{Word}}', back }],
      })
      const { cardIds } = await bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId,
        fields: { Word: 'run', Form: 'running', Note: 'gerund' },
        tags: [],
      })
      const { content } = await mcpTools().run(bus, 'card_get', { cardId: cardIds[0] })
      return JSON.parse(content).aboveAnswer
    }

    expect(await aboveOf('Form', '{{Form}}<hr id=answer>{{Note}}')).toBe('running')
    expect(await aboveOf('Both', '{{FrontSide}} {{Form}}<hr id=answer>{{Note}}')).toBe('running')
    expect(await aboveOf('Repeated', '{{Word}}<hr id=answer>{{Note}}')).toBeUndefined()
  })

  test('search finds a card by the files its fields name, apart from its text', async () => {
    const { bus, ids } = await seededApp()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Countries',
      fields: [{ name: 'Pays' }, { name: 'Flag', format: 'html' }],
      templates: [{ name: 'Card 1', front: '{{Pays}}', back: '{{Flag}}' }],
    })
    const add = async (type: string, fields: Record<string, string>) => {
      const note = { deckId: ids.decks.chemistry, noteTypeId: type, fields, tags: [] }
      return (await bus.execute('note.create', note)).noteId
    }
    const a = await add(noteTypeId, { Pays: 'Paris', Flag: '<img src="ug-flag-france.svg">' })
    const b = await add(noteTypeId, { Pays: 'dog ![](rex.png)', Flag: '' })
    const image = await add('basic', { Front: '![](map.png)', Back: 'Europe' })
    const find = async (query: string) =>
      (await bus.query('card.search', { query })).cards.map((card) => card.noteId)

    for (const query of ['france', 'ug-flag-france.svg', 'field:Flag:*france*', 'field:Flag:_*'])
      expect([query, await find(query)]).toEqual([query, [a]])
    for (const query of ['Pays:dog', 'rex', 'field:Flag:', 'note:Countries -france'])
      expect([query, await find(query)]).toEqual([query, [b]])
    expect(await find('svg')).toEqual([])
    expect(await find('re:Paris$')).toEqual([a])
    expect(await find('Front:_*')).toContain(image)
    expect(await find('Front:')).not.toContain(image)
    await expect(find('Flag:x')).rejects.toThrow('field:Flag:')
  })

  test('card.count counts matching cards', async () => {
    const { bus } = await seededApp()

    expect(await bus.query('card.count', { query: 'deck:chemistry' })).toBe(2)
  })

  test('deck.list returns the deck tree with counts that include subdecks', async () => {
    const { bus } = await seededApp()

    expect(await bus.query('deck.list')).toMatchObject([
      { name: 'Biology', total: 3, new: 3, children: [{ name: 'Molecular', total: 3 }] },
      { name: 'Chemistry', total: 2, children: [] },
    ])
  })

  test('deck.list gives each deck its queue for today and sorts as Home does', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.chemistry } })
    await grade(app, 'good')
    await endSession(app)

    const studied = await bus.query('deck.list', { today: true, sort: 'studied' })
    expect(studied.map((deck) => deck.name)).toEqual(['Chemistry', 'Biology'])
    for (const deck of studied) {
      expect(deck.today).toEqual(
        await bus.query('review.queue.get', { scope: { deckId: deck.id } }),
      )
    }
    const due = await bus.query('deck.list', { sort: 'due' })
    expect(due.map((deck) => deck.name)).toEqual(['Biology', 'Chemistry'])
  })

  test('deck.list keeps its counts through reviews, moves, retags, deletes and undo', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.chemistry } })
    await grade(app, 'good')
    await endSession(app)
    await bus.execute('card.move', { cardIds: ids.cards.acid, deckId: ids.decks.molecular })
    await bus.execute('card.move', { cardIds: [ids.cards.cloze[0]!], deckId: ids.decks.chemistry })
    await bus.execute('note.tags.update', { noteIds: [ids.notes.krebs], add: ['biology::energy'] })
    await bus.execute('card.delete', { cardIds: [ids.cards.krebs] }, { confirmed: true })

    expect(await bus.query('deck.list')).toMatchObject([
      {
        name: 'Biology',
        total: 3,
        new: 2,
        learning: 1,
        topics: 4,
        lastStudied: app.clock.now(),
        children: [{ total: 3, learning: 1 }],
      },
      { name: 'Chemistry', total: 1, new: 1, learning: 0, topics: 2, lastStudied: null },
    ])
    expect(await bus.query('stats.byDeck.get', { range: 'all' })).toMatchObject([
      { name: 'Biology', cards: 3, reviews: 1 },
      { name: 'Molecular', cards: 3, reviews: 1 },
      { name: 'Chemistry', cards: 1, reviews: 0 },
    ])
    await bus.execute('app.undo')
    expect(await bus.query('deck.list')).toMatchObject([
      { name: 'Biology', total: 4, new: 3, topics: 6 },
      { name: 'Chemistry', total: 1 },
    ])
  })

  test('a deck’s figures include its subdecks everywhere; new cards leave out suspended ones', async () => {
    const { bus, ids } = await seededApp()
    const { biology } = ids.decks
    // Biology's cards are all in Molecular; the cloze's two new cards are suspended.
    await bus.execute('card.suspend', { cardIds: ids.cards.cloze })

    const [listed] = await bus.query('deck.list')
    expect(listed).toMatchObject({ name: 'Biology', total: 3, new: 1, topics: 3 })
    expect(await bus.query('deck.get', { deckId: biology })).toMatchObject({
      total: 3,
      notes: 2,
      topics: 3,
    })
    const [byDeck] = await bus.query('stats.byDeck.get', { range: 'all' })
    expect(byDeck).toMatchObject({ name: 'Biology', cards: 3 })
    const topics = await bus.query('topic.list', { deckId: biology })
    expect(topics.map((topic) => topic.path)).toEqual([
      'biology',
      'biology::cell',
      'biology::krebs-cycle',
    ])
  })

  test('deck.get returns details, settings and top topics', async () => {
    const { bus, ids } = await seededApp()

    expect(await bus.query('deck.get', { deckId: ids.decks.molecular })).toMatchObject({
      path: 'Biology::Molecular',
      parentId: ids.decks.biology,
      total: 3,
      topTopics: [
        { path: 'biology::cell', cards: 2 },
        { path: 'biology::krebs-cycle', cards: 1 },
      ],
    })
  })

  test('deck.get lists the note types of its notes, the most used first', async () => {
    const { bus, ids } = await seededApp()
    const { noteTypeId } = await bus.execute('noteType.create', { name: 'Vocab', from: 'basic' })
    for (const Front of ['chat', 'chien'])
      await bus.execute('note.create', {
        deckId: ids.decks.molecular,
        noteTypeId,
        fields: { Front, Back: '' },
        tags: [],
      })

    expect((await bus.query('deck.get', { deckId: ids.decks.molecular })).noteTypes).toEqual([
      { id: noteTypeId, name: 'Vocab', builtIn: false, notes: 2 },
      { id: 'basic', name: 'Basic', builtIn: true, notes: 1 },
      { id: 'cloze', name: 'Cloze', builtIn: true, notes: 1 },
    ])
  })

  test('topic.tree.get nests topics and counts cards under each', async () => {
    const { bus, ids } = await seededApp()

    expect(await bus.query('topic.tree.get', { rootId: ids.topics.biology })).toMatchObject([
      {
        path: 'biology',
        cards: 3,
        children: [
          { path: 'biology::cell', name: 'cell', cards: 2 },
          { path: 'biology::krebs-cycle', name: 'krebs-cycle', cards: 1 },
        ],
      },
    ])
  })

  test('topic.list filters and sorts topics', async () => {
    const { bus } = await seededApp()

    const byCards = await bus.query('topic.list', { sort: 'cards', query: 'bio' })
    expect(byCards.map((topic) => [topic.path, topic.cards])).toEqual([
      ['biology', 3],
      ['biology::cell', 2],
      ['biology::krebs-cycle', 1],
    ])
    expect(await bus.query('topic.list', { filter: 'with' })).toEqual([])
  })

  test('topic.get returns a topic with its subtopics and decks', async () => {
    const { bus, ids } = await seededApp()

    expect(await bus.query('topic.get', { topicId: ids.topics.biology })).toMatchObject({
      path: 'biology',
      cards: 3,
      due: 0,
      states: { mature: 0, young: 0, learning: 0, new: 3 },
      subtopics: [{ path: 'biology::cell' }, { path: 'biology::krebs-cycle' }],
      decks: [{ id: ids.decks.molecular, name: 'Molecular', cards: 3 }],
    })
  })

  test('topic.count counts what each material filter of topic.list shows; descending reverses its order', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('topic.material.add', {
      topicId: ids.topics.krebs,
      kind: 'note',
      title: 'Yield table',
      markdown: 'Each turn yields three NADH and one FADH2.',
    })

    const counts = await bus.query('topic.count', {})
    for (const filter of ['all', 'with', 'without'] as const) {
      expect((await bus.query('topic.list', { filter })).length).toBe(counts[filter])
    }
    expect(counts).toEqual({ all: 5, with: 1, without: 4 })
    const paths = async (descending: boolean) =>
      (await bus.query('topic.list', { sort: 'name', descending })).map((topic) => topic.path)
    expect(await paths(true)).toEqual((await paths(false)).toReversed())
  })

  test('search.results.get counts every match, and finds material and decks holding matches', async () => {
    const { bus, ids } = await seededApp()
    await bus.execute('topic.material.add', {
      topicId: ids.topics.krebs,
      kind: 'note',
      title: 'Yield table',
      markdown: 'Each turn yields three NADH and one FADH2.',
    })

    const results = await bus.query('search.results.get', { query: 'nadh' })

    expect(results.totals).toEqual({ cards: 1, topics: 0, decks: 1, material: 1 })
    expect(results.material).toMatchObject([
      {
        title: 'Yield table',
        topicPath: 'biology::krebs-cycle',
        excerpt: expect.stringContaining('NADH'),
      },
    ])
    expect(results.decks).toMatchObject([{ name: 'Molecular', matching: 1 }])
  })

  test('search.results.get finds the cards Browse finds, and lists decks it names first', async () => {
    const { bus } = await seededApp()
    await bus.execute('deck.create', { name: 'Cycle facts', color: 'blue' })

    for (const query of ['cell atp', 'acids', 'krebs', 'say "hi', 'is:x']) {
      const found = await bus.query('search.results.get', { query, filter: 'cards' })
      const browse = await bus.query('card.count', { query }).catch(() => 0)
      expect(found.totals.cards).toBe(browse)
    }
    const results = await bus.query('search.results.get', { query: 'cycle' })
    expect(results.decks.map((deck) => deck.name)).toEqual(['Cycle facts', 'Molecular'])
  })

  test('search.results.get groups cards, topics and decks', async () => {
    const { bus } = await seededApp()

    const results = await bus.query('search.results.get', { query: 'chem' })
    expect(results.decks).toMatchObject([{ name: 'Chemistry' }])
    expect(results.topics.map((topic) => topic.path)).toEqual(['chemistry', 'chemistry::acids'])
    expect(
      (await bus.query('search.results.get', { query: 'krebs', filter: 'cards' })).topics,
    ).toEqual([])
  })

  test('card.search sorts by a note field, numbers by value, and can give ids alone', async () => {
    const { bus, ids } = await seededApp()
    const lessons = new Map<string, string>()
    for (const lesson of ['L10', 'L2', 'L1']) {
      const { cardIds } = await bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: `Lesson ${lesson}`, Back: lesson },
        tags: ['lessons'],
      })
      lessons.set(lesson, cardIds[0]!)
    }

    const found = await bus.query('card.search', {
      query: 'tag:lessons',
      sort: [{ by: 'field:Back' }],
      idsOnly: true,
      limit: 5000,
    })

    expect(found).toMatchObject({
      cards: [],
      cardIds: ['L1', 'L2', 'L10'].map((lesson) => lessons.get(lesson)),
      total: 3,
    })
  })

  test('card.search reads the fields asked for alone', async () => {
    const { bus, ids } = await seededApp()

    const found = await bus.query('card.search', {
      query: 'tag:chemistry::acids',
      fields: ['back', 'Nope'],
      sort: { by: 'created', descending: false },
    })

    expect(found).toMatchObject({
      shape: 'fields',
      cards: [],
      values: ids.cards.acid.map((cardId) => ({ cardId, fields: { back: '7' } })),
    })
  })

  test('card.groups.count counts the found cards by a field’s value', async () => {
    const { bus, ids } = await seededApp()
    for (const [i, level] of ['N5', 'N5', 'N4', ''].entries()) {
      await bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: `Grammar sentence ${i + 1}`, Back: level },
        tags: ['grammar'],
      })
    }

    expect(
      await bus.query('card.groups.count', { query: 'tag:grammar', groupBy: 'field:Back' }),
    ).toEqual({
      total: 4,
      groups: [
        { value: 'N5', cards: 2 },
        { value: 'N4', cards: 1 },
        { value: null, cards: 1 },
      ],
      others: null,
    })
  })
})

describe('screen queries', () => {
  test('the queries screens read through answer from what is stored', async () => {
    const app = await seededApp()
    const { bus } = app
    const { decks, cards, notes, topics } = app.ids
    const [acid, acidBack] = cards.acid

    expect(await bus.query('account.get')).toBeNull()
    expect(await bus.query('app.version.get')).toEqual({ app: '1.2.0', server: '1.3.0' })
    expect(await bus.query('card.face.get', { cardId: cards.krebs })).toMatchObject({
      card: { id: cards.krebs },
      note: { id: notes.krebs },
      noteType: { id: 'basic' },
      deckPath: 'Biology::Molecular',
    })
    await bus.execute('card.suspend', { cardIds: [acid!] })
    expect(await bus.query('card.list', { cardIds: [acid!, acidBack!, 'none'] })).toEqual([
      expect.objectContaining({ id: acid, suspended: true }),
      expect.objectContaining({ id: acidBack, suspended: false }),
      null,
    ])
    expect(
      await bus.query('entity.names.get', {
        entities: [
          { kind: 'deck', id: decks.chemistry },
          { kind: 'card', id: cards.krebs },
          { kind: 'topic', id: topics.acids },
          { kind: 'deck', id: 'none' },
        ],
      }),
    ).toEqual([
      'Chemistry',
      'What does one turn of the Krebs cycle yield?',
      'chemistry::acids',
      null,
    ])
    await bus.execute('topic.pin', { topicId: topics.cell })
    expect(
      (await bus.query('topic.paths.list')).filter((topic) => topic.pinned).map((t) => t.path),
    ).toEqual(['biology::cell'])

    const { sessionId } = (await bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    expect(await bus.query('review.session.state.get', {})).toMatchObject({
      id: sessionId,
      endedAt: null,
    })
    await bus.execute('review.grade', {
      sessionId,
      cardId: cards.krebs,
      rating: 'good',
      durationMs: 3000,
      revealMs: 1000,
      reviewId: '0199e000-0000-7000-8000-0000000000c1',
    })
    await bus.execute('card.forget', { cardIds: [cards.krebs] })
    expect(await bus.query('card.timeline.get', { cardId: cards.krebs })).toEqual([
      expect.objectContaining({ kind: 'review', rating: 'good', imported: false }),
      expect.objectContaining({ kind: 'forget' }),
    ])
  })

  test('the AI reads source as written, values as they are, and which card of its note a card is', async () => {
    const app = await seededApp()
    const read = async (name: string, input: unknown) =>
      JSON.parse((await mcpTools().run(app.bus, name, input)).content)
    const { noteId, cardIds } = await app.bus.execute('note.create', {
      deckId: app.ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'When is $a<b$ and $c>d$?', Back: 'A &amp; B' },
      tags: [],
    })

    const basic = await read('noteType_get', { noteTypeId: 'basic' })
    expect(basic.templates[0].back).toContain('<hr id="answer">')
    expect(basic.templates[0].back).toBe(builtInNoteTypes[0]!.templates[0]!.back)
    expect(basic.fields[0]).toEqual({ name: 'Front', format: 'markdown' })
    const card = await read('card_get', { cardId: cardIds[0] })
    expect(card).toMatchObject({
      noteId,
      card: 'Card 1',
      fields: { Front: 'When is $a<b$ and $c>d$?', Back: 'A &amp; B' },
      tags: [],
      flag: null,
      suspended: false,
    })
    expect(card.front).toEqual(expect.any(String))
    const cloze = await read('card_search', { query: `note:Cloze card:2` })
    expect(cloze.cards[0].card).toBe('c2')

    await app.bus.execute('settings.review.buryRelated.set', { value: false })
    expect(await read('settings_get', { section: 'review' })).toMatchObject({
      'review.buryRelated': false,
    })
    expect(await read('review_queue_get', { scope: { deckId: app.ids.decks.biology } })).toEqual(
      expect.objectContaining({ total: expect.any(Number) }),
    )
    const empty = createTestApp()
    expect(
      JSON.parse((await mcpTools().run(empty.bus, 'review_queue_get', {})).content),
    ).toMatchObject({ new: 0, learning: 0, review: 0, total: 0 })
  })

  test('a result too long for the AI keeps its first rows, and an excerpt never reads as the text', async () => {
    const app = createTestApp()
    const tools = agentTools(app.bus)
    const { deckId } = await app.bus.execute('deck.create', { name: 'Long', color: 'blue' })
    const long = `${'A long answer. '.repeat(2000)}The end.`
    const { cardIds } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: 'Question', Back: long },
      tags: [],
    })
    for (let i = 0; i < 250; i++)
      await app.bus.execute('deck.create', { name: `Deck number ${i}`, color: 'blue' })
    const run = async (name: string, input: unknown) =>
      JSON.parse((await tools.run({ id: name, name, input })).content)

    const card = await run('card_get', { cardId: cardIds[0] })
    expect(card.result.fields.Front).toBe('Question')
    expect(card.result.fields.Back).toMatchObject({ characters: long.length })
    expect(card.cut).toContain('result.fields.Back is an excerpt')
    const decks = await run('deck_list', {})
    expect(decks.result.length).toBeLessThan(251)
    expect(decks.cut).toContain(`of 251 rows`)
    expect(decks.cut).not.toContain('Narrow')
  })
})
