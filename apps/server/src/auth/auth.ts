import { createHash, randomUUID } from 'node:crypto'
import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { mcp } from '@better-auth/mcp'
import { passkey } from '@better-auth/passkey'
// oxlint-disable-next-line import/no-empty-named-blocks, unicorn/require-module-specifiers -- lets TypeScript name the passkey plugin's types in the inferred `Auth`
import type {} from '@simplewebauthn/server'
import { betterAuth, type GoogleOptions, type Session } from 'better-auth'
import { APIError, createAuthMiddleware, getOAuthState, getSessionFromCtx } from 'better-auth/api'
import { getCurrentAdapter, type BetterAuthPlugin } from 'better-auth'
import { parseCookies } from 'better-auth/cookies'
import { bearer, jwt, multiSession } from 'better-auth/plugins'
import type { Pool } from 'pg'
import { passkeyEmail, UNNAMED_ACCOUNT } from '@keiko/commands'
import { refusalMessages, type Refusal, type Registration } from '../admin/registration.ts'
import { deleteServerData } from '../schema.ts'
import { appSignIn } from './appSignIn.ts'
import type { Tokens } from './tokens.ts'

/** @public Named in the declarations emitted for what returns it. */
export interface OAuthClient {
  clientId: string
  clientSecret: string
}

type GoogleClient = OAuthClient & Pick<GoogleOptions, 'verifyIdToken' | 'getUserInfo'>

export interface AuthConfig {
  pool: Pool
  secret: string
  tokens: Tokens
  publicUrl: string
  mcpResource: string
  /** Also the passkeys' relying party. */
  appUrl: string
  trustedOrigins: readonly string[]
  providers: { google?: GoogleClient; github?: OAuthClient; discord?: OAuthClient }
  /** Seconds. */
  freshAge?: number
  rateLimit?: boolean
  deleteFiles?: (userId: string) => Promise<void>
  deleteLibrary: (userId: string) => Promise<void>
  registration: Registration
}

export type RegistrationGrant =
  | { purpose: 'signup'; userId: string; invite: string | null }
  | { purpose: 'recover'; userId: string; keyHash: string }

const refusalCodes: Record<Refusal, string> = {
  registrationClosed: 'registration_closed',
  inviteInvalid: 'invite_invalid',
}

const refusalError = (refusal: Refusal) =>
  new APIError('FORBIDDEN', { message: refusalMessages[refusal], code: refusalCodes[refusal] })

async function oauthInvite(body: unknown): Promise<string | null> {
  const asked = (body as { additionalData?: { invite?: unknown } } | undefined)?.additionalData
  const state = (await getOAuthState().catch(() => null)) as { invite?: unknown } | null
  const invite = asked?.invite ?? state?.invite
  return typeof invite === 'string' ? invite : null
}

export const hashRecoveryKey = (key: string) =>
  createHash('sha256')
    .update(key.toUpperCase().replace(/[^A-Z2-7]/g, ''))
    .digest('hex')

const providerNames: Record<string, string> = {
  google: 'Google',
  github: 'GitHub',
  discord: 'Discord',
}

export const isFresh = (session: Pick<Session, 'createdAt'>, freshAge: number) =>
  Date.now() - new Date(session.createdAt).getTime() < freshAge * 1000

export const MCP_SCOPES = ['read', 'propose'] as const

const MAXIMUM_SESSIONS = 20

// Adding a way into the account needs a fresh sign-in, checked before the provider's page or the
// passkey dialog: a passkey refused after its ceremony would stay in the password manager. The
// session is read through the API: a hook sees the request before the bearer plugin's cookie.
type SessionOf = (headers: Headers) => Promise<{ session: Pick<Session, 'createdAt'> } | null>

const freshToAddSignIn = (sessionOf: SessionOf): BetterAuthPlugin => ({
  id: 'keiko-fresh-to-add-sign-in',
  hooks: {
    before: [
      {
        matcher: (context) =>
          context.path === '/link-social' || context.path === '/passkey/generate-register-options',
        handler: createAuthMiddleware(async (ctx) => {
          const session = ctx.headers ? await sessionOf(ctx.headers) : null
          // Without a session, a passkey registers with a grant (sign-up, recovery).
          if (!session || isFresh(session.session, ctx.context.sessionConfig.freshAge)) return
          throw new APIError('FORBIDDEN', {
            message: 'Sign in again to add a way to sign in',
            code: 'SESSION_EXPIRED',
          })
        }),
      },
    ],
  },
})

// The multi-session plugin writes an account's cookie once and never extends it: a refreshed
// session's cookie gets its lifetime again, or the browser would drop it while the session lives
// on. The listing clears the cookies of sessions that are gone, which would count towards the limit.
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

