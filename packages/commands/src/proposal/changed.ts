import { sameJson, type CardRow, type PreviewChange, type ScheduleChangeRow } from '@keiko/core'

/** What a card row's change can change of it, as a proposal's review shows it. */
const cardFields = ['deckId', 'suspended', 'buriedUntil', 'flag', 'order'] as const

/** One change an item's rows make to a card: a schedule change, or its row rewritten. */
export type CardEdit =
  | { kind: 'schedule'; cardId: string; row: ScheduleChangeRow }
  | {
      kind: 'card'
      cardId: string
      was: CardRow
      is: CardRow
      changed: readonly (typeof cardFields)[number][]
    }

/**
 * The changes an item's rows (its dry run's, or a closed proposal's stored ones) make to cards, in
 * their order: what a proposal's review lists and a `proposal:` search finds.
 */
export function cardEdits(preview: readonly PreviewChange[]): CardEdit[] {
  const edits: CardEdit[] = []
  for (const change of preview) {
    if (change.table === 'scheduleChanges' && change.after) {
      const row = change.after as ScheduleChangeRow
      edits.push({ kind: 'schedule', cardId: row.cardId, row })
    }
    if (change.table === 'cards' && change.before && change.after) {
      const was = change.before as CardRow
      const is = change.after as CardRow
      const changed = cardFields.filter((field) => !sameJson(was[field] ?? null, is[field] ?? null))
      if (changed.length > 0) edits.push({ kind: 'card', cardId: is.id, was, is, changed })
    }
  }
  return edits
}
