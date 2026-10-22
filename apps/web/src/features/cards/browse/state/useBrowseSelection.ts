import { useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import type { CardSummary } from '@/lib/content/questionOf'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { readPages } from '@/lib/read/usePages'

export interface BrowseSelection {
  selected: ReadonlySet<string>
  clearSelected: () => void
  /** Phone's select mode, on before anything is selected. */
  selecting: boolean
  setSelecting: (on: boolean) => void
  toggle: (card: CardSummary) => void
  selectAll: () => Promise<void>
}

export function useBrowseSelection(
  query: string,
  cards: readonly CardSummary[],
  shown: string | null,
): BrowseSelection {
  const t = useT()
  const { bus } = useDevice()
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [selecting, setSelecting] = useState(false)
  const toggle = (card: CardSummary) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(card.id)) next.delete(card.id)
      else next.add(card.id)
      return next
    })
  const selectAll = async () => {
    try {
      const read = await readPages(
        bus.query,
        'card.search',
        { query, idsOnly: true },
        (page) => page.cardIds,
        Infinity,
        5000,
      )
      setSelected(new Set(read.rows))
    } catch (error) {
      reportFailure(t, error)
    }
  }

  useUiAction('browse.selection.set', ({ cardIds }) => {
    if (cardIds) {
      setSelected(new Set(cardIds))
    } else {
      const card = cards.find((c) => c.id === shown)
      if (card) toggle(card)
    }
  })
  useUiAction('browse.selection.all', () => void selectAll())
  useUiAction('browse.selection.clear', () => {
    setSelected(new Set())
    setSelecting(false)
  })

  return {
    selected,
    clearSelected: () => setSelected(new Set()),
    selecting,
    setSelecting,
    toggle,
    selectAll,
  }
}
