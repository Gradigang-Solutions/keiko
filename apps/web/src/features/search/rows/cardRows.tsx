import { STRUGGLING_LAPSES } from '@keiko/core'
import { SquarePlay } from 'lucide-react'
import { questionOf } from '@/lib/content/questionOf'
import { DeckTile } from '@/components/decks/DeckTile'
import { Highlight } from './Highlight'
import type { Found, Row, RowContext } from './row'

/** The cards found, "all N cards" when there are more, then the decks. */
export function cardRows(
  { results, needle }: Found,
  query: string,
  { t, format, go }: RowContext,
): Row[] {
  const rows: Row[] = []
  for (const card of results.cards) {
    const when =
      card.dueInDays === null
        ? null
        : card.lapses >= STRUGGLING_LAPSES
          ? t('browse.lapses', { count: card.lapses })
          : t('search.due', { when: format.inDays(card.dueInDays) })
    rows.push({
      key: `c${card.id}`,
      group: 'cards',
      icon: <SquarePlay />,
      title: <Highlight text={questionOf(card)} needle={needle} />,
      detail: (
        <>
          {card.deckName}
          {card.topic && (
            <>
              {' · '}
              <Highlight text={card.topic} needle={needle} />
            </>
          )}
          {when && ` · ${when}`}
        </>
      ),
      open: () => go('ui.cardEditor.open', { cardId: card.id }),
    })
  }
  if (results.totals.cards > results.cards.length && results.cards.length > 0) {
    rows.push({
      key: 'all-cards',
      group: 'cards',
      icon: <span />,
      title: (
        <span className="text-brand-text">
          {t('search.allCards', { count: results.totals.cards })}
        </span>
      ),
      open: () => go('nav.browse.open', { query }),
    })
  }
  for (const deck of results.decks) {
    rows.push({
      key: `d${deck.id}`,
      group: 'decks',
      icon: <DeckTile deck={deck} size={22} />,
      title: <Highlight text={deck.path.split('::').join(' · ')} needle={needle} />,
      detail: deck.matching ? t('search.deckMatching', { count: deck.matching }) : undefined,
      open: () => go('nav.deck.open', { deckId: deck.id }),
    })
  }
  return rows
}
