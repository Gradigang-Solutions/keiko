import type { CommandMap } from '@keiko/commands'
import type { CustomPreset, FlagColor } from '@keiko/core'

export type ScopeKind = 'all' | 'deck' | 'topic' | 'search'
export type PresetKind = CustomPreset['kind']
type Scope = CommandMap['review.start']['params']['scope']

/** The scope the form describes, or null while its deck, topic or search is missing. */
export function sessionScope(
  kind: ScopeKind,
  { deckId, topicId, query }: { deckId: string; topicId: string; query: string },
): Scope | null {
  if (kind === 'all') return { kind: 'all' }
  if (kind === 'deck') return deckId ? { kind: 'deck', deckId } : null
  if (kind === 'topic') return topicId ? { kind: 'topic', topicId } : null
  return query.trim() ? { kind: 'search', query: query.trim() } : null
}

export function sessionPreset(kind: PresetKind, days: number, flag: FlagColor): CustomPreset {
  if (kind === 'due') return { kind: 'due' }
  if (kind === 'flag') return { kind: 'flag', flag }
  return { kind, days }
}

/** Whole days from 1 to 365; an empty field counts as 1. */
export const clampDays = (days: number) => Math.min(365, Math.max(1, Math.round(days) || 1))
