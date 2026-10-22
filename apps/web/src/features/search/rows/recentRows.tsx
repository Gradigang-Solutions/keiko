import type { DeckNode, QueryMap } from '@keiko/commands'
import { Hash } from 'lucide-react'
import { flatDecks } from '@/lib/content/flatDecks'
import { DeckTile } from '@/components/decks/DeckTile'
import type { Row, RowContext } from './row'

/** Before typing: pinned and recently studied topics, then the last decks studied. */
export function recentRows(
  topics: QueryMap['topic.list']['result'] | undefined,
  decks: readonly DeckNode[] | undefined,
  { go }: RowContext,
): Row[] {
  const recent: Row[] = []
  const shown = new Set<string>()
  const pinned = (topics ?? []).filter((topic) => topic.pinned)
  const studied = (topics ?? []).filter((topic) => topic.lastStudied !== null).slice(0, 4)
  for (const topic of [...pinned, ...studied]) {
    if (shown.has(topic.id)) continue
    shown.add(topic.id)
    recent.push({
      key: `t${topic.id}`,
      group: 'recent',
      icon: <Hash />,
      title: topic.path,
      mono: true,
      detail: topic.title ?? undefined,
      open: () => go('nav.topic.open', { topicId: topic.id }),
    })
  }
  const lastStudied = flatDecks(decks ?? [])
    .filter((d) => d.lastStudied !== null)
    .toSorted((a, b) => b.lastStudied! - a.lastStudied!)
    .slice(0, 3)
  for (const deck of lastStudied) {
    recent.push({
      key: `d${deck.id}`,
      group: 'recent',
      icon: <DeckTile deck={deck} size={22} />,
      title: deck.path.split('::').join(' · '),
      open: () => go('nav.deck.open', { deckId: deck.id }),
    })
  }
  return recent
}
