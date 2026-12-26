import { expect, test } from 'vitest'
import { connectTo, fakeNet, png, textOf } from './images.ts'
import { zip } from './zip.ts'

const MAP = 'https://pictures.example/map.png'

async function previewing() {
  const connected = await connectTo({ net: fakeNet({ [MAP]: png('map') }) })
  const proposed = textOf(
    await connected.call([['![](map.png)'], ['France']], {
      images: [{ name: 'map.png', url: MAP }],
    }),
  )
  const proposalId = /proposal ([^,]+),/.exec(proposed)![1]!
  const preview = async (params: object) => {
    const answer = await connected.client.callTool({
      name: 'card_preview',
      arguments: { ...params },
    })
    const text = textOf(answer)
    const tokens = [...text.matchAll(/preview\?[\w-]+#([\w.-]+)/g)].map((match) => match[1]!)
    return { text, tokens, error: answer.isError === true }
  }
  const open = async (token: string) => {
    const answer = await connected.endpoint.preview(
      new Request('http://localhost/mcp/preview', { method: 'POST', body: token }),
    )
    return { status: answer.status, body: (await answer.json()) as Record<string, unknown> }
  }
  return { ...connected, proposalId, preview, open }
}

test('an agent gets links to a proposal’s cards, which follow its changes', async () => {
  const { client, proposalId, preview, open, phone, stored } = await previewing()
  const { text, tokens } = await preview({ proposalId })
  expect(text).toContain('France')
  expect(text).toContain('data-ready')
  expect(tokens).toHaveLength(1)

  const { status, body } = await open(tokens[0]!)
  expect(status).toBe(200)
  const cards = body['cards'] as { card: string; files: Record<string, string> }[]
  expect(cards).toHaveLength(2)
  const hash = [...stored.keys()][0]!
  expect(cards.map((card) => card.files)).toContainEqual({
    [`map-${hash.slice(0, 8)}.png`]: `https://files/${hash}`,
  })

  await phone.bus.execute('sync.run')
  const { items } = await phone.bus.query('proposal.get', { proposalId })
  const france = (items[1]!.params as { noteId: string }).noteId
  await client.callTool({
    name: 'note_update',
    arguments: { noteId: france, fields: { Back: 'Paris' }, proposalId },
  })
  expect(JSON.stringify((await open(tokens[0]!)).body)).toContain('Paris')

  await phone.bus.execute('sync.run')
  await phone.bus.execute('proposal.discard', { proposalId })
  await phone.bus.execute('sync.run')
  expect((await open(tokens[0]!)).body).toMatchObject({ closed: 'discarded', cards: [] })
})

test('a preview link is only that, for as long as the client is connected', async () => {
  const { proposalId, preview, open, link, send, connection, client } = await previewing()
  const [token] = (await preview({ proposalId })).tokens as [string]
  expect((await open((await link()).token)).status).toBe(401)
  expect((await send(token, '{}')).status).toBe(401)
  expect((await open('made-up')).status).toBe(401)
  connection.allowed = false
  expect((await open(token)).status).toBe(401)

  connection.allowed = true
  connection.busy = true
  expect((await open(token)).status).toBe(429)
  const refused = await client.callTool({ name: 'card_preview', arguments: { deckId: 'nowhere' } })
  expect(refused.isError).toBe(true)
  expect(textOf(refused)).toContain('proposalId')
})

test('the page’s route reads no more than a link, and answers for a proposal that is gone', async () => {
  const { endpoint, preview, proposalId, open, issued } = await previewing()
  let sent = 0
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 65_536
      if (sent > 64 * 1024 * 1024) controller.close()
      else controller.enqueue(new Uint8Array(65_536))
    },
  })
  const answer = await endpoint.preview(
    new Request('http://localhost/', { method: 'POST', body, duplex: 'half' } as RequestInit),
  )
  expect(answer.status).toBe(413)
  expect(sent).toBeLessThan(1024 * 1024)

  const [token] = (await preview({ proposalId })).tokens as [string]
  issued.get(token)!['proposalId'] = 'gone'
  expect(await open(token)).toMatchObject({ status: 200, body: { cards: [] } })
})

test('the sample has the widest, the tallest and the smallest image sent', async () => {
  const { link, send, deckId, client } = await connectTo()
  const u16 = (value: number) => [value & 255, value >> 8]
  const u16be = (value: number) => [value >> 8, value & 255]
  const ascii = (value: string) => [...Buffer.from(value, 'latin1')]
  const pngOf = (width: number, height: number) => [
    ...ascii('\x89PNG\r\n\x1a\n\0\0\0\rIHDR\0\0'),
    ...u16be(width),
    0,
    0,
    ...u16be(height),
  ]
  const images: Record<string, number[]> = {
    ...Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [`plain${i}.png`, pngOf(800 + i, 600)]),
    ),
    'widest.jpg': [
      ...ascii('\xff\xd8\xff\xe0\0\x04ab\xff\xc2\0\x0b\x08'),
      ...u16be(500),
      ...u16be(4000),
    ],
    'tallest.webp': [
      ...ascii('RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0'),
      ...u16(499),
      0,
      ...u16(3999),
      0,
    ],
    'smallest.gif': [...ascii('GIF89a'), ...u16(60), ...u16(50)],
  }
  const { token } = await link()
  const sent = await send(
    token,
    zip([
      {
        name: 'notes.json',
        data: JSON.stringify({
          deckId,
          noteTypeId: 'basic',
          notes: Object.keys(images).map((name) => ({
            fields: { Front: `![](${name})`, Back: 'A' },
          })),
        }),
      },
      ...Object.entries(images).map(([name, bytes]) => ({ name, data: new Uint8Array(bytes) })),
    ]),
  )
  const shown = textOf(
    await client.callTool({
      name: 'card_preview',
      arguments: { proposalId: sent['proposalId'] },
    }),
  )
  for (const name of ['widest', 'tallest', 'smallest']) expect(shown).toContain(`[image: ${name}-`)
})
