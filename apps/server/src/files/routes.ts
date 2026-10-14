import { BATCH_BYTES, isFileHash, packFiles, unpackFiles, type PackedFile } from '@keiko/core'
import { bodyLimit } from 'hono/body-limit'
import { Hono } from 'hono'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { Auth } from '../auth/auth.ts'
import type { Files } from './files.ts'
import { signedIn } from '../auth/signedIn.ts'

const hash = z.string().refine(isFileHash, 'Expected a SHA-256 in lowercase hex')

/** Uploads and downloads (server.md §5): the server signs, the store moves the bytes. */
export function fileRoutes(auth: Auth, files: Files, pool: Pool) {
  const app = new Hono<{ Variables: { userId: string } }>()

  const user = signedIn(auth)

  // A signed URL to upload a file, `exists` when it's stored already, 413 over the quota.
  app.post('/files', user, async (c) => {
    const body = z
      .object({ hash, size: z.number().int().min(0).max(files.maxSize) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload (too large?)' }, 400)
    const grant = await files.upload(c.get('userId'), body.data.hash, body.data.size)
    if ('full' in grant) return c.json({ error: 'Your storage on the server is full' }, 413)
    return c.json(grant)
  })

  // Small files sent in one body (`packFiles`), stored by the server; 413 over the quota.
  app.post(
    '/files/batch',
    user,
    bodyLimit({
      // The files and their header.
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
      if ('full' in result) return c.json({ error: 'Your storage on the server is full' }, 413)
      if ('invalid' in result) return c.json({ error: result.invalid }, 400)
      return c.json(result)
    },
  )

  // The small files of these hashes in one body (`packFiles`): those left out by signed URL.
  app.post('/files/fetch', user, async (c) => {
    const body = z
      .object({ hashes: z.array(hash).max(1000) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid request' }, 400)
    const found = await files.downloadBatch(c.get('userId'), body.data.hashes)
    return c.body(packFiles(found), 200, { 'content-type': 'application/octet-stream' })
  })

  // What the user stores and may store, in bytes (Settings' storage bar).
  app.get('/files/usage', user, async (c) => c.json(await files.usage(c.get('userId'))))

  // Signed download URLs, many at once (a device fetching an import's media).
  app.post('/files/urls', user, async (c) => {
    const body = z
      .object({ hashes: z.array(hash).max(1000) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid request' }, 400)
    return c.json({ urls: await files.downloads(c.get('userId'), body.data.hashes) })
  })

  // An account's picture, for anyone who shows it (the account switcher holds others' too, and
  // an image element sends no session): only the file the account has as its picture.
  app.get('/pictures/:userId/:hash', async (c) => {
    const { userId, hash: file } = c.req.param()
    if (!isFileHash(file)) return c.json({ error: 'No such picture' }, 404)
    const row = await pool.query<{ image: string | null }>(
      'SELECT image FROM "user" WHERE id = $1',
      [userId],
    )
    if (!row.rows[0]?.image?.endsWith(`/pictures/${userId}/${file}`)) {
      return c.json({ error: 'No such picture' }, 404)
    }
    const url = (await files.downloads(userId, [file]))[file]
    return url ? c.redirect(url, 302) : c.json({ error: 'No such picture' }, 404)
  })

  // A file as an image or audio element loads it: redirected to a signed URL.
  app.get('/files/:hash', user, async (c) => {
    const file = c.req.param('hash')
    if (!isFileHash(file)) return c.json({ error: 'No such file' }, 404)
    const url = (await files.downloads(c.get('userId'), [file]))[file]
    return url ? c.redirect(url, 302) : c.json({ error: 'No such file' }, 404)
  })

  return app
}
