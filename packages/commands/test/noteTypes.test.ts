import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { createTestApp } from '../src/testing/index.ts'

/** A deletion as the front hides it (with its hint) and the back shows it. */
const hidden = (n: number) => `<span class="cloze">[${n === 2 ? 'hint' : '...'}]</span>`
const shown = (text: string) => `<span class="cloze">${text}</span>`

describe('note type', () => {
  test('templates added or removed add or remove cards; renaming a field keeps every value', async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Words', color: 'blue' })
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Words',
      from: 'basic',
    })
    const { noteId } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId,
      fields: { Front: 'chat', Back: 'cat' },
      tags: [],
    })
    const count = () => app.bus.query('card.count', { query: '' })

    await app.bus.execute('noteType.template.add', {
      noteTypeId,
      name: 'Reverse',
      front: '{{Back}}',
      back: '{{Front}}',
    })
    expect(await count()).toBe(2)

    await app.bus.execute('noteType.field.rename', { noteTypeId, field: 'Back', name: 'Meaning' })
    const cardId = (await app.store.where('cards', 'noteId', noteId)).find(
      (card) => card.slot !== 'card1',
    )!.id
    expect(await app.bus.query('card.get', { cardId })).toMatchObject({
      front: 'cat',
      fields: { Front: 'chat', Meaning: 'cat' },
    })
    await expect(
      app.bus.execute(
        'noteType.field.remove',
        { noteTypeId, field: 'Meaning' },
        { confirmed: true },
      ),
    ).rejects.toMatchObject({ code: 'failed' })

    await app.bus.execute(
      'noteType.template.remove',
      { noteTypeId, template: 'Reverse' },
      { confirmed: true },
    )
    expect(await count()).toBe(1)
    await app.bus.execute('app.undo')
    expect(await count()).toBe(2)

    await app.bus.execute('noteType.field.add', { noteTypeId, name: 'Hint' })
    await app.bus.execute('note.update', { noteId, fields: { Hint: 'secret' } })
    await app.bus.execute(
      'noteType.field.remove',
      { noteTypeId, field: 'Hint' },
      { confirmed: true },
    )
    await app.bus.execute('noteType.field.add', { noteTypeId, name: 'Source' })
    expect(await app.bus.query('card.get', { cardId })).toMatchObject({ fields: { Source: '' } })
    expect(await app.bus.query('card.count', { query: 'secret' })).toBe(0)
  })

  test('a note type takes the theme’s colours until told to keep some of its own', async () => {
    const app = createTestApp()
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Vocabulary',
      from: 'basic',
    })
    const colors = async (id: string) =>
      (await app.bus.query('noteType.list')).find((type) => type.id === id)!.colors
    expect(await colors(noteTypeId)).toEqual({ paper: true, text: true, drawings: true })

    await app.bus.execute('noteType.update', { noteTypeId, colors: { drawings: false } })
    await app.bus.execute('noteType.update', { noteTypeId, colors: { text: false } })
    expect(await colors(noteTypeId)).toEqual({ paper: true, text: false, drawings: false })
    const copy = await app.bus.execute('noteType.create', { name: 'Kanji', from: noteTypeId })
    expect(await colors(copy.noteTypeId)).toEqual({ paper: true, text: false, drawings: false })
  })

  test('a note type is made with its colours and sounds set', async () => {
    const app = createTestApp()
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Flags',
      from: 'basic',
      colors: { paper: false },
      autoplay: false,
    })

    const type = await app.bus.query('noteType.get', { noteTypeId })
    expect(type.colors).toMatchObject({ paper: false })
    expect(type.autoplay).toBe(false)
  })

  test('noteType.update says how many cards change look: a template’s, or all with the styling', async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Words', color: 'blue' })
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Words',
      from: 'basic',
    })
    await app.bus.execute('noteType.template.add', {
      noteTypeId,
      name: 'Reverse',
      front: '{{Back}}',
      back: '{{Front}}',
    })
    for (const word of ['chat', 'chien'])
      await app.bus.execute('note.create', {
        deckId,
        noteTypeId,
        fields: { Front: word, Back: word },
        tags: [],
      })

    const reverse = { noteTypeId, templates: [{ template: 'Reverse', front: '<b>{{Back}}</b>' }] }
    expect((await app.bus.preview('noteType.update', reverse)).result).toEqual({ restyled: 2 })
    expect(
      await app.bus.execute('noteType.update', { noteTypeId, css: '.card { color: red }' }),
    ).toEqual({
      restyled: 4,
    })
  })

  test('a note type can keep its sounds from playing on their own, undoably; a copy keeps it', async () => {
    const app = createTestApp()
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Listening',
      from: 'basic',
    })
    const autoplay = async (id: string) =>
      (await app.bus.query('noteType.get', { noteTypeId: id })).autoplay !== false
    expect(await autoplay(noteTypeId)).toBe(true)

    await app.bus.execute('noteType.update', { noteTypeId, autoplay: false })
    expect(await autoplay(noteTypeId)).toBe(false)
    const copy = await app.bus.execute('noteType.create', { name: 'Dictation', from: noteTypeId })
    expect(await autoplay(copy.noteTypeId)).toBe(false)
    await app.bus.execute('app.undo')
    await app.bus.execute('app.undo')
    expect(await autoplay(noteTypeId)).toBe(true)
  })

  test('noteType.field.move reorders fields; what cards show doesn’t change', async () => {
    const app = createTestApp()
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Words',
      from: 'basic',
    })
    await app.bus.execute('noteType.field.add', { noteTypeId, name: 'Example' })
    await app.bus.execute('noteType.field.move', { noteTypeId, field: 'Example', index: 0 })
    await app.bus.execute('noteType.field.move', { noteTypeId, field: 'Back', index: 9 })
    const type = await app.bus.query('noteType.get', { noteTypeId })
    expect(type.fields.map((field) => field.name)).toEqual(['Example', 'Front', 'Back'])
  })

  test('noteType.card.list names each card of a note type by its note, found by its fields', async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Words', color: 'blue' })
    const { noteTypeId } = await app.bus.execute('noteType.create', {
      name: 'Words',
      from: 'basicReverse',
    })
    for (const [front, back] of [
      ['chat', 'cat'],
      ['chien', 'dog'],
    ]) {
      await app.bus.execute('note.create', {
        deckId,
        noteTypeId,
        fields: { Front: front!, Back: back! },
        tags: [],
      })
    }
    const all = await app.bus.query('noteType.card.list', { noteTypeId, limit: 3 })
    expect(all).toMatchObject({ more: true })
    expect(all.cards.map((card) => card.label)).toEqual(['chat · cat', 'chat · cat', 'chien · dog'])
    const card2 = (await app.bus.query('noteType.get', { noteTypeId })).templates[1]!.id
    const found = await app.bus.query('noteType.card.list', {
      noteTypeId,
      query: 'DOG',
      slot: card2,
    })
    expect(found.cards.map((card) => [card.label, card.template, card.index])).toEqual([
      ['chien · dog', 'Card 2', 1],
    ])
  })

  test('note types that can’t work are refused', async () => {
    const app = createTestApp()
    const refused = [
      // A special field's name: {{Deck}} would never show the field.
      {
        name: 'A',
        fields: [{ name: 'Deck' }],
        templates: [{ name: 'T', front: '{{Deck}}', back: '' }],
      },
      // Two fields with one name.
      {
        name: 'B',
        fields: [{ name: 'Word' }, { name: 'word' }],
        templates: [{ name: 'T', front: '{{Word}}', back: '' }],
      },
      // A cloze type whose template has no cloze filter.
      {
        name: 'C',
        kind: 'cloze' as const,
        fields: [{ name: 'Text' }],
        templates: [{ name: 'T', front: '{{Text}}', back: '' }],
      },
      // Fields replaced while the templates copied from Basic still show Front and Back.
      { name: 'D', from: 'basic', fields: [{ name: 'Word' }] },
      // Templates name fields exactly: {{front}} isn't Front.
      {
        name: 'E',
        fields: [{ name: 'Front' }],
        templates: [{ name: 'T', front: '{{front}}', back: '' }],
      },
    ]
    for (const params of refused) {
      await expect(app.bus.execute('noteType.create', params)).rejects.toMatchObject({
        code: expect.stringMatching(/failed|invalidParams/),
      })
    }
    expect(await app.store.all('noteTypes')).toEqual([])
  })

  test('built-in note types exist on every device, without rows, and can’t change', async () => {
    const app = createTestApp()

    expect((await app.bus.query('noteType.list')).map((type) => [type.id, type.builtIn])).toEqual([
      ['basic', true],
      ['basicReverse', true],
      ['cloze', true],
    ])
    expect(await app.store.all('noteTypes')).toEqual([])
    for (const call of [
      () => app.bus.execute('noteType.rename', { noteTypeId: 'basic', name: 'Plain' }),
      () => app.bus.execute('noteType.field.add', { noteTypeId: 'cloze', name: 'Source' }),
      () => app.bus.execute('noteType.delete', { noteTypeId: 'basic' }, { confirmed: true }),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'failed' })
    }
  })

  test('noteType.unused.delete removes the listed note types without notes', async () => {
    const { bus } = createTestApp()
    const { noteTypeId: empty } = await bus.execute('noteType.create', {
      name: 'Empty',
      from: 'basic',
    })
    const { noteTypeId: used } = await bus.execute('noteType.create', {
      name: 'Used',
      from: 'basic',
    })
    const { deckId } = await bus.execute('deck.create', { name: 'D', color: 'blue' })
    await bus.execute('note.create', {
      deckId,
      noteTypeId: used,
      fields: { Front: 'Q', Back: 'A' },
      tags: [],
    })

    const { removed } = await bus.execute(
      'noteType.unused.delete',
      { noteTypeIds: [empty, used, 'basic'] },
      { confirmed: true },
    )

    expect(removed).toBe(1)
    const names = (await bus.query('noteType.list')).map((type) => type.name)
    expect(names).toContain('Used')
    expect(names).toContain('Basic')
    expect(names).not.toContain('Empty')
    await bus.execute('app.undo')
    expect((await bus.query('noteType.list')).map((type) => type.name)).toContain('Empty')
  })

  test('templates render fields, sections, cloze deletions and the front on the back', async () => {
    const word = fc.stringMatching(/^[a-z]{0,5}$/)
    await fc.assert(
      fc.asyncProperty(word, word, word, word, async (a, b, x, y) => {
        const app = createTestApp()
        const { deckId } = await app.bus.execute('deck.create', { name: 'D', color: 'blue' })
        const { noteTypeId } = await app.bus.execute('noteType.create', {
          name: 'Cloze plus',
          kind: 'cloze',
          fields: [{ name: 'Text' }, { name: 'A' }, { name: 'B' }],
          templates: [
            {
              name: 'Cloze',
              front: '[{{#A}}a={{A}}{{/A}}{{^B}}no b{{/B}}] {{cloze:Text}}',
              back: 'Q: {{FrontSide}} A: {{cloze:Text}}',
            },
          ],
        })
        const { noteId } = await app.bus.execute('note.create', {
          deckId,
          noteTypeId,
          fields: { Text: `{{c1::${x}}} and {{c2::${y}::hint}}`, A: a, B: b },
          tags: [],
        })

        // A section shows only when its field has content; an inverted one only when it hasn't.
        const sections = `[${a ? `a=${a}` : ''}${b ? '' : 'no b'}]`
        for (const active of [1, 2]) {
          const card = await app.bus.query('card.get', { cardId: `${noteId}.c${active}` })
          // The active deletion is hidden on the front (its hint shown), revealed on the back.
          const front = `${sections} ${active === 1 ? hidden(1) : x} and ${active === 2 ? hidden(2) : y}`
          const back = `${active === 1 ? shown(x) : x} and ${active === 2 ? shown(y) : y}`
          expect(card.front).toBe(front)
          expect(card.back).toBe(`Q: ${front} A: ${back}`)
        }
      }),
      { numRuns: 100 },
    )
  })
})
