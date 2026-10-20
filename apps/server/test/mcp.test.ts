import {
  Client,
  StreamableHTTPClientTransport,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
} from '@modelcontextprotocol/client'
import { expect, test } from 'vitest'
import { testServer, URL as API } from './testServer.ts'

const server = testServer()
const callback = 'http://localhost:9999/callback'
const fetch = (input: string | URL | Request, init?: RequestInit) =>
  Promise.resolve(server.app.fetch(new Request(input, init)))

/** An MCP client as Claude is one: it finds Keiko's sign-in itself, and keeps what it's given. */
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
    // What the server refuses is forgotten, and the client signs in again.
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

  // Unknown to Keiko, the client discovers its sign-in, registers, and sends the user to it.
  const first = app.transport()
  await expect(new Client({ name: 'claude', version: '1' }).connect(first)).rejects.toThrow(
    'Unauthorized',
  )
  expect(app.sent.to).not.toBeNull()
  // Signed in, the user lands on the app's connect page, and allows the client there.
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

  // Settings › Connected apps lists it; disconnecting refuses its next call at once.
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
  // Its tokens are gone: it can't refresh them, forgets them, and sends the user to allow it again.
  app.sent.to = null
  await expect(client.callTool({ name: 'deck_list', arguments: {} })).rejects.toThrow(
    'Unauthorized',
  )
  expect(app.sent.to).not.toBeNull()
})
