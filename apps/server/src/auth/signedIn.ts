import { createMiddleware } from 'hono/factory'
import type { Auth } from './auth.ts'

/**
 * The account a device's library belongs to, sent with its requests: a session of another
 * account (one a failed sign-out left in the browser) must never read or write that library.
 */
export const ACCOUNT_HEADER = 'x-keiko-account'

type Session = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>

/**
 * The request's session (cookie or bearer token): null without one, or when the device says
 * its library is another account's (`ACCOUNT_HEADER`).
 */
export async function sessionOf(auth: Auth, request: Request): Promise<Session | null> {
  const session = await auth.api.getSession({ headers: request.headers })
  if (!session) return null
  const expected = request.headers.get(ACCOUNT_HEADER)
  return expected && expected !== session.user.id ? null : session
}

/** Routes for a signed-in user: the session's (cookie or bearer token), as `userId`. */
export const signedIn = (auth: Auth) =>
  createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    c.set('userId', session.user.id)
    await next()
  })
