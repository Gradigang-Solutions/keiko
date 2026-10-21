import type { ToolResultInfo } from '@keiko/ai'
import { QUICK_REPLIES } from './chat.ts'
import type { ChatEntry } from './conversation.ts'

export interface StoredMessage {
  id: string
  at: number
  entry: ChatEntry
}

export interface ToolView {
  id: string
  name: string
  input: unknown
  result?: { content: string; error: boolean; info?: ToolResultInfo }
}

export type ChatRun =
  { kind: 'user'; message: StoredMessage } | { kind: 'answer'; messages: StoredMessage[] }

/** What the user wrote, each followed by the answer: tool results belong to the answer. */
export function chatRuns(messages: readonly StoredMessage[]): ChatRun[] {
  const runs: ChatRun[] = []
  for (const message of messages) {
    const { entry } = message
    const fromUser = entry.role === 'user' && entry.parts.some((part) => part.type !== 'toolResult')
    if (fromUser) {
      runs.push({ kind: 'user', message })
      continue
    }
    const last = runs.at(-1)
    if (last?.kind === 'answer') last.messages.push(message)
    else runs.push({ kind: 'answer', messages: [message] })
  }
  return runs
}

/** Results come in the next message. */
export function chatTools(messages: readonly StoredMessage[]): Map<string, ToolView> {
  const tools = new Map<string, ToolView>()
  for (const { entry } of messages) {
    if (entry.role === 'assistant') {
      for (const part of entry.parts)
        if (part.type === 'toolCall')
          tools.set(part.id, { id: part.id, name: part.name, input: part.input })
    }
    if (entry.role === 'user') {
      for (const part of entry.parts) {
        const call = part.type === 'toolResult' ? tools.get(part.id) : undefined
        if (call && part.type === 'toolResult')
          call.result = {
            content: part.content,
            error: part.error === true,
            ...(part.info ? { info: part.info } : {}),
          }
      }
    }
  }
  return tools
}

/** The replies the last answer offers the user to pick from. */
export function chatReplies(messages: readonly StoredMessage[]): string[] | null {
  for (const { entry } of messages.toReversed()) {
    if (entry.role !== 'assistant') continue
    const call = entry.parts.find((part) => part.type === 'toolCall' && part.name === QUICK_REPLIES)
    const replies =
      call?.type === 'toolCall' ? (call.input as { replies?: unknown } | null)?.replies : null
    return Array.isArray(replies) ? replies.filter((r): r is string => typeof r === 'string') : null
  }
  return null
}
