import {
  BATCH_BYTES,
  isFileHash,
  packFiles,
  pictureFileOf,
  unpackFiles,
  type PackedFile,
} from '@keiko/core'
import { bodyLimit } from 'hono/body-limit'
import { Hono, type Context } from 'hono'
import type { Pool } from 'pg'
import { z } from 'zod'
import type { Auth } from '../auth/auth.ts'
import type { Files } from './files.ts'
import { signedIn } from '../auth/signedIn.ts'
import type { Limits } from '../admin/limits.ts'

const STORAGE_FULL = 'storageFull'
const STORAGE_FULL_MESSAGE = 'This account has no room left for files'

const full = (c: Context) => c.json({ error: STORAGE_FULL_MESSAGE, reason: STORAGE_FULL }, 403)

const hash = z.string().refine(isFileHash, 'Expected a SHA-256 in lowercase hex')

export function fileRoutes(
  auth: Auth,
  files: Files,
  pool: Pool,
  limits: Pick<Limits, 'fits' | 'recordFiles'>,
) {
  const app = new Hono<{ Variables: { userId: string } }>()

  const user = signedIn(auth)

  app.post('/files', user, async (c) => {
    const body = z
      .object({ hash, size: z.number().int().min(0).max(files.maxSize) })
      .safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload (too large?)' }, 400)
    const userId = c.get('userId')
    if (!(await limits.fits(userId, [body.data]))) return full(c)
    const { hash: file, size } = body.data
    const grant = await files.upload(userId, file, size)
    if (grant.exists) {
      await limits.recordFiles(userId, [{ hash: file, size: grant.size }])
      return c.json({ exists: true })
    }
    await limits.recordFiles(userId, [body.data])
    return c.json(grant)
  })

  app.post(
    '/files/batch',
    user,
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
      const userId = c.get('userId')
      const sizes = sent.map((file) => ({ hash: file.hash, size: file.bytes.length }))
      if (!(await limits.fits(userId, sizes))) return full(c)
      const result = await files.uploadBatch(userId, sent)
      if ('invalid' in result) return c.json({ error: result.invalid }, 400)
      await limits.recordFiles(userId, sizes)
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
