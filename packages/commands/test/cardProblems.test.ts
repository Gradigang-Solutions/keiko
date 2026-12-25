import { describe, expect, test } from 'vitest'
import { createTestApp } from '@keiko/commands/testing'
import { TEMPLATE_EXAMPLES, TEMPLATE_REFERENCE } from '../src/content/templateReference.ts'

type Field = { name: string; format?: 'markdown' | 'html' }

async function library() {
  const app = createTestApp()
  const { deckId } = await app.bus.execute('deck.create', { name: 'Europe', color: 'green' })
  const made = async (id: string, params: unknown, proposalId?: string) => {
    const outcome = (await app.bus.call('mcp', id as never, params as never, {
      client: 'Claude',
      ...(proposalId ? { proposalId } : {}),
    })) as { proposalId: string; result: Record<string, unknown> & { problems?: Problem[] } }
    return { proposalId: outcome.proposalId, ...outcome.result }
  }
  const typeOf = async (front: string, back: string, fields: Field[], css = '') =>
    (
      await app.bus.execute('noteType.create', {
        name: `Type ${front} ${back} ${css}`.slice(0, 60),
        fields,
        templates: [{ name: 'Map', front, back }],
        css,
      })
    ).noteTypeId
  const note = async (noteTypeId: string, fields: Record<string, string>) =>
    (await made('note.create', { deckId, noteTypeId, fields, tags: [] })).problems
  return { ...app, deckId, made, typeOf, note }
}

interface Problem {
  problem: string
  noteType: string
  template?: string
  cards?: number
  noteIds?: string[]
}

const PLACE: Field[] = [{ name: 'Name' }, { name: 'Path', format: 'html' }]
const map = (path: string) => `<svg viewBox="0 0 9 9">${path}</svg>`

