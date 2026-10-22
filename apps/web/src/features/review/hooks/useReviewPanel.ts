import { useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { useAiEnabled } from '@/shared/hooks/useAiEnabled'

export type PanelKind = 'material' | 'explain'

/** The panel stays on the card it opened for (material after Again), else follows the shown card. */
export function useReviewPanel(cardId: string) {
  const [panel, setPanel] = useState<{ kind: PanelKind; cardId: string | null } | null>(null)
  const ai = useAiEnabled()
  const toggle = (kind: PanelKind) => {
    if (kind === 'explain' && !ai) return
    setPanel((open) => (open?.kind === kind ? null : { kind, cardId: null }))
  }
  useUiAction('review.panel.set', ({ panel: kind }) => toggle(kind))
  return {
    open: panel?.kind ?? null,
    cardId: panel?.cardId ?? cardId,
    ai,
    toggle,
    openMaterialFor: (id: string) => setPanel({ kind: 'material', cardId: id }),
    close: () => setPanel(null),
  }
}
