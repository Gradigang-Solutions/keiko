import { useT } from '@/lib/language'
import type { CardSummary } from '@/lib/cards'

/** How a card's state shows: its colour, and suspended or buried over it. */
export function useStatus() {
  const t = useT()
  return (card: CardSummary): { text: string; tone: string } => {
    if (card.suspended) return { text: t('browse.status.suspended'), tone: 'text-ink-4' }
    if (card.buried) return { text: t('browse.status.buried'), tone: 'text-ink-4' }
    const state = card.state === 'relearning' ? 'learning' : card.state
    const tone =
      state === 'new' ? 'text-brand-text' : state === 'learning' ? 'text-amber' : 'text-ink-2'
    return { text: t(`browse.status.${state}`), tone }
  }
}
