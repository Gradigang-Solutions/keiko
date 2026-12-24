import { realEmail } from '@keiko/commands'
import { createMcpEndpoint, type McpCaller, type McpLibraries } from '@keiko/mcp'
import { oauthProviderAuthServerMetadata } from '@better-auth/oauth-provider'
import { verifyJwsAccessToken } from 'better-auth/oauth2'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { MCP_SCOPES, type Auth } from '../auth/auth.ts'
import { sessionOf } from '../auth/signedIn.ts'
import type { Limits } from '../admin/limits.ts'
import type { Tokens } from '../auth/tokens.ts'
import type { Files } from '../files/files.ts'
import { createRateLimit } from '../rateLimit.ts'

export interface McpRoutesOptions {
  auth: Auth
  pool: Pool
  libraries: McpLibraries
  stopping: AbortSignal
  resource: string
  issuer: string
  appUrl: string
  tokens: Tokens
  files: Files | null
  limits: Pick<Limits, 'fits' | 'recordFiles'>
  perMinute?: number
}

// RFC 9728: the well-known path goes before the resource's own path, at its origin.
function resourceMetadataUrl(resource: string): string {
  const url = new URL(resource)
  return `${url.origin}/.well-known/oauth-protected-resource${url.pathname.replace(/\/$/, '')}`
}

export function mcpRoutes(options: McpRoutesOptions) {
  const { auth, pool, resource, issuer, tokens, files, limits } = options
  const limit = createRateLimit({ max: options.perMinute ?? 600, windowMs: 60_000 })
  const previewLimit = createRateLimit({ max: 60, windowMs: 60_000 })
  const app = new Hono()
  const metadataUrl = resourceMetadataUrl(resource)
  // Cached by the verifier, read again for an unknown key (after a rotation).
  const keys = { auth }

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

  // A JWT stays valid until it expires: the consent is what disconnecting removes.
  async function callerOf(userId: string, clientId: string): Promise<McpCaller | null> {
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
    if (!row) return null
    const account = { userId, name: row.name, email: realEmail(row.email), image: row.image }
    return { account, client: row.client, clientId }
  }

  async function identify(request: Request): Promise<McpCaller | Response> {
    const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!token) return challenge(401, 'Sign in to Keiko to connect')
    let claims: Record<string, unknown>
    try {
      claims = await verifyJwsAccessToken(token, {
        jwksFetch: () => auth.api.getJwks(),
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
    const caller = await callerOf(userId, clientId)
    if (!caller) return challenge(401, 'This client was disconnected', 'invalid_token')
    if (!limit.take(userId)) return challenge(429, 'Too many requests: try again soon')
    return caller
  }

  const endpoint = createMcpEndpoint({
    stopping: options.stopping,
    libraries: options.libraries,
    identify,
    ...(files
      ? {
          files: {
            fits: (userId, images) => limits.fits(userId, images),
            async store(userId, images) {
              await files.put(userId, images)
              await limits.recordFiles(
                userId,
                images.map(({ hash, size }) => ({ hash, size })),
              )
            },
          },
        }
      : {}),
    previews: {
      url: `${options.appUrl}/preview`,
      take: (userId) => previewLimit.take(userId),
      downloads: async (userId, hashes) => (await files?.downloads(userId, hashes)) ?? {},
    },
    uploads: { url: `${resource}/upload`, issue: tokens.issue, check: tokens.check, callerOf },
  })
  app.on(['GET', 'POST', 'DELETE'], '/mcp', (c) => endpoint(c.req.raw))
  app.on(['POST', 'PUT'], '/mcp/upload/:token', (c) =>
    endpoint.upload(c.req.param('token'), c.req.raw),
  )

  app.post('/mcp/preview', (c) => endpoint.preview(c.req.raw))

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
  const serverMetadata = oauthProviderAuthServerMetadata(auth)
  app.get('/.well-known/oauth-authorization-server', (c) => serverMetadata(c.req.raw))
  app.get('/.well-known/oauth-authorization-server/*', (c) => serverMetadata(c.req.raw))

  app.get('/connections', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const { adapter } = await auth.$context
    const consents = await adapter.findMany<{ clientId: string; createdAt: Date }>({
      model: 'oauthConsent',
      where: [{ field: 'userId', value: session.user.id }],
      sortBy: { field: 'createdAt', direction: 'desc' },
    })
    const clients =
      consents.length === 0
        ? []
        : await adapter.findMany<{ clientId: string; name: string | null }>({
            model: 'oauthClient',
            where: [{ field: 'clientId', operator: 'in', value: consents.map((k) => k.clientId) }],
          })
    const names = new Map(clients.map((client) => [client.clientId, client.name]))
    return c.json({
      endpoint: resource,
      connections: consents
        .filter((consent) => names.has(consent.clientId))
        .map((consent) => ({
          clientId: consent.clientId,
          name: names.get(consent.clientId) ?? consent.clientId,
          connectedAt: new Date(consent.createdAt).getTime(),
        })),
    })
  })
  app.delete('/connections/:clientId', async (c) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const where = [
      { field: 'userId', value: session.user.id },
      { field: 'clientId', value: c.req.param('clientId') },
    ]
    const { adapter } = await auth.$context
    await adapter.transaction(async (trx) => {
      for (const model of ['oauthConsent', 'oauthRefreshToken', 'oauthAccessToken']) {
        await trx.deleteMany({ model, where })
      }
    })
    return c.json({ removed: true })
  })

  return app
}
