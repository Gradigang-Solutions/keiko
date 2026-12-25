import { createUuidV7Ids } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { createTestApp } from '@keiko/commands/testing'

async function library() {
  const { bus } = createTestApp({ ids: createUuidV7Ids() })
  const { deckId } = await bus.execute('deck.create', { name: 'Europe', color: 'green' })
  const { noteTypeId } = await bus.execute('noteType.create', {
    name: 'Region',
    fields: [{ name: 'Name' }, { name: 'Capital' }],
    templates: [
      { name: 'Capital', front: '{{Name}}', back: '{{FrontSide}}<hr id=answer>{{Capital}}' },
      { name: 'Region', front: '{{Capital}}', back: '{{FrontSide}}<hr id=answer>{{Name}}' },
    ],
  })
  const propose = async (id: string, params: unknown, proposalId?: string) => {
    const outcome = await bus.call('mcp', id as never, params as never, {
      client: 'Claude',
      ...(proposalId ? { proposalId } : {}),
    })
    return outcome as { proposalId: string; itemId: string; result: { noteIds: string[] } }
  }
  const batch = (notes: object[], more: object = {}, proposalId?: string) =>
    propose('note.batch.write', { deckId, noteTypeId, notes, ...more }, proposalId)
  const shown = async (params: {
    proposalId?: string
    noteIds?: string[]
    query?: string
    picked?: { noteId: string; card: string }[]
  }) => {
    const { cards } = await bus.query('card.preview.get', params)
    return cards.map(({ card, face }) => [card, ...Object.values(face.note.fields)])
  }
  return { bus, deckId, noteTypeId, propose, batch, shown }
}

const region = (Name: string, Capital: string) => ({ fields: { Name, Capital } })

