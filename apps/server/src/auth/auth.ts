import { createHash, randomUUID } from 'node:crypto'
import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { mcp } from '@better-auth/mcp'
import { passkey } from '@better-auth/passkey'
import { betterAuth, type BetterAuthOptions, type Session, type User } from 'better-auth'
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api'
import { getCurrentAdapter, type BetterAuthPlugin } from 'better-auth'
import { parseCookies } from 'better-auth/cookies'
import { bearer, jwt, multiSession } from 'better-auth/plugins'
import type { Pool } from 'pg'
import { passkeyEmail, UNNAMED_ACCOUNT } from '@keiko/commands'
import { deleteServerData } from '../schema.ts'
import type { Tokens } from './tokens.ts'

export interface OAuthClient {
  clientId: string
  clientSecret: string
}

export interface AuthConfig {
  pool: Pool
  /** Signs sessions and our tokens (`BETTER_AUTH_SECRET`). */
  secret: string
  tokens: Tokens
  /** The API's own URL (`PUBLIC_URL`). */
  publicUrl: string
  /** The MCP endpoint's URL: the resource its access tokens are for (server.md §3.3). */
  mcpResource: string
  /** The web app's origin (`APP_URL`): the passkeys' relying party (server.md §8). */
  appUrl: string
  /** More origins the app runs on (`TRUSTED_ORIGINS`). */
  trustedOrigins: readonly string[]
  /** The providers set up (a provider without a client is left off). */
  providers: { google?: OAuthClient; github?: OAuthClient; discord?: OAuthClient }
  /** How long a session counts as a fresh sign-in (deleting the account), in seconds. */
  freshAge?: number
  /** Better Auth's own request limits (off in tests). */
  rateLimit?: boolean
  /** Deletes a user's files (account deletion), when files are set up. */
  deleteFiles?: (userId: string) => Promise<void>
  /** Deletes a user's library file (storage.md §3). */
  deleteLibrary: (userId: string) => Promise<void>
}

/** What a passkey registration's `context` carries (`POST /account/passkey-signup` / `recover`). */
export type RegistrationGrant =
  { purpose: 'signup'; userId: string } | { purpose: 'recover'; userId: string; keyHash: string }

/** A recovery key's hash, whatever its spacing, dashes or case as typed. */
export const hashRecoveryKey = (key: string) =>
  createHash('sha256')
    .update(key.toUpperCase().replace(/[^A-Z2-7]/g, ''))
    .digest('hex')

const providerNames: Record<string, string> = {
  google: 'Google',
  github: 'GitHub',
  discord: 'Discord',
}

/**
 * What the server uses of Better Auth (its full inferred type names WebAuthn types this package
 * can't reach).
 */
export interface Auth {
  handler(request: Request): Promise<Response>
  api: {
    getSession(args: {
      headers: Headers
      query?: { disableRefresh?: boolean }
    }): Promise<{ session: Session; user: User } | null>
  }
  options: BetterAuthOptions
  $context: Promise<{
    sessionConfig: { freshAge: number }
    adapter: {
      findOne<T>(args: {
        model: string
        where: { field: string; value: string }[]
      }): Promise<T | null>
      delete(args: { model: string; where: { field: string; value: string }[] }): Promise<void>
      create<T>(args: {
        model: string
        data: Record<string, unknown>
        forceAllowId?: boolean
      }): Promise<T>
    }
    internalAdapter: {
      updateUser(userId: string, data: Record<string, unknown>): Promise<User>
      createSession(
        userId: string,
        dontRememberMe?: boolean,
        override?: Partial<Session>,
        overrideAll?: boolean,
      ): Promise<Session>
    }
  }>
}

/** Whether a session counts as a fresh sign-in: younger than `freshAge` seconds. */
export const isFresh = (session: Pick<Session, 'createdAt'>, freshAge: number) =>
  Date.now() - new Date(session.createdAt).getTime() < freshAge * 1000

/** What an MCP client is allowed: reading the library, and proposing changes (server.md §3.3). */
export const MCP_SCOPES = ['read', 'propose'] as const

/** The accounts one browser can hold signed in at once (server.md §3.4). */
export const MAXIMUM_SESSIONS = 20

/**
 * Keeps the multi-session plugin's per-account cookies in step with the sessions (server.md
 * §3.4). The plugin writes an account's cookie once, as the session starts, and never extends
 * it: when the session is refreshed (or made active), its cookie gets the session's lifetime
 * again, or the browser would drop it while the session lives on, and the account would drop
 * out of the listing. And the listing clears the cookies of sessions that are gone (ended from
 * another device), which would otherwise count towards the limit.
 */
