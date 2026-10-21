import type { Message, Part, Usage } from '@keiko/ai'
import { z } from 'zod'
import type { Services } from '../services.ts'
import type { StatsRange } from '../ui/types.ts'
import type { AnswerEnd } from './answers.ts'

const id = z.string().min(1).max(100)
const label = z.string().min(1).max(200)

export const attachmentTypes = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const

export const CONTEXT_CARDS_MAX = 500

/** It points, it doesn't limit what the AI reads. A file is an attachment instead. */
export const contextItem = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('cards'),
    ids: z.array(id).min(1).max(CONTEXT_CARDS_MAX),
    label,
  }),
  z.strictObject({ kind: z.literal('deck'), id, label }),
  z.strictObject({ kind: z.literal('topic'), id, label }),
  z.strictObject({ kind: z.literal('material'), id, label }),
  z.strictObject({ kind: z.literal('session'), id, label }),
  z.strictObject({
    kind: z.literal('file'),
    hash: z.string().regex(/^[0-9a-f]{64}$/),
    name: label,
    mediaType: z.enum(attachmentTypes),
  }),
])
export type ContextItem = z.infer<typeof contextItem>

export const sameItem = (a: ContextItem, b: ContextItem) => keyOf(a) === keyOf(b)

function keyOf(item: ContextItem): string {
  switch (item.kind) {
    case 'cards':
      return `cards:${item.ids.toSorted().join(',')}`
    case 'file':
      return `file:${item.hash}`
    default:
      return `${item.kind}:${item.id}`
  }
}

export type ChatIntent =
  | { kind: 'explain' }
  | { kind: 'explainSelection'; text: string }
  | { kind: 'propose' }
  | { kind: 'fix'; reason: FixReason }
  | { kind: 'buildDeck'; name: string }
  | { kind: 'draftMaterial'; topic: string }
  | { kind: 'draftFromHighlights'; count: number }
  | { kind: 'analyzeSession' }
  | { kind: 'analyzeWeakSpots'; topic: string | null }
  | {
      kind: 'explainStats'
      range: StatsRange
      scope: string | null
      goal: number
      bucket: 'week' | 'month'
      chart: { start: string; retention: number | null }[]
    }
  | { kind: 'cleanUpTags' }

export const fixReasons = ['wrong', 'ambiguous', 'tooLong'] as const
export type FixReason = (typeof fixReasons)[number]

/** Its bytes go to the model with each request. */
export interface FilePart {
  type: 'file'
  hash: string
  name: string
  mediaType: (typeof attachmentTypes)[number]
}

/** Reasoning and sources aren't sent back; the model never sees statuses and proposals. */
export type ChatEntry =
  | {
      role: 'user'
      parts: (Exclude<Part, { type: 'image' } | { type: 'document' }> | FilePart)[]
      context?: Exclude<ContextItem, { kind: 'file' }>[]
      details?: string
      /** The model reads the text; the screen shows what was asked in the user's language. */
      intent?: ChatIntent
      /** The model answers in it, the request's words being English. */
      language?: string
    }
  | {
      role: 'assistant'
      parts: Part[]
      reasoning?: string
      sources?: { url: string; title: string }[]
      searches?: string[]
      /** The tokens of the request that wrote it: what the chat's next message resends. */
      usage?: Usage
    }
  | { role: 'status'; end: Exclude<AnswerEnd, 'done'>; error?: string }
  | { role: 'proposal'; proposalId: string }

/** Earlier messages are cut to their first sentence, the cut moving by as many at a time. */
export const WHOLE_MESSAGES = 20

export const CARRY_ON = 'Your answer above was interrupted. Carry on from where it stopped.'

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** No platform encoder: the packages run everywhere. */
export function base64(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += BASE64[a >> 2]! + BASE64[((a & 3) << 4) | ((b ?? 0) >> 4)]!
    out += b === undefined ? '=' : BASE64[((b & 15) << 2) | ((c ?? 0) >> 6)]!
    out += c === undefined ? '=' : BASE64[c & 63]!
  }
  return out
}

export function firstSentence(text: string): string {
  const sentence = text.trim().split(/(?<=[.!?。！？])\s/u)[0] ?? ''
  return sentence.length > 300 ? `${sentence.slice(0, 299)}…` : sentence
}

export function titleOf(text: string): string {
  const line = text.trim().split('\n')[0]!.replace(/\s+/g, ' ')
  if (line.length <= 60) return line
  const cut = line.slice(0, 60)
  const space = cut.lastIndexOf(' ')
  return `${space > 30 ? cut.slice(0, space) : cut}…`
}

