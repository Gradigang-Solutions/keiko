import { createMiddleware } from 'hono/factory'
import type { Auth } from './auth.ts'

type Session = NonNullable<Awaited<ReturnType<Auth['api']['getSession']>>>

/**
 * The account whose library the device has open, sent with its requests (server.md §3.4). A
 * browser holds several accounts' sessions and sends the active one: a request whose session
 * is another account's is refused (`sameAccount`), so a library never syncs into another
 * account. Authentication stays the session; this only refuses a mismatch.
 */
export const ACCOUNT_HEADER = 'x-keiko-account'

/** Each request's session, read once whatever reads it (the account check, then the route). */
const sessions = new WeakMap<Request, Promise<Session | null>>()

/**
 * The request's session (cookie or bearer token); null without one. A cookie's session is read
 * without refreshing it: a refresh here would extend the session but not its cookies (this
 * answer sets none), and the browser would drop them while the session lives on; the app's own
 * session read (`/auth/get-session`) refreshes both. A bearer token's is refreshed here: the
 * token stays the same, and these requests are what keeps its session going.
 */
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

/**
 * Refuses a request whose session is another account's than the one it names
 * (`ACCOUNT_HEADER`): 403, `reason: 'anotherAccount'`, for the device to ask which account to
 * use. Requests that name none (the mobile app, MCP) go on.
 */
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

/** Routes for a signed-in user: the session's (cookie or bearer token), as `userId`. */
export const signedIn = (auth: Auth) =>
  createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
    const session = await sessionOf(auth, c.req.raw)
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    c.set('userId', session.user.id)
    await next()
  })
