import { actors } from '@keiko/core'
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
  /** The name of the device making the request, when known: a force push's backup says it. */
  deviceOf?(request: Request): string | null | Promise<string | null>
  /** The largest request body, in bytes. Defaults to 32 MB (a push batch or force push part). */
  maxBodySize?: number
  /** Sync requests per user and minute. Defaults to 1200 (a first sync pulls page after page). */
  syncPerMinute?: number
}

/**
 * The shapes requests must have before the sync rules look at them. Events are checked for what
 * the rules read first (id, time, run); the projection validates the rest, as on devices.
 */
const event = z.looseObject({
  id: z.string().min(1),
  meta: z.looseObject({ hlc: z.string(), commandRunId: z.string() }),
})
const run = z.object({
  runId: z.string().min(1),
  commandId: z.string().min(1),
  actor: z.enum(actors),
  params: z.unknown(),
  hlc: z.string(),
  at: z.number(),
  timeZone: z.string(),
  ids: z.record(z.string(), z.string()),
  undoOf: z.string().optional(),
  proposal: z
    .object({
      proposalId: z.string().optional(),
      chatId: z.string().optional(),
      requestId: z.string().optional(),
    })
    .optional(),
  restoreDeleted: z.literal(true).optional(),
})
const pull = z.object({
  after: z.coerce.number().int().min(0),
  epoch: z.string().min(1).optional(),
})
const push = z.object({
  epoch: z.string().min(1).nullable(),
  basedOn: z.number().int().min(0),
  events: z.array(event),
  runs: z.array(run),
})
const overwrite = z.object({
  uploadId: z.string().min(1),
  part: z.number().int().min(0),
  last: z.boolean(),
  events: z.array(event),
  runs: z.array(run),
  replaces: z.object({ epoch: z.string().min(1).nullable(), head: z.number().int().min(0) }),
})

// Their events are checked by shape only here; the projection validates them (as `StoredEvent`s).
type PushRequest = Parameters<SyncServer['push']>[0]
type OverwriteRequest = Parameters<SyncServer['overwrite']>[0]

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
    const { after, epoch } = query.data
    return c.json(await service.forUser(c.get('userId')).pull(after, epoch ?? null))
  })

  app.post('/sync/push', async (c) => {
    const body = push.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid push' }, 400)
    return c.json(await service.forUser(c.get('userId')).push(body.data as unknown as PushRequest))
  })

  app.post('/sync/overwrite', async (c) => {
    const body = overwrite.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid overwrite' }, 400)
    return c.json(
      await service
        .forUser(c.get('userId'), { device: (await deviceOf?.(c.req.raw)) ?? null })
        .overwrite(body.data as unknown as OverwriteRequest),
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
