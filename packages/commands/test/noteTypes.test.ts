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
    const cardId = `${noteId}.t2`
    expect(await app.bus.query('card.get', { cardId })).toMatchObject({
      front: 'cat',
      fields: { Front: 'chat', Meaning: 'cat' },
    })
    // A field a template shows can't be removed.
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
  })

  test('built-in note types exist on every device, without events, and can’t change', async () => {
    const app = createTestApp()

    expect((await app.bus.query('noteType.list')).map((type) => [type.id, type.builtIn])).toEqual([
      ['basic', true],
      ['basicReverse', true],
      ['cloze', true],
    ])
    expect(await app.store.events()).toEqual([])
    for (const call of [
      () => app.bus.execute('noteType.rename', { noteTypeId: 'basic', name: 'Plain' }),
      () => app.bus.execute('noteType.field.add', { noteTypeId: 'cloze', name: 'Source' }),
      () => app.bus.execute('noteType.delete', { noteTypeId: 'basic' }, { confirmed: true }),
    ]) {
      await expect(call()).rejects.toMatchObject({ code: 'failed' })
    }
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