describe('problems told with a change', () => {
  test('a front that draws nothing and a back that adds nothing', async () => {
    const { typeOf, note } = await library()
    const values = { Name: 'France', Path: 'M0 0L9 9' }
    const hidden = await typeOf('<style>{{Name}}</style>', '{{Name}}', PLACE)
    expect(await note(hidden, values)).toMatchObject([
      { problem: expect.stringContaining('front shows nothing'), template: 'Map', cards: 1 },
    ])
    const same = await typeOf('{{Name}}', '{{FrontSide}}<hr id=answer>', PLACE)
    expect(await note(same, values)).toMatchObject([
      { problem: expect.stringContaining('back adds nothing'), cards: 1 },
    ])
  })

  test('none on a map whose back only highlights, nor on the built-in types', async () => {
    const { typeOf, note } = await library()
    const highlighted = await typeOf(
      map('<path d="{{Path}}"/>'),
      map('<path d="{{Path}}" fill="red"/>'),
      PLACE,
    )
    expect(await note(highlighted, { Name: 'France', Path: 'M0 0L9 9' })).toBeUndefined()
    expect(await note('basic', { Front: 'France', Back: 'Paris' })).toBeUndefined()
    expect(await note('cloze', { Text: '{{c1::Paris}} is in France' })).toBeUndefined()
  })

  test('what a template loses, told once and before any note uses it', async () => {
    const { made } = await library()
    const { problems } = await made('noteType.create', {
      name: 'Region',
      fields: [{ name: 'Name' }, { name: 'Path' }],
      templates: [
        {
          name: 'Map',
          front: map('<g id="map"><path d="{{Path}}" vector-effect="none"/></g>'),
          back: '{{FrontSide}}<hr id=answer>{{Name}}',
        },
      ],
      css: '.card { background: url("paper.png") } @font-face { font-family: A; src: url(a.woff) }',
    })
    const told = (problems ?? []).map(({ problem }) => problem).join('\n')
    expect(told).toContain('Path')
    expect(told).toContain('html')
    expect(told).toContain('vector-effect')
    expect(told).toContain('id')
    expect(told).toContain('paper.png')
    expect(told).not.toContain('a.woff')
    expect(problems!.every(({ noteType }) => noteType === 'Region')).toBe(true)
  })

  test('a renamed id is told only when the CSS names it', async () => {
    const { typeOf, note, made } = await library()
    const type = (name: string, css: string) =>
      made('noteType.create', {
        name,
        fields: [{ name: 'Name' }],
        templates: [{ name: 'Map', front: '{{Name}}', back: '<div id="answer">{{Name}}!</div>' }],
        css,
      })
    expect((await type('Unused', '/* #answer */ .card { color: #abc }')).problems).toBeUndefined()
    expect((await type('Used', '#answer { color: red }')).problems).toMatchObject([
      { problem: expect.stringContaining('answer'), template: 'Map' },
    ])
    const values = { Name: 'France', Path: '<b id="FR">x</b>' }
    const back = '{{FrontSide}}<hr id=answer>{{Path}}'
    expect(await note(await typeOf('{{Name}}', back, PLACE), values)).toBeUndefined()
    expect(
      await note(await typeOf('{{Name}}', back, PLACE, '#FR { color: red }'), values),
    ).toMatchObject([{ problem: expect.stringContaining('FR') }])
  })

  test('ordinary templates raise no alarm, and the rest only what changed', async () => {
    const { bus, made } = await library()
    const type = (name: string, templates: [string, string][], css = '') =>
      made('noteType.create', {
        name,
        fields: [{ name: 'Name' }, { name: 'Image', format: 'html' }],
        templates: templates.map(([front, back], i) => ({ name: `T${i}`, front, back })),
        css,
      })
    const fine = await type(
      'Fine',
      [
        [
          '{{Name}}<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',
          '{{type:Name}}!',
        ],
        ['{{Name}}{{tts en_US:Name}}', '<a href="https://a.example" target="_blank">{{Name}}</a>!'],
        ['{{#Name}}<div class="swatch"></div>{{/Name}}', '<img src="{{Image}}">{{Name}}'],
      ],
      '/* url(old.png) */ .card { color: red }',
    )
    expect(fine.problems).toBeUndefined()
    const bad = await type('Bad', [
      ['{{Name}}', '<table><tr><td onclick="x">{{Name}}</td></tr></table>'],
      ['{{Name}}', '{{Name}}{{^Image}}<iframe></iframe>{{/Image}}'],
    ])
    expect(bad.problems).toMatchObject([
      { problem: expect.stringContaining('onclick'), template: 'T0' },
      { problem: expect.stringContaining('<iframe>'), template: 'T1' },
    ])
    await bus.execute('proposal.apply', { proposalId: bad.proposalId })
    const { problems } = await made('noteType.update', {
      noteTypeId: (bad as unknown as { noteTypeId: string }).noteTypeId,
      templates: [{ template: 'T0', back: '{{Name}}.' }],
    })
    expect(problems).toBeUndefined()
  })

  test('many alike are one problem, one too deep never refuses, and a heavy type is cut short', async () => {
    const { typeOf, made, deckId } = await library()
    const batch = (noteTypeId: string, notes: Record<string, string>[]) =>
      made('note.batch.write', { deckId, noteTypeId, notes: notes.map((fields) => ({ fields })) })
    const numbers = Array.from({ length: 300 }, (_, i) => i)
    const plain = await typeOf('{{Name}}', '{{FrontSide}}<hr id=answer>{{Path}}', PLACE)
    const alike = await batch(
      plain,
      numbers.map((i) => ({ Name: `R${i}`, Path: `<r-${i}>x</r-${i}>` })),
    )
    expect(alike.problems).toMatchObject([{ cards: 300, problem: expect.stringContaining('295') }])

    const deep = await batch(plain, [{ Name: 'Deep', Path: '<b>'.repeat(5000) }])
    expect(deep.problems).toMatchObject([{ problem: expect.stringContaining('nested') }])

    const heavy = await typeOf(
      `{{Name}}${map(`<path d="${'M0 0L9 9'.repeat(12_000)}"/>`)}`,
      '{{FrontSide}}<hr id=answer>{{Name}}',
      PLACE,
    )
    const cut = await batch(
      heavy,
      numbers.map((i) => ({ Name: `H${i}` })),
    )
    expect((cut as { cardsChecked?: number }).cardsChecked).toBeLessThan(300)
  })

  test('what the template reference shows works', async () => {
    const { made, note } = await library()
    const { largeImage, ...templates } = TEMPLATE_EXAMPLES
    const { problems, ...reference } = await made('noteType.create', {
      name: 'Reference',
      fields: [{ name: 'Name' }, { name: 'Extra' }, { name: 'Path', format: 'html' }],
      templates: Object.entries(templates).map(([name, front]) => ({
        name,
        front: `{{Name}}${front}`,
        back: '{{FrontSide}}<hr id=answer>{{Extra}}',
      })),
      css: `.card { font-size: 20px } .nightMode .place { color: white } ${largeImage}`,
    })
    expect(reference).toHaveProperty('noteTypeId')
    expect(problems).toBeUndefined()
    expect(TEMPLATE_REFERENCE).toContain(TEMPLATE_EXAMPLES.drawing)
    expect(await note('basic', { Front: 'a', Back: 'b' })).toBeUndefined()
  })

  test('what a field loses, told with its note', async () => {
    const { note } = await library()
    const problems = await note('basic', { Front: 'a <iframe src="x"></iframe>', Back: 'b' })
    expect(problems).toMatchObject([{ problem: expect.stringContaining('<iframe>'), cards: 1 }])
    expect(problems![0]!.problem).toContain('Front')
    expect(
      await note('basic', { Front: 'x[^1]\n\n[^1]: note', Back: '- [ ] $a^2$' }),
    ).toBeUndefined()
  })

  test('a batch groups them, and a template fix is judged on the cards it changes', async () => {
    const { bus, typeOf, made, deckId } = await library()
    const noteTypeId = await typeOf('{{Name}}', '{{FrontSide}}<hr id=answer>{{Path}}', PLACE)
    const names = Array.from({ length: 8 }, (_, i) => `Region ${i}`)
    const batch = await made('note.batch.write', {
      deckId,
      noteTypeId,
      notes: [
        ...names.map((Name) => ({ fields: { Name } })),
        { fields: { Name: 'France', Path: 'x' } },
      ],
    })
    expect(batch.problems).toEqual([
      {
        problem: expect.stringContaining('back adds nothing'),
        noteType: expect.any(String),
        template: 'Map',
        cards: 8,
        noteIds: expect.any(Array),
      },
    ])
    expect(batch.problems![0]!.noteIds).toHaveLength(5)

    await bus.execute('proposal.apply', { proposalId: batch.proposalId })
    const edit = (back: string) =>
      made('noteType.update', { noteTypeId, templates: [{ template: 'Map', back }] })
    expect((await edit('{{FrontSide}}<hr id=answer>{{Name}}')).problems).toBeUndefined()
    expect((await edit('{{FrontSide}}')).problems).toMatchObject([{ cards: 9 }])
  })
})
