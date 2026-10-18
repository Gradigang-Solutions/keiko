import type { Request } from './types.ts'

/**
 * What a request sent, in short hashes, so the request log can say why one missed the provider's
 * cache: the cache is a prefix (tools, then instructions, then the messages in order), and a
 * change anywhere in it rewrites everything after. `settings`: the model, effort and web search,
 * which also invalidate it.
 */
export interface Fingerprint {
  tools: string
  instructions: string
  settings: string
  /** One per message, in order. */
  messages: string[]
}

/** FNV-1a, 32 bits, as 8 hex digits: enough to tell two versions of a part apart. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export function fingerprintOf(request: Request): Fingerprint {
  return {
    tools: hash(JSON.stringify(request.tools ?? [])),
    instructions: hash(request.instructions),
    settings: hash(
      JSON.stringify([request.model, request.reasoning ?? null, request.webSearch === true]),
    ),
    messages: request.messages.map((message) => hash(JSON.stringify(message))),
  }
}

/**
 * Why a request's prefix differs from the one before it in the same chat: the first part that
 * changed (a message's index from 0), or null when this one only adds to it.
 */
export function prefixChange(
  before: Fingerprint,
  after: Fingerprint,
): { part: 'tools' | 'instructions' | 'settings' } | { part: 'message'; index: number } | null {
  if (before.tools !== after.tools) return { part: 'tools' }
  if (before.instructions !== after.instructions) return { part: 'instructions' }
  if (before.settings !== after.settings) return { part: 'settings' }
  const index = before.messages.findIndex((message, i) => after.messages[i] !== message)
  return index === -1 ? null : { part: 'message', index }
}
