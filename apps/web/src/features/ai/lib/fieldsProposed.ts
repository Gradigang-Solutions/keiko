import type { ProposalRow } from '@keiko/core'
import type { ItemImpact } from './types'

type Fields = Record<string, string>

export function fieldsProposed(
  proposal: ProposalRow,
  impact: Pick<ItemImpact, 'note'>,
): {
  fields: Fields
  edited: (next: Fields) => { itemId: string; patch: { fields: Fields } }[]
} {
  const written = impact.note?.fields ?? []
  return {
    fields: Object.fromEntries(written.map(({ name, value }) => [name, value])),
    edited: (next) => {
      const changed = written.filter(({ name, value }) => next[name] !== value)
      return [...new Set(changed.map(({ itemId }) => itemId))].map((itemId) => {
        const params = proposal.items.find((item) => item.itemId === itemId)?.params
        const own = (params as { fields?: Fields } | undefined)?.fields ?? {}
        const edits = changed.filter((field) => field.itemId === itemId)
        return {
          itemId,
          patch: {
            fields: {
              ...own,
              ...Object.fromEntries(edits.map(({ key, name }) => [key, next[name]!])),
            },
          },
        }
      })
    },
  }
}
