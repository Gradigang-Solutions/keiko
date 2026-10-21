import { createMiddleware } from 'hono/factory'
import type { Auth } from './auth.ts'

type Session = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>

/** A request whose session is another account's than this header names is refused, so a library never syncs into another account. */
export const ACCOUNT_HEADER = 'x-keiko-account'

const sessions = new WeakMap<Request, Promise<Session | null>>()

// A cookie session isn't refreshed here: this answer sets no cookies, so the browser would drop
// them while the session lives on (`/auth/get-session` refreshes both). A bearer token's is.
export function sessionOf(auth: Auth, request: Request): Promise<Session | null> {
  let session = sessions.get(request)
  if (!session) {
    const bearer = request.headers.has('authorization')
    session = auth.api.getSession({
      headers: request.headers,
      query: { disableRefresh: !bearer },
    })
    sessions.set(request, session)
  }
  return session
}

// Requests that name no account (mobile app, MCP) go on.
export const sameAccount = (auth: Auth) =>
  createMiddleware(async (c, next) => {
    const expected = c.req.header(ACCOUNT_HEADER)
    if (expected) {
      const session = await sessionOf(auth, c.req.raw)
      if (session && session.user.id !== expected) {
        return c.json(
          { error: 'This browser’s active account isn’t this library’s', reason: 'anotherAccount' },
          403,
        )
      }
    }
    await next()
  })

export const signedIn = (auth: Auth) =>
  createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    c.set('userId', session.user.id)
    await next()
  })
