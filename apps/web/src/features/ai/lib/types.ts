import type { QueryMap } from '@keiko/commands'

export type Impact = QueryMap['proposal.impact.get']['result']
export type ItemImpact = Impact['items'][number]
export type DeckSection = Impact['decks'][number]
export type DeckImpact = NonNullable<Impact['deck']>
type CardLine = ItemImpact['cards']['lines'][number]
export type Facts = NonNullable<CardLine['now']>
export type SplitRole = 'split' | 'part'