describe('the cards of a preview', () => {
  test('a few stand for all: the first, one with a problem and the longest of each template', async () => {
    const { bus, batch } = await library()
    const { proposalId } = await batch([
      region('France', 'Paris'),
      region('Spain', 'Madrid'),
      region('Germany', 'Berlin, a long answer'),
      region('Nauru', ''),
    ])
    const preview = await bus.query('card.preview.get', { proposalId })
    const names = preview.cards.map(({ card, face }) => `${card}: ${face.note.fields['f1']}`)
    expect(names).toEqual([
      'Capital: France',
      'Region: France',
      'Capital: Nauru',
      'Capital: Germany',
      'Region: Germany',
    ])
    expect(preview.problems).toMatchObject([{ template: 'Capital', cards: 1 }])
    expect(preview.cardsRead).toBe(7)
  })

  test('a field some notes leave empty shows both ways, and a query narrows the cards', async () => {
    const { bus, deckId, propose, shown } = await library()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Pokemon',
      fields: [{ name: 'Name' }, { name: 'Form' }, { name: 'Ability' }],
      templates: [
        { name: 'Name', front: '{{Name}}?', back: '{{Name}}! {{#Form}}({{Form}}){{/Form}}' },
        { name: 'Ability', front: '{{#Ability}}{{Name}}{{/Ability}}', back: '{{Ability}}' },
      ],
    })
    const notes = Array.from({ length: 40 }, (_, i) => ({
      fields: {
        Name: `Pokemon ${i}`,
        Form: i === 30 ? 'Plant' : '',
        Ability: i === 20 ? '' : 'Run away',
      },
    }))
    const { proposalId } = await propose('note.batch.write', { deckId, noteTypeId, notes })
    const cards = await shown({ proposalId })
    expect(cards).toContainEqual(['Name', 'Pokemon 30', 'Plant'])
    expect(cards.length).toBeLessThanOrEqual(6)
    expect(await shown({ proposalId, query: '"Pokemon 20"' })).toEqual([['Name', 'Pokemon 20', '']])
    await bus.execute('proposal.apply', { proposalId })
    expect(await shown({ query: 'Form:Plant card:Name' })).toEqual([
      ['Name', 'Pokemon 30', 'Plant'],
    ])
  })

  test('each note asked for by name shows at least one card', async () => {
    const { batch, shown } = await library()
    const names = Array.from({ length: 8 }, (_, i) => `Region ${i}`)
    const { proposalId, result } = await batch(names.map((name) => region(name, `${name}!`)))
    const cards = await shown({ proposalId, noteIds: result.noteIds })
    expect([...new Set(cards.map(([, name]) => name))].toSorted()).toEqual(names)
  })

  test('a pending proposal shows what applying it would give', async () => {
    const { bus, noteTypeId, propose, batch, shown } = await library()
    const { proposalId, result } = await batch([region('France', 'Paris'), region('Spain', 'x')])
    const [france, spain] = result.noteIds as [string, string]
    await propose(
      'noteType.template.add',
      { noteTypeId, name: 'Both', front: '{{Name}} {{Capital}}', back: '{{FrontSide}}!' },
      proposalId,
    )
    const { items } = await bus.query('proposal.get', { proposalId })
    const [first, second] = items as unknown as [{ itemId: string }, { itemId: string }]
    await bus.execute('proposal.item.update', {
      proposalId,
      itemId: first.itemId,
      patch: { fields: { Name: 'France', Capital: 'Lyon' } },
    })
    expect(await shown({ proposalId, noteIds: [france] })).toEqual([
      ['Capital', 'France', 'Lyon'],
      ['Region', 'France', 'Lyon'],
      ['Both', 'France', 'Lyon'],
    ])
    await bus.execute('proposal.item.reject', { proposalId, itemId: second.itemId })
    expect(await shown({ proposalId, noteIds: [spain] })).toEqual([])

    const picked = [{ noteId: france, card: 'Both' }]
    expect(await shown({ proposalId, picked })).toEqual([['Both', 'France', 'Lyon']])
    await bus.execute('proposal.apply', { proposalId })
    expect(await shown({ proposalId, picked })).toEqual([['Both', 'France', 'Lyon']])
  })

  test('a note type changed alone shows the cards the library has', async () => {
    const { bus, noteTypeId, propose, batch, deckId } = await library()
    const made = await batch([region('France', 'Paris')])
    await bus.execute('proposal.apply', { proposalId: made.proposalId })
    const { proposalId } = await propose('noteType.update', { noteTypeId, css: '.card{color:red}' })
    const preview = await bus.query('card.preview.get', { proposalId })
    expect(preview.cards).toHaveLength(2)
    expect(preview.cards[0]!.face.noteType.css).toContain('red')
    const library_ = await bus.query('card.preview.get', { deckId })
    expect(library_.cards[0]!.face.noteType.css).toBe('')

    await bus.execute('proposal.discard', { proposalId })
    expect(await bus.query('card.preview.get', { proposalId })).toMatchObject({
      closed: 'discarded',
      cards: [],
    })
  })

  test('a small edit left out of a proposal stays out, whatever a later one changes', async () => {
    const { bus, noteTypeId, propose } = await library()
    await bus.execute('noteType.update', { noteTypeId, css: '.a{color:red}\n.b{margin:0}' })
    const edit = (find: string, replace: string) => ({
      noteTypeId,
      edits: [{ find, replace }],
    })
    const { proposalId } = await propose('noteType.update', edit('color:red', 'color:blue'))
    await bus.call('mcp', 'noteType.update', edit('margin:0', 'margin:9px'), { proposalId })
    const { items } = await bus.query('proposal.get', { proposalId })
    await bus.execute('proposal.item.reject', { proposalId, itemId: items[0]!.itemId })
    await bus.execute('proposal.apply', { proposalId })
    expect((await bus.query('noteType.get', { noteTypeId })).css).toBe(
      '.a{color:red}\n.b{margin:9px}',
    )
  })

  test('a small edit to a note type is proposed as it was given', async () => {
    const { bus, noteTypeId, propose } = await library()
    await bus.execute('noteType.update', { noteTypeId, css: '.a{color:red}\n.b{color:red}' })
    const edits = [
      { find: '.b{color:red}', replace: '.b{color:$&}' },
      { template: 'Region', find: '{{Capital}}', replace: '<b>{{Capital}}</b>' },
    ]
    const { proposalId } = await propose('noteType.update', { noteTypeId, edits })
    const { items } = await bus.query('proposal.get', { proposalId })
    expect(items[0]!.params).toEqual({ noteTypeId, edits })
    await bus.execute('proposal.apply', { proposalId })
    expect(await bus.query('noteType.get', { noteTypeId })).toMatchObject({
      css: '.a{color:red}\n.b{color:$&}',
      templates: expect.arrayContaining([
        expect.objectContaining({ name: 'Region', front: '<b>{{Capital}}</b>' }),
      ]),
    })
    expect(
      await bus.execute('noteType.update', { noteTypeId, edits: edits.slice(1) }),
    ).toMatchObject({
      restyled: 0,
    })
    for (const [find, says] of [
      ['color:', '2 times'],
      ['.c', 'not in'],
    ] as const)
      await expect(
        propose('noteType.update', { noteTypeId, edits: [{ find, replace: 'red' }] }),
      ).rejects.toMatchObject({ message: expect.stringContaining(says) })
  })

  test('a file no one sent is a problem, wherever it is named', async () => {
    const { bus, batch, propose, noteTypeId } = await library()
    const { proposalId } = await batch([
      region('![](gone.png)', 'Paris'),
      region('`![](code.png)`', 'x'),
    ])
    await propose(
      'noteType.update',
      {
        noteTypeId,
        templates: [{ template: 'Region', front: '<img src="blank.svg">{{Capital}}' }],
      },
      proposalId,
    )
    const { problems } = await bus.query('card.preview.get', { proposalId })
    expect(problems).toMatchObject([
      { problem: expect.stringContaining('gone.png'), noteIds: [expect.any(String)] },
      { problem: expect.stringContaining('blank.svg'), template: 'Region', cards: 2 },
    ])
  })

  test('a card brings only what it shows', async () => {
    const { bus, deckId, propose } = await library()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Private',
      fields: [{ name: 'Shown' }, { name: 'Private' }],
      templates: [
        { name: 'T', front: '{{Shown}}', back: 'Tags, Deck' },
        { name: 'Other', front: '{{Private}} other', back: '{{Tags}} {{Deck}}' },
      ],
    })
    const { proposalId } = await propose('note.create', {
      deckId,
      noteTypeId,
      fields: { Shown: 'a', Private: 'secret' },
      tags: ['hidden'],
    })
    const { cards } = await bus.query('card.preview.get', { proposalId })
    expect(JSON.stringify(cards[0]!.face)).not.toMatch(/secret|hidden|Europe|other/)
    expect(JSON.stringify(cards[1]!.face)).toMatch(/secret.*hidden.*Europe/)
  })

  test('a card with a problem is shown before the others, and unknown notes are told', async () => {
    const { bus, deckId, propose, batch } = await library()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Eight',
      fields: [{ name: 'Name' }],
      templates: Array.from({ length: 8 }, (_, i) => ({
        name: `T${i}`,
        front: `{{Name}}${i}`,
        back: i === 7 ? '{{FrontSide}}' : 'b',
      })),
    })
    const eight = await propose('note.create', {
      deckId,
      noteTypeId,
      fields: { Name: 'a' },
      tags: [],
    })
    const { cards } = await bus.query('card.preview.get', { proposalId: eight.proposalId })
    expect(cards.map(({ card }) => card)).toContain('T7')
    const { proposalId, result } = await batch([region('France', 'Paris')])
    expect(
      await bus.query('card.preview.get', { proposalId, noteIds: ['nobody', result.noteIds[0]!] }),
    ).toMatchObject({ notFound: ['nobody'], cardsRead: 2 })
  })

  test('a deck that is only proposed is refused, naming the way', async () => {
    const { bus } = await library()
    await expect(bus.query('card.preview.get', { deckId: 'nowhere' })).rejects.toThrow('proposalId')
    await expect(bus.query('card.preview.get', {})).rejects.toThrow('Invalid params')
  })
})
