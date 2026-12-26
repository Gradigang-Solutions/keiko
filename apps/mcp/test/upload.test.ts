import { randomBytes } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { connectTo, png } from './images.ts'
import { zip, type ZipFile } from './zip.ts'

const note = (Front: string) => ({ fields: { Front, Back: 'A' } })

async function uploading() {
  const connected = await connectTo()
  const written = (...notes: object[]) =>
    JSON.stringify({ deckId: connected.deckId, noteTypeId: 'basic', notes })
  const deck = (...fronts: string[]): ZipFile => ({
    name: 'notes.json',
    data: written(...fronts.map(note)),
  })
  return { ...connected, written, deck }
}

describe('the upload link', () => {
  test('a script sends notes as JSON, and again after a lost reply', async () => {
    const { link, send, written, proposals } = await uploading()
    const { token, answer } = await link()
    expect(answer).toContain('notes.json')
    const body = written(note('One?'), note('Two?'))

    const first = await send(token, body)
    expect(first).toMatchObject({ status: 200, added: 2, cards: 2 })
    expect([first['itemId'], first['firstItemId'], first['lastItemId']]).toEqual([
      undefined,
      expect.any(String),
      expect.any(String),
    ])
    expect(first['noteIds']).toHaveLength(2)
    expect(await send(token, body)).toMatchObject({ status: 200, proposalId: first['proposalId'] })
    const other = await send(token, written(note('Three?')))
    expect(other).toMatchObject({ status: 400, error: expect.stringContaining('another link') })
    expect(await proposals()).toHaveLength(1)
  })

  test('a pending note is corrected without its image again', async () => {
    const { link, send, written, proposals } = await uploading()
    const made = await send(
      (await link()).token,
      zip([
        { name: 'notes.json', data: written(note('![](map.png)')) },
        { name: 'map.png', data: png('map') },
      ]),
    )
    const { proposalId, noteIds } = made as unknown as { proposalId: string; noteIds: string[] }
    const { token } = await link({ proposalId })
    const corrected = await send(
      token,
      JSON.stringify({ notes: [{ noteId: noteIds[0], fields: { Back: 'Europe' } }] }),
    )
    expect(corrected).toMatchObject({ status: 200, proposalId, changed: 1 })
    expect(corrected['missingImages']).toBeUndefined()
    expect(await proposals()).toHaveLength(1)
    const again = await send(
      (await link({ proposalId })).token,
      written(note('![](map.png) again')),
    )
    expect(again).toMatchObject({ status: 200, added: 1 })
    expect(again['missingImages']).toBeUndefined()
  })

  test('a zip brings notes and images, whatever folder or system made it', async () => {
    const { link, send, deck, stored, proposals } = await uploading()
    const { token } = await link()
    const answer = await send(
      token,
      zip([
        { name: 'deck/', data: '' },
        { ...deck('![](map.png)', '![](re\u0301gion.png)'), name: 'deck/notes.json' },
        { name: 'deck/images/map.png', data: png('map') },
        { name: 'deck/images/r\u00e9gion.png', data: png('region') },
        { name: 'deck/make.py', data: 'print()' },
        { name: 'deck/READ ME (1).txt', data: 'x' },
        { name: 'deck/.DS_Store', data: 'x' },
        { name: '__MACOSX/deck/._map.png', data: 'x' },
      ]),
    )

    expect(answer).toMatchObject({
      status: 200,
      added: 2,
      unusedImages: ['make.py', 'READ ME (1).txt'],
    })
    expect(stored.size).toBe(2)
    const [proposal] = await proposals()
    expect(proposal!.items.map((item) => item.params)).toMatchObject([
      { files: [{ sourceName: 'map.png' }] },
      { files: [{ sourceName: 'r\u00e9gion.png' }] },
    ])
  })

  test('it joins the proposal the link names, takes a corrected batch, or only checks', async () => {
    const { link, send, written, proposals } = await uploading()
    const { token } = await link()
    const wrong = await send(token, written({ fields: { Nope: 'x' } }))
    expect(wrong).toMatchObject({ status: 400, problems: [expect.stringContaining('notes.0')] })
    const { proposalId } = await send(token, written(note('One?')))

    const joining = await link({ proposalId })
    expect(await send(joining.token, written(note('Two?')))).toMatchObject({ proposalId })
    const checking = await link({ dryRun: true })
    expect(await send(checking.token, written(note('Three?')))).toMatchObject({
      status: 200,
      checked: true,
      added: 1,
    })
    expect((await proposals()).map((proposal) => proposal.items.length)).toEqual([2])
  })

  test('a link that isn’t valid any more, or whose client was disconnected, is refused', async () => {
    const { link, send, written, connection, proposals } = await uploading()
    const { token } = await link()

    expect(await send('made-up', written(note('One?')))).toMatchObject({ status: 401 })
    connection.allowed = false
    expect(await send(token, written(note('One?')))).toMatchObject({ status: 401 })
    expect(await proposals()).toEqual([])
  })

  test('a broken or lying zip is refused whole', async () => {
    const { link, send, deck, stored, proposals } = await uploading()
    const { token } = await link()
    const map = { name: 'map.png', data: png('map') }
    const whole = zip([deck('![](map.png)'), map])
    const bodies: Record<string, string | Uint8Array<ArrayBuffer>> = {
      truncated: whole.slice(0, whole.length - 30),
      'cut in the middle': whole.slice(40),
      'wrong checksum': zip([deck('![](map.png)'), { ...map, crc: 1 }]),
      'larger than declared': zip([deck('![](map.png)'), { ...map, size: 3 }]),
      'past the limit': zip([deck('![](map.png)'), { ...map, size: 300 * 1024 * 1024 }]),
      'the same name twice': zip([deck('![](map.png)'), map, map]),
      'two images under one name': zip([
        deck('![](map.png)'),
        map,
        { name: 'other/map.png', data: png('other') },
      ]),
      'a file claiming the rest of the zip': zip([
        deck('![](map.png)'),
        { ...map, packed: 5000 },
        { name: 'padding.bin', data: randomBytes(9000) },
      ]),
      'an unusable name': zip([deck('<img src="my map.png">'), { ...map, name: 'my map.png' }]),
      climbing: zip([deck('![](map.png)'), { ...map, name: '../map.png' }]),
      'no notes': zip([map]),
      'not an image': zip([deck('![](map.png)'), { name: 'map.png', data: '<html>' }]),
      'not JSON': '{"notes": [',
      'not a batch': '[]',
    }

    for (const [what, body] of Object.entries(bodies)) {
      const answer = await send(token, body)
      expect([what, answer.status]).toEqual([what, 400])
      expect(answer['error']).toEqual(expect.any(String))
    }
    expect(stored.size).toBe(0)
    expect(await proposals()).toEqual([])
  })

  test('one too large stops as it streams, and a user sends one at a time', async () => {
    const { link, send, written } = await uploading()
    const { token } = await link()
    let sent = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 8 * 1024 * 1024
        controller.enqueue(new Uint8Array(8 * 1024 * 1024))
      },
    })
    const large = send(token, endless)
    expect(await send(token, written(note('One?')))).toMatchObject({ status: 409 })
    expect(await large).toMatchObject({ status: 413 })
    expect(sent).toBeLessThan(260 * 1024 * 1024)
    expect(await send(token, written(note('One?')))).toMatchObject({ status: 200 })
  })
})
