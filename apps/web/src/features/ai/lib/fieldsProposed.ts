import type { ProposalRow } from '@keiko/core'
import type { ItemImpact } from './types'

type Fields = Record<string, string>

export function fieldsProposed(
  proposal: ProposalRow,
  impact: Pick<ItemImpact, 'itemId' | 'merged'>,
): {
  fields: Fields
  edited: (next: Fields) => { itemId: string; patch: { fields: Fields } }[]
} {
  const ids = new Set([impact.itemId, ...impact.merged])
  const written = proposal.items
    .filter((item) => ids.has(item.itemId))
    .map(({ itemId, params }) => ({
      itemId,
      fields: ((params as { fields?: Fields }).fields ?? {}) as Fields,
    }))
  const fields = Object.assign({}, ...written.map((item) => item.fields)) as Fields
  const ownerOf = (name: string) => written.findLast((item) => name in item.fields)
  return {
    fields,
    edited: (next) =>
      written.flatMap((item) => {
        const changed = Object.entries(next).filter(
          ([name, value]) => value !== fields[name] && ownerOf(name) === item,
        )
        return changed.length > 0
          ? [
              {
                itemId: item.itemId,
                patch: { fields: { ...item.fields, ...Object.fromEntries(changed) } },
              },
            ]
          : []
      }),
  }
}
