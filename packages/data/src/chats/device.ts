import { SyncHttpError } from '../sync/http.ts'
import { ChatRefusal } from './service.ts'
import type { ChatChange, ChatFields, ChatMessage, ChatServer } from './types.ts'

/**
 * Whether the server refused a change for what it is (it would refuse it again): its own rules,
 * or a request it answered 4xx. Not being signed in, being asked to slow down or a timeout are
 * no refusals: the change waits for the next try, as on a network failure or a 5xx.
 */
function refused(error: unknown): boolean {
  if (error instanceof ChatRefusal) return true
  return (
    error instanceof SyncHttpError &&
    error.status >= 400 &&
    error.status < 500 &&
    ![401, 403, 408, 429].includes(error.status)
  )
}

/** A chat as a device keeps it. */
export interface LocalChat extends ChatFields {
  id: string
  createdAt: number
  updatedAt: number
  /**
   * The server's place (`pos`) of the last of its messages this device has; null when its
   * messages were never fetched (a chat listed, not opened yet).
   */
  fetched: number | null
}

/** A message on the device: `pos` once it came back from the server, null before. */
export interface LocalChatMessage extends ChatMessage {
  pos: number | null
}

/** A change made on the device, waiting to reach the server (messages are named, not copied). */
export type ChatOp =
  { type: 'save'; change: ChatChange } | { type: 'append'; ids: string[] } | { type: 'remove' }

/** Where a device keeps its chats: its own, never in the library or its earlier versions. */
export interface ChatLocalStorage {
  chats(): Promise<LocalChat[]>
  chat(chatId: string): Promise<LocalChat | null>
  putChat(chat: LocalChat): Promise<void>
  /** Removes a chat, its messages and its changes waiting to be sent. */
  dropChat(chatId: string): Promise<void>
  /** A chat's messages: those the server placed, by `pos`, then the others as they were added. */
  messages(chatId: string): Promise<LocalChatMessage[]>
  /** Adds messages, or sets the `pos` of those already here. */
  putMessages(chatId: string, messages: readonly LocalChatMessage[]): Promise<void>
  /** The files the messages here refer to. */
  files(): Promise<string[]>
  /** The changes waiting to be sent, in order. */
  outbox(): Promise<{ seq: number; chatId: string; op: ChatOp }[]>
  enqueue(chatId: string, op: ChatOp): Promise<void>
  dequeue(seq: number): Promise<void>
  /** The `seq` of the server's chat list this device has seen up to. */
  cursor(): Promise<number>
  setCursor(cursor: number): Promise<void>
}

export interface DeviceChatsOptions {
  local: ChatLocalStorage
  /** The server, when the library is an account's; null: chats stay on this device. */
  server: () => ChatServer | null
  /** Uploads the files messages refer to before the messages are sent (the account's files). */
  uploadFiles?: (hashes: readonly string[]) => Promise<void>
  /** A change the server refused, dropped so the ones after it can go (for the console). */
  onRefused?: (chatId: string, error: Error) => void
}

/**
 * The chats on a device (architecture/ai.md §7): what it changes is kept here at once and sent
 * to the server in the background, in order; `sync` sends what waits, then reads the chats
 * changed since its last look, and the new messages of those it opened. Without an account,
 * chats stay here, their changes waiting for one.
 */
export function createDeviceChats(options: DeviceChatsOptions) {
  const { local } = options
  const listeners = new Set<(chatIds: readonly string[] | null) => void>()
  /** Requests to the server take turns. */
  let queue: Promise<unknown> = Promise.resolve()

  const notify = (chatIds: readonly string[] | null) => {
    for (const listener of listeners) listener(chatIds)
  }

  function inTurn<T>(op: () => Promise<T>): Promise<T> {
    const run = queue.then(op)
    queue = run.catch(() => undefined)
    return run
  }

  /** Sends the changes waiting, in order; a chat deleted meanwhile is dropped here too. */
  async function flush(server: ChatServer) {
    for (const { seq, chatId, op } of await local.outbox()) {
      // Whether the chat turned out deleted on another device.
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
        // Refused, it would be refused again and hold back every change after it: it's dropped
        // (the chat stays as it is on this device). Anything else waits for the next try.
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

  /** Reads a chat's messages after those the device has. */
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

  /** Reads the chats changed since the last look; those opened here get their new messages. */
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

  /** Sends what waits, in the background: a failure leaves it for the next try. */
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
    /** The chats on this device, the most recently active first. */
    async list(): Promise<LocalChat[]> {
      return (await local.chats()).toSorted((a, b) => b.updatedAt - a.updatedAt)
    },

    chat: (chatId: string) => local.chat(chatId),
    /** The files attached in the chats here: this device keeps them. */
    files: () => local.files(),
    messages: (chatId: string) => local.messages(chatId),

    /** Fetches a listed chat's messages the first time it's opened here. */
    async open(chatId: string): Promise<void> {
      const server = options.server()
      const chat = await local.chat(chatId)
      if (!server || !chat || chat.fetched !== null) return
      await inTurn(() => fetchMessages(server, chatId))
      notify([chatId])
    },

    /** Starts a chat, unless there's one with that id; `fields` set what it's for. */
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

    /** Changes a chat's settings. */
    async update(chatId: string, fields: Partial<ChatFields>, at: number): Promise<void> {
      const chat = await local.chat(chatId)
      if (!chat) return
      await local.putChat({ ...chat, ...fields, updatedAt: Math.max(chat.updatedAt, at) })
      await change(chatId, { type: 'save', change: { ...fields, at } })
    },

    /** Adds messages to a chat. */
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

    /** Deletes a chat here, and everywhere once the server hears of it. */
    async remove(chatId: string): Promise<void> {
      await local.dropChat(chatId)
      await change(chatId, { type: 'remove' })
    },

    /** Sends what waits, then reads what changed on the server. Nothing without an account. */
    async sync(): Promise<void> {
      const server = options.server()
      if (!server) return
      await inTurn(async () => {
        await flush(server)
        await pull(server)
      })
    },

    /** Called with the chats that changed (null: any). */
    subscribe(listener: (chatIds: readonly string[] | null) => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type DeviceChats = ReturnType<typeof createDeviceChats>
