// Chats sync outside the library: a message is written once, each field takes its newest change,
// and deleting a chat leaves a removal that other devices see when they list the chats.
export interface ChatFields {
  title: string
  search: boolean
  context: unknown[]
  task: ChatTask
  listed: boolean
}

export const chatTasks = [
  'chat',
  'explain',
  'fix',
  'deck',
  'material',
  'highlights',
  'edit',
  'session',
  'weakSpots',
  'trend',
  'tags',
] as const
export type ChatTask = (typeof chatTasks)[number]

export const chatFieldNames = [
  'title',
  'search',
  'context',
  'task',
  'listed',
] as const satisfies readonly (keyof ChatFields)[]

export interface ChatInfo extends ChatFields {
  id: string
  createdAt: number
  /** The device's time of its last change or message. */
  updatedAt: number
  messages: number
  deleted: boolean
  seq: number
}

export interface ChatMessage {
  id: string
  at: number
  /** Hashes; the server keeps these files while the chat does. */
  files: string[]
  body: unknown
}

export interface StoredChatMessage extends ChatMessage {
  pos: number
}

export interface ChatChange extends Partial<ChatFields> {
  at: number
  createdAt?: number
}

export interface ChatServer {
  list(after: number): Promise<{ chats: ChatInfo[]; head: number }>
  messages(
    chatId: string,
    after: number,
  ): Promise<{ messages: StoredChatMessage[]; more: boolean; deleted: boolean }>
  save(chatId: string, change: ChatChange): Promise<ChatInfo>
  append(chatId: string, messages: readonly ChatMessage[]): Promise<ChatInfo>
  remove(chatId: string): Promise<ChatInfo>
}

export interface ChatServerHost {
  forUser(userId: string): ChatServer
}
