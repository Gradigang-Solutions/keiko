import { createMiddleware } from 'hono/factory'
import type { Auth } from './auth.ts'

/** Routes for a signed-in user: the session's (cookie or bearer token), as `userId`. */
export const signedIn = (auth: Auth) =>
  createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    c.set('userId', session.user.id)
    await next()
  })
