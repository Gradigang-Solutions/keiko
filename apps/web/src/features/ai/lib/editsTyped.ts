import type { ProposalRow } from '@keiko/core'
import type { ItemImpact } from './types'

type Fields = Record<string, string>

export function editsTyped(
  proposal: ProposalRow,
  written: NonNullable<ItemImpact['note']>['fields'],
  typed: Fields,
): { itemId: string; patch: { fields: Fields } }[] {
  const changed = written.filter(({ id, value }) => (typed[id] ?? value) !== value)
  return [...new Set(changed.map(({ itemId }) => itemId))].map((itemId) => {
    const params = proposal.items.find((item) => item.itemId === itemId)?.params
    const own = (params as { fields?: Fields } | undefined)?.fields ?? {}
    const edits = changed.filter((field) => field.itemId === itemId)
    return {
      itemId,
      patch: {
        fields: { ...own, ...Object.fromEntries(edits.map(({ key, id }) => [key, typed[id]!])) },
      },
    }
  })
}
