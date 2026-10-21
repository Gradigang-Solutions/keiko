import { SyncHttpError } from '../sync/http.ts'
import { ChatRefusal } from './service.ts'
import type { ChatChange, ChatFields, ChatMessage, ChatServer } from './types.ts'

// Refused for what it is, so it would be refused again. Auth, rate limits and timeouts wait for
// the next try, as network failures and 5xx do.
function refused(error: unknown): boolean {
  if (error instanceof ChatRefusal) return true
  return (
    error instanceof SyncHttpError &&
    error.status >= 400 &&
    error.status < 500 &&
    ![401, 403, 408, 429].includes(error.status)
  )
}

export interface LocalChat extends ChatFields {
  id: string
  createdAt: number
  updatedAt: number
  /** The `pos` of the last message here; null when never fetched (listed, not opened). */
  fetched: number | null
}

export interface LocalChatMessage extends ChatMessage {
  pos: number | null
}

export type ChatOp =
  { type: 'save'; change: ChatChange } | { type: 'append'; ids: string[] } | { type: 'remove' }

export interface ChatLocalStorage {
  chats(): Promise<LocalChat[]>
  chat(chatId: string): Promise<LocalChat | null>
  putChat(chat: LocalChat): Promise<void>
  dropChat(chatId: string): Promise<void>
  messages(chatId: string): Promise<LocalChatMessage[]>
  putMessages(chatId: string, messages: readonly LocalChatMessage[]): Promise<void>
  files(): Promise<string[]>
  outbox(): Promise<{ seq: number; chatId: string; op: ChatOp }[]>
  enqueue(chatId: string, op: ChatOp): Promise<void>
  dequeue(seq: number): Promise<void>
  cursor(): Promise<number>
  setCursor(cursor: number): Promise<void>
}

export interface DeviceChatsOptions {
  local: ChatLocalStorage
  server: () => ChatServer | null
  uploadFiles?: (hashes: readonly string[]) => Promise<void>
  onRefused?: (chatId: string, error: Error) => void
}

