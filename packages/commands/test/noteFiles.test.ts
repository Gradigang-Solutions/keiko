import { createUuidV7Ids } from '@keiko/core'
import { describe, expect, test } from 'vitest'
import { mcpTools } from '../src/index.ts'
import { createTestApp } from '../src/testing/index.ts'
import { seed } from './fixture.ts'

const file = (name: string, seed = 'a') => ({ name, hash: seed.repeat(64), size: 10 })
const named = (name: string, seed = 'a') => name.replace('.', `-${seed.repeat(8)}.`)
const kept = (sourceName: string, seed = 'a') => ({
  ...file(named(sourceName, seed), seed),
  sourceName,
})

async function library() {
  const app = createTestApp({ ids: createUuidV7Ids() })
  const ids = await seed(app)
  const batch = async (notes: object[], files: object[], options: Record<string, unknown> = {}) => {
    const outcome = await app.bus.call(
      'mcp',
      'note.batch.write',
      { deckId: ids.decks.chemistry, noteTypeId: 'basic', notes },
      { files, ...options } as never,
    )
    if (outcome.status !== 'proposed') throw new Error('expected a proposal')
    return outcome as typeof outcome & { result: Record<string, unknown> & { noteIds: string[] } }
  }
  const media = async () =>
    Object.fromEntries(
      (await app.store.all('media')).flatMap((row) =>
        row.deleted ? [] : [[row.name, row.blobId[0]]],
      ),
    )
  const front = async (noteId: string) =>
    Object.values((await app.store.get('notes', noteId))!.fields)[0]
  return { ...app, ids, batch, media, front }
}

const basic = (Front: string, more: object = {}) => ({ fields: { Front, Back: 'A' }, ...more })

