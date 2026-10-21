import { CommandKeys } from '@/components/CommandKeys'
import {
  type BrowseColumn,
  browseColumns,
  type BrowseOrder,
  sortsDescending,
} from '@keiko/commands'
import {
  cardStatuses,
  queryTerm,
  searchStatus,
  STRUGGLING_LAPSES,
  topLevelTerms,
  withoutQueryTerm,
  withQueryTerm,
  type CardStatus,
  type TopLevelTerm,
} from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Dialog, DialogContent, DialogTitle } from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { useVirtualizer } from '@tanstack/react-virtual'
import { cn } from 'cn'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Maximize2,
  Minimize2,
  Plus,
  Search,
  Settings2,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { CardEditor } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { PhoneBar } from '@/components/PhoneBar'
import { useQuery } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { BulkBar } from './BulkBar'
import { allCardIds, useCardPages } from './cards'
import { useDeckOptions } from '@/components/DeckSelect'
import { type CardSummary, questionOf } from '@/lib/cards'
import { useStatus } from '@/components/cardStatus'

const ROW = 44
const PHONE_ROW = 76

/** Grid widths per column, in pixels; Front takes the rest. */
const widths: Record<Exclude<BrowseColumn, 'front'>, number> = {
  tags: 160,
  status: 96,
  due: 96,
  position: 72,
  lapses: 64,
  deck: 150,
  interval: 80,
}

/** The least Front keeps: columns go (`dropOrder`) before it gets narrower. */
const FRONT_MIN = 200
/** What a row spends besides its columns: its padding (px-4) and the checkbox's column. */
const ROW_CHROME = 32 + 40
/** The gap between two cells (gap-3). */
const GAP = 12
/** Which columns go first when the table is too narrow for them all; Status always stays. */
const dropOrder: readonly BrowseColumn[] = ['position', 'interval', 'deck', 'lapses', 'tags', 'due']

/** The columns that fit in `width` with Front at least `FRONT_MIN` wide, in their order. */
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

/** The order a column sorts by, for those that sort. */
const orderOf: Partial<Record<BrowseColumn, BrowseOrder>> = {
  front: 'front',
  due: 'due',
  position: 'position',
  lapses: 'lapses',
  deck: 'deck',
  interval: 'interval',
}

/**
 * Browse (06): the cards a query finds, in a table with a docked editor on a desktop, a list with
 * a full-screen editor on a phone. Filters are views of the query: the query is the one state.
 */
