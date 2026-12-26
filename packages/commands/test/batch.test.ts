import { createUuidV7Ids } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { mcpTools } from '../src/index.ts'
import { createTestApp } from '../src/testing/index.ts'
import { seed } from './fixture.ts'

async function library() {
  const app = createTestApp({ ids: createUuidV7Ids() })
  const ids = await seed(app)
  const batch = async (params: unknown, options: Record<string, unknown> = {}) => {
    const outcome = await app.bus.call('mcp', 'note.batch.write', params, options)
    if (outcome.status !== 'proposed') throw new Error('expected a proposal')
    return outcome as typeof outcome & { result: Record<string, unknown> & { noteIds: string[] } }
  }
  const refusal = (params: unknown, options: Record<string, unknown> = {}) =>
    app.bus.call('mcp', 'note.batch.write', params, options).then(
      () => {
        throw new Error('expected a refusal')
      },
      (error: { message: string; issues: string[] }) => error,
    )
  return { ...app, ids, batch, refusal }
}

const basic = (front: string, more: object = {}) => ({
  fields: { Front: front, Back: 'A' },
  ...more,
})

describe('note.batch.write', () => {
  test('an agent searches the cards a pending proposal makes, as if it were applied', async () => {
    const { bus, batch } = await library()
    const before = await bus.query('card.count', { query: '' })
    const { proposalId } = await batch({
      deck: 'Europe::France',
      noteTypeId: 'basic',
      notes: [basic('Bretagne?'), basic('Corse?')],
    })
    const mcp = mcpTools()
    const read = async (name: string, input: object) => {
      const { content } = await mcp.run(bus, name, input, 'Claude')
      return JSON.parse(content) as { total: number; cards: { deck: string; front: string }[] }
    }
    expect(await read('card_search', { query: `proposal:${proposalId} Corse` })).toMatchObject({
      total: 1,
      cards: [{ deck: 'Europe::France', front: 'Corse?' }],
    })
    expect(await read('card_count', { query: 'deck:Europe', proposalId })).toBe(2)
    expect(await read('card_count', { query: '', proposalId })).toBe(before + 2)
    expect(
      await read('card_groups_count', { query: '', groupBy: 'deck', proposalId }),
    ).toMatchObject({ total: before + 2 })
    expect(await bus.query('card.count', { query: '' })).toBe(before)
    expect(await bus.query('card.count', { query: `proposal:${proposalId}` })).toBe(0)

    const suspended = await bus.call('mcp', 'card.suspend', { query: 'deck:Biology' })
    if (suspended.status !== 'proposed') throw new Error('expected a proposal')
    expect(
      await read('card_count', { query: `proposal:${suspended.proposalId} is:suspended` }),
    ).toBe(0)
    expect(
      await read('card_count', { query: 'is:suspended', proposalId: suspended.proposalId }),
    ).toBeGreaterThan(0)
  })

  test('an agent sees at a glance what each proposal makes, and its top-level decks', async () => {
    const { bus, batch } = await library()
    const { proposalId } = await batch({
      deck: 'Europe::France',
      noteTypeId: 'basic',
      notes: [basic('Bretagne?')],
    })
    expect(await bus.query('proposal.list', {})).toMatchObject([{ newDecks: ['Europe'], notes: 1 }])
    await bus.execute('proposal.apply', { proposalId })
    const { content } = await mcpTools().run(bus, 'deck_list', { topLevel: true }, 'Claude')
    expect(JSON.parse(content)).toMatchObject([
      { path: 'Biology', cards: 3 },
      { path: 'Chemistry' },
      { path: 'Europe', cards: 1 },
    ])
  })

  test('corrections to what a proposal makes show in it, and apply with it', async () => {
    const { bus, store, batch, ids } = await library()
    const typed = await bus.call('mcp', 'noteType.create', {
      name: 'Painting',
      fields: [{ name: 'Title' }, { name: 'Artist' }],
      templates: [{ name: 'Artist', front: '{{Title}}', back: '{{Artist}}' }],
    })
    if (typed.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = typed
    const { noteTypeId } = typed.result as { noteTypeId: string }
    const written = await batch(
      {
        deck: 'Art',
        noteTypeId,
        notes: [
          { fields: { Title: 'Guernica', Artist: 'Picaso' } },
          { fields: { Title: 'Olympia', Artist: 'Manet' } },
        ],
      },
      { proposalId },
    )
    const [guernica, olympia] = written.result.noteIds as [string, string]
    await bus.call('mcp', 'noteType.field.add', { noteTypeId, name: 'Museum' }, { proposalId })
    await batch(
      {
        notes: [
          { noteId: guernica, fields: { Artist: 'Picasso', Museum: 'Reina Sofía' } },
          { noteId: ids.notes.krebs, fields: { Front: 'Changed' } },
        ],
      },
      { proposalId },
    )

    const seen = async () => {
      const impact = await bus.query('proposal.impact.get', { proposalId })
      const of = (id: string) => {
        const item = impact.proposal.items.find(
          ({ commandId, params }) =>
            commandId === 'note.create' && (params as { noteId: string }).noteId === id,
        )!
        return impact.items.find(({ itemId }) => itemId === item.itemId)!
      }
      return { impact, of }
    }
    const { impact, of } = await seen()
    expect(impact.items.map(({ commandId }) => commandId)).toEqual([
      'noteType.create',
      'deck.create',
      'note.create',
      'note.create',
      'note.update',
    ])
    expect(of(guernica).note!.after).toEqual(['Guernica', 'Picasso', 'Reina Sofía'])
    expect(of(guernica).merged).toHaveLength(1)
    expect(of(olympia).merged).toEqual([])
    expect(impact.decks.find(({ name }) => name === 'Art')).toMatchObject({
      cards: 2,
      corrected: [],
    })

    const whole = { proposalId, itemIds: [of(guernica).itemId, ...of(guernica).merged] }
    await bus.execute('proposal.item.reject', whole)
    const left = await seen()
    expect(left.of(guernica)).toMatchObject({ status: 'rejected', merged: whole.itemIds.slice(1) })
    await bus.execute('proposal.item.accept', whole)
    await bus.execute('proposal.apply', { proposalId })
    const note = (await store.get('notes', guernica))!
    expect(Object.values(note.fields)).toEqual(['Guernica', 'Picasso', 'Reina Sofía'])
    expect((await seen()).of(guernica).note!.after).toEqual(['Guernica', 'Picasso', 'Reina Sofía'])
  })

  test('a note type and a note corrected before they are accepted show and count as they end up', async () => {
    const { bus, store, batch } = await library()
    const type = {
      name: 'Painting',
      fields: [{ name: 'Title' }, { name: 'Artist' }],
      templates: [
        { name: 'Artist', front: '{{Title}}', back: '{{Artist}}' },
        { name: 'Title', front: '{{Artist}}', back: '{{Title}}' },
      ],
    }
    const made = await bus.call('mcp', 'noteType.create', type)
    if (made.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = made
    const { noteTypeId } = made.result as { noteTypeId: string }
    const { result } = await batch(
      { deck: 'Art', noteTypeId, notes: [{ fields: { Title: 'Olympia', Artist: 'Manet' } }] },
      { proposalId },
    )
    const noteId = result.noteIds[0]!
    await batch({ notes: [{ noteId, fields: { Artist: '' } }] }, { proposalId })
    await bus.call('mcp', 'noteType.rename', { noteTypeId, name: 'Artwork' }, { proposalId })
    await bus.call('mcp', 'noteType.update', { noteTypeId, css: '.agent{}' }, { proposalId })

    const seen = await bus.query('proposal.impact.get', { proposalId })
    expect(seen.items[0]).toMatchObject({ value: { before: null, after: 'Artwork' } })
    expect(seen.items[0]!.merged).toHaveLength(2)
    expect(seen.decks).toMatchObject([{ name: 'Art', cards: 1 }])

    const own = await bus.execute('noteType.create', { ...type, css: '.mine{}' })
    const beside = await bus.query('proposal.impact.get', { proposalId })
    expect(beside.items[0]!.merged).toEqual([])
    expect(beside.items.map(({ commandId }) => commandId)).toContain('noteType.update')
    expect((await store.get('noteTypes', own.noteTypeId))!.css).toBe('.mine{}')
  })

  test('each field of a corrected note is edited where it was last written', async () => {
    const { bus, store, batch } = await library()
    const made = await bus.call('mcp', 'noteType.create', {
      name: 'Painting',
      fields: [{ name: 'Title' }, { name: 'Artist' }],
      templates: [{ name: 'Artist', front: '{{Title}}', back: '{{Artist}}' }],
    })
    if (made.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = made
    const { noteTypeId } = made.result as { noteTypeId: string }
    const { result } = await batch(
      { deck: 'Art', noteTypeId, notes: [{ fields: { Title: 'Olimpia', Artist: 'Monet' } }] },
      { proposalId },
    )
    const noteId = result.noteIds[0]!
    await batch({ notes: [{ noteId, fields: { title: 'Olympia' } }] }, { proposalId })
    const change = { noteTypeId, field: 'Artist', name: 'Painter' }
    await bus.call('mcp', 'noteType.field.rename', change, { proposalId })
    await batch({ notes: [{ noteId, fields: { Painter: 'Manet' } }] }, { proposalId })

    const noteShown = async () => {
      const impact = await bus.query('proposal.impact.get', { proposalId })
      return { ...impact, item: impact.items.find((item) => item.commandId === 'note.create')! }
    }
    const { item: shown, proposal } = await noteShown()
    const whole = { proposalId, itemIds: [shown.itemId, ...shown.merged] }
    await bus.execute('proposal.item.reject', whole)
    expect((await noteShown()).item).toMatchObject({ status: 'rejected', merged: shown.merged })
    await bus.execute('proposal.item.accept', whole)

    const { fields } = shown.note!
    expect(fields.map(({ name, value }) => [name, value])).toEqual([
      ['Title', 'Olympia'],
      ['Painter', 'Manet'],
    ])
    for (const { itemId, key, name } of fields) {
      const { params } = proposal.items.find((item) => item.itemId === itemId)!
      const patch = { fields: { ...(params as { fields: object }).fields, [key]: `My ${name}` } }
      await bus.execute('proposal.item.update', { proposalId, itemId, patch })
    }
    await bus.execute('proposal.apply', { proposalId })
    expect(Object.values((await store.get('notes', noteId))!.fields)).toEqual([
      'My Title',
      'My Painter',
    ])
  })

  test('a batch past what a proposal holds is refused early, and lets other work run', async () => {
    const { batch, refusal } = await library()
    const long = 'x'.repeat(40_000)
    let ran = 0
    const timers = globalThis as unknown as {
      setInterval(tick: () => void, ms: number): number
      clearInterval(timer: number): void
    }
    const timer = timers.setInterval(() => ran++, 0)
    const { message } = await refusal({
      deck: 'Europe',
      noteTypeId: 'basic',
      notes: Array.from({ length: 1000 }, (_, i) => basic(`${i} ${long}`)),
    })
    expect(message).toContain('24 MB')
    expect(ran).toBeGreaterThan(0)
    ran = 0
    const list = '- a\n'.repeat(2500)
    await batch({
      deck: 'Europe',
      noteTypeId: 'basic',
      notes: Array.from({ length: 6 }, (_, i) => ({ fields: { Front: `${i}?`, Back: list } })),
    })
    timers.clearInterval(timer)
    expect(ran).toBeGreaterThan(0)
  })

  test('a field too long to show is refused, unless the user wrote it', async () => {
    const { bus, ids, batch, refusal } = await library()
    const long = 'word '.repeat(12_000)
    const deck = { deck: 'Europe', noteTypeId: 'basic' }
    const { issues } = await refusal({ ...deck, notes: [basic('Short'), basic(long)] })
    expect(issues).toEqual([expect.stringMatching(/^notes\.1: Front.*50,000/)])

    await bus.execute('note.update', { noteId: ids.notes.krebs, fields: { Back: long } })
    const notes = [{ noteId: ids.notes.krebs, fields: { Front: 'Corrected' } }]
    expect((await batch({ notes })).result).toMatchObject({ changed: 1 })
  })

  test('a deck the user left out is not made again by its path', async () => {
    const { bus, batch, refusal } = await library()
    const deck = { deck: 'Europe::France', noteTypeId: 'basic' }
    const { proposalId } = await batch({ ...deck, notes: [basic('Bretagne?')] })
    const { items } = await bus.query('proposal.get', { proposalId })
    await bus.execute('proposal.item.reject', { proposalId, itemId: items[0]!.itemId })
    const { message } = await refusal({ ...deck, notes: [basic('Corse?')] }, { proposalId })
    expect(message).toContain('The user left out')
  })

  test('a long proposal is read briefly, a page of the size asked for', async () => {
    const { bus, batch } = await library()
    const { proposalId } = await batch({
      deck: 'Europe',
      noteTypeId: 'basic',
      notes: Array.from({ length: 9 }, (_, i) => basic(`Region ${i}?`)),
    })
    const { content } = await mcpTools().run(
      bus,
      'proposal_get',
      { proposalId, limit: 3, brief: true },
      'Claude',
    )
    expect(JSON.parse(content)).toMatchObject({ total: 10, nextCursor: '3' })
    expect(JSON.parse(content).items).toEqual([
      { itemId: expect.any(String), commandId: 'deck.create', status: 'included', text: 'Europe' },
      ...['Region 0?', 'Region 1?'].map((text) => ({
        itemId: expect.any(String),
        commandId: 'note.create',
        status: 'included',
        noteId: expect.any(String),
        text,
      })),
    ])
  })

  test('a brief change names its note, also when only its picture is corrected', async () => {
    const { bus, batch } = await library()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Bird',
      fields: [{ name: 'Photo' }, { name: 'Name' }],
      templates: [{ name: 'Card', front: '{{Photo}}', back: '{{Name}}' }],
    })
    const photo = (address: string) => `![](https://example.org/${address}.jpg)`
    const fields = { Photo: photo('wren'), Name: 'Wren' }
    const { proposalId, result } = await batch({ deck: 'Birds', noteTypeId, notes: [{ fields }] })
    await batch(
      { notes: [{ noteId: result.noteIds[0], fields: { Photo: photo('clearer') } }] },
      { proposalId },
    )
    const read = { proposalId, brief: true }
    const { content } = await mcpTools().run(bus, 'proposal_get', read, 'Claude')
    const { items } = JSON.parse(content) as { items: { noteId?: string; text: string }[] }
    const texts = items.filter(({ noteId }) => noteId).map(({ text }) => text)
    expect(new Set(texts)).toEqual(new Set(['Wren']))
  })

  test('a note names its deck by path, and the missing ones are proposed once with it', async () => {
    const { bus, batch, refusal, ids } = await library()
    const { deckId: europe } = await bus.execute('deck.create', { name: 'Europe', color: 'rose' })
    const params = {
      deck: 'Europe::France',
      noteTypeId: 'basic',
      notes: [
        basic('Bretagne?'),
        basic('Bayern?', { deck: 'europe::Germany::South' }),
        basic('Normandie?', { deck: 'EUROPE::france' }),
        basic('Cell?', { deckId: ids.decks.biology }),
      ],
    }
    const { proposalId, itemId, result } = await batch(params, { requestId: 'a' })
    expect(result).toMatchObject({ decksAdded: 3, added: 4, cards: 4 })
    expect(result.noteIds).toHaveLength(4)
    expect(await batch(params, { requestId: 'a' })).toMatchObject({
      proposalId,
      itemId,
      result: { decksAdded: 3, added: 4, noteIds: result.noteIds },
    })

    const again = await batch(
      { deck: 'Europe::France', noteTypeId: 'basic', notes: [basic('Corse?')] },
      { proposalId },
    )
    expect(again.result).not.toHaveProperty('decksAdded')
    await expect(
      bus.call('mcp', 'proposal.item.withdraw', { proposalId, itemId }),
    ).rejects.toMatchObject({ code: 'failed' })

    await bus.execute('proposal.apply', { proposalId })
    expect(await bus.query('card.count', { query: 'deck:Europe::France' })).toBe(3)
    expect(await bus.query('card.count', { query: 'deck:Europe::Germany::South' })).toBe(1)
    expect((await bus.query('deck.list')).find(({ id }) => id === europe)).toMatchObject({
      children: [{ name: 'France', color: 'rose' }, { name: 'Germany' }],
    })

    const both = { ...params, notes: [basic('One?', { deckId: europe, deck: 'Europe' })] }
    expect(JSON.stringify(await refusal(both))).toContain('deckId')
  })

  test('a batch run at once makes the decks it names', async () => {
    const { bus } = await library()
    const notes = [basic('Bretagne?'), basic('Corse?')]
    expect(
      await bus.execute('note.batch.write', { deck: 'Europe::France', noteTypeId: 'basic', notes }),
    ).toMatchObject({ decksAdded: 2, added: 2, cards: 2 })
    expect(await bus.query('card.count', { query: 'deck:Europe::France' })).toBe(2)
  })

  test('a later change finds the cards the batch makes, and a run of its items is withdrawn at once', async () => {
    const { bus, ids, batch } = await library()
    const tagged = await bus.call('mcp', 'note.tags.update', { query: '', add: ['kept'] })
    if (tagged.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = tagged
    const notes = Array.from({ length: 60 }, (_, i) => basic(`Region ${i}?`))
    const deckId = ids.decks.chemistry
    const made = await batch({ deckId, noteTypeId: 'basic', notes }, { proposalId })
    expect(made.items).toBe(60)

    const query = `proposal:${proposalId}/${made.itemId}`
    const move = { query, deckId: ids.decks.biology }
    const moved = await bus.call('mcp', 'card.move', move, { proposalId })
    if (moved.status !== 'proposed') throw new Error('expected a proposal')
    const withdraw = (itemId: string, lastItemId?: string) =>
      bus.call('mcp', 'proposal.item.withdraw', { proposalId, itemId, lastItemId })
    await expect(withdraw(made.itemId, made.lastItemId)).rejects.toMatchObject({ code: 'failed' })
    await expect(withdraw(made.lastItemId!, made.itemId)).rejects.toMatchObject({
      code: 'invalidParams',
    })
    await withdraw(moved.itemId)
    expect(await withdraw(made.itemId, made.lastItemId)).toMatchObject({
      result: { withdrawn: 60, remaining: 1 },
    })
    const { items } = await bus.query('proposal.get', { proposalId })
    expect(items).toMatchObject([{ itemId: tagged.itemId }])
  })

  test('a batch becomes one item per note, applied and undone together', async () => {
    const { bus, store, batch } = await library()
    const deckId = '0193a4b0-0000-7000-8000-000000000001'
    const deck = await bus.call('mcp', 'deck.create', { name: 'Europe', color: 'green', deckId })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')

    const { proposalId, result } = await batch(
      {
        deckId,
        noteTypeId: 'basic',
        tags: ['geography'],
        notes: [basic('France?'), basic('Spain?', { tags: ['iberia'] }), basic('Italy?')],
      },
      { proposalId: deck.proposalId },
    )

    expect(proposalId).toBe(deck.proposalId)
    expect(result).toMatchObject({ added: 3, changed: 0, unchanged: 0, cards: 3, cardsRemoved: 0 })
    const { items } = await bus.query('proposal.get', { proposalId })
    expect(items.map((item) => item.commandId)).toEqual([
      'deck.create',
      'note.create',
      'note.create',
      'note.create',
    ])
    expect(await bus.query('card.count', { query: 'deck:Europe' })).toBe(0)
    await bus.execute('proposal.apply', { proposalId })
    expect(await bus.query('card.count', { query: 'deck:Europe' })).toBe(3)
    expect(await bus.query('card.count', { query: 'deck:Europe tag:iberia' })).toBe(1)
    expect(await bus.query('card.count', { query: 'deck:Europe tag:geography' })).toBe(2)
    for (const noteId of result.noteIds)
      expect(await store.get('notes', noteId)).toMatchObject({ deleted: false })
    await bus.execute('app.undo')
    expect(await bus.query('card.count', { query: '' })).toBe(5)
  })

  test('a batch adds and corrects, leaving out what is already right', async () => {
    const { bus, ids, batch } = await library()

    const { proposalId, result } = await batch({
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      notes: [
        { noteId: ids.notes.krebs, fields: { Back: '3 NADH' } },
        basic('What is a base?'),
        { noteId: ids.notes.acid, fields: { back: '7' } },
      ],
    })

    expect(result).toMatchObject({ added: 1, changed: 1, unchanged: 1, cards: 1, cardsRemoved: 0 })
    expect(result.noteIds).toHaveLength(3)
    expect(result.noteIds[0]).toBe(ids.notes.krebs)
    expect(result.noteIds[2]).toBe(ids.notes.acid)
    expect((await bus.query('proposal.get', { proposalId })).items).toHaveLength(2)
    await bus.execute('proposal.apply', { proposalId })
    const face = await bus.query('card.face.get', { cardId: ids.cards.krebs })
    expect(Object.values(face!.note.fields)).toContain('3 NADH')
  })

  test('every problem is listed by its place, and nothing is proposed', async () => {
    const { bus, ids, refusal } = await library()
    const deckId = ids.decks.chemistry

    const { issues } = await refusal({
      noteTypeId: 'basic',
      notes: [
        basic('no deck'),
        { deckId, fields: { Fronte: 'x' } },
        basic('fine', { deckId }),
        { noteId: 'nope', fields: { Front: 'x' } },
        { noteId: ids.notes.krebs, fields: { Back: 'x' }, tags: ['a'] },
        { noteId: ids.notes.acid, fields: { Back: 'x' } },
        { noteId: ids.notes.acid, fields: { Back: 'y' } },
        { deckId, noteTypeId: 'cloze', fields: { Text: '{{c1::a}} and {{c2::b' } },
      ],
    })

    const at = (i: number) => issues.filter((issue) => issue.startsWith(`notes.${i}:`)).join()
    expect(at(0)).toContain('deckId')
    expect(at(1)).toContain('no field "Fronte"')
    expect(at(2)).toBe('')
    expect(at(3)).toContain('No note nope')
    expect(at(4)).toContain('note.tags.update')
    expect(at(5)).toBe('')
    expect(at(6)).toContain('notes.5')
    expect(at(7)).toContain('c2')
    expect(await bus.query('proposal.list', {})).toEqual([])
  })

  test('a correction is refused only for a problem it brings', async () => {
    const { bus, ids, batch, refusal } = await library()
    const { noteId } = await bus.execute('note.create', {
      deckId: ids.decks.molecular,
      noteTypeId: 'cloze',
      fields: { Text: '{{c1::a}} and {{c2::b', 'Back Extra': '' },
      tags: [],
    })

    const extra = { notes: [{ noteId, fields: { 'Back Extra': 'more' } }] }
    expect((await batch(extra)).result).toMatchObject({ changed: 1 })
    const worse = await refusal({
      notes: [{ noteId, fields: { 'Back Extra': '', Text: '{{c1::a}} {{c3::b' } }],
    })
    expect(worse.issues.join()).toContain('c3')
  })

  test('a correction says how many cards it removes', async () => {
    const { ids, batch } = await library()

    const { result } = await batch({
      notes: [{ noteId: ids.notes.cloze, fields: { Text: 'The {{c1::mitochondrion}}.' } }],
    })

    expect(result).toMatchObject({ changed: 1, cards: 0, cardsRemoved: 1 })
  })

  test('a retried batch answers with the first, applied or not', async () => {
    const { bus, ids, batch } = await library()
    const params = {
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      notes: [
        basic('One?'),
        { noteId: ids.notes.krebs, fields: { Back: '3 NADH' } },
        basic('Two?'),
      ],
    }
    const first = await batch(params, { requestId: 'a' })

    const { notes, ...shared } = params
    const again = await batch({ notes, ...shared }, { requestId: 'a' })
    expect(again.proposalId).toBe(first.proposalId)
    expect(again.result).toMatchObject({ noteIds: first.result.noteIds, added: 2, changed: 1 })
    await bus.execute('proposal.apply', { proposalId: first.proposalId })
    const later = await batch(params, { requestId: 'a' })
    expect(later).toMatchObject({ proposalId: first.proposalId, closed: 'applied' })
    expect(later.result.noteIds).toEqual(first.result.noteIds)
    expect(await bus.query('proposal.list', { status: 'pending' })).toEqual([])
  })

  test('a request id used for another change is refused', async () => {
    const { bus, ids, batch, refusal } = await library()
    const shared = { deckId: ids.decks.chemistry, noteTypeId: 'basic' }
    await batch({ ...shared, notes: [basic('One?')] }, { requestId: 'a' })

    const more = await refusal({ ...shared, notes: [basic('A?'), basic('B?')] }, { requestId: 'a' })
    expect(more.message).toContain('another change')
    await expect(
      bus.call('mcp', 'card.flag', { cardIds: [ids.cards.krebs], flag: 'red' }, { requestId: 'a' }),
    ).rejects.toMatchObject({ message: expect.stringContaining('another change') as string })
  })

  test('the user can run a batch too, all or nothing, in one undo step', async () => {
    const { bus, ids } = await library()
    const shared = { deckId: ids.decks.chemistry, noteTypeId: 'basic' }

    await expect(
      bus.execute('note.batch.write', { ...shared, notes: [basic('A?'), { fields: { No: 'x' } }] }),
    ).rejects.toMatchObject({ issues: [expect.stringContaining('notes.1')] })
    expect(await bus.query('card.count', { query: '' })).toBe(5)
    await bus.execute('note.batch.write', { ...shared, notes: [basic('A?'), basic('B?')] })
    expect(await bus.query('card.count', { query: '' })).toBe(7)
    await bus.execute('app.undo')
    expect(await bus.query('card.count', { query: '' })).toBe(5)
  })

  test('a batch of 60 notes answers an agent with counts, not ids', async () => {
    const { bus, ids } = await library()
    const notes = (n: number) => Array.from({ length: n }, (_, i) => basic(`Q${i}?`))
    const shared = { deckId: ids.decks.chemistry, noteTypeId: 'basic' }

    const few = await mcpTools().run(bus, 'note_batch_write', { ...shared, notes: notes(2) })
    const many = await mcpTools().run(bus, 'note_batch_write', { ...shared, notes: notes(60) })

    expect(few.content).toContain('noteIds')
    expect(many.content).not.toContain('noteIds')
    expect(many.content).toContain('"added":60')
  })
})

describe('a proposal by deck', () => {
  const BIRDS = '0193a4b0-0000-7000-8000-000000000001'
  const FISH = '0193a4b0-0000-7000-8000-000000000002'

  async function twoDecks() {
    const app = await library()
    const { bus, ids, batch } = app
    const first = await bus.call('mcp', 'deck.create', {
      name: 'Birds',
      color: 'rose',
      deckId: BIRDS,
    })
    if (first.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = first
    await bus.call(
      'mcp',
      'deck.create',
      { name: 'Fish', color: 'blue', deckId: FISH },
      { proposalId },
    )
    await batch(
      {
        noteTypeId: 'basic',
        notes: [
          basic('Owl?', { deckId: BIRDS }),
          basic('Carp?', { deckId: FISH }),
          basic('Wren?', { deckId: BIRDS }),
          basic('Salt?', { deckId: ids.decks.chemistry }),
          { noteId: ids.notes.krebs, fields: { Back: '3 NADH' } },
        ],
      },
      { proposalId },
    )
    const itemIds = (await bus.query('proposal.get', { proposalId })).items.map((i) => i.itemId)
    return { ...app, proposalId, itemIds }
  }

  test('a deck and its notes are left out and put back in one step', async () => {
    const { bus, proposalId, itemIds } = await twoDecks()
    const birds = [itemIds[0]!, itemIds[2]!, itemIds[4]!]
    const included = async () =>
      (await bus.query('proposal.get', { proposalId })).items
        .filter((item) => item.status === 'accepted')
        .map((item) => item.itemId)

    await bus.execute('proposal.item.reject', { proposalId, itemIds: birds })
    expect(await included()).toEqual(itemIds.filter((id) => !birds.includes(id)))
    await bus.execute('proposal.item.accept', { proposalId, itemIds: birds })
    expect(await included()).toEqual(itemIds)
    await bus.execute('proposal.item.reject', { proposalId, itemIds: birds })
    await bus.execute('proposal.item.accept', { proposalId, itemIds: [itemIds[2]!] })
    expect(await included()).not.toContain(itemIds[4])
    expect(await included()).toContain(itemIds[0])
  })

  test('notes are grouped by the deck their cards land in', async () => {
    const { bus, ids, proposalId, itemIds } = await twoDecks()

    const { decks } = await bus.query('proposal.impact.get', { proposalId })

    expect(decks).toMatchObject([
      {
        deckId: BIRDS,
        itemId: itemIds[0],
        name: 'Birds',
        cards: 2,
        added: [itemIds[2], itemIds[4]],
      },
      { deckId: FISH, itemId: itemIds[1], name: 'Fish', cards: 1, added: [itemIds[3]] },
      {
        deckId: ids.decks.chemistry,
        itemId: null,
        name: 'Chemistry',
        existingCards: 2,
        cards: 1,
        added: [itemIds[5]],
      },
      { deckId: ids.decks.molecular, itemId: null, added: [], corrected: [itemIds[6]] },
    ])
    await bus.execute('proposal.apply', { proposalId })
    const applied = await bus.query('proposal.impact.get', { proposalId })
    expect(applied.decks.map((deck) => [deck.deckId, deck.itemId, deck.added.length])).toEqual(
      decks.map((deck) => [deck.deckId, deck.itemId, deck.added.length]),
    )
  })

  test('notes for a proposed deck that already exists show under that deck', async () => {
    const { bus, ids, batch } = await library()
    const deck = await bus.call('mcp', 'deck.create', {
      name: 'Chemistry',
      color: 'rose',
      deckId: BIRDS,
    })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = deck
    await batch({ deckId: BIRDS, noteTypeId: 'basic', notes: [basic('Salt?')] }, { proposalId })

    expect((await bus.query('proposal.impact.get', { proposalId })).decks).toMatchObject([
      {
        deckId: ids.decks.chemistry,
        itemId: deck.itemId,
        new: false,
        name: 'Chemistry',
        existingCards: 2,
        cards: 1,
      },
    ])
  })

  test('a small proposal for a deck that exists has no deck sections', async () => {
    const { bus, ids, batch } = await library()
    const sections = async (n: number) => {
      const { proposalId } = await batch({
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        notes: Array.from({ length: n }, (_, i) => basic(`Q${i}?`)),
      })
      return (await bus.query('proposal.impact.get', { proposalId })).decks.length
    }

    expect(await sections(10)).toBe(0)
    expect(await sections(11)).toBe(1)
  })

  test('a correction shows the fields it changes and the cards it removes', async () => {
    const { bus, ids, batch } = await library()
    const { proposalId } = await batch({
      notes: [
        { noteId: ids.notes.krebs, fields: { Back: '3 NADH' } },
        { noteId: ids.notes.cloze, fields: { Text: 'The {{c1::mitochondrion}}.' } },
      ],
    })

    const { items } = await bus.query('proposal.impact.get', { proposalId })

    expect(items[0]!.note).toMatchObject({
      changed: [{ name: 'Back', before: '3 NADH, 1 FADH2, 1 GTP', after: '3 NADH' }],
      cardsRemoved: 0,
    })
    expect(items[1]!.note).toMatchObject({ changed: [{ name: 'Text' }], cardsRemoved: 1 })
  })

  test('an agent pages through a big proposal', async () => {
    const { bus, ids, batch } = await library()
    const { proposalId } = await batch({
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      notes: Array.from({ length: 120 }, (_, i) => basic(`Q${i}?`)),
    })
    const read = async (cursor?: string) =>
      JSON.parse(
        (await mcpTools().run(bus, 'proposal_get', { proposalId, ...(cursor ? { cursor } : {}) }))
          .content,
      ) as { items: { itemId: string }[]; total: number; nextCursor?: string }

    const seen = new Set<string>()
    let page = await read()
    expect(page.total).toBe(120)
    for (;;) {
      for (const item of page.items) seen.add(item.itemId)
      if (!page.nextCursor) break
      page = await read(page.nextCursor)
    }
    expect(seen.size).toBe(120)
  })
})

describe('a batch and the deck proposed for it', () => {
  const DECK = '0193a4b0-0000-7000-8000-000000000001'
  const OTHER = '0193a4b0-0000-7000-8000-000000000002'

  async function proposing(name: string) {
    const app = await library()
    const deck = await app.bus.call('mcp', 'deck.create', { name, color: 'rose', deckId: DECK })
    if (deck.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId, itemId } = deck
    const into = { deckId: DECK, noteTypeId: 'basic', notes: [basic('Owl?'), basic('Wren?')] }
    const decks = async () => (await app.bus.query('proposal.impact.get', { proposalId })).decks
    return { ...app, proposalId, itemId, into, decks }
  }

  test('its notes follow the deck as a single note does, whatever happens before applying', async () => {
    const { bus, ids, batch, proposalId, itemId, into } = await proposing('Chemistry')
    await batch(into, { proposalId })
    await bus.call(
      'mcp',
      'note.create',
      { deckId: DECK, noteTypeId: 'basic', fields: { Front: 'One?', Back: 'A' }, tags: [] },
      { proposalId },
    )
    const statuses = async () =>
      (await bus.query('proposal.get', { proposalId })).items.map((item) => item.status)

    await bus.execute('proposal.item.reject', { proposalId, itemId })
    expect(await statuses()).toEqual(['rejected', 'rejected', 'rejected', 'rejected'])
    await bus.execute('proposal.item.accept', {
      proposalId,
      itemIds: (await bus.query('proposal.get', { proposalId })).items.map((item) => item.itemId),
    })
    await bus.execute('deck.rename', { deckId: ids.decks.chemistry, name: 'Old chemistry' })
    await bus.execute('proposal.apply', { proposalId })
    expect(await bus.query('card.count', { query: 'deck:Chemistry' })).toBe(3)
  })

  test('a deck proposed by its path is one section, its parent named', async () => {
    const { bus, batch, proposalId, itemId, into, decks } = await proposing('Geography::Europe')
    await batch(into, { proposalId })

    const section = { deckId: DECK, itemId, new: true, name: 'Europe', parent: 'Geography' }
    expect(await decks()).toMatchObject([
      { ...section, proposedName: 'Geography::Europe', cards: 2 },
    ])
    await bus.execute('proposal.apply', { proposalId })
    expect(await decks()).toMatchObject([section])
  })

  test('a deck left out of an applied proposal, or deleted since, keeps its name', async () => {
    const { bus, batch, proposalId, itemId, into, decks } = await proposing('Birds')
    await batch(into, { proposalId })
    await bus.call(
      'mcp',
      'deck.create',
      { name: 'Fish', color: 'blue', deckId: OTHER },
      { proposalId },
    )
    await bus.execute('proposal.item.reject', { proposalId, itemId })
    await bus.execute('proposal.apply', { proposalId })

    expect(await decks()).toMatchObject([
      { name: 'Birds', new: true },
      { name: 'Fish', new: true },
    ])
    await bus.execute('deck.delete', { deckId: OTHER, cards: 'delete' }, { confirmed: true })
    expect(await decks()).toMatchObject([{ name: 'Birds' }, { name: 'Fish' }])
  })

  test('a batch into a closed proposal, or a deck left out, is told so once', async () => {
    const { bus, refusal, proposalId, itemId, into } = await proposing('Birds')

    await bus.execute('proposal.item.reject', { proposalId, itemId })
    const leftOut = await refusal(into, { proposalId })
    expect(leftOut.message).toContain('left out')
    expect(leftOut.issues).toEqual([])
    await bus.execute('proposal.discard', { proposalId })
    const closed = await refusal(into, { proposalId })
    expect(closed.message).toContain('discarded')
    expect(closed.issues).toEqual([])
  })

  test('a correction to a note of the same proposal is part of that note', async () => {
    const { batch, proposalId, into, decks } = await proposing('Birds')
    const { result } = await batch(into, { proposalId })
    await batch({ notes: [{ noteId: result.noteIds[0], fields: { Back: 'B' } }] }, { proposalId })

    expect((await decks()).map((deck) => [deck.added.length, deck.corrected.length])).toEqual([
      [2, 0],
    ])
  })

  test('a retry says what became of the batch', async () => {
    const { bus, batch, proposalId, into } = await proposing('Birds')
    await batch(into, { proposalId, requestId: 'a' })
    const { items } = await bus.query('proposal.get', { proposalId })
    await bus.execute('proposal.item.reject', { proposalId, itemId: items[1]!.itemId })
    await bus.execute('proposal.apply', { proposalId })

    const { result } = await batch(into, { requestId: 'a' })
    expect(result).toMatchObject({ added: 1, leftOut: 1 })
    expect(result.noteIds[0]).toBeNull()
    expect(result.noteIds[1]).not.toBeNull()
  })

  test('retry ids that only look alike are apart, and refusals name tools', async () => {
    const { bus, ids } = await library()
    const flag = (retryId: string, flag: string) =>
      mcpTools().run(bus, 'card_flag', { cardIds: [ids.cards.krebs], flag, retryId })

    expect((await flag('deck#1', 'red')).error).toBeUndefined()
    expect((await flag('deck', 'blue')).error).toBeUndefined()
    const { content } = await mcpTools().run(bus, 'note_batch_write', {
      notes: [{ noteId: ids.notes.krebs, fields: { Back: 'x' }, tags: ['a'] }],
    })
    expect(content).toContain('note_tags_update')
  })
})
