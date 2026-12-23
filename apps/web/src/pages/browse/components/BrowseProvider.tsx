import { type BrowseColumn, type BrowseOrder, CommandError } from '@keiko/commands'
import { createContext, type ReactNode, useEffect, useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import type { CardSummary } from '@/features/cards'
import { usePhone } from '@/shared/hooks/usePhone'
import { readPages } from '@/shared/hooks/read/usePages'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { useSettled } from '@/shared/hooks/useSettled'
import { saveView } from '@/shared/lib/screen/views'
import { useBack } from '@/shared/hooks/screen/useBack'
import { useView } from '@/shared/hooks/screen/useView'
import { useRun } from '@/shared/hooks/device/useRun'
import { useScreenKeys } from '@/shared/hooks/keys/useScreenKeys'
import { type BrowseSelection, useBrowseSelection } from '../hooks/useBrowseSelection'

const PAGE = 200

type Sort = { by: BrowseOrder; descending?: boolean | undefined }

interface Results {
  cards: CardSummary[]
  total: number
  more: boolean
  error: string | null
}

export interface BrowseState extends BrowseSelection {
  typed: string
  setTyped: (text: string) => void
  query: string
  settleQuery: () => void
  setQuery: (query: string) => void
  sort: Sort
  columns: BrowseColumn[]
  editor: { open: boolean; width: number }
  results: Results | undefined
  cards: CardSummary[]
  loadMore: () => void
  shown: string | null
  setActive: (cardId: string) => void
  step: (by: 1 | -1) => void
  editorOpen: boolean
  maximized: boolean
  toggleMaximized: () => void
  editing: string | null
  setEditing: (cardId: string | null) => void
}

export const BrowseContext = createContext<BrowseState | null>(null)

export function BrowseProvider({
  initialQuery,
  children,
}: {
  initialQuery: string
  children: ReactNode
}) {
  const phone = usePhone()
  const [typed, setTyped] = useState(initialQuery)
  const [query, settleQuery] = useSettled(typed, 250)
  useEffect(() => {
    setTyped(initialQuery)
    settleQuery(initialQuery)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- when the route's query changes
  }, [initialQuery])

  const sort = useView('browse.sort')
  const columns = useView('browse.columns')
  const editor = useView('browse.editor')
  const [maximized, setMaximized] = useState(false)
  const [want, setWant] = useState(PAGE)
  const results = useCardPages(query, sort, want)
  const cards = results?.cards ?? []
  const [active, setActive] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)

  useEffect(() => setWant(PAGE), [query, sort])
  // Asking again before they arrive would restart the read for each request.
  const loadMore = () => {
    if (results?.more && cards.length >= want) setWant(cards.length + PAGE)
  }
  const shown = active && cards.some((c) => c.id === active) ? active : (cards[0]?.id ?? null)
  const step = (by: 1 | -1) => {
    const i = cards.findIndex((c) => c.id === shown)
    const next = cards[Math.max(0, Math.min(cards.length - 1, i + by))]
    if (next) setActive(next.id)
    if (i + by >= cards.length - 20) loadMore()
  }
  const selection = useBrowseSelection(query, cards, shown)

  useUiAction('cardEditor.close', () => {
    if (phone) setEditing(null)
    else saveView('browse.editor', { ...editor, open: false })
  })
  const editorOpen = !phone && editor.open && shown !== null
  useBrowseKeys(selection, editorOpen, step)

  const state: BrowseState = {
    ...selection,
    typed,
    setTyped,
    query,
    settleQuery: () => settleQuery(),
    setQuery: (next) => {
      setTyped(next)
      settleQuery(next)
    },
    sort,
    columns,
    editor,
    results,
    cards,
    loadMore,
    shown,
    setActive,
    step,
    editorOpen,
    maximized,
    toggleMaximized: () => setMaximized((m) => !m),
    editing,
    setEditing,
  }
  return <BrowseContext value={state}>{children}</BrowseContext>
}

function useCardPages(query: string, sort: Sort, want: number): Results | undefined {
  return useQueries(
    async (ask) => {
      try {
        const read = await readPages(
          ask,
          'card.search',
          { query, sort },
          (p) => p.cards,
          want,
          PAGE,
        )
        return { cards: read.rows, total: read.total, more: read.more, error: null }
      } catch (error) {
        if (error instanceof CommandError && error.code === 'invalidParams') {
          return { cards: [], total: 0, more: false, error: error.message }
        }
        throw error
      }
    },
    [query, JSON.stringify(sort)],
    [want],
  )
}

function useBrowseKeys(
  { selected, selecting }: BrowseSelection,
  editorOpen: boolean,
  step: (by: 1 | -1) => void,
) {
  const run = useRun()
  const choosing = selected.size > 0 || selecting
  const close = () => run(choosing ? 'ui.browse.selection.clear' : 'ui.cardEditor.close')
  useBack(choosing || editorOpen, close)
  useScreenKeys(
    'browse',
    {
      'ui.browse.selection.set': () => run('ui.browse.selection.set'),
      'ui.browse.selection.all': () => run('ui.browse.selection.all'),
      'ui.browse.selection.clear': () => (choosing || editorOpen) && close(),
    },
    {
      ArrowDown: () => step(1),
      ArrowUp: () => step(-1),
    },
  )
}
