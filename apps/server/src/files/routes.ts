import {
  BATCH_BYTES,
  isFileHash,
  packFiles,
  pictureFileOf,
  unpackFiles,
  type PackedFile,
} from '@keiko/core'
import { bodyLimit } from 'hono/body-limit'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { Auth } from '../auth/auth.ts'
import type { Files } from './files.ts'
import { signedIn } from '../auth/signedIn.ts'
import { STORAGE_FULL, STORAGE_FULL_MESSAGE } from '../sync/routes.ts'

const hash = z.string().refine(isFileHash, 'Expected a SHA-256 in lowercase hex')

export function fileRoutes(
  auth: Auth,
  files: Files,
  pool: Pool,
  full: (userId: string) => Promise<boolean>,
) {
  const app = new Hono<{ Variables: { userId: string } }>()

  const user = signedIn(auth)
  const room = createMiddleware<{ Variables: { userId: string } }>(async (c, next) => {
    if (await full(c.get('userId'))) {
      return c.json({ error: STORAGE_FULL_MESSAGE, reason: STORAGE_FULL }, 403)
    }
    await next()
  })

  app.post('/files', user, room, async (c) => {
    const body = z
      .object({ hash, size: z.number().int().min(0).max(files.maxSize) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload (too large?)' }, 400)
    return c.json(await files.upload(c.get('userId'), body.data.hash, body.data.size))
  })

  app.post(
    '/files/batch',
    user,
    room,
    bodyLimit({
      // Headroom for the header.
      maxSize: BATCH_BYTES + 64 * 1024,
      onError: (c) => c.json({ error: 'The batch is too large' }, 413),
    }),
    async (c) => {
      let sent: PackedFile[]
      try {
        sent = unpackFiles(new Uint8Array(await c.req.arrayBuffer()))
      } catch {
        return c.json({ error: 'Invalid batch' }, 400)
      }
      const result = await files.uploadBatch(c.get('userId'), sent)
      if ('invalid' in result) return c.json({ error: result.invalid }, 400)
      return c.json(result)
    },
  )

  // Files left out of the body are fetched by signed URL.
  app.post('/files/fetch', user, async (c) => {
    const body = z
      .object({
        files: z.array(z.object({ hash, size: z.number().int().min(0) })).max(1000),
      })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid request' }, 400)
    const found = await files.downloadBatch(c.get('userId'), body.data.files)
    return c.body(packFiles(found), 200, { 'content-type': 'application/octet-stream' })
  })

  app.post('/files/urls', user, async (c) => {
    const body = z
      .object({ hashes: z.array(hash).max(1000) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid request' }, 400)
    return c.json({ urls: await files.downloads(c.get('userId'), body.data.hashes) })
  })

  // No session check: an image element sends none. Serves only the account's current picture.
  app.get('/pictures/:userId/:hash', async (c) => {
    const { userId, hash: file } = c.req.param()
    if (!isFileHash(file)) return c.json({ error: 'No such picture' }, 404)
    const row = await pool.query<{ image: string | null }>(
      'SELECT image FROM "user" WHERE id = $1',
      [userId],
    )
    if (pictureFileOf(row.rows[0]?.image, userId) !== file) {
      return c.json({ error: 'No such picture' }, 404)
    }
    const url = (await files.downloads(userId, [file]))[file]
    return url ? c.redirect(url, 302) : c.json({ error: 'No such picture' }, 404)
  })

  app.get('/files/:hash', user, async (c) => {
    const file = c.req.param('hash')
    if (!isFileHash(file)) return c.json({ error: 'No such file' }, 404)
    const url = (await files.downloads(c.get('userId'), [file]))[file]
    return url ? c.redirect(url, 302) : c.json({ error: 'No such file' }, 404)
  })

  return app
}
