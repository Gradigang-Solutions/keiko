import { deckColors, type DeckColor } from './decks.ts'

/**
 * Topic paths. A topic is a tag; tags nest with `::` (`biology::krebs-cycle::yield`).
 * Paths are normalized: NFC (an accent typed as a combining mark is the same letter), segments
 * trimmed, lower-cased, inner whitespace turned into `-`.
 */
export const TOPIC_SEPARATOR = '::'

/** A letter or digit, then letters with their marks (`i̇`, Devanagari vowel signs), digits, `_.-`. */
const SEGMENT = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}_.-]*$/u

/** Normalized path, or null if it isn't a valid topic path. */
export function normalizeTopicPath(path: string): string | null {
  const segments = path
    .split(TOPIC_SEPARATOR)
    .map((s) => s.trim().toLowerCase().normalize('NFC').replace(/\s+/g, '-'))
  if (segments.some((segment) => !SEGMENT.test(segment))) return null
  return segments.join(TOPIC_SEPARATOR)
}

/** `a::b::c` → `['a', 'a::b', 'a::b::c']`. */
export function topicLineage(path: string): string[] {
  const segments = path.split(TOPIC_SEPARATOR)
  return segments.map((_, i) => segments.slice(0, i + 1).join(TOPIC_SEPARATOR))
}

export function parentTopicPath(path: string): string | null {
  const i = path.lastIndexOf(TOPIC_SEPARATOR)
  return i === -1 ? null : path.slice(0, i)
}

export function topicName(path: string): string {
  const i = path.lastIndexOf(TOPIC_SEPARATOR)
  return i === -1 ? path : path.slice(i + TOPIC_SEPARATOR.length)
}

/** True when `path` is `root` or nested under it. */
export function isWithinTopic(path: string, root: string): boolean {
  return path === root || path.startsWith(root + TOPIC_SEPARATOR)
}

/**
 * Tags Anki sets on a note to mark its state, not its subject: `leech` once a card has lapsed
 * too often, `marked` from "Mark note". They stay on notes (search finds them, an export carries
 * them back to Anki) but are never topics, nor is anything nested under them.
 */
export const statusTags = ['leech', 'marked'] as const

/** True when `path` is one of Anki's status tags or nested under one. */
export const isStatusTag = (path: string) => statusTags.some((tag) => isWithinTopic(path, tag))

/** Moves `path` from under `from` to under `to` (`from` must contain it). */
/**
 * The topic paths tags reach, each once, sorted: `a::b` reaches `a::b` and `a`. Anki's status
 * tags reach none. What a card's topics, a deck's topics and a topic's cards count.
 */
export function topicPathsOf(tags: Iterable<string>): string[] {
  return [...new Set([...tags].filter((tag) => !isStatusTag(tag)).flatMap(topicLineage))].toSorted()
}

export function rebaseTopicPath(path: string, from: string, to: string): string {
  return to + path.slice(from.length)
}

/** A topic's colour: its root tag's, picked from the deck colours by the root's name. */
export function topicColor(path: string): DeckColor {
  const root = path.split(TOPIC_SEPARATOR)[0] ?? path
  // FNV-1a: close names still land on different colours. Grey is left out.
  let hash = 2166136261
  for (const char of root) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619) >>> 0
  return deckColors[hash % (deckColors.length - 1)]!
}
