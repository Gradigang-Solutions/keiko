import {
  createSyncService,
  type SyncServer,
  type SyncServiceOptions,
  type SyncStorage,
} from '@keiko/data'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import { createRateLimit } from '../rateLimit.ts'
import { createLiveChannel, type LiveChannel } from './live.ts'

/** Whose request it is: the session's user, and the session. */
export interface SyncCaller {
  userId: string
  sessionId: string
}

export interface SyncRoutesOptions extends Omit<SyncServiceOptions, 'onChanged'> {
  storage: SyncStorage
  /** Whose request it is, or null: refused. Never from the request body. */
  userOf(request: Request): SyncCaller | null | Promise<SyncCaller | null>
  /** Who hears of each user's changes (`/sync/events`); one of its own by default. */
  live?: LiveChannel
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

/** How often an idle event stream sends a comment, so proxies keep it open. */
const PING_MS = 25_000

/** The server's HTTP API (server.md §4). */
export function syncRoutes(options: SyncRoutesOptions) {
  const {
    storage,
    userOf,
    maxBodySize = 32 * 1024 * 1024,
    syncPerMinute = 1200,
    live = createLiveChannel(),
    ...rules
  } = options
  const service = createSyncService(storage, { ...rules, onChanged: live.changed })
  const limit = createRateLimit({ max: syncPerMinute, windowMs: 60_000 })
  const app = new Hono<{ Variables: SyncCaller }>()

  app.use(
    '*',
    bodyLimit({
      maxSize: maxBodySize,
      onError: (c) => c.json({ error: 'The request is too large' }, 413),
    }),
  )

  app.use('/sync/*', async (c, next) => {
    const caller = await userOf(c.req.raw)
    if (!caller) return c.json({ error: 'Sign in to sync' }, 401)
    if (!limit.take(caller.userId)) {
      return c.json({ error: 'Too many requests: try again soon' }, 429)
    }
    c.set('userId', caller.userId)
    c.set('sessionId', caller.sessionId)
    await next()
  })

  /** The sync API for the request's user, as its session. */
  const forCaller = (c: Context<{ Variables: SyncCaller }>) =>
    service.forUser(c.get('userId'), c.get('sessionId'))

  app.get('/sync/pull', async (c) => {
    const query = pull.safeParse(c.req.query())
    if (!query.success) return c.json({ error: 'Invalid pull' }, 400)
    const { after, generation, graves } = query.data
    return c.json(await forCaller(c).pull(after, generation ?? null, { graves: graves !== '0' }))
  })

  app.post('/sync/push', async (c) => {
    const body = push.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid push' }, 400)
    return c.json(await forCaller(c).push(body.data as unknown as PushRequest))
  })

  app.post('/sync/upload', async (c) => {
    const body = upload.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload' }, 400)
    return c.json(await forCaller(c).upload(body.data as unknown as UploadRequest))
  })

  app.get('/sync/status', async (c) => c.json(await service.status(c.get('userId'))))

  /**
   * The live channel (server.md §4.1): an event stream that stays open, sending `{ head }` each
   * time the user's library changes but by this session's own push, and a comment every 25 s.
   */
  app.get('/sync/events', (c) => {
    const encoder = new TextEncoder()
    let stop: (() => void) | undefined
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const end = () => {
          stop?.()
          try {
            controller.close()
          } catch {
            // Closed already.
          }
        }
        const send = (text: string) => {
          try {
            controller.enqueue(encoder.encode(text))
          } catch {
            stop?.()
          }
        }
        const unlisten = live.listen(c.get('userId'), {
          sessionId: c.get('sessionId'),
          send: (event) => send(`data: ${JSON.stringify(event)}\n\n`),
          close: end,
        })
        const ping = setInterval(() => send(': ping\n\n'), PING_MS)
        stop = () => {
          clearInterval(ping)
          unlisten()
        }
        c.req.raw.signal.addEventListener('abort', end, { once: true })
        // Something at once, so a proxy passes the response on rather than waiting for a body.
        send(': open\n\n')
      },
      cancel: () => stop?.(),
    })
    return new Response(body, {
      headers: {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache, no-transform',
        // Nginx-style proxies otherwise buffer the stream.
        'x-accel-buffering': 'no',
        // Its connection isn't kept for other requests: a stopping server waits for none.
        connection: 'close',
      },
    })
  })

  app.onError((error, c) => {
    // The error, never the request's content (server.md §8).
    console.error(`${c.req.method} ${c.req.path}:`, error)
    return c.json({ error: 'The server failed' }, 500)
  })

  return app
}
