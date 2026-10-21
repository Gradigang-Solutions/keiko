import { deckColors, type DeckColor } from './decks.ts'

export const TOPIC_SEPARATOR = '::'

const SEGMENT = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_.-]*$/u

export function normalizeTopicPath(path: string): string | null {
  const segments = path
    .split(TOPIC_SEPARATOR)
    .map((s) => s.trim().toLowerCase().normalize('NFC').replace(/\s+/g, '-'))
  if (segments.some((segment) => !SEGMENT.test(segment))) return null
  return segments.join(TOPIC_SEPARATOR)
}

export function topicLineage(path: string): string[] {
  const segments = path.split(TOPIC_SEPARATOR)
  return segments.map((_, i) => segments.slice(0, i + 1).join(TOPIC_SEPARATOR))
}

export function topicName(path: string): string {
  const i = path.lastIndexOf(TOPIC_SEPARATOR)
  return i === -1 ? path : path.slice(i + TOPIC_SEPARATOR.length)
}

export function isWithinTopic(path: string, root: string): boolean {
  return path === root || path.startsWith(root + TOPIC_SEPARATOR)
}

export function isChildTopic(path: string, parent: string): boolean {
  const rest = path.slice(parent.length + TOPIC_SEPARATOR.length)
  return path.startsWith(parent + TOPIC_SEPARATOR) && !rest.includes(TOPIC_SEPARATOR)
}

// Anki's state tags: they stay on notes (search, export) but are never topics.
export const statusTags = ['leech', 'marked'] as const

export const isStatusTag = (path: string) => statusTags.some((tag) => isWithinTopic(path, tag))

export function topicPathsOf(tags: Iterable<string>): string[] {
  return [...new Set([...tags].filter((tag) => !isStatusTag(tag)).flatMap(topicLineage))].toSorted()
}

export function rebaseTopicPath(path: string, from: string, to: string): string {
  return to + path.slice(from.length)
}

export function topicColor(path: string): DeckColor {
  const root = path.split(TOPIC_SEPARATOR)[0] ?? path
  // FNV-1a: close names still land on different colours. Grey is left out.
  let hash = 2166136261
  for (const char of root) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0
  return deckColors[hash % (deckColors.length - 1)]!
}