const multiSessionCookies = (): BetterAuthPlugin => ({
  id: 'keiko-multi-session-cookies',
  hooks: {
    after: [
      {
        matcher: () => true,
        handler: createAuthMiddleware(async (ctx) => {
          const made = ctx.context.newSession
          if (!made) return
          const cookie = ctx.context.authCookies.sessionToken
          const name = `${cookie.name}_multi-${made.session.token.toLowerCase()}`
          // A new sign-in's cookie is the plugin's to write (or not, past the limit).
          if (!parseCookies(ctx.headers?.get('cookie') ?? '').has(name)) return
          await ctx.setSignedCookie(name, made.session.token, ctx.context.secret, {
            ...cookie.attributes,
            maxAge: ctx.context.sessionConfig.expiresIn,
          })
        }),
      },
      {
        matcher: (context) => context.path === '/multi-session/list-device-sessions',
        handler: createAuthMiddleware(async (ctx) => {
          const cookies = [...parseCookies(ctx.headers?.get('cookie') ?? '').keys()].filter((key) =>
            key.includes('_multi-'),
          )
          const tokens = new Map<string, string>()
          for (const key of cookies) {
            const token = await ctx.getSignedCookie(key, ctx.context.secret)
            if (typeof token === 'string') tokens.set(key, token)
          }
          if (tokens.size === 0) return
          const live = new Set(
            (await ctx.context.internalAdapter.findSessions([...tokens.values()]))
              .filter((found) => found.session.expiresAt > new Date())
              .map((found) => found.session.token),
          )
          for (const [key, token] of tokens) {
            if (!live.has(token)) {
              ctx.setCookie(key, '', {
                ...ctx.context.authCookies.sessionToken.attributes,
                maxAge: 0,
              })
            }
          }
        }),
      },
    ],
  },
})

