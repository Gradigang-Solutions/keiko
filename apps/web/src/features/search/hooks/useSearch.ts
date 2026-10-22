import { searchFilters, type SearchFilter } from '@keiko/commands'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useUiAction } from '@/shared/lib/device/uiActions'
import { useAskAi } from '@/shared/hooks/ai/useAskAi'
import { useRunAndClose } from '@/shared/lib/device/errors'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useSettled } from '@/shared/hooks/useSettled'
import { launcherKey } from '@/shared/lib/launcherKeys'
import { useScrollActive } from '@/shared/hooks/useScrollActive'
import type { Found } from '../lib/row'
import { useSearchRows } from './useSearchRows'

export function useSearch() {
  const t = useT()
  const format = useFormat()
  const askAi = useAskAi()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SearchFilter>('all')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  // Searching scans every card, so not on each key.
  const [settled, settleNow] = useSettled(query)
  const needle = settled.trim().toLowerCase()
  const minute = useMinute()
  const fresh = useQuery('search.results.get', open && needle ? { query: settled, filter } : null, [
    minute,
  ])
  const [kept, setKept] = useState<Found>()
  if (fresh && kept?.results !== fresh) setKept({ results: fresh, filter, needle })
  const found = useMemo(
    () => (needle ? (fresh ? { results: fresh, filter, needle } : kept) : undefined),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `filter` and `needle` are the ones `fresh` was asked for
    [fresh, kept, needle],
  )
  const topics = useQuery('topic.list', open && !needle ? { sort: 'studied' } : null)
  const decks = useQuery('deck.list', open && !needle ? undefined : null)

  const close = () => setOpen(false)
  const go = useRunAndClose(close)
  const ask = () => {
    const text = query.trim()
    if (!askAi || !text) return
    setOpen(false)
    askAi.ask(text)
  }
  const rows = useSearchRows({
    needle,
    found,
    topics,
    decks,
    query: settled.trim(),
    minute,
    ask: askAi ? ask : null,
    context: { t, format, go },
  })

  useEffect(() => setActive(0), [rows.length, needle, filter])
  useScrollActive(list, active)

  const current =
    query.trim().toLowerCase() === needle &&
    (needle ? fresh !== undefined : topics !== undefined && decks !== undefined)
  const openWhenCurrent = useRef(false)
  useEffect(() => {
    if (!current || !openWhenCurrent.current) return
    openWhenCurrent.current = false
    rows[0]?.open()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once the rows are current
  }, [current, rows])

  useUiAction('search.open', ({ query: given }) => {
    openWhenCurrent.current = false
    setOpen(true)
    setQuery(given ?? '')
    setFilter('all')
  })
  const openResult = () => {
    if (current) {
      rows[active]?.open()
      return
    }
    openWhenCurrent.current = true
    settleNow()
  }
  const type = (text: string) => {
    openWhenCurrent.current = false
    setQuery(text)
  }
  const onKey = (event: KeyboardEvent) => {
    if (launcherKey(event, { count: rows.length, setActive, open: openResult, ask })) return
    if (event.key === 'Tab') {
      event.preventDefault()
      setFilter((was) => searchFilters[(searchFilters.indexOf(was) + 1) % searchFilters.length]!)
    }
  }

  return {
    open,
    close,
    query,
    type,
    onKey,
    filter,
    setFilter,
    needle,
    settled,
    results: found?.results,
    rows,
    active,
    setActive,
    list,
    canAsk: askAi !== null,
  }
}
