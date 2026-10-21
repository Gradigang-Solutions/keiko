import { realEmail } from '@keiko/commands'
import { createMcpEndpoint, type McpCaller, type McpLibraries } from '@keiko/mcp'
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider'
import { verifyJwsAccessToken } from 'better-auth/oauth2'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { MCP_SCOPES, type Auth } from '../auth/auth.ts'
import { sessionOf } from '../auth/signedIn.ts'
import { createRateLimit } from '../rateLimit.ts'

export interface McpRoutesOptions {
  auth: Auth
  pool: Pool
  libraries: McpLibraries
  /** The MCP endpoint's URL, which its access tokens are for (`<PUBLIC_URL>/mcp`). */
  resource: string
  /** The tokens' issuer: Better Auth's URL (`<PUBLIC_URL>/auth`). */
  issuer: string
  /** MCP requests per user and minute. Defaults to 600. */
  perMinute?: number
}

/**
 * Where a client finds the resource's metadata (RFC 9728): the well-known path inserted before
 * the resource's own path, at its origin (a proxy there sends `/.well-known/oauth-*` here).
 */
export function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource)
  return `${url.origin}/.well-known/oauth-protected-resource${url.pathname.replace(/\/$/, '')}`
}

/**
 * The MCP endpoint (`/mcp`) and what MCP clients and Settings need around it (server.md §3.3):
 * the OAuth discovery documents, and the account's connected clients.
 */
export function mcpRoutes(options: McpRoutesOptions) {
  const { auth, pool, resource, issuer } = options
  const limit = createRateLimit({ max: options.perMinute ?? 600, windowMs: 60_000 })
  const app = new Hono()
  const metadataUrl = resourceMetadataUrl(resource)
  // The keys tokens are signed with, read in process (cached by the verifier, read again for an
  // unknown key: after a rotation).
  const keys = { auth }
  const api = auth.api as unknown as {
    getJwks(): Promise<{ keys: Record<string, unknown>[] }>
  }

  /** A JSON-RPC answer refusing the request, with the challenge that starts the sign-in. */
  function challenge(status: 401 | 403 | 429, message: string, error?: string) {
    const params = [`resource_metadata="${metadataUrl}"`, `scope="${MCP_SCOPES.join(' ')}"`]
    if (error) params.unshift(`error="${error}"`)
    return new Response(
      JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }),
      {
        status,
        headers: {
          'content-type': 'application/json',
          ...(status === 429 ? {} : { 'www-authenticate': `Bearer ${params.join(', ')}` }),
        },
      },
    )
  }

  /** The caller, from its access token: still allowed (Settings can disconnect a client at once). */
  async function identify(request: Request): Promise<McpCaller | Response> {
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!token) return challenge(401, 'Sign in to Keiko to connect')
    let claims: Record<string, unknown>
    try {
      claims = await verifyJwsAccessToken(token, {
        jwksFetch: () => api.getJwks(),
        jwksCacheKey: keys,
        verifyOptions: { issuer, audience: resource },
      })
    } catch {
      return challenge(401, 'This sign-in has expired or isn’t valid', 'invalid_token')
    }
    const userId = claims['sub']
    const clientId = claims['azp'] ?? claims['client_id']
    if (typeof userId !== 'string' || typeof clientId !== 'string') {
      return challenge(401, 'This sign-in isn’t valid', 'invalid_token')
    }
    const granted = new Set(String(claims['scope'] ?? '').split(' '))
    if (!MCP_SCOPES.every((scope) => granted.has(scope))) {
      return challenge(403, 'This client wasn’t allowed to read and propose', 'insufficient_scope')
    }
    // A JWT stays valid until it expires: the consent is what disconnecting removes.
    // And whose account it is: the client is told (`instructionsFor`), and its library records it.
    const allowed = await pool.query<{
      client: string | null
      name: string
      email: string
      image: string | null
    }>(
      `SELECT c.name AS client, u.name, u.email, u.image
       FROM "oauthConsent" k
       JOIN "oauthClient" c ON c."clientId" = k."clientId"
       JOIN "user" u ON u.id = k."userId"
       WHERE k."userId" = $1 AND k."clientId" = $2 LIMIT 1`,
      [userId, clientId],
    )
    const row = allowed.rows[0]
    if (!row) return challenge(401, 'This client was disconnected', 'invalid_token')
    if (!limit.take(userId)) return challenge(429, 'Too many requests: try again soon')
    // A passkey-only account's email is a placeholder (server.md §3.1): it has none.
    const email = realEmail(row.email)
    return { account: { userId, name: row.name, email, image: row.image }, client: row.client }
  }

  const endpoint = createMcpEndpoint({ libraries: options.libraries, identify })
  app.on(['GET', 'POST', 'DELETE'], '/mcp', (c) => endpoint(c.req.raw))

  // Discovery (RFC 9728, RFC 8414): the resource's metadata names Better Auth as its server.
  const resourceMetadata = (c: { json(body: unknown): Response }) =>
    c.json({
      resource,
      authorization_servers: [issuer],
      bearer_methods_supported: ['header'],
      scopes_supported: [...MCP_SCOPES],
      resource_name: 'Keiko',
    })
  app.get('/.well-known/oauth-protected-resource', resourceMetadata)
  app.get('/.well-known/oauth-protected-resource/*', resourceMetadata)
  const serverMetadata = oauthProviderAuthServerMetadata(
    auth as unknown as Parameters<typeof oauthProviderAuthServerMetadata>[0],
  )
  app.get('/.well-known/oauth-authorization-server', (c) => serverMetadata(c.req.raw))
  app.get('/.well-known/oauth-authorization-server/*', (c) => serverMetadata(c.req.raw))

  // The account's connected clients (Settings › Connected apps), and disconnecting one: its
  // consent and tokens go, so its next request is refused and it must be allowed again.
  app.get('/connections', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const rows = await pool.query<{ client_id: string; name: string | null; created_at: Date }>(
      `SELECT k."clientId" AS client_id, c.name, k."createdAt" AS created_at
       FROM "oauthConsent" k JOIN "oauthClient" c ON c."clientId" = k."clientId"
       WHERE k."userId" = $1 ORDER BY k."createdAt" DESC`,
      [session.user.id],
    )
    return c.json({
      endpoint: resource,
      connections: rows.rows.map((row) => ({
        clientId: row.client_id,
        name: row.name ?? row.client_id,
        connectedAt: row.created_at.getTime(),
      })),
    })
  })
  app.delete('/connections/:clientId', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const params = [session.user.id, c.req.param('clientId')]
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      for (const table of ['oauthConsent', 'oauthRefreshToken', 'oauthAccessToken']) {
        await client.query(`DELETE FROM "${table}" WHERE "userId" = $1 AND "clientId" = $2`, params)
      }
      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
    return c.json({ removed: true })
  })

  return app
}
