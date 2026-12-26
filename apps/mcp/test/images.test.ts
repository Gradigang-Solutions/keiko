import { describe, expect, test } from 'vitest'
import { addressedImages } from '../src/images.ts'
import { connectTo, fakeNet, jpeg, png, PUBLIC, textOf } from './images.ts'

const picture = 'https://pictures.example/map.png'

describe('images by address', () => {
  test('notes come with their images, stored once the batch passes', async () => {
    const net = fakeNet({ [picture]: png('map'), 'https://pictures.example/b': jpeg('b') })
    const { call, stored, proposals } = await connectTo({ net })
    const answer = await call([['![](map.png)'], ['![](b.jpg)'], ['No image']], {
      images: [
        { name: 'map.png', url: picture },
        { name: 'b.jpg', url: 'https://pictures.example/b' },
        { name: 'nobody.png', url: 'https://pictures.example/never' },
      ],
    })

    expect(answer.isError).toBeFalsy()
    expect(textOf(answer)).toContain('"unusedImages":["nobody.png"]')
    expect([...stored.values()].map((bytes) => bytes.length)).toEqual([
      png('map').length,
      jpeg('b').length,
    ])
    const [proposal] = await proposals()
    expect(proposal!.items.map((item) => item.params)).toMatchObject([
      { files: [{ sourceName: 'map.png', hash: [...stored.keys()][0], size: png('map').length }] },
      { files: [{ sourceName: 'b.jpg' }] },
      {},
    ])
    expect(net.asked).toEqual([picture, 'https://pictures.example/b'])
  })

  test('a batch sent again answers with the first, fetching nothing', async () => {
    const net = fakeNet({ [picture]: png('map') })
    const { call, proposals } = await connectTo({ net })
    const send = () =>
      call([['![](map.png)']], { images: [{ name: 'map.png', url: picture }], retryId: 'one' })
    await send()

    expect((await send()).isError).toBeFalsy()
    expect(net.asked).toHaveLength(1)
    expect(await proposals()).toHaveLength(1)
  })

  test('a note that can’t work stops it before any image is fetched', async () => {
    const net = fakeNet({ [picture]: png('map') })
    const { call } = await connectTo({ net })
    const answer = await call([['![](map.png)', { noteTypeId: 'none' }]], {
      images: [{ name: 'map.png', url: picture }],
    })

    expect(answer.isError).toBe(true)
    expect(textOf(answer)).toContain('notes.0')
    expect(net.asked).toEqual([])
  })

  test('every image that can’t be used is told at once, and nothing is kept', async () => {
    const at = (host: string) => `https://${host}/a.png`
    const names: Record<string, string[]> = {
      'inside.example': ['10.0.0.8'],
      'loop.example': ['127.0.0.1'],
      'link.example': ['169.254.169.254'],
      'tail.example': ['100.101.102.103'],
      'mapped.example': ['::ffff:10.0.0.8'],
      'local6.example': ['fd00::1'],
      'mixed.example': [PUBLIC, '192.168.1.1'],
      'nowhere.example': [],
    }
    const net = fakeNet(
      {
        [at('inwards.example')]: { location: 'https://inside.example/a.png' },
        [at('round.example')]: { location: at('round.example') },
        [at('large.example')]: new Uint8Array(10 * 1024 * 1024 + 1),
        [at('page.example')]: new TextEncoder().encode('<html>'),
        [at('absent.example')]: { status: 404 },
      },
      names,
    )
    const urls = [
      ...Object.keys(names).map(at),
      ...['inwards', 'round', 'large', 'page', 'absent'].map((name) => at(`${name}.example`)),
      'http://pictures.example/a.png',
      'https://pictures.example:8443/a.png',
      'https://user:secret@pictures.example/a.png',
      'https://1.1.1.1/a.png',
      'https://0x7f000001/a.png',
      'https://[::1]/a.png',
      'file:///etc/passwd',
    ]
    const { call, stored, proposals } = await connectTo({ net })
    const answer = await call([[urls.map((_, i) => `![](i${i}.png)`).join(' ')]], {
      images: urls.map((url, i) => ({ name: `i${i}.png`, url })),
    })

    expect(answer.isError).toBe(true)
    for (const i of urls.keys()) expect(textOf(answer)).toContain(`images.${i}: `)
    expect(textOf(answer)).not.toMatch(/10\.0\.0\.8|169\.254|404/)
    expect(net.reached.every((address) => address === PUBLIC)).toBe(true)
    expect(stored.size).toBe(0)
    expect(await proposals()).toEqual([])
  })

  test('a note type brings the images its templates show', async () => {
    const net = fakeNet({ 'https://pictures.example/blank.png': png('blank') })
    const { client, stored, proposals } = await connectTo({ net })
    const create = (url: string) =>
      client.callTool({
        name: 'noteType_create',
        arguments: {
          name: 'Region',
          fields: [{ name: 'Name' }],
          templates: [{ name: 'Map', front: '<img src="blank.png">{{Name}}', back: '{{Name}}!' }],
          images: [{ name: 'blank.png', url }],
        },
      })
    expect((await create('https://pictures.example/gone.png')).isError).toBe(true)
    expect(await proposals()).toHaveLength(0)
    expect(textOf(await create('https://pictures.example/blank.png'))).toContain('Proposed')
    expect(stored.size).toBe(1)
    const [proposal] = await proposals()
    expect(proposal!.items[0]!.params).toMatchObject({ files: [{ sourceName: 'blank.png' }] })
  })

  test('an image that was not needed is never kept, nor shown by a later change', async () => {
    const url = 'https://pictures.example/blank.png'
    const { client, stored, proposals } = await connectTo({ net: fakeNet({ [url]: png('blank') }) })
    const front = '<img src="blank.png">{{Name}}'
    const call = async (name: string, more: object) => {
      const [proposal] = await proposals()
      const answer = await client.callTool({
        name,
        arguments: { ...(proposal ? { proposalId: proposal.id } : {}), ...more },
      })
      return textOf(answer)
    }
    const type = {
      name: 'Region',
      fields: [{ name: 'Name' }],
      templates: [{ name: 'Map', front, back: '{{Name}}!' }],
      images: [{ name: 'blank.png', url }],
    }
    await call('noteType_create', type)
    expect(await call('noteType_create', type)).toContain('"unusedImages":["blank.png"]')
    const noteTypeId = '019b8d62-7a80-7000-8000-000000000001'
    await call('noteType_create', { ...type, noteTypeId })
    await call('note_batch_write', {
      deck: 'Europe',
      noteTypeId,
      notes: [{ fields: { Name: '![](blank.png)' } }],
      images: [{ name: 'blank.png', url }],
    })

    const [proposal] = await proposals()
    const kept = proposal!.items.flatMap(
      (item) => (item.params as { files?: { hash: string }[] }).files ?? [],
    )
    expect(kept.length).toBeGreaterThan(1)
    expect(new Set(kept.map((file) => file.hash))).toEqual(new Set(stored.keys()))
  })

  test('hostile images are told apart at once, and none that could run script is kept', async () => {
    const svg = (inside: string, before = '') =>
      new TextEncoder().encode(`${before}<svg xmlns="http://www.w3.org/2000/svg">${inside}</svg>`)
    const bad: Record<string, Uint8Array> = {
      'comments.svg': new TextEncoder().encode(`${'<!---->'.repeat(500)}<sv`),
      'doctypes.svg': new TextEncoder().encode(`${'<!DOCTYPE[]>'.repeat(300)}<sv`),
      'script.svg': svg('<script>alert(1)</script>'),
      'prefixed.svg': svg('<s:script xmlns:s="http://www.w3.org/2000/svg">alert(1)</s:script>'),
      'handler.svg': svg('<rect onclick="alert(1)"/>'),
      'link.svg': svg('<a href="java&#115;cript:alert(1)"><rect/></a>'),
      'foreign.svg': svg('<foreignObject><iframe src="x"/></foreignObject>'),
      'entity.svg': svg('&x;', '<!DOCTYPE svg [<!ENTITY x "y">]>'),
      'drawn.png': svg('<rect/>'),
    }
    const good: Record<string, Uint8Array> = {
      'plain.svg': svg('<path d="M0 0"/>', '\uFEFF<?xml version="1.0"?>\n<!-- a -->\n<!-- b -->'),
      'doctype.svg': svg(
        '<text>on = one</text>',
        '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x">',
      ),
    }
    const at = (name: string) => `https://pictures.example/${name}`
    const sent = async (pages: Record<string, Uint8Array>) => {
      const names = Object.keys(pages)
      const net = fakeNet(Object.fromEntries(names.map((name) => [at(name), pages[name]!])))
      const connected = await connectTo({ net })
      const answer = await connected.call([[names.map((name) => `![](${name})`).join(' ')]], {
        images: names.map((name) => ({ name, url: at(name) })),
      })
      return { answer, stored: connected.stored }
    }

    const started = performance.now()
    const refused = await sent(bad)
    expect(performance.now() - started).toBeLessThan(2000)
    for (const i of Object.keys(bad).keys())
      expect(textOf(refused.answer)).toContain(`images.${i}: `)
    expect((await sent(good)).stored.size).toBe(2)
  })

  test('images past 200 MB together stop the fetching, one batch at a time', async () => {
    const urls = Array.from({ length: 60 }, (_, i) => `https://pictures.example/${i}`)
    const large = new Uint8Array(9 * 1024 * 1024)
    large.set(png(''))
    const net = fakeNet(Object.fromEntries(urls.map((url) => [url, large])))
    const { call, stored } = await connectTo({ net })
    const send = () =>
      call([[urls.map((_, i) => `![](${i}.png)`).join(' ')]], {
        images: urls.map((url, i) => ({ name: `${i}.png`, url })),
      })
    const answers = (await Promise.all([send(), send()])).map(textOf)

    expect(answers.some((answer) => answer.includes('200 MB'))).toBe(true)
    expect(answers.some((answer) => answer.includes('once it has answered'))).toBe(true)
    expect(net.asked.length).toBeLessThan(35)
    expect(stored.size).toBe(0)
  })

  test('nothing more is looked up once the time is over', async () => {
    let lookups = 0
    const urls = Array.from({ length: 100 }, (_, i) => `https://h${i}.example/a.png`)
    const source = addressedImages(
      urls.map((url, i) => ({ name: `${i}.png`, url })),
      {
        ...fakeNet({}),
        resolve() {
          lookups++
          return new Promise(() => {})
        },
      },
      50,
    )
    const { problems } = await source.load(new Set(source.names))

    expect(problems).toHaveLength(100)
    expect(lookups).toBeLessThan(10)
  })

  test('without room, a file store or a usable name, nothing is kept', async () => {
    const images = [{ name: 'map.png', url: picture }]
    const net = () => fakeNet({ [picture]: png('map') })
    const full = await connectTo({ net: net(), room: false })
    expect(textOf(await full.call([['![](map.png)']], { images }))).toContain('no room')
    expect(full.stored.size).toBe(0)

    const none = await connectTo({ net: net(), files: false })
    expect(textOf(await none.call([['![](map.png)']], { images }))).toContain('images')

    const named = await connectTo({ net: net() })
    const answer = textOf(
      await named.call([['![](map.png)']], {
        images: [
          ...images,
          { name: 'map.png', url: `${picture}?2` },
          { name: 'a map.png', url: picture },
        ],
      }),
    )
    expect(answer).toContain('images.1: ')
    expect(answer).toContain('images.2: ')
    expect(await named.proposals()).toEqual([])
  })
})