export function createDeviceChats(options: DeviceChatsOptions) {
  const { local } = options
  const listeners = new Set<(chatIds: readonly string[] | null) => void>()
  let queue: Promise<unknown> = Promise.resolve()

  const notify = (chatIds: readonly string[] | null) => {
    for (const listener of listeners) listener(chatIds)
  }

  function inTurn<T>(op: () => Promise<T>): Promise<T> {
    const run = queue.then(op)
    queue = run.catch(() => undefined)
    return run
  }

  async function flush(server: ChatServer) {
    for (const { seq, chatId, op } of await local.outbox()) {
      let deleted = false
      try {
        if (op.type === 'save') deleted = (await server.save(chatId, op.change)).deleted
        else if (op.type === 'remove') await server.remove(chatId)
        else {
          const wanted = new Set(op.ids)
          const messages = (await local.messages(chatId))
            .filter((message) => wanted.has(message.id))
            .map(({ pos: _pos, ...message }) => message)
          const files = [...new Set(messages.flatMap((message) => message.files))]
          if (files.length > 0) await options.uploadFiles?.(files)
          deleted = messages.length > 0 && (await server.append(chatId, messages)).deleted
        }
      } catch (error) {
        // Refused, it would hold back every change after it: dropped. Anything else waits for the next try.
        if (!refused(error)) throw error
        options.onRefused?.(chatId, error as Error)
      }
      await local.dequeue(seq)
      if (deleted) {
        await local.dropChat(chatId)
        notify([chatId])
      }
    }
  }

  async function fetchMessages(server: ChatServer, chatId: string) {
    const chat = await local.chat(chatId)
    if (!chat) return
    let after = chat.fetched ?? 0
    for (;;) {
      const page = await server.messages(chatId, after)
      if (page.deleted) {
        await local.dropChat(chatId)
        return
      }
      if (page.messages.length > 0) {
        await local.putMessages(chatId, page.messages)
        after = page.messages.at(-1)!.pos
      }
      if (!page.more) break
    }
    const now = await local.chat(chatId)
    if (now) await local.putChat({ ...now, fetched: after })
  }

  async function pull(server: ChatServer) {
    const { chats, head } = await server.list(await local.cursor())
    const waiting = new Set((await local.outbox()).map((entry) => entry.chatId))
    for (const info of chats) {
      const here = await local.chat(info.id)
      if (info.deleted) {
        if (here) await local.dropChat(info.id)
        continue
      }
      // A change made here since the last send keeps its fields until it's sent.
      const fields = here && waiting.has(info.id) ? here : info
      await local.putChat({
        id: info.id,
        title: fields.title,
        search: fields.search,
        context: fields.context,
        // Chats kept before these fields existed are Ask AI's own.
        task: fields.task ?? 'chat',
        listed: fields.listed ?? true,
        createdAt: info.createdAt,
        updatedAt: Math.max(info.updatedAt, here?.updatedAt ?? 0),
        fetched: here?.fetched ?? null,
      })
      if (here?.fetched != null) await fetchMessages(server, info.id)
    }
    await local.setCursor(head)
    if (chats.length > 0) notify(chats.map((chat) => chat.id))
  }

  function push() {
    const server = options.server()
    if (server) void inTurn(() => flush(server)).catch(() => undefined)
  }

  async function change(chatId: string, op: ChatOp) {
    await local.enqueue(chatId, op)
    notify([chatId])
    push()
  }

  return {
    async list(): Promise<LocalChat[]> {
      return (await local.chats()).toSorted((a, b) => b.updatedAt - a.updatedAt)
    },

    chat: (chatId: string) => local.chat(chatId),
    files: () => local.files(),
    messages: (chatId: string) => local.messages(chatId),

    async open(chatId: string): Promise<void> {
      const server = options.server()
      const chat = await local.chat(chatId)
      if (!server || !chat || chat.fetched !== null) return
      await inTurn(() => fetchMessages(server, chatId))
      notify([chatId])
    },

    async create(chatId: string, at: number, fields: Partial<ChatFields> = {}): Promise<LocalChat> {
      const here = await local.chat(chatId)
      if (here) return here
      const chat: LocalChat = {
        id: chatId,
        title: '',
        search: false,
        context: [],
        task: 'chat',
        listed: true,
        ...fields,
        createdAt: at,
        updatedAt: at,
        fetched: 0,
      }
      await local.putChat(chat)
      await change(chatId, { type: 'save', change: { at, createdAt: at, ...fields } })
      return chat
    },

    async update(chatId: string, fields: Partial<ChatFields>, at: number): Promise<void> {
      const chat = await local.chat(chatId)
      if (!chat) return
      await local.putChat({ ...chat, ...fields, updatedAt: Math.max(chat.updatedAt, at) })
      await change(chatId, { type: 'save', change: { ...fields, at } })
    },

    async append(chatId: string, messages: readonly ChatMessage[]): Promise<void> {
      const chat = await local.chat(chatId)
      if (!chat || messages.length === 0) return
      await local.putMessages(
        chatId,
        messages.map((message) => ({ ...message, pos: null })),
      )
      const last = Math.max(...messages.map((message) => message.at))
      await local.putChat({ ...chat, updatedAt: Math.max(chat.updatedAt, last) })
      await change(chatId, { type: 'append', ids: messages.map((message) => message.id) })
    },

    async remove(chatId: string): Promise<void> {
      await local.dropChat(chatId)
      await change(chatId, { type: 'remove' })
    },

    async sync(): Promise<void> {
      const server = options.server()
      if (!server) return
      await inTurn(async () => {
        await flush(server)
        await pull(server)
      })
    },

    /** `chatIds` null: any chat. */
    subscribe(listener: (chatIds: readonly string[] | null) => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type DeviceChats = ReturnType<typeof createDeviceChats>
