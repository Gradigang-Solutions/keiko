import { randomBytes } from 'node:crypto'
import { FRESH_SIGN_IN } from '@keiko/data'
import { Hono } from 'hono'
import { z } from 'zod'
import { hashRecoveryKey, isFresh, newUserId, type Auth } from './auth.ts'
import type { RateLimit } from '../rateLimit.ts'
import { sessionOf } from './signedIn.ts'
import type { Tokens } from './tokens.ts'

/** How long a sign-up or recovery grant stays usable: one passkey ceremony. */
const GRANT_TTL_MS = 10 * 60 * 1000

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** 160 random bits, as 32 base32 characters in groups of four: `ABCD-EFGH-…`. */
function newRecoveryKey(): string {
  const bytes = randomBytes(20)
  let bits = 0
  let value = 0
  let key = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      key += BASE32[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  return key.match(/.{4}/g)!.join('-')
}

export interface AccountRoutesOptions {
  auth: Auth
  tokens: Tokens
  /** For the routes anyone can call (sign-up, recovery), per client address. */
  publicLimit: RateLimit
  clientOf(request: Request): string
  /** The sign-in providers set up, for the app's sign-in screen. */
  providers: readonly string[]
}

/**
 * Passkey-only sign-up and recovery (server.md §3.1). Sign-in itself, OAuth and passkeys, is
 * Better Auth's (`/auth`).
 */
export function accountRoutes({
  auth,
  tokens,
  publicLimit,
  clientOf,
  providers,
}: AccountRoutesOptions) {
  const app = new Hono()
  const sessionFor = (request: Request) => sessionOf(auth, request)
  const limited = (request: Request) => !publicLimit.take(clientOf(request))

  // How to sign in here: the providers set up (passkeys always work).
  app.get('/account/providers', (c) => c.json({ providers }))

  // A grant to register the first passkey of a new account (the passkey's `context`).
  app.post('/account/passkey-signup', (c) => {
    if (limited(c.req.raw)) return c.json({ error: 'Too many requests: try again soon' }, 429)
    return c.json({
      context: tokens.issue({ purpose: 'signup', userId: newUserId() }, GRANT_TTL_MS),
    })
  })

  // A new recovery key for the signed-in account, shown once; it replaces the previous one.
  // Only from a fresh sign-in, as adding a passkey: a key registers passkeys.
  app.post('/account/recovery-key', async (c) => {
    const session = await sessionFor(c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    const context = await auth.$context
    if (!isFresh(session.session, context.sessionConfig.freshAge)) {
      return c.json(
        { error: 'Sign in again to get a new recovery key', reason: FRESH_SIGN_IN },
        403,
      )
    }
    const recoveryKey = newRecoveryKey()
    await context.internalAdapter.updateUser(session.user.id, {
      recoveryKeyHash: hashRecoveryKey(recoveryKey),
    })
    return c.json({ recoveryKey })
  })

  // A recovery key, exchanged for a grant to register a new passkey on its account. The key is
  // used up in the transaction that stores that passkey, not before: a failed ceremony doesn't
  // lose it.
  app.post('/account/recover', async (c) => {
    if (limited(c.req.raw)) return c.json({ error: 'Too many requests: try again soon' }, 429)
    const body = z
      .object({ recoveryKey: z.string().min(1).max(200) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid recovery' }, 400)
    const keyHash = hashRecoveryKey(body.data.recoveryKey)
    const holder = await (
      await auth.$context
    ).adapter.findOne<{ id: string }>({
      model: 'user',
      where: [{ field: 'recoveryKeyHash', value: keyHash }],
    })
    const userId = holder?.id
    if (!userId) return c.json({ error: 'This recovery key doesn’t match an account' }, 404)
    return c.json({ context: tokens.issue({ purpose: 'recover', userId, keyHash }, GRANT_TTL_MS) })
  })

  return app
}
