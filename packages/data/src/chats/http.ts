import { createApiClient, SyncHttpError, type HttpSyncServerOptions } from '../sync/http.ts'
import type { ChatInfo, ChatServer } from './types.ts'

const path = (chatId: string) => `/chats/${encodeURIComponent(chatId)}`

/** The signed-in user's chats on the server (server.md §4). */
export function createHttpChatServer(options: HttpSyncServerOptions): ChatServer {
  const request = createApiClient(
    options,
    (status, message, reason) => new SyncHttpError(status, message, reason),
  )
  return {
    list: (after) => request('GET', `/chats?after=${after}`),
    messages: (chatId, after) => request('GET', `${path(chatId)}/messages?after=${after}`),
    save: (chatId, change) => request<ChatInfo>('POST', path(chatId), change),
    append: (chatId, messages) =>
      request<ChatInfo>('POST', `${path(chatId)}/messages`, { messages }),
    remove: (chatId) => request<ChatInfo>('DELETE', path(chatId)),
  }
}
