import { isFileHash } from '@keiko/core'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'
import type { Auth } from './auth.ts'
import type { Files } from './files.ts'

const hash = z.string().refine(isFileHash, 'Expected a SHA-256 in lowercase hex')

/** Uploads and downloads (server.md §5): the server signs, the store moves the bytes. */
export function fileRoutes(auth: Auth, files: Files) {
  const app = new Hono<{ Variables: { userId: string } }>()

  const signedIn = createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers })
    if (!session) return c.json({ error: 'Sign in first' }, 401)
    c.set('userId', session.user.id)
    await next()
  })

  // A signed URL to upload a file, or `exists` when it's stored already.
  app.post('/files', signedIn, async (c) => {
    const body = z
      .object({ hash, size: z.number().int().min(0).max(files.maxSize) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload (too large?)' }, 400)
    return c.json(await files.upload(c.get('userId'), body.data.hash, body.data.size))
  })

  // Signed download URLs, many at once (a device fetching an import's media).
  app.post('/files/urls', signedIn, async (c) => {
    const body = z
      .object({ hashes: z.array(hash).max(1000) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid request' }, 400)
    return c.json({ urls: await files.downloads(c.get('userId'), body.data.hashes) })
  })

  // A file as an image or audio element loads it: redirected to a signed URL.
  app.get('/files/:hash', signedIn, async (c) => {
    const file = c.req.param('hash')
    if (!isFileHash(file)) return c.json({ error: 'No such file' }, 404)
    const url = (await files.downloads(c.get('userId'), [file]))[file]
    return url ? c.redirect(url, 302) : c.json({ error: 'No such file' }, 404)
  })

  return app
}
