import { isFileHash } from '@keiko/core'
import {
  ChatRefusal,
  createChatService,
  MAX_CONTEXT,
  MAX_TITLE,
  chatTasks,
  type ChatServiceOptions,
  type ChatStorage,
} from '@keiko/data'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import type { Auth } from '../auth/auth.ts'
import { signedIn } from '../auth/signedIn.ts'
import { createRateLimit } from '../rateLimit.ts'

export interface ChatRoutesOptions extends ChatServiceOptions {
  storage: ChatStorage
  /** Chat requests per user and minute. Defaults to 600 (a first look reads chat after chat). */
  perMinute?: number
}

const time = z.number().int().min(0)
const id = z.string().min(1).max(100)
const save = z.object({
  at: time,
  createdAt: time.optional(),
  title: z.string().max(MAX_TITLE).optional(),
  search: z.boolean().optional(),
  context: z.array(z.json()).max(MAX_CONTEXT).optional(),
  task: z.enum(chatTasks).optional(),
  listed: z.boolean().optional(),
})
const append = z.object({
  messages: z
    .array(
      z.object({
        id,
        at: time,
        files: z.array(z.string().refine(isFileHash, 'Expected a SHA-256 in lowercase hex')),
        body: z.json(),
      }),
    )
    .min(1)
    .max(500),
})
const after = z.object({ after: z.coerce.number().int().min(0) })
const chatId = (c: Context) => id.safeParse(c.req.param('chatId'))

/** The chat store's API (server.md §4, architecture/ai.md §7): the signed-in user's chats. */
export function chatRoutes(auth: Auth, options: ChatRoutesOptions) {
  const { storage, perMinute = 600, ...rules } = options
  const service = createChatService(storage, rules)
  const limit = createRateLimit({ max: perMinute, windowMs: 60_000 })
  const app = new Hono<{ Variables: { userId: string } }>()

  app.use('/chats', signedIn(auth))
  app.use('/chats/*', signedIn(auth))
  const limited = async (
    c: Context<{ Variables: { userId: string } }>,
    next: () => Promise<void>,
  ) => {
    if (!limit.take(c.get('userId')))
      return c.json({ error: 'Too many requests: try again soon' }, 429)
    await next()
  }
  app.use('/chats', limited)
  app.use('/chats/*', limited)
  app.use(
    '/chats/*',
    bodyLimit({
      maxSize: 32 * 1024 * 1024,
      onError: (c) => c.json({ error: 'The request is too large' }, 413),
    }),
  )

  const chats = (c: Context<{ Variables: { userId: string } }>) => service.forUser(c.get('userId'))

  app.get('/chats', async (c) => {
    const query = after.safeParse(c.req.query())
    if (!query.success) return c.json({ error: 'Invalid request' }, 400)
    return c.json(await chats(c).list(query.data.after))
  })

  app.get('/chats/:chatId/messages', async (c) => {
    const chat = chatId(c)
    const query = after.safeParse(c.req.query())
    if (!chat.success || !query.success) return c.json({ error: 'Invalid request' }, 400)
    return c.json(await chats(c).messages(chat.data, query.data.after))
  })

  app.post('/chats/:chatId', async (c) => {
    const chat = chatId(c)
    const body = save.safeParse(await c.req.json().catch(() => null))
    if (!chat.success || !body.success) return c.json({ error: 'Invalid chat' }, 400)
    const { at, ...fields } = body.data
    return c.json(await chats(c).save(chat.data, { at, ...withoutUndefined(fields) }))
  })

  app.post('/chats/:chatId/messages', async (c) => {
    const chat = chatId(c)
    const body = append.safeParse(await c.req.json().catch(() => null))
    if (!chat.success || !body.success) return c.json({ error: 'Invalid messages' }, 400)
    return c.json(await chats(c).append(chat.data, body.data.messages))
  })

  app.delete('/chats/:chatId', async (c) => {
    const chat = chatId(c)
    if (!chat.success) return c.json({ error: 'Invalid request' }, 400)
    return c.json(await chats(c).remove(chat.data))
  })

  app.onError((error, c) => {
    if (error instanceof ChatRefusal) return c.json({ error: error.message }, 400)
    // The error, never the request's content (server.md §8).
    console.error(`${c.req.method} ${c.req.path}:`, error)
    return c.json({ error: 'The server failed' }, 500)
  })

  return app
}

/** The fields given (zod leaves an absent optional out, but types it as possibly undefined). */
function withoutUndefined<T extends object>(
  value: T,
): { [K in keyof T]: Exclude<T[K], undefined> } {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as never
}
