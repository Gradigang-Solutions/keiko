import { statsCardSpecs, type StatsCard } from '@keiko/commands'

export function changesOf(card: StatsCard) {
  const { options } = statsCardSpecs[card.kind]
  const values = card as unknown as Record<string, unknown>
  return {
    title: card.title?.trim() || null,
    ...Object.fromEntries(options.map((name) => [name, values[name] ?? null])),
  }
}

export function withOption<K extends keyof StatsCard>(
  card: StatsCard,
  name: K,
  value: StatsCard[K] | null | undefined,
): StatsCard {
  const { [name]: _, ...rest } = card
  return (value === null || value === undefined ? rest : { ...rest, [name]: value }) as StatsCard
}
