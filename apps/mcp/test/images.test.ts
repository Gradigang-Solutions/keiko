import { describe, expect, test } from 'vitest'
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
      { files: [{ name: 'map.png', hash: [...stored.keys()][0], size: png('map').length }] },
      { files: [{ name: 'b.jpg' }] },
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
