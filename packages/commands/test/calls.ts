import * as fc from 'fast-check'
import type { seed } from './fixture.ts'

export interface Call {
  id: string
  params: unknown
}

export const call = (id: string, params: fc.Arbitrary<unknown>) =>
  params.map((p): Call => ({ id, params: p }))

/** What a call can name in the seeded library. */
export function targets(ids: Awaited<ReturnType<typeof seed>>) {
  const allCards = [ids.cards.krebs, ...ids.cards.acid, ...ids.cards.cloze]
  return {
    card: fc.constantFrom(...allCards),
    cards: fc.subarray(allCards, { minLength: 1 }),
    deck: fc.constantFrom(...Object.values(ids.decks)),
    topic: fc.constantFrom(...Object.values(ids.topics)),
    note: fc.constantFrom(...Object.values(ids.notes)),
    notes: fc.subarray(Object.values(ids.notes), { minLength: 1 }),
  }
}

/** Fixed ids, so a later call (or another device's) can name what an earlier one created. */
export const NOTE_TYPE = '0199a000-0000-7000-8000-000000000001'
export const PRESET = '0199a000-0000-7000-8000-000000000002'
export const SESSION = '0199a000-0000-7000-8000-000000000003'
export const NOTE = '0199a000-0000-7000-8000-000000000004'
export const DOC = '0199a000-0000-7000-8000-000000000005'
export const HIGHLIGHT = '0199a000-0000-7000-8000-000000000006'
export const REVIEW = '0199a000-0000-7000-8000-000000000007'
export const INTERACTION = '0199a000-0000-7000-8000-000000000008'
export const TOPIC = '0199a000-0000-7000-8000-000000000009'
export const FORGET = '0199a000-0000-7000-8000-00000000000a'
export const DUE = '0199a000-0000-7000-8000-00000000000b'
export const STATS_CARD = '0199a000-0000-7000-8000-00000000000c'
export const BLOB = 'blob-doc'

/** Refusals by the data (a name clash, a deleted target): outcomes, not failures. */
export const refusals = new Set(['failed', 'notFound'])
