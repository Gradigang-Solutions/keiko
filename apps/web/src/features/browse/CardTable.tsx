import {
  type BrowseColumn,
  browseColumns,
  type BrowseOrder,
  sortsDescending,
} from '@keiko/commands'
import { STRUGGLING_LAPSES } from '@keiko/core'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from 'cn'
import { ChevronDown, ChevronUp, Settings2 } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { type CardSummary, questionOf } from '@/lib/cards'
import { useStatus } from '@/components/cardStatus'

const ROW = 44

const widths: Record<Exclude<BrowseColumn, 'front'>, number> = {
  tags: 160,
  status: 96,
  due: 96,
  position: 72,
  lapses: 64,
  deck: 150,
  interval: 80,
}

const FRONT_MIN = 200
// px-4 padding plus the checkbox column.
const ROW_CHROME = 32 + 40
// gap-3
const GAP = 12
const dropOrder: readonly BrowseColumn[] = ['position', 'interval', 'deck', 'lapses', 'tags', 'due']

function fitting(columns: readonly BrowseColumn[], width: number): BrowseColumn[] {
  const kept = new Set(columns)
  const needed = () =>
    ROW_CHROME +
    FRONT_MIN +
    [...kept].reduce((sum, c) => sum + GAP + (c === 'front' ? 0 : widths[c]), 0)
  for (const column of dropOrder) {
    if (needed() <= width) break
    kept.delete(column)
  }
  return columns.filter((c) => kept.has(c))
}

const orderOf: Partial<Record<BrowseColumn, BrowseOrder>> = {
  front: 'front',
  due: 'due',
  position: 'position',
  lapses: 'lapses',
  deck: 'deck',
  interval: 'interval',
}

export function ColumnsMenu({
  columns,
  onChange,
}: {
  columns: readonly BrowseColumn[]
  onChange: (columns: BrowseColumn[]) => void
}) {
  const t = useT()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('browse.columns')}
          className="flex size-7 items-center justify-center rounded-md text-ink-3 hover:bg-pane"
        >
          <Settings2 className="size-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {browseColumns.map((column) => (
          <DropdownMenuCheckboxItem
            key={column}
            checked={columns.includes(column)}
            disabled={column === 'front'}
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(on) =>
              onChange(
                on
                  ? browseColumns.filter((c) => c === column || columns.includes(c))
                  : columns.filter((c) => c !== column),
              )
            }
          >
            {t(`browse.column.${column}`)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function CardTable({
  cards,
  total,
  columns,
  sort,
  selected,
  active,
  onSort,
  onToggle,
  onToggleAll,
  onActivate,
  onEnd,
}: {
  cards: CardSummary[]
  total: number
  columns: BrowseColumn[]
  sort: { by: BrowseOrder; descending?: boolean | undefined }
  selected: ReadonlySet<string>
  active: string | null
  onSort: (by: BrowseOrder) => void
  onToggle: (card: CardSummary) => void
  onToggleAll: () => void
  onActivate: (card: CardSummary) => void
  onEnd: () => void
}) {
  const t = useT()
  const format = useFormat()
  const status = useStatus()
  const scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const shownColumns = width === null ? columns : fitting(columns, width)
  const rows = useVirtualizer({
    count: cards.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW,
    overscan: 12,
  })
  const items = rows.getVirtualItems()
  useEffect(() => {
    if ((items.at(-1)?.index ?? 0) >= cards.length - 20) onEnd()
  }, [items, cards.length, onEnd])
  useEffect(() => {
    const i = cards.findIndex((c) => c.id === active)
    if (i >= 0) rows.scrollToIndex(i, { align: 'auto' })
  }, [active, cards, rows])
  const template = `40px ${shownColumns.map((c) => (c === 'front' ? 'minmax(0,1fr)' : `${widths[c]}px`)).join(' ')}`
  const cell = (card: CardSummary, column: BrowseColumn): ReactNode => {
    switch (column) {
      case 'front':
        return (
          <span dir="auto" className={cn('truncate', card.id === active && 'font-semibold')}>
            {questionOf(card)}
          </span>
        )
      case 'tags':
        return (
          <span className="truncate font-mono text-[12px] text-ink-3">
            {card.tags[0] ?? ''}
            {card.tags.length > 1 && <span className="text-ink-4"> +{card.tags.length - 1}</span>}
          </span>
        )
      case 'status': {
        const { text, tone } = status(card)
        return <span className={cn('text-[12.5px]', tone)}>{text}</span>
      }
      case 'due':
        return (
          <span className="text-[12.5px] text-ink-3">
            {card.dueInDays === null || card.state === 'new' ? '' : format.inDays(card.dueInDays)}
          </span>
        )
      case 'position':
        return (
          <span className="font-mono text-[12.5px] text-ink-3">
            {card.position === null ? '' : format.number(card.position)}
          </span>
        )
      case 'lapses':
        return (
          <span
            className={cn(
              'font-mono text-[12.5px]',
              card.lapses >= STRUGGLING_LAPSES ? 'text-amber' : 'text-ink-3',
            )}
          >
            {format.number(card.lapses)}
          </span>
        )
      case 'deck':
        return (
          <span dir="auto" className="truncate text-[12.5px] text-ink-3">
            {card.deckName}
          </span>
        )
      case 'interval':
        return (
          <span className="font-mono text-[12.5px] text-ink-3">
            {card.state === 'new' ? '' : format.interval(card.interval)}
          </span>
        )
    }
  }
  return (
    <div
      ref={frame}
      className="mb-[88px] flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-line bg-surface"
    >
      <div
        role="row"
        className="grid h-10 shrink-0 items-center gap-3 border-b border-line-soft px-4 text-[11.5px] font-medium tracking-[0.02em] text-ink-4"
        style={{ gridTemplateColumns: template }}
      >
        <Checkbox
          aria-label={t('browse.selectAll')}
          checked={selected.size === 0 ? false : selected.size >= total ? true : 'indeterminate'}
          onCheckedChange={onToggleAll}
        />
        {shownColumns.map((column) => {
          const order = orderOf[column]
          const sorted = order && sort.by === order
          return (
            <button
              key={column}
              type="button"
              disabled={!order}
              className="flex items-center gap-1 text-start disabled:cursor-default"
              onClick={() => order && onSort(order)}
            >
              {t(`browse.column.${column}`)}
              {sorted &&
                (sortsDescending(sort) ? (
                  <ChevronDown className="size-3" />
                ) : (
                  <ChevronUp className="size-3" />
                ))}
            </button>
          )
        })}
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative" style={{ height: rows.getTotalSize() }}>
          {items.map((item) => {
            const card = cards[item.index]!
            const isSelected = selected.has(card.id)
            return (
              <div
                key={card.id}
                role="row"
                aria-selected={isSelected}
                className={cn(
                  'absolute inset-x-0 grid cursor-pointer items-center gap-3 border-b border-line-soft px-4 text-[13.5px]',
                  isSelected ? 'bg-brand-soft/60' : 'hover:bg-pane',
                  card.id === active &&
                    'shadow-[inset_2px_0_0_var(--accent)] rtl:shadow-[inset_-2px_0_0_var(--accent)]',
                )}
                style={{ gridTemplateColumns: template, height: ROW, top: item.start }}
                onClick={() => onActivate(card)}
              >
                <Checkbox
                  aria-label={t('browse.selectCard')}
                  checked={isSelected}
                  onClick={(event) => event.stopPropagation()}
                  onCheckedChange={() => onToggle(card)}
                />
                {shownColumns.map((column) => (
                  <div key={column} className="flex min-w-0 items-center">
                    {cell(card, column)}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
