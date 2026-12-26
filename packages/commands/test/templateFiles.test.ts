import { createUuidV7Ids } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { createTestApp } from '@keiko/commands/testing'

const file = (name: string, letter = 'a') => ({ name, hash: letter.repeat(64), size: 10 })
const BLANK = '<img src="blank.svg">{{Name}}'

async function library() {
  const { bus, store } = createTestApp({ ids: createUuidV7Ids() })
  const { deckId } = await bus.execute('deck.create', { name: 'Europe', color: 'green' })
  const call = async (
    id: string,
    params: unknown,
    files: ReturnType<typeof file>[] = [],
    proposalId?: string,
  ) => {
    const outcome = await bus.call('mcp', id as never, params as never, {
      client: 'Claude',
      files,
      ...(proposalId ? { proposalId } : {}),
    })
    return outcome as unknown as {
      proposalId: string
      result: Record<string, unknown> & { noteTypeId: string; noteIds: string[] }
    }
  }
  const region = (front = BLANK) => ({
    name: 'Region',
    fields: [{ name: 'Name' }],
    templates: [{ name: 'Map', front, back: '{{FrontSide}}<hr id=answer>{{Name}}!' }],
  })
  const media = async () =>
    Object.fromEntries(
      (await store.all('media')).flatMap((row) => (row.deleted ? [] : [[row.name, row.blobId[0]]])),
    )
  const front = async (id: string) => (await store.get('noteTypes', id))!.templates[0]!.front
  const apply = (proposalId: string) => bus.execute('proposal.apply', { proposalId })
  return { bus, deckId, call, region, media, front, apply }
}