export function contextText(items: readonly Exclude<ContextItem, { kind: 'file' }>[]): string {
  const described = items.map((item) => {
    switch (item.kind) {
      case 'cards':
        return `cards "${item.label}" (card ids: ${item.ids.join(', ')})`
      case 'deck':
        return `deck "${item.label}" (id ${item.id})`
      case 'topic':
        return `topic "${item.label}" (id ${item.id})`
      case 'material':
        return `material "${item.label}" (id ${item.id})`
      case 'session':
        return `review session "${item.label}" (id ${item.id})`
    }
  })
  return `Context: ${described.join('; ')}`
}

async function userMessage(
  entry: Extract<ChatEntry, { role: 'user' }>,
  services: Services,
): Promise<Message> {
  // The files' ids, so a change can refer to one (a document made material of a topic).
  const files = entry.parts.flatMap((part) =>
    part.type === 'file' ? [`Attached file "${part.name}" (blob id ${part.hash}).`] : [],
  )
  const head = [
    entry.context?.length ? contextText(entry.context) : '',
    entry.details ?? '',
    files.join('\n'),
    entry.language
      ? `Keiko's interface wrote the request below for the user, who reads ${entry.language}: answer in ${entry.language}.`
      : '',
  ].filter(Boolean)
  const parts: Part[] = head.length > 0 ? [{ type: 'text', text: head.join('\n\n') }] : []
  for (const part of entry.parts) {
    if (part.type !== 'file') {
      parts.push(part)
      continue
    }
    const bytes = await services.blobs?.bytes?.(part.hash)
    if (!bytes) {
      parts.push({ type: 'text', text: `[The attached file "${part.name}" isn't available.]` })
    } else if (part.mediaType === 'application/pdf') {
      const pages = (await services.documents?.pages(part.hash)) ?? []
      parts.push({
        type: 'document',
        title: part.name,
        data: base64(bytes),
        text: pages.join('\n\n'),
      })
    } else {
      parts.push({ type: 'image', mediaType: part.mediaType, data: base64(bytes) })
    }
  }
  return { role: 'user', parts }
}

function shortened(entry: ChatEntry): Message | null {
  if (entry.role !== 'user' && entry.role !== 'assistant') return null
  const text = entry.parts
    .flatMap((part) => (part.type === 'text' ? [firstSentence(part.text)] : []))
    .filter((sentence) => sentence !== '')
  const files = entry.parts.flatMap((part) =>
    part.type === 'file' ? [`[Attached: ${part.name}]`] : [],
  )
  const lines = [...text, ...files]
  return lines.length > 0
    ? { role: entry.role, parts: [{ type: 'text', text: lines.join(' ') }] }
    : null
}

const onlyResults = (message: ChatEntry) =>
  message.role === 'user' && message.parts.every((part) => part.type === 'toolResult')

/**
 * The cut moves 20 messages at a time, not with each message, so a request begins as the last one
 * did and the provider reads it from its cache. Never starts on tool results, whose calls come
 * before them. Two answers in a row get `CARRY_ON` between them, and a conversation ending on an
 * answer gets it last, so the model carries on.
 */
export async function conversationOf(
  entries: readonly ChatEntry[],
  services: Services,
): Promise<Message[]> {
  const spoken = entries.filter((entry) => entry.role === 'user' || entry.role === 'assistant')
  let start =
    Math.floor(Math.max(0, spoken.length - WHOLE_MESSAGES) / WHOLE_MESSAGES) * WHOLE_MESSAGES
  while (start > 0 && onlyResults(spoken[start]!)) start--
  const messages: Message[] = []
  for (const [i, entry] of spoken.entries()) {
    const message =
      i < start
        ? shortened(entry)
        : entry.role === 'user'
          ? await userMessage(entry, services)
          : { role: 'assistant' as const, parts: (entry as { parts: Part[] }).parts }
    if (message) messages.push(message)
  }
  const joined: Message[] = []
  for (const message of messages) {
    const last = joined.at(-1)
    if (last?.role === 'user' && message.role === 'user') {
      // Tool results first: providers take them only at the start of a message.
      const parts = [...last.parts, ...message.parts]
      joined[joined.length - 1] = {
        role: 'user',
        parts: [
          ...parts.filter((part) => part.type === 'toolResult'),
          ...parts.filter((part) => part.type !== 'toolResult'),
        ],
      }
      continue
    }
    if (last?.role === 'assistant' && message.role === 'assistant')
      joined.push({ role: 'user', parts: [{ type: 'text', text: CARRY_ON }] })
    joined.push(message)
  }
  if (joined.at(-1)?.role === 'assistant')
    joined.push({ role: 'user', parts: [{ type: 'text', text: CARRY_ON }] })
  return joined
}

export const filesOf = (entry: ChatEntry): string[] =>
  entry.role === 'user'
    ? entry.parts.flatMap((part) => (part.type === 'file' ? [part.hash] : []))
    : []
