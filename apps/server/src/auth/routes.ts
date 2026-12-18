import { randomBytes } from 'node:crypto'
import { FRESH_SIGN_IN } from '@keiko/data'
import { Hono } from 'hono'
import { z } from 'zod'
import { hashRecoveryKey, isFresh, newUserId, type Auth } from './auth.ts'
import { refusalMessages, type Registration } from '../admin/registration.ts'
import type { RateLimit } from '../rateLimit.ts'
import { sessionOf } from './signedIn.ts'
import type { Tokens } from './tokens.ts'

/** One passkey ceremony. */
const GRANT_TTL_MS = 10 * 60 * 1000

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** 160 random bits as base32, in groups of four: `ABCD-EFGH-…`. */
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

const signup = z.object({ invite: z.string().min(1).max(100).optional() })

export interface AccountRoutesOptions {
  auth: Auth
  tokens: Tokens
  publicLimit: RateLimit
  clientOf(request: Request): string
  providers: readonly string[]
  registration: Registration
}

export function accountRoutes({
  auth,
  tokens,
  publicLimit,
  clientOf,
  providers,
  registration,
}: AccountRoutesOptions) {
  const app = new Hono()
  const sessionFor = (request: Request) => sessionOf(auth, request)
  const limited = (request: Request) => !publicLimit.take(clientOf(request))

  app.get('/account/providers', (c) => c.json({ providers }))

  app.get('/account/registration', async (c) => c.json(await registration.signUpState()))

  app.post('/account/passkey-signup', async (c) => {
    if (limited(c.req.raw)) return c.json({ error: 'Too many requests: try again soon' }, 429)
    const body = signup.safeParse(await c.req.json().catch(() => ({})))
    if (!body.success) return c.json({ error: 'Invalid sign-up' }, 400)
    const invite = body.data.invite ?? null
    const refusal = await registration.check({ method: 'passkey', email: null, invite })
    if (refusal) return c.json({ error: refusalMessages[refusal], reason: refusal }, 403)
    return c.json({
      context: tokens.issue({ purpose: 'signup', userId: newUserId(), invite }, GRANT_TTL_MS),
    })
  })

  // Fresh sign-in only: a recovery key registers passkeys.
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

  // The key is used up only when the new passkey is stored, so a failed ceremony doesn't lose it.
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