/** Better Auth for Keiko (server.md §3). */
export function createAuth(config: AuthConfig): Auth {
  const { pool, tokens } = config
  const origins = [config.appUrl, ...config.trustedOrigins]

  function grantOf(context: string | null | undefined): RegistrationGrant {
    const payload = context ? tokens.check(context) : null
    const userId = payload?.['userId']
    if (typeof userId === 'string' && payload?.['purpose'] === 'signup') {
      return { purpose: 'signup', userId }
    }
    const keyHash = payload?.['keyHash']
    if (
      typeof userId === 'string' &&
      typeof keyHash === 'string' &&
      payload?.['purpose'] === 'recover'
    ) {
      return { purpose: 'recover', userId, keyHash }
    }
    throw new APIError('UNAUTHORIZED', { message: 'Start again: this sign-up has expired' })
  }

  const auth = betterAuth({
    database: pool,
    secret: config.secret,
    // Under `/auth` on the API (`<PUBLIC_URL>/auth`): a URL with a path is taken as it is.
    baseURL: `${config.publicUrl.replace(/\/$/, '')}/auth`,
    basePath: '/auth',
    trustedOrigins: origins,
    advanced: {
      // No schema check as it starts: the server migrates Better Auth's tables at every start,
      // and a failed migration stops it. The check ran before them, logging every table missing.
      database: { generateId: 'uuid', validateSchema: false },
      // The client's address as the proxy in front (Coolify's Traefik) sets it, overwriting
      // whatever the client sent: for rate limits.
      ipAddress: { ipAddressHeaders: ['x-real-ip'] },
    },
    session: { freshAge: config.freshAge ?? 10 * 60 },
    rateLimit: { enabled: config.rateLimit ?? true, storage: 'memory' },
    socialProviders: {
      ...(config.providers.google ? { google: config.providers.google } : {}),
      ...(config.providers.github ? { github: config.providers.github } : {}),
      ...(config.providers.discord ? { discord: config.providers.discord } : {}),
    },
    account: {
      // Our rule decides links: every provider email is verified (`validateUserInfo`), and a
      // passkey-only account's placeholder matches no one (server.md §3.1).
      accountLinking: { enabled: true, trustedProviders: [] },
    },
    user: {
      // A passkey-only account's recovery key, as a hash (server.md §3.1): on the user, so it's
      // used up in the transaction that stores the passkey it registers. Never sent out.
      additionalFields: {
        recoveryKeyHash: {
          type: 'string',
          required: false,
          unique: true,
          returned: false,
          input: false,
        },
      },
      // A provider identity whose email isn't verified is refused, whatever the provider:
      // signing up, linking and signing in again.
      validateUserInfo({ user, source }) {
        if (source.method !== 'oauth' || user.emailVerified === true) return
        const provider = providerNames[source.oauth?.providerId ?? ''] ?? 'your provider'
        return {
          error: 'email_not_verified',
          errorDescription: `Verify your email with ${provider} first`,
        }
      },
      deleteUser: {
        enabled: true,
        // The user's devices are signed out first, so none adds anything while the rest goes.
        // Keiko's data goes next: if Better Auth's own deletion then failed, the account would
        // remain, empty, and deleting it again finishes the job (server.md §3.5).
        async beforeDelete(user) {
          await (await auth.$context).internalAdapter.deleteUserSessions(user.id)
          await config.deleteLibrary(user.id)
          await config.deleteFiles?.(user.id)
          await deleteServerData(pool, user.id)
        },
        // Once the user is gone: what a request already under way recorded meanwhile, its file too.
        async afterDelete(user) {
          const failed = (
            await Promise.allSettled([
              deleteServerData(pool, user.id),
              config.deleteLibrary(user.id),
            ])
          ).flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []))
          if (failed.length > 0) throw new AggregateError(failed, 'Deleting the account left data')
        },
      },
    },
    plugins: [
      bearer(),
      // MCP clients sign in with OAuth 2.1, the server their authorization server (server.md
      // §3.3): the app's connect page signs the user in and asks them to allow the client
      // (`/connect`, both scopes at once); access tokens are JWTs for the MCP endpoint, an hour
      // each. Clients identify by a metadata document (CIMD) or register themselves.
      // Signs MCP access tokens only: no JWT on every session read, which would also make the
      // app's sign-in depend on the signing keys.
      jwt({ disableSettingJwtHeader: true }),
      mcp({
        resource: config.mcpResource,
        loginPage: `${config.appUrl}/connect`,
        consentPage: `${config.appUrl}/connect`,
        scopes: [...MCP_SCOPES, 'offline_access'],
        clientRegistrationDefaultScopes: [...MCP_SCOPES, 'offline_access'],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: 'infer',
        // The connect page names the client before the user signs in.
        allowPublicClientPrelogin: true,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: 'mcp-2026-07-28' }),
      // Several accounts signed in at once in one browser, one active (server.md §3.4).
      multiSession({ maximumSessions: MAXIMUM_SESSIONS }),
      multiSessionCookies(),
      passkey({
        rpID: new URL(config.appUrl).hostname,
        rpName: 'Keiko',
        origin: origins,
        registration: {
          // Passkey-only accounts register without a session, with a grant we signed.
          requireSession: false,
          async resolveUser({ ctx, context }) {
            const session = await getSessionFromCtx(ctx)
            if (session) return { id: session.user.id, name: session.user.name }
            const grant = grantOf(context)
            if (grant.purpose === 'signup') return { id: grant.userId, name: UNNAMED_ACCOUNT }
            const user = await ctx.context.internalAdapter.findUserById(grant.userId)
            if (!user) throw new APIError('UNAUTHORIZED', { message: 'This account is gone' })
            return { id: user.id, name: user.name }
          },
          async afterVerification({ ctx, user, context }) {
            const session = await getSessionFromCtx(ctx)
            if (session) {
              // A signed-in user adding a passkey: only from a fresh sign-in, as Better Auth
              // would require with sessions required.
              if (!isFresh(session.session, ctx.context.sessionConfig.freshAge)) {
                throw new APIError('FORBIDDEN', {
                  message: 'Sign in again to add a passkey',
                  code: 'SESSION_EXPIRED',
                })
              }
              return
            }
            const grant = grantOf(context)
            // Signed in at once: Better Auth then stores the passkey and the session in one
            // transaction, which our writes below join, so the account and a used-up recovery
            // key stand or fall with the passkey.
            if ((ctx.body as { createSession?: boolean } | undefined)?.createSession !== true) {
              throw new APIError('BAD_REQUEST', { message: 'Register with createSession' })
            }
            if (grant.purpose === 'signup') {
              // The account is made once the passkey is verified: no email, nothing that
              // identifies the person; a placeholder no sign-in can ever match.
              await ctx.context.internalAdapter.createUser(
                {
                  id: grant.userId,
                  name: user.name,
                  email: passkeyEmail(grant.userId),
                  emailVerified: false,
                },
                { method: 'passkey' },
              )
              return { userId: grant.userId }
            }
            // A recovery key works once: it goes with the passkey it registered. Clearing it is
            // the check: only a row still holding the key changes, and a concurrent recovery
            // with the same key finds it gone once the first commits.
            const adapter = await getCurrentAdapter(ctx.context.adapter)
            const cleared = await adapter.updateMany({
              model: 'user',
              where: [
                { field: 'id', value: grant.userId },
                { field: 'recoveryKeyHash', value: grant.keyHash },
              ],
              update: { recoveryKeyHash: null },
            })
            if (cleared !== 1) {
              throw new APIError('UNAUTHORIZED', { message: 'This recovery key was used already' })
            }
            return { userId: grant.userId }
          },
        },
      }),
    ],
  })
  return auth
}

/** A new id for a passkey-only account. */
export const newUserId = () => randomUUID()
