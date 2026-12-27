import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createTestApp, createTestServer } from '@keiko/commands/testing'
import { describe, expect, test } from 'vitest'
import { createMcpEndpoint, createMcpLibraries } from '../src/index.ts'

const frenchId = '0199f1a2-3b4c-7d5e-8f60-718293a4b5c6'

/** As Claude connects it, reaching the endpoint in process. */
async function connect(endpoint: (request: Request) => Promise<Response>) {
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      fetch: (input, init) => endpoint(new Request(input, init)),
    }),
  )
  return client
}

const textOf = (result: Awaited<ReturnType<Client['callTool']>>) =>
  (result.content as { type: string; text: string }[]).map((part) => part.text).join('')

describe('mcp', () => {
  test('an MCP library of another layout is made again; one that fails to open otherwise is kept', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'keiko-mcp-'))
    const libraries = createMcpLibraries({ dir, server: createTestServer() })
    const layoutOf = (userId: string) => {
      const db = new DatabaseSync(join(dir, `${userId}.sqlite`))
      const row = db.prepare(`SELECT body FROM system WHERE key = 'layout'`).get()
      db.close()
      return row?.['body']
    }
    for (const [userId, layout] of [
      ['old', '99'],
      ['damaged', '{'],
    ]) {
      const db = new DatabaseSync(join(dir, `${userId}.sqlite`))
      db.exec('CREATE TABLE system (key TEXT PRIMARY KEY, body TEXT NOT NULL)')
      db.prepare('INSERT INTO system (key, body) VALUES (?, ?)').run('layout', layout!)
      db.close()
    }
    try {
      await libraries.use('old', async () => {})
      await expect(libraries.use('damaged', async () => {})).rejects.toBeInstanceOf(SyntaxError)
      await libraries.close()
      expect(layoutOf('old')).not.toBe('99')
      expect(layoutOf('damaged')).toBe('{')
    } finally {
      await libraries.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('a client reads the library and proposes changes the user applies on a device', async () => {
    const server = createTestServer()
    const phone = createTestApp({ server, deviceId: 'phone' })
    await phone.bus.execute('deck.create', { name: 'Spanish', color: 'blue' })
    await phone.bus.execute('sync.run')
    const endpoint = createMcpEndpoint({
      libraries: createMcpLibraries({
        dir: null,
        server,
        now: phone.clock.now,
        version: '1.3.0',
      }),
      identify: async () => ({
        account: { userId: 'user-test', name: 'Ada', email: 'ada@example.com', image: null },
        client: 'Claude',
      }),
    })
    const client = await connect(endpoint)

    const { tools } = await client.listTools()
    const noteCreate = tools.find((tool) => tool.name === 'note_create')
    expect(noteCreate?.inputSchema.properties).toHaveProperty('proposalId')
    expect(tools.some((tool) => tool.name === 'ai_chat_list')).toBe(false)
    expect(client.getInstructions()).toContain('Ada (ada@example.com)')
    expect(textOf(await client.callTool({ name: 'deck_list', arguments: {} }))).toContain('Spanish')
    expect(textOf(await client.callTool({ name: 'account_get', arguments: {} }))).toContain(
      'ada@example.com',
    )
    expect(textOf(await client.callTool({ name: 'app_version_get', arguments: {} }))).toContain(
      '1.3.0',
    )

    const deck = textOf(
      await client.callTool({
        name: 'deck_create',
        arguments: { name: 'French', color: 'rose', deckId: frenchId },
      }),
    )
    const proposalId = /proposal (\S+),/.exec(deck)?.[1]
    expect(proposalId).toBeDefined()
    const card = await client.callTool({
      name: 'note_create',
      arguments: {
        proposalId,
        deckId: frenchId,
        noteTypeId: 'basic',
        fields: { Front: 'Le chat?', Back: 'The cat' },
        tags: [],
      },
    })
    expect(card.isError).toBeFalsy()

    await phone.bus.execute('sync.run')
    const pending = await phone.bus.query('proposal.list', {})
    expect(pending).toMatchObject([
      { id: proposalId, source: { actor: 'mcp', client: 'Claude' }, items: 2 },
    ])
    await phone.bus.execute('proposal.apply', { proposalId: proposalId! })
    expect(await phone.store.get('decks', frenchId)).toMatchObject({ name: 'French' })
    await phone.bus.execute('sync.run')

    const late = await client.callTool({
      name: 'deck_rename',
      arguments: { proposalId, deckId: frenchId, name: 'Français' },
    })
    expect(late.isError).toBe(true)
    expect(textOf(late)).toContain('No pending proposal')
  })

  test('the instructions fit what clients read, whatever the account’s name', async () => {
    const endpoint = createMcpEndpoint({
      libraries: createMcpLibraries({ dir: null, server: createTestServer() }),
      identify: async () => ({
        account: {
          userId: 'user-test',
          name: 'A'.repeat(200),
          email: `${'a'.repeat(308)}@example.com`,
          image: null,
        },
        client: 'Claude',
      }),
    })
    const client = await connect(endpoint)

    const instructions = client.getInstructions()!
    expect(instructions.length).toBeLessThan(3800)
    for (const said of ['isn’t closed', 'proposalId', 'The card rules'])
      expect(instructions).toContain(said)
    const { tools } = await client.listTools()
    expect(tools.find((tool) => tool.name === 'note_create')?.description).toContain(
      'makes no card',
    )
  })

  test('a retried change is proposed once, and the client withdraws its proposal', async () => {
    const server = createTestServer()
    const phone = createTestApp({ server, deviceId: 'phone' })
    await phone.bus.execute('sync.run')
    const endpoint = createMcpEndpoint({
      libraries: createMcpLibraries({ dir: null, server, now: phone.clock.now }),
      identify: async () => ({
        account: { userId: 'user-test', name: 'Ada', email: 'ada@example.com', image: null },
        client: 'Claude',
      }),
    })
    const client = await connect(endpoint)
    const create = () =>
      client.callTool({
        name: 'deck_create',
        arguments: { name: 'French', color: 'rose', deckId: frenchId, retryId: 'french-deck' },
      })

    const checked = await client.callTool({
      name: 'deck_create',
      arguments: { name: 'French', color: 'rose', deckId: frenchId, dryRun: true },
    })
    expect(textOf(checked)).toMatch(/^Checked, not proposed: it would change 1 deck/)
    await phone.bus.execute('sync.run')
    expect(await phone.bus.query('proposal.list', {})).toEqual([])

    const first = textOf(await create())
    expect(textOf(await create())).toBe(first)
    expect(first).toContain(frenchId)
    const proposalId = /proposal (\S+),/.exec(first)![1]!
    const withdrawn = await client.callTool({
      name: 'proposal_withdraw',
      arguments: { proposalId },
    })
    expect(withdrawn.isError).toBeFalsy()
    await phone.bus.execute('sync.run')
    expect(await phone.bus.query('proposal.list', {})).toEqual([])
  })
})
