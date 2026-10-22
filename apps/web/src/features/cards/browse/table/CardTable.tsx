import { browseColumns } from '@keiko/commands'
import { useEffect, useRef, useState } from 'react'
import { saveView } from '@/lib/screen/views'
import { useBrowse } from '../state/useBrowse'
import { useVirtualRows } from '../useVirtualRows'
import { CardTableHeader } from './CardTableHeader'
import { CardTableRow } from './CardTableRow'
import { fitting, gridTemplate } from './columns'

const ROW = 44

/** The cards as a table, with the chosen columns that fit its width. */
export function CardTable() {
  const { cards, columns, selected, toggle, shown, setActive, editor, editorOpen, loadMore } =
    useBrowse()
  const active = editorOpen ? shown : null
  const { frame, width } = useWidth()
  // The docked editor leaves no room for these.
  const chosen = browseColumns.filter(
    (c) => columns.includes(c) && !(editorOpen && (c === 'deck' || c === 'interval')),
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
  return (
    <div
      ref={frame}
      className="mb-[88px] flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface"
    >
      <CardTableHeader columns={shownColumns} template={template} />
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative" style={{ height: rows.getTotalSize() }}>
          {items.map((item) => {
            const card = cards[item.index]!
            return (
              <CardTableRow
                key={card.id}
                card={card}
                columns={shownColumns}
                template={template}
                height={ROW}
                top={item.start}
                selected={selected.has(card.id)}
                active={card.id === active}
                onToggle={() => toggle(card)}
                onActivate={() => {
                  setActive(card.id)
                  if (!editor.open) saveView('browse.editor', { ...editor, open: true })
                }}
              />
            )
          })}
        </div>
      </div>
    </div>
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
