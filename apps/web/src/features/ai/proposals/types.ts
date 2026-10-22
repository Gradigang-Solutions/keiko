import type { QueryMap } from '@keiko/commands'

export type Impact = QueryMap['proposal.impact.get']['result']
export type ItemImpact = Impact['items'][number]
export type DeckImpact = NonNullable<Impact['deck']>
type CardLine = ItemImpact['cards']['lines'][number]
export type Facts = NonNullable<CardLine['now']>
/** In a note split: the rewritten note, or one of the notes split from it. */
export type SplitRole = 'split' | 'part'
