import { explanationOf } from '@keiko/commands'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { ExplainPanel, Explanation } from '@/features/ai'
import { CardMaterialPanel } from '@/features/material'
import type { PanelKind } from './useReviewPanel'

/** The open side panel, for the card it is about. */
export function ReviewPanels({
  open,
  cardId,
  ai,
  onClose,
}: {
  open: PanelKind | null
  cardId: string
  ai: boolean
  onClose: () => void
}) {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  if (open === 'material')
    return <CardMaterialPanel cardId={cardId} phone={phone} onClose={onClose} />
  if (open !== 'explain' || !ai) return null
  return (
    <ExplainPanel phone={phone} className="top-14" onClose={onClose}>
      <Explanation
        key={cardId}
        chatId={explanationOf(cardId)}
        empty={{
          hint: t('review.explainHint'),
          action: t('review.explainThisCard'),
          // Nothing is sent until the user asks.
          onAction: () => run('ai.card.explain', { cardId }),
        }}
      />
    </ExplainPanel>
  )
}
