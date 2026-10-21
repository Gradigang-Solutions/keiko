import {
  createSyncService,
  pullQuery,
  pushRequest,
  uploadRequest,
  type SyncServiceOptions,
  type SyncStorage,
} from '@keiko/data'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { createRateLimit } from '../rateLimit.ts'
import { createLiveChannel, type LiveChannel } from './live.ts'

export interface SyncCaller {
  userId: string
  sessionId: string
}

export interface SyncRoutesOptions extends Omit<SyncServiceOptions, 'onChanged'> {
  storage: SyncStorage
  /** Never from the request body. */
  userOf(request: Request): SyncCaller | null | Promise<SyncCaller | null>
  live?: LiveChannel
  /** Defaults to 32 MB; devices send about 8 MB at most. */
  maxBodySize?: number
  /** Defaults to 1200: a first sync pulls page after page. */
  syncPerMinute?: number
}

/** An idle event stream's ping, so proxies keep it open. */
const PING_MS = 25_000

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

  const forCaller = (c: Context<{ Variables: SyncCaller }>) =>
    service.forUser(c.get('userId'), c.get('sessionId'))

  app.get('/sync/pull', async (c) => {
    const query = pullQuery.safeParse(c.req.query())
    if (!query.success) return c.json({ error: 'Invalid pull' }, 400)
    const { after, generation, graves } = query.data
    return c.json(await forCaller(c).pull(after, generation ?? null, { graves: graves !== '0' }))
  })

  app.post('/sync/push', async (c) => {
    const body = pushRequest.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid push' }, 400)
    return c.json(await forCaller(c).push(body.data))
  })

  app.post('/sync/upload', async (c) => {
    const body = uploadRequest.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Invalid upload' }, 400)
    return c.json(await forCaller(c).upload(body.data))
  })

  app.get('/sync/status', async (c) => c.json(await service.status(c.get('userId'))))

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
    // Log the error, never the request's content.
    console.error(`${c.req.method} ${c.req.path}:`, error)
    return c.json({ error: 'The server failed' }, 500)
  })

  return app
}