describe('images a template shows', () => {
  test('come with the note type, and one it doesn’t name isn’t kept', async () => {
    const { call, region, media, front, apply } = await library()
    const { proposalId, result } = await call('noteType.create', region(), [
      file('blank.svg'),
      file('other.png'),
    ])
    expect(result).toMatchObject({ unusedImages: ['other.png'] })
    expect(await media()).toEqual({})
    await apply(proposalId)
    expect(await media()).toEqual({ 'blank-aaaaaaaa.svg': 'a' })

    const again = await call('noteType.update', { noteTypeId: result.noteTypeId }, [
      file('blank.svg', 'b'),
    ])
    await apply(again.proposalId)
    expect(await media()).toEqual({ 'blank-aaaaaaaa.svg': 'a', 'blank-bbbbbbbb.svg': 'b' })
    expect(await front(result.noteTypeId)).toBe('<img src="blank-bbbbbbbb.svg">{{Name}}')
  })

  test('one nobody sent is told, and an update of nothing refused', async () => {
    const { call, region } = await library()
    const { result } = await call('noteType.create', region())
    expect(result).toMatchObject({ missingImages: ['blank.svg'] })
    await expect(call('noteType.update', { noteTypeId: 'x' })).rejects.toMatchObject({
      issues: ['(params): Nothing to update'],
    })
  })

  test('sent with a batch, stay when every note is left out', async () => {
    const { bus, deckId, call, region, media, apply } = await library()
    const made = await call('noteType.create', region())
    const { proposalId } = made
    const { noteTypeId } = made.result
    const notes = ['France', 'Spain'].map((Name) => ({ fields: { Name } }))
    const batch = () =>
      call('note.batch.write', { deckId, noteTypeId, notes }, [file('blank.svg')], proposalId)
    const { result } = await batch()
    expect(result).toMatchObject({
      added: 2,
      changed: 0,
      noteIds: [expect.any(String), expect.any(String)],
    })
    expect(result).not.toHaveProperty('unusedImages')

    const preview = await bus.query('card.preview.get', { proposalId })
    expect(preview.cards[0]!.files).toEqual({ 'blank-aaaaaaaa.svg': 'a'.repeat(64) })

    const { items } = await bus.query('proposal.get', { proposalId })
    for (const { itemId, commandId } of items)
      if (commandId === 'note.create')
        await bus.execute('proposal.item.reject', { proposalId, itemId })
    await apply(proposalId)
    expect(await media()).toEqual({ 'blank-aaaaaaaa.svg': 'a' })

    const next = await call('note.batch.write', { deckId, noteTypeId, notes }, [file('blank.svg')])
    expect(next.result).not.toHaveProperty('unusedImages')
    expect((await bus.query('proposal.get', { proposalId: next.proposalId })).items).toHaveLength(2)
  })

  test('one its template no longer shows never holds back the notes', async () => {
    const { bus, deckId, call, region, media, apply } = await library()
    const { proposalId: first, result } = await call('noteType.create', region('{{Name}}'))
    await apply(first)
    const { noteTypeId } = result
    await expect(call('noteType.update', { noteTypeId }, [file('blank.svg')])).rejects.toThrow(
      'blank.svg',
    )

    const { proposalId } = await call('noteType.update', {
      noteTypeId,
      templates: [{ template: 'Map', front: BLANK }],
    })
    const notes = [{ fields: { Name: 'France' } }]
    await call('note.batch.write', { deckId, noteTypeId, notes }, [file('blank.svg')], proposalId)
    const { items } = await bus.query('proposal.get', { proposalId })
    await bus.execute('proposal.item.reject', { proposalId, itemId: items[0]!.itemId })
    await apply(proposalId)
    expect(await bus.query('card.count', { query: '' })).toBe(1)
    expect(await media()).toEqual({ 'blank-aaaaaaaa.svg': 'a' })
  })

  test('reach every template that shows them', async () => {
    const { deckId, call, media, front, apply } = await library()
    const type = {
      name: 'Two',
      fields: [{ name: 'Name' }],
      templates: [
        { name: 'B', front: BLANK, back: '{{Name}}!' },
        { name: 'A', front: '{{Name}}', back: '{{Name}}!' },
      ],
    }
    const { proposalId, result } = await call('noteType.create', type)
    await apply(proposalId)
    const { noteTypeId } = result
    const edit = (letter: string) =>
      call(
        'noteType.update',
        { noteTypeId, templates: [{ template: 'A', front: `{{Name}}${letter}` }] },
        [file('blank.svg', letter)],
      )
    const free = await edit('a')
    expect(free.result).not.toHaveProperty('unusedImages')
    await apply(free.proposalId)
    expect(await media()).toEqual({ 'blank-aaaaaaaa.svg': 'a' })
    expect((await edit('b')).result).toMatchObject({ keptInTemplates: ['blank.svg'] })

    const renamed = await call('noteType.update', { noteTypeId }, [file('blank.svg', 'b')])
    await apply(renamed.proposalId)
    expect(await front(noteTypeId)).toContain('blank-bbbbbbbb.svg')
    const batch = await call(
      'note.batch.write',
      { deckId, noteTypeId, notes: [{ fields: { Name: 'x' } }] },
      [file('blank.svg', 'b')],
    )
    expect(batch.result).not.toHaveProperty('unusedImages')
  })

  test('a batch says when its note type keeps another picture, and the review shows a new one', async () => {
    const { bus, deckId, call, region, apply } = await library()
    const made = await call('noteType.create', region(), [file('blank.svg')])
    await apply(made.proposalId)
    const { noteTypeId } = made.result
    const batch = (Name: string) =>
      call('note.batch.write', { deckId, noteTypeId, notes: [{ fields: { Name } }] }, [
        file('blank.svg', 'b'),
      ])
    expect((await batch('![](blank.svg)')).result).toMatchObject({
      keptInTemplates: ['blank.svg'],
    })
    const { proposalId, result } = await batch('France')
    expect(result).not.toHaveProperty('keptInTemplates')
    const { items } = await bus.query('proposal.impact.get', { proposalId })
    expect(items.map(({ images }) => images)).toEqual([
      null,
      { noteType: 'Region', files: { 'blank-bbbbbbbb.svg': 'b'.repeat(64) } },
    ])
  })

  test('stay whichever earlier change is left out, and by the name the agent sent', async () => {
    const { bus, deckId, call, region, media, front, apply } = await library()
    const made = await call('noteType.create', region())
    await apply(made.proposalId)
    const { noteTypeId } = made.result
    const batch = (Name: string, letter: string, proposalId?: string) =>
      call(
        'note.batch.write',
        { deckId, noteTypeId, notes: [{ fields: { Name } }] },
        [file('blank.svg', letter)],
        proposalId,
      )
    const { proposalId } = await batch('France', 'a')
    await batch('Spain', 'b', proposalId)
    const find = '<img src="blank.svg">'
    const edits = [{ template: 'Map', find, replace: `${find}<br>` }]
    await call('noteType.update', { noteTypeId, edits }, [], proposalId)
    const { items } = await bus.query('proposal.get', { proposalId })
    const first = items.find((item) => item.commandId === 'noteType.update')!
    await bus.execute('proposal.item.reject', { proposalId, itemId: first.itemId })
    await apply(proposalId)
    expect(await front(noteTypeId)).toBe('<img src="blank-bbbbbbbb.svg"><br>{{Name}}')
    expect(await media()).toMatchObject({ 'blank-bbbbbbbb.svg': 'b' })

    const copy = await call('noteType.create', { name: 'Copy', from: noteTypeId }, [
      file('blank.svg', 'c'),
    ])
    expect(copy.result).not.toHaveProperty('unusedImages')
    await apply(copy.proposalId)
    expect(await front(copy.result.noteTypeId)).toContain('blank-cccccccc.svg')
  })

  test('are never an agent’s to name by hash', async () => {
    const { bus, region } = await library()
    await expect(
      bus.call('mcp', 'noteType.create', { ...region(), files: [file('blank.svg')] } as never, {}),
    ).rejects.toMatchObject({ issues: ['files: not a param of noteType.create'] })
  })
})