describe('images a note brings', () => {
  test('they join the library with their notes, and stay when the apply is undone', async () => {
    const { bus, batch, media } = await library()
    const { proposalId, result } = await batch(
      [basic('![](map.png)'), basic('<img src="map.png">'), basic('![](left-out.png)')],
      [file('map.png'), file('left-out.png', 'b'), file('nobody.png', 'c')],
    )

    expect(result).toMatchObject({ added: 3, unusedImages: ['nobody.png'] })
    expect(await media()).toEqual({})
    const { items } = await bus.query('proposal.get', { proposalId })
    expect(items.map((item) => (item.params as { files?: unknown }).files)).toEqual([
      [kept('map.png')],
      [kept('map.png')],
      [kept('left-out.png', 'b')],
    ])
    await bus.execute('proposal.item.reject', { proposalId, itemId: items[2]!.itemId })
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ [named('map.png')]: 'a' })
    await bus.execute('app.undo')
    expect(await bus.query('card.count', { query: '' })).toBe(5)
    expect(await media()).toEqual({ [named('map.png')]: 'a' })
  })

  test('one under a name another picture has is kept beside it, and shown as its own', async () => {
    const { bus, ids, batch, media, front } = await library()
    await batch([basic('![](map.png)')], [file('map.png')]).then(({ proposalId }) =>
      bus.execute('proposal.apply', { proposalId }),
    )

    const { proposalId, result } = await batch(
      [basic('![](map.png) again'), { noteId: ids.notes.krebs, fields: { Back: '![](map.png)' } }],
      [file('map.png', 'b')],
    )
    const { items } = await bus.query('proposal.impact.get', { proposalId })
    expect(items.map((item) => item.note?.after.join(' '))).toEqual([
      expect.stringContaining('map-bbbbbbbb.png'),
      expect.stringContaining('map-bbbbbbbb.png'),
    ])
    for (const item of items)
      expect(item.note?.files).toEqual({ 'map-bbbbbbbb.png': 'b'.repeat(64) })
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ 'map-aaaaaaaa.png': 'a', 'map-bbbbbbbb.png': 'b' })
    expect(await front(result.noteIds[0]!)).toBe('![](map-bbbbbbbb.png) again')
  })

  test('two batches of one proposal with a name in common each show their own', async () => {
    const { bus, ids, batch } = await library()
    const first = await batch([basic('![](map.png)')], [file('map.png')])
    const { proposalId } = first
    await batch([basic('![](map.png)')], [file('map.png', 'b')], { proposalId })
    await batch([{ noteId: first.result.noteIds[0], fields: { Back: 'Text only' } }], [], {
      proposalId,
    })

    const { items } = await bus.query('proposal.impact.get', { proposalId })
    expect(items.map((item) => item.note?.files)).toEqual([
      { 'map-aaaaaaaa.png': 'a'.repeat(64) },
      { 'map-bbbbbbbb.png': 'b'.repeat(64) },
    ])
    expect(ids).toBeDefined()
  })

  test('an image that was deleted before comes back for good, undone or not', async () => {
    const { bus, store, batch, media } = await library()
    const add = async () => {
      const { proposalId } = await batch([basic('![](map.png)')], [file('map.png')])
      await bus.execute('proposal.apply', { proposalId })
    }
    await add()
    const [row] = await store.all('media')
    await store.transaction((tx) => tx.put('media', { ...row!, deleted: true }), {
      hlc: '9'.repeat(15),
    } as never)
    await add()
    await bus.execute('app.undo')
    expect(await media()).toEqual({ [named('map.png')]: 'a' })
  })

  test('broken markup in a field is read in one pass', async () => {
    const { bus, ids, batch } = await library()
    const { noteTypeId } = await bus.execute('noteType.create', {
      name: 'Html',
      fields: [{ name: 'Front', format: 'html' }, { name: 'Back' }],
      templates: [{ name: 'Card', front: 'x{{Front}}', back: '{{Back}}' }],
    })
    const started = Date.now()
    for (const part of ['<img a ', '<pre a '])
      await batch([basic(part.repeat(60_000), { noteTypeId, deckId: ids.decks.chemistry })], [])
    expect(Date.now() - started).toBeLessThan(8000)
  })

  test('a correction whose picture alone changed is a change; the same one again is not', async () => {
    const { bus, ids, batch } = await library()
    const correct = (seed: string) =>
      batch(
        [{ noteId: ids.notes.krebs, fields: { Back: '![](map.png)' } }, basic(`New ${seed}`)],
        [file('map.png', seed)],
      )
    const apply = ({ proposalId }: { proposalId: string }) =>
      bus.execute('proposal.apply', { proposalId })
    await correct('a').then(apply)

    expect((await correct('a')).result).toMatchObject({ changed: 0, unchanged: 1 })
    expect((await correct('b')).result).toMatchObject({ changed: 1, unchanged: 0 })
  })

  test('an image edited out of its note while reviewing can be put back', async () => {
    const { bus, batch, media } = await library()
    const { proposalId, result } = await batch([basic('![](map.png)')], [file('map.png')])
    const { items } = await bus.query('proposal.get', { proposalId })
    const edit = (Front: string) =>
      bus.execute('proposal.item.update', {
        proposalId,
        itemId: items[0]!.itemId,
        patch: { fields: { Front, Back: 'A' } },
      })

    await edit('No map')
    await edit(`Again ![](${named('map.png')})`)
    const [item] = (await bus.query('proposal.impact.get', { proposalId })).items
    expect(item!.note!.files).toEqual({ [named('map.png')]: 'a'.repeat(64) })
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ [named('map.png')]: 'a' })
    expect(result.noteIds).toHaveLength(1)
  })

  test('an image replaced before it was accepted leaves its note, not the library', async () => {
    const { bus, batch, media, front } = await library()
    const { proposalId, result } = await batch(
      [basic('![](same.png)'), basic('![](old.png)'), basic('![](shared.png)')],
      [file('same.png'), file('old.png', 'b'), file('shared.png', 'c')],
    )
    const [same, other, shared] = result.noteIds as [string, string, string]
    await batch([basic('Also ![](shared.png)')], [], { proposalId })
    await batch(
      [
        { noteId: same, fields: { Front: '![](same.png)' } },
        { noteId: other, fields: { Front: '![](new.png)' } },
        { noteId: shared, fields: { Front: 'No image' } },
      ],
      [file('same.png', 'd'), file('new.png', 'e')],
      { proposalId },
    )
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({
      'same-aaaaaaaa.png': 'a',
      'same-dddddddd.png': 'd',
      'old-bbbbbbbb.png': 'b',
      'new-eeeeeeee.png': 'e',
      'shared-cccccccc.png': 'c',
    })
    expect([await front(same), await front(other)]).toEqual([
      '![](same-dddddddd.png)',
      '![](new-eeeeeeee.png)',
    ])
  })

  test('an image joins its note however the note writes its name', async () => {
    const { bus, batch, media } = await library()
    const { proposalId } = await batch(
      [basic('![](S%C3%A3o_Paulo.png)'), basic('<img src="AT&amp;T.png">')],
      [file('S\u00e3o_Paulo.png'), file('AT&T.png', 'b')],
    )
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ 'S\u00e3o_Paulo-aaaaaaaa.png': 'a', 'AT&T-bbbbbbbb.png': 'b' })
  })

  test('an image sent for a name its note already shows joins it', async () => {
    const { bus, batch, media } = await library()
    const flag = basic('![](flag.png)')
    const { proposalId, result } = await batch([flag], [])
    expect(result).toMatchObject({ missingImages: ['flag.png'] })

    const sent = await batch(
      [{ noteId: result.noteIds[0], fields: { Front: '![](flag.png)' } }],
      [file('flag.png')],
      { proposalId },
    )
    expect(sent.result).toMatchObject({ changed: 1, unchanged: 0 })
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ [named('flag.png')]: 'a' })
  })

  test('an image belongs to the proposal: any of its notes can show it, whichever brought it', async () => {
    const { bus, batch, media, front } = await library()
    const { proposalId, result } = await batch(
      [basic('![](map.png)'), basic('France'), basic('Spain')],
      [file('map.png')],
    )
    const [brought, corrected, edited] = result.noteIds as [string, string, string]
    await batch([{ noteId: corrected, fields: { Front: 'France ![](map.png)' } }], [], {
      proposalId,
    })
    await batch([{ noteId: edited, fields: { Back: '![](flag.png)' } }], [file('flag.png', 'b')], {
      proposalId,
    })
    const { items } = await bus.query('proposal.get', { proposalId })
    const [first, , third] = items as [(typeof items)[0], (typeof items)[0], (typeof items)[0]]
    expect(first.params).toMatchObject({ noteId: brought })
    await bus.execute('proposal.item.reject', { proposalId, itemId: first.itemId })
    const patch = { fields: { Front: `Spain ![](${named('flag.png', 'b')})`, Back: 'A' } }
    await bus.execute('proposal.item.update', { proposalId, itemId: third.itemId, patch })
    await bus.execute('proposal.item.update', {
      proposalId,
      itemId: items.at(-1)!.itemId,
      patch: { fields: { Back: 'Moved' } },
    })
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ 'map-aaaaaaaa.png': 'a', 'flag-bbbbbbbb.png': 'b' })
    expect(await front(edited)).toBe('Spain ![](flag-bbbbbbbb.png)')
  })

  test('two images sent under one name are told apart, in the review as once applied', async () => {
    const { bus, store, batch, media } = await library()
    const { proposalId, result } = await batch(
      [{ fields: { Front: '![](map.png)', Back: '![](map.png)' } }],
      [file('map.png')],
    )
    const noteId = result.noteIds[0]!
    await batch([{ noteId, fields: { Back: '![](map.png)' } }], [file('map.png', 'b')], {
      proposalId,
    })
    const { items } = await bus.query('proposal.impact.get', { proposalId })
    const { after, files } = items[0]!.note!
    expect(after).toEqual(['![](map-aaaaaaaa.png)', '![](map-bbbbbbbb.png)'])
    expect(files).toEqual({
      'map-aaaaaaaa.png': 'a'.repeat(64),
      'map-bbbbbbbb.png': 'b'.repeat(64),
    })
    await bus.execute('proposal.apply', { proposalId })
    expect(Object.values((await store.get('notes', noteId))!.fields)).toEqual(after)
    expect(await media()).toEqual({ 'map-aaaaaaaa.png': 'a', 'map-bbbbbbbb.png': 'b' })
  })

  test('an image stays when its field was renamed before another took the name', async () => {
    const { bus, batch, media } = await library()
    const made = await bus.call('mcp', 'noteType.create', {
      name: 'Place',
      fields: [{ name: 'Name' }, { name: 'Image' }],
      templates: [{ name: 'Card', front: '{{Name}}', back: '{{Image}}' }],
    })
    if (made.status !== 'proposed') throw new Error('expected a proposal')
    const { proposalId } = made
    const { noteTypeId } = made.result as { noteTypeId: string }
    const { result } = await batch(
      [{ noteTypeId, fields: { Name: 'France', Image: '![](map.png)' } }],
      [file('map.png')],
      { proposalId },
    )
    const change = { noteTypeId, field: 'Image', name: 'Map' }
    await bus.call('mcp', 'noteType.field.rename', change, { proposalId })
    await bus.call('mcp', 'noteType.field.add', { noteTypeId, name: 'Image' }, { proposalId })
    await batch(
      [{ noteId: result.noteIds[0], fields: { Image: '![](flag.png)' } }],
      [file('flag.png', 'b')],
      { proposalId },
    )
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ 'map-aaaaaaaa.png': 'a', 'flag-bbbbbbbb.png': 'b' })
  })

  test('a name matches however its accents are written, and missing images are told', async () => {
    const { bus, batch, media } = await library()
    const { proposalId, result } = await batch(
      [
        basic('![](re\u0301gion.png) [sound:gone.mp3]'),
        basic('Write `<img src="code.png">`, see [this](page.html), <img src="lost.png">'),
      ],
      [file('r\u00e9gion.png')],
    )

    expect(result).toMatchObject({ missingImages: ['gone.mp3', 'lost.png'] })
    expect(result).not.toHaveProperty('unusedImages')
    await bus.execute('proposal.apply', { proposalId })
    expect(await media()).toEqual({ 'r\u00e9gion-aaaaaaaa.png': 'a' })
  })

  test('no tool shows files, and an agent that sends some is refused', async () => {
    const { bus, ids } = await library()
    expect(JSON.stringify(mcpTools().definitions)).not.toContain('"files"')
    await expect(
      bus.call('mcp', 'note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        ...basic('![](map.png)'),
        tags: [],
        files: [file('map.png')],
      }),
    ).rejects.toMatchObject({ code: 'invalidParams', issues: [expect.stringContaining('files')] })
  })

  test('a batch checked first answers with the one it repeats, images included', async () => {
    const { batch, bus, ids } = await library()
    const notes = [basic('![](map.png)')]
    const first = await batch(notes, [file('map.png')], { requestId: 'a', sent: ['one'] })
    const check = (sent: string) =>
      bus.call(
        'mcp',
        'note.batch.write',
        { deckId: ids.decks.chemistry, noteTypeId: 'basic', notes },
        { files: [file('map.png', '0')], requestId: 'a', sent: [sent], dryRun: 'unlessProposed' },
      )

    expect(await check('one')).toMatchObject({
      status: 'proposed',
      proposalId: first.proposalId,
    })
    await expect(check('another')).rejects.toThrow('already proposed another change')
  })
})
