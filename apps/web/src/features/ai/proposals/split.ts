import type { Impact, SplitRole } from './types'

/** A note split shows the rewritten note first, then its parts, then the other changes. */
export function splitOf(impact: Impact): {
  role: (itemId: string) => SplitRole | undefined
  order: <T extends { itemId: string }>(items: readonly T[]) => T[]
} {
  const { split } = impact
  const role = (itemId: string): SplitRole | undefined =>
    !split
      ? undefined
      : itemId === split.rewrite
        ? 'split'
        : split.added.includes(itemId)
          ? 'part'
          : undefined
  const rank = (itemId: string) => (role(itemId) === 'split' ? 0 : role(itemId) === 'part' ? 1 : 2)
  return { role, order: (items) => items.toSorted((a, b) => rank(a.itemId) - rank(b.itemId)) }
}
