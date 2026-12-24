import { sameJson, type CardRow, type PreviewChange, type ScheduleChangeRow } from '@keiko/core'

const cardFields = ['deckId', 'suspended', 'buriedUntil', 'flag', 'order'] as const

type CardEdit =
  | { kind: 'schedule'; cardId: string; row: ScheduleChangeRow }
  | {
      kind: 'card'
      cardId: string
      was: CardRow
      is: CardRow
      changed: readonly (typeof cardFields)[number][]
    }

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

export const createdCards = (preview: readonly PreviewChange[]): string[] =>
  preview.flatMap(({ table, before, after }) =>
    table === 'cards' && !before && after ? [(after as CardRow).id] : [],
  )