export type Auth = ReturnType<typeof createAuth>

type Removal = Pick<AuthConfig, 'pool' | 'deleteLibrary' | 'deleteFiles'>

async function emptyAccount(
  config: Removal,
  userId: string,
  signOut: (userId: string) => Promise<void>,
) {
  await signOut(userId)
  await config.deleteLibrary(userId)
  await config.deleteFiles?.(userId)
  await deleteServerData(config.pool, userId)
}

async function sweepAccount(config: Removal, userId: string) {
  const failed = (
    await Promise.allSettled([deleteServerData(config.pool, userId), config.deleteLibrary(userId)])
  ).flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []))
  if (failed.length > 0) throw new AggregateError(failed, 'Deleting the account left data')
}

export async function deleteAccount(auth: Auth, config: Removal, userId: string) {
  const context = await auth.$context
  await emptyAccount(config, userId, async (id) => {
    await context.internalAdapter.deleteUserSessions(id)
  })
  await context.internalAdapter.deleteUser(userId)
  await sweepAccount(config, userId)
}

export function createAuth(config: AuthConfig) {
  const { pool, tokens } = config
  const origins = [config.appUrl, ...config.trustedOrigins]

  function grantOf(context: string | null | undefined): RegistrationGrant {
    const payload = context ? tokens.check(context) : null
    const userId = payload?.['userId']
    if (typeof userId === 'string' && payload?.['purpose'] === 'signup') {
      const invite = payload['invite']
      return { purpose: 'signup', userId, invite: typeof invite === 'string' ? invite : null }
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
    // A URL with a path is taken as it is.
    baseURL: `${config.publicUrl.replace(/\/$/, '')}/auth`,
    basePath: '/auth',
    trustedOrigins: origins,
    advanced: {
      // No check at start: the server migrates Better Auth's tables at every start, and a failed
      // migration stops it.
      database: { generateId: 'uuid', validateSchema: false },
      // Set by the proxy in front, overwriting what the client sent.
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
      // passkey-only account's placeholder matches no one. Linking from Settings takes any
      // provider identity, whatever its email: the account keeps its own.
      accountLinking: { enabled: true, trustedProviders: [], allowDifferentEmails: true },
    },
    // Sign-in methods go through `/account/sign-in-methods`, which never removes the last one.
    disabledPaths: ['/unlink-account', '/passkey/delete-passkey'],
    user: {
      // On the user, so it's used up in the transaction that stores the passkey it registers.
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
      async validateUserInfo({ user, source }, ctx) {
        if (source.method !== 'oauth') return
        if (user.emailVerified !== true) {
          const provider = providerNames[source.oauth?.providerId ?? ''] ?? 'your provider'
          return {
            error: 'email_not_verified',
            errorDescription: `Verify your email with ${provider} first`,
          }
        }
        if (source.action !== 'create-user') return
        const refusal = await config.registration.admit({
          method: source.oauth?.providerId ?? '',
          invite: await oauthInvite(ctx?.body),
        })
        if (!refusal) return
        return { error: refusalCodes[refusal], errorDescription: refusalMessages[refusal] }
      },
      deleteUser: {
        enabled: true,
        // Devices are signed out first, so none adds anything while the rest goes. If Better Auth's
        // own deletion then fails, the account remains, empty, and deleting it again finishes.
        async beforeDelete(user) {
          if (await config.registration.isAdmin(user.id)) {
            throw new APIError('FORBIDDEN', {
              message: 'The admin’s account can’t be deleted',
              code: 'ADMIN_ACCOUNT',
            })
          }
          await emptyAccount(config, user.id, async (id) => {
            await (await auth.$context).internalAdapter.deleteUserSessions(id)
          })
        },
        // Once the user is gone: what a request already under way recorded meanwhile, its file too.
        async afterDelete(user) {
          await sweepAccount(config, user.id)
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          async after(user) {
            await config.registration.claimFirstAdmin(user.id)
          },
        },
      },
    },
    plugins: [
      appSignIn(tokens),
      bearer(),
      // MCP clients sign in with OAuth 2.1 through the app's connect page. Signs their access
      // tokens only: a JWT on every session read would make sign-in depend on the signing keys.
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
      multiSession({ maximumSessions: MAXIMUM_SESSIONS }),
      multiSessionCookies(),
      freshToAddSignIn((headers): ReturnType<SessionOf> =>
        auth.api.getSession({ headers, query: { disableRefresh: true } }),
      ),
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
              const refusal = await config.registration.admit({
                method: 'passkey',
                invite: grant.invite,
              })
              if (refusal) throw refusalError(refusal)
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

export const newUserId = () => randomUUID()
