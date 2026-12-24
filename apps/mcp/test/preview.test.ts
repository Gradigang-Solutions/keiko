import { expect, test } from 'vitest'
import { connectTo, fakeNet, png, textOf } from './images.ts'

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
    const tokens = [...text.matchAll(/preview#([\w.-]+)/g)].map((match) => match[1]!)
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
  expect(cards.map((card) => card.files)).toContainEqual({ 'map.png': `https://files/${hash}` })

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
