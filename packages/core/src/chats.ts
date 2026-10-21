// A device's AI chats: kept beside the library on that device, never synced.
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

export interface ChatFields {
  title: string
  search: boolean
  context: unknown[]
  task: ChatTask
  listed: boolean
}

export interface Chat extends ChatFields {
  id: string
  createdAt: number
  /** The time of its last change or message. */
  updatedAt: number
}

export interface ChatMessage {
  id: string
  at: number
  /** Hashes; the device keeps these files while the chat does. */
  files: string[]
  body: unknown
}

export interface Chats {
  /** The most recently active first. */
  list(): Promise<Chat[]>
  chat(chatId: string): Promise<Chat | null>
  messages(chatId: string): Promise<ChatMessage[]>
  files(): Promise<string[]>
  /** Returns the chat already there when there is one. */
  create(chatId: string, at: number, fields?: Partial<ChatFields>): Promise<Chat>
  update(chatId: string, fields: Partial<ChatFields>, at: number): Promise<void>
  /** Skips messages already in the chat. */
  append(chatId: string, messages: readonly ChatMessage[]): Promise<void>
  remove(chatId: string): Promise<void>
  subscribe(listener: () => void): () => void
}
