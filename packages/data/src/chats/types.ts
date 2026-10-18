/**
 * Chats sync outside the library (architecture/ai.md §7): the server keeps each user's chats, a
 * chat's settings and its messages in order, and devices keep a copy of the chats they opened.
 * A message is written once; each setting takes its newest change; deleting a chat leaves a
 * removal that other devices see when they list the chats.
 */

/** What a device sets on a chat; each field keeps its newest change. */
export interface ChatFields {
  title: string
  /** Web search for this chat (off by default: architecture/ai.md §4). */
  search: boolean
  /** What the chat points the AI at (its context chips), as the device describes them. */
  context: unknown[]
  /**
   * What it's for: an Ask AI chat, a card or a passage explained, a card being fixed, a deck
   * being built, a topic's material drafted, cards drafted from highlights, cards being edited,
   * or an analysis: a review session, the cards failed most, a trend in the stats, the topics.
   */
  task: ChatTask
  /** Whether Ask AI lists it (an explanation isn't, until it's continued there). */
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

/** A chat as the server lists it. */
export interface ChatInfo extends ChatFields {
  id: string
  createdAt: number
  /** Its last change or message, ms (the device's time of it). */
  updatedAt: number
  /** How many messages it holds. */
  messages: number
  /** Deleted: devices drop it. */
  deleted: boolean
  /** The order the server took this version of the chat in. */
  seq: number
}

/** One message, written once; the server reads only its id, time and the files it refers to. */
export interface ChatMessage {
  id: string
  at: number
  /** The files (their hashes) it refers to: the server keeps them while the chat does. */
  files: string[]
  body: unknown
}

/** A message as the server keeps it: with its place in the chat. */
export interface StoredChatMessage extends ChatMessage {
  pos: number
}

/** A change to a chat's settings, made on a device at `at`; creates the chat if it's new. */
export interface ChatChange extends Partial<ChatFields> {
  at: number
  createdAt?: number
}

/** The chats of one user, as a device sees them on the server. */
export interface ChatServer {
  /** The chats changed after `after` (their `seq`), removals included, and the last `seq`. */
  list(after: number): Promise<{ chats: ChatInfo[]; head: number }>
  /** A chat's messages after `pos`, a page of them; `more`: ask again from the last one. */
  messages(
    chatId: string,
    after: number,
  ): Promise<{ messages: StoredChatMessage[]; more: boolean; deleted: boolean }>
  /** Changes a chat's settings (creating it); a deleted chat stays deleted. */
  save(chatId: string, change: ChatChange): Promise<ChatInfo>
  /** Adds messages to a chat (creating it); those already there are skipped. */
  append(chatId: string, messages: readonly ChatMessage[]): Promise<ChatInfo>
  /** Deletes a chat and its messages, everywhere. */
  remove(chatId: string): Promise<ChatInfo>
}

/** The chat server for each user (the HTTP server, or one in memory for tests). */
export interface ChatServerHost {
  forUser(userId: string): ChatServer
}
