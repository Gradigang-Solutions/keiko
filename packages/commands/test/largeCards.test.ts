import { createUuidV7Ids } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'

type Field = { name: string; format?: 'markdown' | 'html' }
type Template = { name: string; front: string; back: string }

interface Told {
  problems?: { problem: string; cards?: number }[]
  cardsChecked?: number
}

const filled = (piece: string, length: number, mark = '') =>
  mark + piece.repeat(Math.floor((length - mark.length) / piece.length))

async function library() {
  const app = createTestApp({ ids: createUuidV7Ids() })
  const { deckId } = await app.bus.execute('deck.create', { name: 'Europe', color: 'green' })
  const typeOf = async (fields: Field[], templates: Template[]) =>
    (await app.bus.execute('noteType.create', { name: 'Large', fields, templates })).noteTypeId
  const batch = async (noteTypeId: string, notes: Record<string, string>[], proposalId?: string) =>
    (await app.bus.call(
      'mcp',
      'note.batch.write',
      { deckId, noteTypeId, notes: notes.map((fields) => ({ fields })) },
      proposalId ? { proposalId } : {},
    )) as unknown as { proposalId: string; result: Told & { noteIds: string[] } }
  return { ...app, deckId, typeOf, batch }
}

async function meanwhile<T>(work: () => Promise<T>) {
  const timers = globalThis as unknown as {
    setImmediate(run: () => void): unknown
    clearImmediate(id: unknown): void
  }
  let turns = 0
  let next: unknown
  const turn = () => {
    turns++
    next = timers.setImmediate(turn)
  }
  next = timers.setImmediate(turn)
  try {
    return { made: await work(), turns }
  } finally {
    timers.clearImmediate(next)
  }
}

const TOO_LARGE = /too large to check/i
const LIST = '- a\n'
const TAGS = '<b>a</b> '

describe('cards too large to check', () => {
  test.each([
    ['a field shown 200 times', [{ name: 'Text' }], '{{Text}}'.repeat(200), filled(LIST, 49_000)],
    [
      'a front repeated through a filter',
      [{ name: 'Text' }],
      '{{Text}}',
      filled('**a** ', 49_000),
      '{{hint:FrontSide}}'.repeat(400),
    ],
    ['HTML full of tags', [{ name: 'Text', format: 'html' }], '{{Text}}', filled(TAGS, 490_000)],
  ] satisfies [string, Field[], string, string, string?][])(
    '%s: told, and still read, previewed and added',
    async (_, fields, front, Text, back = 'Back') => {
      const { bus, store, typeOf, batch } = await library()
      const noteTypeId = await typeOf(fields, [{ name: 'Card', front, back }])
      const { proposalId, result } = await batch(noteTypeId, [{ Text }])
      expect(result.problems).toMatchObject([{ problem: expect.stringMatching(TOO_LARGE) }])

      const preview = await bus.query('card.preview.get', { proposalId })
      expect(preview.problems).toMatchObject([{ problem: expect.stringMatching(TOO_LARGE) }])
      expect(preview.cards).toHaveLength(1)
      await bus.execute('proposal.apply', { proposalId })
      const [card] = (await bus.query('card.search', { query: '' })).cards
      expect(card).toMatchObject({ front: expect.stringContaining('a') })
      expect((await store.all('notes')).filter((note) => !note.deleted)).toHaveLength(1)
    },
  )

  test('a drawing of half a million characters is no large card', async () => {
    const { typeOf, batch } = await library()
    const noteTypeId = await typeOf(
      [{ name: 'Shape', format: 'html' }],
      [{ name: 'Card', front: '<svg viewBox="0 0 9 9">{{Shape}}</svg>', back: 'France' }],
    )
    const Shape = `<path d="${filled('M1.23 4.56L7.89 0.12', 490_000)}"/>`
    expect((await batch(noteTypeId, [{ Shape }])).result.problems).toBeUndefined()
  })
})

describe('other work goes on while cards are checked', () => {
  const text = (i: number, length = 20_000) => filled(LIST, length, `![](${i}.png)\n\n`)
  const PLAIN: Template = { name: 'Card', front: '{{A}}', back: 'Back' }
  const named = (n: number) => Array.from({ length: n }, (_, i) => String.fromCodePoint(65 + i))

  test.each([
    ['images in every note', ['A'], [PLAIN], Array.from({ length: 8 }, (_, i) => ({ A: text(i) }))],
    [
      'a note of 10 full fields',
      named(10),
      [
        {
          ...PLAIN,
          front: named(10)
            .map((name) => `{{${name}}}`)
            .join(' '),
        },
      ],
      [Object.fromEntries(named(10).map((name, i) => [name, text(i, 15_000)]))],
    ],
    [
      'a note of 12 cards',
      ['A'],
      Array.from({ length: 12 }, (_, i) => ({ ...PLAIN, name: `Card ${i}`, front: `${i}{{A}}` })),
      [{ A: text(0) }],
    ],
  ] satisfies [string, string[], Template[], Record<string, string>[]][])(
    '%s',
    async (_, fields, templates, notes) => {
      const { typeOf, batch } = await library()
      const noteTypeId = await typeOf(
        fields.map((name) => ({ name })),
        templates,
      )
      const { turns } = await meanwhile(() => batch(noteTypeId, notes))
      expect(turns).toBeGreaterThan(7)
    },
  )
})

test('a screen’s own search gives no turn, so it can’t miss a change made meanwhile', async () => {
  const { bus, batch } = await library()
  const notes = Array.from({ length: 8 }, (_, i) => ({
    Front: filled(LIST, 9000, `${i}`),
    Back: 'B',
  }))
  const { proposalId } = await batch('basic', notes)
  await bus.execute('proposal.apply', { proposalId })
  const search = { query: 'a' }
  expect((await meanwhile(() => bus.query('card.search', search))).turns).toBeLessThan(2)
  const asked = await meanwhile(() => bus.query('card.search', search, { actor: 'mcp' }))
  expect(asked.turns).toBeGreaterThan(5)
})

test('changing the note type can’t carry a field past what its format takes', async () => {
  const { bus, deckId, typeOf } = await library()
  const card = { name: 'Card', front: '{{Text}}', back: 'Back' }
  const from = await typeOf([{ name: 'Text', format: 'html' }], [card])
  const { noteTypeId: to } = await bus.execute('noteType.create', {
    name: 'Markdown',
    fields: [{ name: 'Text' }, { name: 'More' }],
    templates: [card],
  })
  const noteOf = async (Text: string) =>
    (await bus.execute('note.create', { deckId, noteTypeId: from, fields: { Text }, tags: [] }))
      .noteId
  const long = filled('word ', 80_000)
  const change = (noteId: string) =>
    bus.call('mcp', 'note.type.set', { noteIds: [noteId], noteTypeId: to })
  await expect(change(await noteOf(long))).rejects.toThrow('50,000')
  expect(await change(await noteOf('Short'))).toMatchObject({ status: 'proposed' })

  const noteId = await noteOf(long)
  await bus.execute('note.type.set', { noteIds: [noteId], noteTypeId: to })
  const edit = (Text: string) => bus.call('mcp', 'note.update', { noteId, fields: { Text } })
  expect(await edit(long.slice(0, 70_000))).toMatchObject({ status: 'proposed' })
  await expect(edit(`${long} more`)).rejects.toThrow('50,000')
})