export function Browse({ initialQuery }: { initialQuery: string }) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const [query, setQuery] = useState(initialQuery)
  const [typed, setTyped] = useState(initialQuery)
  useEffect(() => {
    setQuery(initialQuery)
    setTyped(initialQuery)
  }, [initialQuery])
  // What's typed searches after a pause.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed), 250)
    return () => clearTimeout(timer)
  }, [typed])

  const sort = useView('browse.sort')
  const columns = useView('browse.columns')
  const editor = useView('browse.editor')
  const [maximized, setMaximized] = useState(false)
  const [want, setWant] = useState(200)
  const results = useCardPages(query, sort, want)
  const cards = results?.cards ?? []
  // The selected cards' ids: what's acted on is read from the store when it's needed.
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [active, setActive] = useState<string | null>(null)
  const [selecting, setSelecting] = useState(false)
  // On a phone, the card being edited full screen (a tap opens it).
  const [editing, setEditing] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)

  // A new query starts over: selection kept, list from the top.
  useEffect(() => setWant(200), [query, sort])
  // More cards, once the ones asked for have arrived: asking again before that would restart
  // the read for each request.
  const loadMore = () => {
    if (results?.more && cards.length >= want) setWant(cards.length + 200)
  }
  // The editor shows a card: the one chosen, else the first.
  const shown = active && cards.some((c) => c.id === active) ? active : (cards[0]?.id ?? null)

  const setTerms = (next: string) => {
    setTyped(next)
    setQuery(next)
  }
  const step = (by: 1 | -1) => {
    const i = cards.findIndex((c) => c.id === shown)
    const next = cards[Math.max(0, Math.min(cards.length - 1, i + by))]
    if (next) setActive(next.id)
    if (i + by >= cards.length - 20) loadMore()
  }
  const toggle = (card: CardSummary) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(card.id)) next.delete(card.id)
      else next.add(card.id)
      return next
    })
  const selectAll = async () => {
    try {
      setSelected(new Set(await allCardIds(bus, query)))
    } catch (error) {
      reportFailure(t, error)
    }
  }

  useUiAction('pageFilter.focus', () => input.current?.focus())
  useUiAction('browse.query.set', ({ query: next }) => setTerms(next))
  useUiAction('browse.filter.add', ({ term }) => setTerms(withQueryTerm(query, term)))
  useUiAction('browse.filter.remove', ({ term }) => setTerms(withoutQueryTerm(query, term)))
  useUiAction('browse.filter.clear', () => setTerms(''))
  useUiAction('browse.sort.set', ({ by, descending }) =>
    saveView('browse.sort', { by, ...(descending === undefined ? {} : { descending }) }),
  )
  useUiAction('browse.columns.set', ({ columns: next }) => saveView('browse.columns', next))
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
  useUiAction('browse.active.set', ({ cardId, step: by }) => {
    if (cardId) setActive(cardId)
    else if (by) step(by)
  })
  useUiAction('browse.editor.set', ({ open }) =>
    saveView('browse.editor', { ...editor, open: open ?? !editor.open }),
  )
  useUiAction('browse.editor.resize', ({ width }) =>
    saveView('browse.editor', { ...editor, width }),
  )
  useUiAction('browse.editor.maximize', ({ maximized: on }) => setMaximized((m) => on ?? !m))
  useUiAction('cardEditor.close', () => {
    if (phone) setEditing(null)
    else saveView('browse.editor', { ...editor, open: false })
  })

  const run = (id: Parameters<typeof bus.execute>[0], params?: unknown) => {
    const execute = bus.execute as (id: string, params?: unknown) => Promise<unknown>
    execute(id, params).catch((error: unknown) => reportFailure(t, error))
  }
  useScreenKeys(
    'browse',
    {
      'ui.browse.selection.set': () => run('ui.browse.selection.set'),
      'ui.browse.selection.all': () => run('ui.browse.selection.all'),
      // Esc clears a selection; with none, it closes the editor.
      'ui.browse.selection.clear': () =>
        selected.size > 0 || selecting
          ? run('ui.browse.selection.clear')
          : editor.open && run('ui.cardEditor.close'),
    },
    {
      ArrowDown: () => run('ui.browse.active.set', { step: 1 }),
      ArrowUp: () => run('ui.browse.active.set', { step: -1 }),
    },
  )

  const editorOpen = !phone && editor.open && shown !== null
  // With the editor open, the table drops Deck and Interval.
  const visible = browseColumns.filter(
    (c) => columns.includes(c) && !(editorOpen && (c === 'deck' || c === 'interval')),
  )
  const terms = filtersOf(query)

  return (
    <div className="flex min-h-0 flex-1">
      {!(editorOpen && maximized) && (
        <div className="relative flex min-w-0 flex-1 flex-col gap-3 px-4 pt-4 sm:px-7 sm:pt-6">
          {phone && (selecting || selected.size > 0) && (
            <PhoneBar
              actions={
                <div className="flex flex-1 items-center justify-between text-[15px]">
                  <button
                    type="button"
                    className="text-brand-text"
                    onClick={() => void selectAll()}
                  >
                    {t('browse.selectAll')}
                  </button>
                  <span className="font-semibold">
                    {t('browse.selected', { count: selected.size })}
                  </span>
                  <button
                    type="button"
                    className="font-semibold text-brand-text"
                    onClick={() => run('ui.browse.selection.clear')}
                  >
                    {t('browse.done')}
                  </button>
                </div>
              }
            />
          )}
          <label className="flex h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:border-brand/60">
            <Search className="size-4 text-ink-4" />
            <input
              ref={input}
              dir="auto"
              value={typed}
              spellCheck={false}
              aria-label={t('browse.query')}
              placeholder={t('browse.queryPlaceholder')}
              className="min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-ink-4"
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') setQuery(typed)
                if (event.key === 'Escape') input.current?.blur()
              }}
            />
            {!phone && <CommandKeys id="ui.pageFilter.focus" />}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {terms.map((term) => (
              <Pill
                key={term.start}
                term={term}
                onRemove={() => run('ui.browse.filter.remove', { term: term.text })}
              />
            ))}
            <AddFilter onAdd={(term) => run('ui.browse.filter.add', { term })} />
            <span className="ms-auto text-[12.5px] text-ink-4">
              {results?.error ? (
                <span className="text-red">{results.error}</span>
              ) : (
                results && t('browse.count', { count: results.total })
              )}
            </span>
            {phone ? (
              !selecting && (
                <button
                  type="button"
                  className="text-[13px] text-brand-text"
                  onClick={() => setSelecting(true)}
                >
                  {t('browse.select')}
                </button>
              )
            ) : (
              <ColumnsMenu
                columns={columns}
                onChange={(next) => run('ui.browse.columns.set', { columns: next })}
              />
            )}
          </div>
          {results && results.total === 0 && !results.error ? (
            <NoResults query={query} terms={terms} onSet={setTerms} />
          ) : phone ? (
            <CardList
              cards={cards}
              total={results?.total ?? 0}
              selected={selected}
              selecting={selecting || selected.size > 0}
              onToggle={toggle}
              onOpen={(card) => {
                setActive(card.id)
                setEditing(card.id)
              }}
              onEnd={loadMore}
            />
          ) : (
            <CardTable
              cards={cards}
              total={results?.total ?? 0}
              columns={visible}
              sort={sort}
              selected={selected}
              active={editorOpen ? shown : null}
              onSort={(by) =>
                run('ui.browse.sort.set', {
                  by,
                  descending: sort.by === by ? !sortsDescending(sort) : false,
                })
              }
              onToggle={toggle}
              onToggleAll={() =>
                selected.size > 0
                  ? run('ui.browse.selection.clear')
                  : run('ui.browse.selection.all')
              }
              onActivate={(card) => {
                setActive(card.id)
                if (!editor.open) run('ui.browse.editor.set', { open: true })
              }}
              onEnd={loadMore}
            />
          )}
          {selected.size > 0 && (
            <BulkBar
              cardIds={[...selected]}
              onClear={() => run('ui.browse.selection.clear')}
              onDone={() => setSelected(new Set())}
            />
          )}
        </div>
      )}
      {editorOpen && shown && (
        <DockedEditor
          cardId={shown}
          width={editor.width}
          maximized={maximized}
          position={cards.findIndex((c) => c.id === shown) + 1}
          total={results?.total ?? 0}
          onStep={(by) => run('ui.browse.active.set', { step: by })}
          onResize={(width) => run('ui.browse.editor.resize', { width })}
          onMaximize={() => run('ui.browse.editor.maximize')}
          onClose={() => run('ui.cardEditor.close')}
        />
      )}
      {phone && (
        <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
          <DialogContent
            showCloseButton={false}
            className="inset-0 h-dvh w-full max-w-none translate-x-0 translate-y-0 gap-0 rounded-none p-0"
          >
            <DialogTitle className="sr-only">{t('editor.card')}</DialogTitle>
            {editing && <CardEditor cardId={editing} onClose={() => setEditing(null)} />}
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

/** A top-level term of the query that shows as a pill: what it filters, and its value. */
type Filter = TopLevelTerm &
  (
    | { field: 'tag' | 'deck' | 'note' | 'cid' | 'proposal'; status?: undefined }
    | { field: 'is'; status: CardStatus }
  )

/** The query's filters as pills: its top-level deck, topic, note type, status, card and proposal terms. */
function filtersOf(query: string): Filter[] {
  return topLevelTerms(query).flatMap((term): Filter[] => {
    const { key } = term
    if (key === 'tag' || key === 'deck' || key === 'note' || key === 'cid' || key === 'proposal') {
      return [{ ...term, field: key }]
    }
    // A status the search doesn't know (`is:su` while typing) is no filter yet.
    const status = key === 'is' ? searchStatus(term.value) : null
    return status ? [{ ...term, field: 'is', status }] : []
  })
}

/** A filter of the query as a pill: what it filters and its value, removable. */
function Pill({ term, onRemove }: { term: Filter; onRemove: () => void }) {
  const t = useT()
  const { negated } = term
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface ps-2 pe-1 text-[12.5px]">
      <span className="text-ink-4">
        {negated && `${t('browse.not')} `}
        {t(`browse.field.${term.field}`)}
      </span>
      <span dir="auto" className="font-mono text-ink-1">
        {term.status
          ? t(`browse.status.${term.status}`)
          : term.field === 'cid'
            ? t('browse.cidCount', { count: term.value.split(',').filter(Boolean).length })
            : term.field === 'proposal'
              ? t(term.value.includes('/') ? 'browse.proposalItem' : 'browse.proposalWhole')
              : term.value}
      </span>
      <button
        type="button"
        aria-label={t('browse.removeFilter', { filter: term.text })}
        className="rounded-sm p-0.5 text-ink-4 hover:text-ink-1"
        onClick={onRemove}
      >
        <X className="size-3" />
      </button>
    </span>
  )
}

/** Add filter: a deck, a topic, a note type or a status. */
function AddFilter({ onAdd }: { onAdd: (term: string) => void }) {
  const t = useT()
  const decks = useDeckOptions()
  const topics = useQuery('topic.list', { sort: 'name' })
  const noteTypes = useQuery('noteType.list', undefined)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex h-7 items-center gap-1 rounded-md border border-dashed border-line px-2 text-[12.5px] text-ink-3 hover:bg-pane"
        >
          <Plus className="size-3.5" />
          {t('browse.addFilter')}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.deck')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(decks ?? []).map((deck) => (
              <DropdownMenuItem key={deck.id} onSelect={() => onAdd(queryTerm('deck', deck.path))}>
                <span dir="auto">{deck.path}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.tag')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(topics ?? []).map((topic) => (
              <DropdownMenuItem key={topic.id} onSelect={() => onAdd(queryTerm('tag', topic.path))}>
                <span dir="auto" className="font-mono text-[12.5px]">
                  {topic.path}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.note')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
            {(noteTypes ?? []).map((type) => (
              <DropdownMenuItem key={type.id} onSelect={() => onAdd(queryTerm('note', type.name))}>
                <span dir="auto">{type.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{t('browse.field.is')}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {cardStatuses.map((status) => (
              <DropdownMenuItem key={status} onSelect={() => onAdd(queryTerm('is', status))}>
                {t(`browse.status.${status}`)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ColumnsMenu({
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
            // Front always shows.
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

function CardTable({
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
  // The table's width, so the columns that don't fit leave room for Front (`fitting`).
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
  // The card in the editor stays in view as ↑ and ↓ move it.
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
      // Its place in the new-card order (an import's order), studied cards keeping theirs.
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

/** The phone's list (M08): question, topic, status and lapses; round checks while selecting. */
function CardList({
  cards,
  total: _total,
  selected,
  selecting,
  onToggle,
  onOpen,
  onEnd,
}: {
  cards: CardSummary[]
  total: number
  selected: ReadonlySet<string>
  selecting: boolean
  onToggle: (card: CardSummary) => void
  onOpen: (card: CardSummary) => void
  onEnd: () => void
}) {
  const t = useT()
  const format = useFormat()
  const status = useStatus()
  const scroller = useRef<HTMLDivElement>(null)
  const rows = useVirtualizer({
    count: cards.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => PHONE_ROW,
    overscan: 8,
  })
  const items = rows.getVirtualItems()
  useEffect(() => {
    if ((items.at(-1)?.index ?? 0) >= cards.length - 10) onEnd()
  }, [items, cards.length, onEnd])
  // The selection's bar covers the bottom while it shows: the last cards scroll above it.
  const bottom = selected.size > 0 ? 'pb-24' : 'pb-4'
  return (
    <div ref={scroller} className={cn('-mx-4 min-h-0 flex-1 overflow-y-auto', bottom)}>
      <div className="relative" style={{ height: rows.getTotalSize() }}>
        {items.map((item) => {
          const card = cards[item.index]!
          const { text, tone } = status(card)
          const isSelected = selected.has(card.id)
          return (
            <button
              key={card.id}
              type="button"
              className="absolute inset-x-0 flex items-center gap-3 border-b border-line-soft px-4 text-start"
              style={{ top: item.start, height: PHONE_ROW }}
              onClick={() => (selecting ? onToggle(card) : onOpen(card))}
            >
              {selecting && (
                <span
                  aria-hidden
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border',
                    isSelected ? 'border-brand bg-brand text-on-brand' : 'border-line',
                  )}
                >
                  {isSelected && '✓'}
                </span>
              )}
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span dir="auto" className="truncate font-serif text-[16px] text-ink-1">
                  {questionOf(card)}
                </span>
                <span className="flex items-center gap-1.5 text-[12px] text-ink-4">
                  {card.tags[0] && (
                    <span dir="auto" className="truncate font-mono">
                      {card.tags[0].split('::').at(-1)}
                    </span>
                  )}
                  {card.tags[0] && <span>·</span>}
                  <span className={tone}>{text}</span>
                  {card.dueInDays !== null && card.state !== 'new' && (
                    <span>· {format.inDays(card.dueInDays)}</span>
                  )}
                </span>
              </span>
              <span
                className={cn(
                  'shrink-0 text-[12px]',
                  card.lapses >= STRUGGLING_LAPSES ? 'text-amber' : 'text-ink-4',
                )}
              >
                {t('browse.lapses', { count: card.lapses })}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** E3: no cards match; what the last filter leaves out, and ways back. */
function NoResults({
  query,
  terms,
  onSet,
}: {
  query: string
  terms: { text: string }[]
  onSet: (query: string) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const last = terms.at(-1)
  const without = useQuery(
    'card.count',
    last ? { query: withoutQueryTerm(query, last.text) } : null,
  )
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface px-6 py-12 text-center">
      <p className="text-[15px] font-semibold">
        {query.trim() ? t('browse.noMatch') : t('browse.noCards')}
      </p>
      {last && without !== undefined && without > 0 && (
        <p className="text-[13.5px] text-ink-3">
          {t('browse.withoutFilter', { count: without, filter: last.text })}
        </p>
      )}
      <div className="flex gap-2">
        {query.trim() ? (
          <>
            <Button variant="outline" onClick={() => onSet('')}>
              {t('browse.clearFilters')}
            </Button>
            {last && (
              <Button variant="outline" onClick={() => onSet(withoutQueryTerm(query, last.text))}>
                {t('browse.removeFilter', { filter: last.text })}
              </Button>
            )}
          </>
        ) : (
          <Button onClick={() => void bus.execute('ui.newCard.open').catch(console.error)}>
            {t('shell.newCard')}
          </Button>
        )}
      </div>
    </div>
  )
}

/** The editor docked at the end: resizable by its start edge, full screen, closable. */
function DockedEditor({
  cardId,
  width,
  maximized,
  position,
  total,
  onStep,
  onResize,
  onMaximize,
  onClose,
}: {
  cardId: string
  width: number
  maximized: boolean
  position: number
  total: number
  onStep: (by: 1 | -1) => void
  onResize: (width: number) => void
  onMaximize: () => void
  onClose: () => void
}) {
  const t = useT()
  const format = useFormat()
  const [dragging, setDragging] = useState<number | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (dragging === null) return
    const rtl = document.documentElement.dir === 'rtl'
    const move = (event: PointerEvent) => {
      const rect = panel.current?.getBoundingClientRect()
      if (!rect) return
      const next = rtl ? event.clientX - rect.left : rect.right - event.clientX
      const max = Math.round(window.innerWidth * 0.6)
      setDragging(Math.min(max, Math.max(360, Math.round(next))))
    }
    const up = () => {
      if (dragging !== null) onResize(dragging)
      setDragging(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [dragging, onResize])
  return (
    <div
      ref={panel}
      className={cn(
        'relative flex min-h-0 shrink-0 flex-col border-s border-line bg-surface',
        maximized && 'flex-1',
      )}
      style={maximized ? undefined : { width: dragging ?? width }}
    >
      {!maximized && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label={t('browse.resizeEditor')}
          className="absolute inset-y-0 -start-1 z-10 w-2 cursor-col-resize hover:bg-brand/20"
          onPointerDown={(event) => {
            event.preventDefault()
            setDragging(width)
          }}
        />
      )}
      <CardEditor
        cardId={cardId}
        escapeCloses={false}
        onClose={onClose}
        header={
          <>
            <span className="text-[12.5px] text-ink-4">
              {t('browse.position', {
                position: format.number(position),
                total: format.number(total),
              })}
            </span>
            <button
              type="button"
              aria-label={t('browse.previous')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={() => onStep(-1)}
            >
              <ChevronLeft className="size-4 rtl:-scale-x-100" />
            </button>
            <button
              type="button"
              aria-label={t('browse.next')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={() => onStep(1)}
            >
              <ChevronRight className="size-4 rtl:-scale-x-100" />
            </button>
          </>
        }
        controls={
          <>
            <button
              type="button"
              aria-label={t(maximized ? 'browse.restoreEditor' : 'browse.maximizeEditor')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={onMaximize}
            >
              {maximized ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
            <button
              type="button"
              aria-label={t('browse.closeEditor')}
              className="rounded-sm p-1 text-ink-3 hover:bg-pane"
              onClick={onClose}
            >
              <X className="size-4" />
            </button>
          </>
        }
      />
    </div>
  )
}
