import { browseColumns } from '@keiko/commands'
import { useEffect, useId, useRef, useState } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { saveView } from '@/shared/lib/screen/views'
import { useBrowse } from '../../hooks/useBrowse'
import { useVirtualRows } from '../../hooks/useVirtualRows'
import { CardTableHeader } from './CardTableHeader'
import { CardTableRow } from './CardTableRow'
import { fitting, gridTemplate } from '../../lib/columns'
import { Panel } from '@/shared/ui/panel/Panel'

const ROW = 44

export function CardTable() {
  const t = useT()
  const {
    cards,
    results,
    columns,
    selected,
    toggle,
    shown,
    setActive,
    editor,
    editorOpen,
    loadMore,
  } = useBrowse()
  const [focused, setFocused] = useState(false)
  const active = editorOpen || focused ? shown : null
  const { frame, width } = useWidth()
  const picked = new Set(columns)
  // The docked editor leaves no room for these.
  const chosen = browseColumns.filter(
    (c) => picked.has(c) && !(editorOpen && (c === 'deck' || c === 'interval')),
  )
  const shownColumns = width === null ? chosen : fitting(chosen, width)
  const { scroller, rows, items } = useVirtualRows({
    count: cards.length,
    height: ROW,
    overscan: 12,
    ahead: 20,
    onEnd: loadMore,
  })
  useEffect(() => {
    const i = cards.findIndex((c) => c.id === active)
    if (i >= 0) rows.scrollToIndex(i, { align: 'auto' })
  }, [active, cards, rows])
  const template = gridTemplate(shownColumns)
  const list = useId()
  const rowId = (cardId: string) => `${list}-${cardId}`
  const drawn = items.some((item) => cards[item.index]?.id === active)
  const activate = (cardId: string) => {
    setActive(cardId)
    if (!editor.open) saveView('browse.editor', { ...editor, open: true })
  }
  return (
    <Panel
      ref={frame}
      clip="hidden"
      role="grid"
      tabIndex={0}
      aria-label={t('screen.browse')}
      aria-multiselectable
      aria-rowcount={(results?.total ?? 0) + 1}
      aria-activedescendant={active && drawn ? rowId(active) : undefined}
      className="mb-[88px] flex min-h-0 flex-1 flex-col outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      onFocus={(event) => {
        if (event.target === event.currentTarget)
          setFocused(event.currentTarget.matches(':focus-visible'))
      }}
      onBlur={() => setFocused(false)}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && event.key === 'Enter' && shown) activate(shown)
      }}
    >
      <CardTableHeader columns={shownColumns} template={template} />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative" style={{ height: rows.getTotalSize() }}>
          {items.map((item) => {
            const card = cards[item.index]!
            return (
              <CardTableRow
                key={card.id}
                id={rowId(card.id)}
                index={item.index}
                card={card}
                columns={shownColumns}
                template={template}
                height={ROW}
                top={item.start}
                selected={selected.has(card.id)}
                active={card.id === active}
                onToggle={() => toggle(card)}
                onActivate={() => activate(card.id)}
              />
            )
          })}
        </div>
      </div>
    </Panel>
  )
}

function useWidth() {
  const [width, setWidth] = useState<number | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return { frame, width }
}
