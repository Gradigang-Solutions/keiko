import { createHash, randomUUID } from 'node:crypto'
import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthEndpoint } from 'better-auth/api'
import { setSessionCookie } from 'better-auth/cookies'
import { Hono } from 'hono'
import { z } from 'zod'
import { APART_SECONDS, challengeOf, isSessionCookie } from './apart.ts'
import type { Auth } from './auth.ts'
import { sessionOf } from './signedIn.ts'
import { signInStart } from './signInStart.ts'
import type { Tokens } from './tokens.ts'

const CODE_MS = 60_000
const NO_STORE = { 'cache-control': 'no-store' }

interface SignedIn {
  userId: string
  createdAt: Date
}

export function appSignIn(tokens: Tokens): BetterAuthPlugin {
  const used = new Map<string, number>()

  function takeCode(code: string, verifier: string): SignedIn | null {
    const { purpose, id, userId, challenge, signedInAt } = tokens.check(code) ?? {}
    if (purpose !== 'app' || typeof id !== 'string' || typeof userId !== 'string') return null
    if (typeof signedInAt !== 'number') return null
    if (challenge !== createHash('sha256').update(verifier).digest('base64url')) return null
    const now = Date.now()
    for (const [key, until] of used) if (until < now) used.delete(key)
    if (used.has(id)) return null
    used.set(id, now + CODE_MS)
    return { userId, createdAt: new Date(signedInAt) }
  }

  return {
    id: 'keiko-app-sign-in',
    endpoints: {
      redeemAppCode: createAuthEndpoint(
        '/app/redeem',
        {
          method: 'POST',
          body: z.object({ code: z.string().max(2000), verifier: z.string().min(43).max(128) }),
        },
        async (ctx) => {
          const signedIn = takeCode(ctx.body.code, ctx.body.verifier)
          const user = signedIn
            ? await ctx.context.internalAdapter.findUserById(signedIn.userId)
            : null
          if (!signedIn || !user) {
            throw new APIError('UNAUTHORIZED', { message: 'Sign in again' }, NO_STORE)
          }
          const session = await ctx.context.internalAdapter.createSession(
            user.id,
            false,
            { createdAt: signedIn.createdAt },
            true,
          )
          await setSessionCookie(ctx, { session, user })
          ctx.setHeader('cache-control', 'no-store')
          return ctx.json({ ok: true })
        },
      ),
    },
  }
}

export function appSignInRoutes({ auth, tokens }: { auth: Auth; tokens: Tokens }) {
  const app = new Hono()
  app.get('/app/sign-in', (c) => c.html(signInStart, 200, NO_STORE))
  app.post('/app/code', async (c) => {
    c.header('cache-control', 'no-store')
    const challenge = challengeOf(c.req.raw)
    const session = challenge ? await sessionOf(auth, c.req.raw) : null
    const signedInAt = session?.session.createdAt.getTime() ?? 0
    if (!session || Date.now() - signedInAt > APART_SECONDS * 1000) {
      return c.json({ error: 'Sign in first' }, 401)
    }
    const code = tokens.issue(
      { purpose: 'app', id: randomUUID(), userId: session.user.id, challenge, signedInAt },
      CODE_MS,
    )
    const { headers } = await auth.api.signOut({ headers: c.req.raw.headers, returnHeaders: true })
    for (const line of headers.getSetCookie()) {
      if (isSessionCookie(line.split('=')[0] ?? '')) c.header('set-cookie', line, { append: true })
    }
    return c.json({ code })
  })
  return app
}
