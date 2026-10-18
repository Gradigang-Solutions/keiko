import {
  chatFieldNames,
  type ChatChange,
  type ChatFields,
  type ChatInfo,
  type ChatMessage,
  type ChatServer,
  type ChatServerHost,
  type StoredChatMessage,
} from './types.ts'

/** A chat as the server keeps it: with the time of each field's last change. */
export interface StoredChat extends ChatInfo {
  stamps: Record<keyof ChatFields, number>
}

/** One user's chats, read at one point in time. */
export interface ChatsRead {
  /** The chats with `seq` after `after`, in order. */
  list(after: number): Promise<StoredChat[]>
  /** The last `seq` taken (0 for none). */
  head(): Promise<number>
  get(chatId: string): Promise<StoredChat | null>
  /** A chat's messages with `pos` after `after`, in order, at most `limit`. */
  messages(chatId: string, after: number, limit: number): Promise<StoredChatMessage[]>
}

/** One user's chats inside a write: all of its changes are kept, or none when it throws. */
export interface ChatsWrite extends ChatsRead {
  /** Keeps this version of the chat, with the next `seq`. */
  put(chat: Omit<StoredChat, 'seq'>): Promise<void>
  /** Adds the messages whose ids aren't in the chat yet, in order; how many it added. */
  append(chatId: string, messages: readonly ChatMessage[]): Promise<number>
  /** Removes a chat's messages. */
  clear(chatId: string): Promise<void>
}

/** Where a server keeps its users' chats (the user's file, beside the library). */
export interface ChatStorage {
  read<T>(userId: string, fn: (chats: ChatsRead) => Promise<T>): Promise<T>
  write<T>(userId: string, fn: (chats: ChatsWrite) => Promise<T>): Promise<T>
}

export interface ChatServiceOptions {
  /** The server's clock, for refusing times too far ahead. Defaults to `Date.now`. */
  now?: () => number
  /** About how many bytes of messages a page holds. Defaults to 4 MB. */
  pageBytes?: number
}

/** A request the chat rules refuse: `message` says why. */
export class ChatRefusal extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ChatRefusal'
  }
}

/** How far ahead of the server's clock a time may be (device clocks drift). */
const MAX_AHEAD_MS = 24 * 60 * 60 * 1000
const READ = 200
export const MAX_TITLE = 200
export const MAX_CONTEXT = 50

const blank = (id: string, at: number): Omit<StoredChat, 'seq'> => ({
  id,
  title: '',
  search: false,
  context: [],
  task: 'chat',
  listed: true,
  createdAt: at,
  updatedAt: at,
  messages: 0,
  deleted: false,
  stamps: { title: 0, search: 0, context: 0, task: 0, listed: 0 },
})

const infoOf = ({ stamps: _stamps, ...chat }: StoredChat): ChatInfo => chat

/**
 * The chat rules over any storage: each field of a chat keeps its newest change, messages are
 * added once each, and a deleted chat stays deleted (its removal is listed, for other devices to
 * drop it). The HTTP server and tests both run them.
 */
export function createChatService(storage: ChatStorage, options: ChatServiceOptions = {}) {
  const now = options.now ?? (() => Date.now())
  const pageBytes = options.pageBytes ?? 4 * 1024 * 1024

  function checkTime(at: number) {
    if (at - now() > MAX_AHEAD_MS)
      throw new ChatRefusal(
        'Its time is more than a day ahead of the server: check this device’s clock',
      )
  }

  /** Writes the chat (made blank at `at` when new) through `change`, unless it's deleted. */
  function update(
    userId: string,
    chatId: string,
    at: number,
    change: (chat: Omit<StoredChat, 'seq'>, chats: ChatsWrite) => Promise<boolean>,
  ): Promise<ChatInfo> {
    return storage.write(userId, async (chats) => {
      const here = await chats.get(chatId)
      if (here?.deleted) return infoOf(here)
      const chat: Omit<StoredChat, 'seq'> = here
        ? { ...here, stamps: { ...here.stamps } }
        : blank(chatId, at)
      if ((await change(chat, chats)) || !here) await chats.put(chat)
      return infoOf((await chats.get(chatId))!)
    })
  }

  function forUser(userId: string): ChatServer {
    return {
      list: (after) =>
        storage.read(userId, async (chats) => ({
          chats: (await chats.list(after)).map(infoOf),
          head: await chats.head(),
        })),

      messages: (chatId, after) =>
        storage.read(userId, async (chats) => {
          const chat = await chats.get(chatId)
          const messages: StoredChatMessage[] = []
          let bytes = 0
          let from = after
          for (;;) {
            const page = await chats.messages(chatId, from, READ)
            for (const message of page) {
              const size = JSON.stringify(message.body).length
              if (messages.length > 0 && bytes + size > pageBytes)
                return { messages, more: true, deleted: false }
              messages.push(message)
              bytes += size
              from = message.pos
            }
            if (page.length < READ)
              return { messages, more: false, deleted: chat?.deleted ?? false }
          }
        }),

      save(chatId, change: ChatChange) {
        checkTime(change.at)
        if (change.title !== undefined && change.title.length > MAX_TITLE)
          throw new ChatRefusal('The title is too long')
        if (change.context !== undefined && change.context.length > MAX_CONTEXT)
          throw new ChatRefusal('Too much context')
        return update(userId, chatId, change.createdAt ?? change.at, async (chat) => {
          let changed = false
          for (const field of chatFieldNames) {
            const value = change[field]
            // A chat kept before a field existed has no stamp for it.
            if (value === undefined || change.at < (chat.stamps[field] ?? 0)) continue
            ;(chat as ChatFields)[field] = value as never
            chat.stamps[field] = change.at
            changed = true
          }
          if (changed) chat.updatedAt = Math.max(chat.updatedAt, change.at)
          return changed
        })
      },

      append(chatId, messages) {
        for (const message of messages) checkTime(message.at)
        const first = Math.min(...messages.map((message) => message.at))
        return update(
          userId,
          chatId,
          Number.isFinite(first) ? first : now(),
          async (chat, chats) => {
            const added = await chats.append(chatId, messages)
            if (added === 0) return false
            chat.messages += added
            chat.updatedAt = Math.max(chat.updatedAt, ...messages.map((message) => message.at))
            return true
          },
        )
      },

      remove: (chatId) =>
        storage.write(userId, async (chats) => {
          const here = await chats.get(chatId)
          if (here?.deleted) return infoOf(here)
          const at = now()
          await chats.clear(chatId)
          await chats.put({
            ...blank(chatId, here?.createdAt ?? at),
            updatedAt: at,
            deleted: true,
          })
          return infoOf((await chats.get(chatId))!)
        }),
    }
  }

  return { forUser } satisfies ChatServerHost
}

export type ChatService = ReturnType<typeof createChatService>
