import {
  createSyncService,
  type SyncServer,
  type SyncServiceOptions,
  type SyncStorage,
} from '@keiko/data'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { createRateLimit } from '../rateLimit.ts'

export interface SyncRoutesOptions extends SyncServiceOptions {
  storage: SyncStorage
  /** Whose request it is (the session's user), or null: refused. Never from the request body. */
  userOf(request: Request): string | null | Promise<string | null>
  /** The name of the device making the request, when known: an upload's backup says it. */
  deviceOf?(request: Request): string | null | Promise<string | null>
  /** The largest request body, in bytes. Defaults to 32 MB (devices send about 8 MB at most). */
  maxBodySize?: number
  /** Sync requests per user and minute. Defaults to 1200 (a first sync pulls page after page). */
  syncPerMinute?: number
}

/**
 * The shapes requests must have before the sync rules look at them. Rows are checked for what
 * the rules read (table, id, HLC); the rules check each row's content against its table's shape.
 */
const row = z.object({
  table: z.string().min(1),
  id: z.string().min(1),
  hlc: z.string().min(1),
  row: z.json().nullable(),
})
const pull = z.object({
  after: z.coerce.number().int().min(0),
  generation: z.string().min(1).optional(),
  graves: z.enum(['0', '1']).optional(),
})
const push = z.object({
  generation: z.string().min(1).nullable(),
  after: z.number().int().min(0),
  rows: z.array(row),
})
const upload = z.object({
  uploadId: z.string().min(1),
  part: z.number().int().min(0),
  last: z.boolean(),
  rows: z.array(row),
})

// Their rows are checked by shape only here; the rules check them as `SyncRow`s.
type PushRequest = Parameters<SyncServer['push']>[0]
type UploadRequest = Parameters<SyncServer['upload']>[0]

/** The server's HTTP API (server.md §4). */
export function syncRoutes(options: SyncRoutesOptions) {
  const {
    storage,
    userOf,
    deviceOf,
    maxBodySize = 32 * 1024 * 1024,
    syncPerMinute = 1200,
    ...rules
  } = options
  const service = createSyncService(storage, rules)
  const limit = createRateLimit({ max: syncPerMinute, windowMs: 60_000 })
  const app = new Hono<{ Variables: { userId: string } }>()

  app.use(
    '*',
    bodyLimit({
      maxSize: maxBodySize,
      onError: (c) => c.json({ error: 'The request is too large' }, 413),
    }),
  )

  app.use('/sync/*', async (c, next) => {
    const userId = await userOf(c.req.raw)
    if (!userId) return c.json({ error: 'Sign in to sync' }, 401)
    if (!limit.take(userId)) return c.json({ error: 'Too many requests: try again soon' }, 429)
    c.set('userId', userId)
    await next()
  })

  app.get('/sync/pull', async (c) => {
    const query = pull.safeParse(c.req.query())
    if (!query.success) return c.json({ error: 'Invalid pull' }, 400)
    const { after, generation, graves } = query.data
    return c.json(
      await service
        .forUser(c.get('userId'))
        .pull(after, generation ?? null, { graves: graves !== '0' }),
    )
  })

  app.post('/sync/push', async (c) => {
    const body = push.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid push' }, 400)
    return c.json(await service.forUser(c.get('userId')).push(body.data as unknown as PushRequest))
  })

  app.post('/sync/upload', async (c) => {
    const body = upload.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload' }, 400)
    return c.json(
      await service
        .forUser(c.get('userId'), { device: (await deviceOf?.(c.req.raw)) ?? null })
        .upload(body.data as unknown as UploadRequest),
    )
  })

  app.get('/sync/status', async (c) => c.json(await service.status(c.get('userId'))))

  app.onError((error, c) => {
    // The error, never the request's content (server.md §8).
    console.error(`${c.req.method} ${c.req.path}:`, error)
    return c.json({ error: 'The server failed' }, 500)
  })

  return app
}
