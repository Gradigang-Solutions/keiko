import {
  Client,
  StreamableHTTPClientTransport,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from '@modelcontextprotocol/client'
import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { zip } from '../../mcp/test/zip.ts'
import { testServer, URL as API } from './testServer.ts'

const server = testServer({ files: true })
const callback = 'http://localhost:9999/callback'
const fetch = (input: string | URL | Request, init?: RequestInit) =>
  Promise.resolve(server.app.fetch(new Request(input, init)))

/** Finds Keiko's sign-in itself, and keeps what it's given. */
function claude() {
  let information: StoredOAuthClientInformation | undefined
  let tokens: StoredOAuthTokens | undefined
  let verifier = ''
  let discovery: OAuthDiscoveryState | undefined
  const sent: { to: URL | null } = { to: null }
  const provider: OAuthClientProvider = {
    get redirectUrl() {
      return callback
    },
    get clientMetadata() {
      return {
        client_name: 'Claude',
        redirect_uris: [callback],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'none',
      }
    },
    clientInformation: () => information,
    saveClientInformation: (saved) => void (information = saved),
    tokens: () => tokens,
    saveTokens: (saved) => void (tokens = saved),
    redirectToAuthorization: (url) => void (sent.to = url),
    saveCodeVerifier: (saved) => void (verifier = saved),
    codeVerifier: () => verifier,
    saveDiscoveryState: (saved) => void (discovery = saved),
    discoveryState: () => discovery,
    invalidateCredentials(scope) {
      if (scope === 'all' || scope === 'client') information = undefined
      if (scope === 'all' || scope === 'tokens') tokens = undefined
      if (scope === 'all' || scope === 'verifier') verifier = ''
      if (scope === 'all' || scope === 'discovery') discovery = undefined
    },
  }
  const transport = () =>
    new StreamableHTTPClientTransport(new URL(`${API}/mcp`), { authProvider: provider, fetch })
  return { sent, transport, clientId: () => information?.client_id }
}

test('an MCP client signs in with OAuth, proposes into the library, and is refused once disconnected', async () => {
  const userId = await server.newUser()
  const { authorization, sync } = await server.signIn(userId)
  const app = claude()

  const first = app.transport()
  await expect(new Client({ name: 'claude', version: '1' }).connect(first)).rejects.toThrow(
    'Unauthorized',
  )
  expect(app.sent.to).not.toBeNull()
  const authorize = await server.app.fetch(
    new Request(app.sent.to!, { headers: { authorization } }),
  )
  const page = new URL(authorize.headers.get('location')!)
  expect(page.origin + page.pathname).toBe('http://app.keiko.test/connect')
  const consent = await server.app.fetch(
    new Request(`${API}/auth/oauth2/consent`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ accept: true, oauth_query: page.search.slice(1) }),
    }),
  )
  const { url } = (await consent.json()) as { url: string }
  await first.finishAuth(new URL(url).searchParams)

  const client = new Client({ name: 'claude', version: '1' })
  await client.connect(app.transport())
  const proposed = await client.callTool({
    name: 'deck_create',
    arguments: { name: 'French', color: 'rose' },
  })
  expect(proposed.isError).toBeFalsy()
  const { rows } = await sync.pull(0, null)
  expect(rows.find((row) => row.table === 'proposals')?.row).toMatchObject({
    status: 'pending',
    source: { actor: 'mcp', client: 'Claude' },
  })

  const made = (proposed.content as { text: string }[])[0]!.text
  const proposalId = /proposal ([^,]+),/.exec(made)![1]!
  const link = await client.callTool({ name: 'note_upload_create', arguments: { proposalId } })
  const address = /'(http[^']+)'/.exec((link.content as { text: string }[])[0]!.text)![1]!
  const image = new Uint8Array([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...new TextEncoder().encode(userId),
  ])
  const notes = JSON.stringify({
    notes: [{ fields: { Front: '![](map.png)', Back: 'A' } }],
    noteTypeId: 'basic',
    deckId: /"deckId":"([^"]+)"/.exec(made)![1],
  })
  const upload = () =>
    server.app.fetch(
      new Request(address, {
        method: 'POST',
        body: zip([
          { name: 'notes.json', data: notes },
          { name: 'map.png', data: image },
        ]),
      }),
    )
  const uploaded = await upload()
  expect(await uploaded.json()).toMatchObject({ proposalId, added: 1 })
  const hash = createHash('sha256').update(image).digest('hex')
  expect(await server.libraries.referencedFiles(userId)).toContain(hash)
  const fetched = await server.app.fetch(
    new Request(`${API}/files/${hash}`, { headers: { authorization } }),
  )
  const kept = await globalThis.fetch(fetched.headers.get('location')!)
  expect(new Uint8Array(await kept.arrayBuffer())).toEqual(image)

  const seen = await client.callTool({ name: 'card_preview', arguments: { proposalId } })
  const token = /\/preview\?[\w-]+#([\w.-]+)/.exec(
    (seen.content as { text: string }[])[0]!.text,
  )![1]!
  const open = () =>
    server.app.fetch(new Request(`${API}/mcp/preview`, { method: 'POST', body: token }))
  const { cards } = (await (await open()).json()) as { cards: { files: Record<string, string> }[] }
  const shown = await globalThis.fetch(
    cards
      .map((card) => card.files[`map-${hash.slice(0, 8)}.png`])
      .find((url) => url !== undefined)!,
  )
  expect(new Uint8Array(await shown.arrayBuffer())).toEqual(image)

  const listed = await server.app.fetch(
    new Request(`${API}/connections`, { headers: { authorization } }),
  )
  expect(await listed.json()).toMatchObject({ connections: [{ name: 'Claude' }] })
  await server.app.fetch(
    new Request(`${API}/connections/${app.clientId()}`, {
      method: 'DELETE',
      headers: { authorization },
    }),
  )
  expect((await upload()).status).toBe(401)
  expect((await open()).status).toBe(401)
  app.sent.to = null
  await expect(client.callTool({ name: 'deck_list', arguments: {} })).rejects.toThrow(
    'Unauthorized',
  )
  expect(app.sent.to).not.toBeNull()
})
