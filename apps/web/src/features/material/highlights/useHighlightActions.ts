import { useState } from 'react'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import type { PageSelection } from '../document/types'

export type HighlightActions = ReturnType<typeof useHighlightActions>

/** Highlight a selection, make a card from it, or ask the AI to explain it. */
export function useHighlightActions(materialId: string, page: number, clearSelection: () => void) {
  const t = useT()
  const run = useRun()
  const { bus } = useDevice()
  const [explaining, setExplaining] = useState<string | null>(null)
  const highlight = async (from: PageSelection): Promise<string | null> => {
    try {
      const { highlightId } = await bus.execute('doc.highlight.create', {
        materialId,
        page,
        range: { start: from.start, end: from.end },
        text: from.text,
      })
      window.getSelection()?.removeAllRanges()
      clearSelection()
      return highlightId
    } catch (error) {
      reportFailure(t, error)
      return null
    }
  }
  const makeCard = async (text: string, highlightId?: string) => {
    await bus
      .execute('doc.card.create', { materialId, text, ...(highlightId ? { highlightId } : {}) })
      .catch((error: unknown) => reportFailure(t, error))
  }
  const explain = (from: PageSelection) => {
    const chatId = crypto.randomUUID()
    setExplaining(chatId)
    window.getSelection()?.removeAllRanges()
    clearSelection()
    run('ai.selection.explain', { materialId, text: from.text, page, chatId })
  }
  return { highlight, makeCard, explain, explaining, stopExplaining: () => setExplaining(null) }
}
