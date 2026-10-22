import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronDown, ChevronRight, Play, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery } from '@/lib/read'
import { useStartReview } from '@/features/review'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { DeckDetail } from './DeckDetail'
import type { DeckNode } from '@/lib/decks'
import { DeckTile } from '@/components/DeckTile'
import { useRun } from '@/lib/errors'
import { IconButton } from '@/components/buttons/IconButton'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Meter } from '@/components/figures/Meter'
import { FilterField } from '@/components/forms/FilterField'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelRow } from '@/components/panel/PanelRow'
import { ChevronForward } from '@/components/rows/ChevronForward'
import { ListRow } from '@/components/rows/ListRow'
import { ColumnHead } from '@/components/table/ColumnHead'

function rowsOf(decks: readonly DeckNode[], collapsed: ReadonlySet<string>, filter: string) {
  const rows: { deck: DeckNode; depth: number }[] = []
  const needle = filter.trim().toLowerCase()
  const matches = (deck: DeckNode): boolean =>
    deck.path.toLowerCase().includes(needle) || deck.children.some(matches)
  const visit = (nodes: readonly DeckNode[], depth: number) => {
    for (const deck of nodes) {
      if (needle && !matches(deck)) continue
      rows.push({ deck, depth })
      if (!collapsed.has(deck.id) || needle) visit(deck.children, depth + 1)
    }
  }
  visit(decks, 0)
  return rows
}

function preferred(decks: readonly DeckNode[], last: string | null): string | null {
  const all: DeckNode[] = []
  const walk = (nodes: readonly DeckNode[]) => {
    for (const deck of nodes) {
      all.push(deck)
      walk(deck.children)
    }
  }
  walk(decks)
  if (last && all.some((deck) => deck.id === last)) return last
  const studied = all
    .filter((deck) => deck.lastStudied !== null)
    .toSorted((a, b) => b.lastStudied! - a.lastStudied!)[0]
  const busiest = all.toSorted((a, b) => b.due + b.learning - (a.due + a.learning))[0]
  return studied?.id ?? busiest?.id ?? null
}

export function Decks({ deckId }: { deckId: string | null }) {
  const t = useT()
  const phone = usePhone()
  const run = useRun()
  const minute = useMinute()
  const decks = useQuery('deck.list', undefined, [minute])
  const last = useView('decks.selected')
  const [filter, setFilter] = useState('')
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const input = useRef<HTMLInputElement>(null)
  const startReview = useStartReview()

  const selected = deckId ?? (decks ? preferred(decks, last) : null)
  useEffect(() => {
    if (deckId) saveView('decks.selected', deckId)
  }, [deckId])
  const rows = useMemo(
    () => (decks ? rowsOf(decks, collapsed, filter) : []),
    [decks, collapsed, filter],
  )

  useUiAction('pageFilter.focus', () => input.current?.focus())
  const open = (id: string) => run('nav.deck.open', { deckId: id })
  useScreenKeys(
    'decks',
    {},
    {
      ArrowDown: () => {
        const i = rows.findIndex((row) => row.deck.id === selected)
        const next = rows[i + 1]
        if (next) open(next.deck.id)
      },
      ArrowUp: () => {
        const i = rows.findIndex((row) => row.deck.id === selected)
        const next = rows[i - 1]
        if (next) open(next.deck.id)
      },
      Enter: () => {
        if (selected) void startReview({ scope: { kind: 'deck', deckId: selected } })
      },
    },
  )

  if (!decks) return null
  if (phone && deckId) return <DeckDetail deckId={deckId} phone />
  return (
    <Page>
      {phone && <PageHeader title={t('screen.decks')} />}
      <PanelRow align="start">
        <PanelColumn grow={2} basis={560}>
          <Panel clip="hidden">
            <FilterField
              frame="bar"
              size="lg"
              inputRef={input}
              value={filter}
              label={t('decks.filter')}
              placeholder={t('decks.filter')}
              onChange={setFilter}
              end={
                <>
                  {!phone && <Kbd>/</Kbd>}
                  <span className="h-5 border-s border-line-soft" />
                  <button
                    type="button"
                    className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-ui text-ink-3 hover:bg-pane hover:text-ink-1"
                    onClick={(event) => {
                      event.preventDefault()
                      run('ui.import.open')
                    }}
                  >
                    <Upload className="size-3.5" />
                    {phone ? t('decks.importShort') : t('decks.import')}
                  </button>
                </>
              }
            />
            <DeckRows
              rows={rows}
              selected={phone ? null : selected}
              collapsed={collapsed}
              phone={phone}
              minute={minute}
              onToggle={(id) =>
                setCollapsed((current) => {
                  const next = new Set(current)
                  if (next.has(id)) next.delete(id)
                  else next.add(id)
                  return next
                })
              }
              onOpen={open}
              onStudy={(id) => void startReview({ scope: { kind: 'deck', deckId: id } })}
            />
            {rows.length === 0 && (
              <EmptyNote inset>
                {decks.length === 0 ? t('decks.none') : t('decks.noMatch')}
              </EmptyNote>
            )}
          </Panel>
        </PanelColumn>
        {!phone && (
          <PanelColumn basis={340} min>
            {selected ? (
              <DeckDetail deckId={selected} phone={false} />
            ) : (
              <EmptyNote dashed space="roomy">
                {t('decks.none')}
              </EmptyNote>
            )}
          </PanelColumn>
        )}
      </PanelRow>
    </Page>
  )
}

const COLUMNS = 'minmax(0,1fr) 52px 52px 52px 110px 40px'
const PHONE_COLUMNS = 'minmax(0,1fr) 36px 36px 36px 16px'

function DeckRows({
  rows,
  selected,
  collapsed,
  phone,
  minute,
  onToggle,
  onOpen,
  onStudy,
}: {
  rows: { deck: DeckNode; depth: number }[]
  selected: string | null
  collapsed: ReadonlySet<string>
  phone: boolean
  minute: number
  onToggle: (id: string) => void
  onOpen: (id: string) => void
  onStudy: (id: string) => void
}) {
  const t = useT()
  return (
    <div className={phone ? '' : 'overflow-x-auto'}>
      <div className={phone ? '' : 'min-w-[600px]'}>
        <ColumnHead columns={phone ? PHONE_COLUMNS : COLUMNS}>
          <div>{t('home.column.name')}</div>
          <div className="text-end">{t('home.column.new')}</div>
          <div className="text-end">{t(phone ? 'decks.lrn' : 'home.column.learn')}</div>
          <div className="text-end">{t('home.column.due')}</div>
          {!phone && <div>{t('home.column.maturity')}</div>}
          <div />
        </ColumnHead>
        {rows.map(({ deck, depth }) => (
          <DeckRow
            key={deck.id}
            deck={deck}
            depth={depth}
            selected={deck.id === selected}
            collapsed={collapsed.has(deck.id)}
            phone={phone}
            minute={minute}
            onToggle={() => onToggle(deck.id)}
            onOpen={() => onOpen(deck.id)}
            onStudy={() => onStudy(deck.id)}
          />
        ))}
      </div>
    </div>
  )
}

function DeckRow({
  deck,
  depth,
  selected,
  collapsed,
  phone,
  minute,
  onToggle,
  onOpen,
  onStudy,
}: {
  deck: DeckNode
  depth: number
  selected: boolean
  collapsed: boolean
  phone: boolean
  minute: number
  onToggle: () => void
  onOpen: () => void
  onStudy: () => void
}) {
  const t = useT()
  const format = useFormat()
  const today = useQuery('review.queue.get', { scope: { deckId: deck.id } }, [minute])
  const count = (value: number | undefined, tone: string) => (
    <div className={cn('text-end font-mono text-ui', value ? tone : 'text-ink-4/60')}>
      {value === undefined ? '' : format.number(value)}
    </div>
  )
  return (
    <ListRow
      role="button"
      tabIndex={-1}
      aria-current={selected || undefined}
      className={cn(
        'grid h-[58px] items-center gap-3 px-4',
        selected && 'bg-brand-soft/60 mark-start hover:bg-brand-soft/60',
      )}
      style={{ gridTemplateColumns: phone ? PHONE_COLUMNS : COLUMNS }}
      onClick={onOpen}
    >
      <div className="flex min-w-0 items-center gap-2" style={{ paddingInlineStart: depth * 28 }}>
        {deck.children.length > 0 ? (
          <IconButton
            label={t(collapsed ? 'decks.expand' : 'decks.collapse')}
            aria-expanded={!collapsed}
            size="sm"
            inkOnHover
            className="-mx-1.5"
            onClick={(event) => {
              event.stopPropagation()
              onToggle()
            }}
          >
            {collapsed ? (
              <ChevronRight className="size-3.5 rtl:-scale-x-100" />
            ) : (
              <ChevronDown className="size-3.5" />
            )}
          </IconButton>
        ) : (
          depth > 0 && <span className="w-4" />
        )}
        <DeckTile deck={deck} size={depth > 0 ? 24 : 30} />
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" className="truncate font-medium">
            {deck.name}
          </span>
          <span className="truncate text-meta text-ink-4">
            {phone
              ? t('home.cards', { count: deck.total })
              : t('home.deckMeta', { cards: deck.total, topics: deck.topics })}
          </span>
        </span>
      </div>
      {count(today?.new, 'text-brand-text')}
      {count(today?.learning, 'text-amber')}
      {count(today?.review, 'font-medium text-ink-1')}
      {phone ? (
        <ChevronForward />
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Meter value={deck.matureShare} fill="bg-green" className="flex-1" />
            <span className="w-8 text-end font-mono text-caption text-ink-3">
              {format.percent(deck.matureShare)}
            </span>
          </div>
          <button
            type="button"
            aria-label={t('home.studyDeck', { deck: deck.name })}
            className="flex size-[30px] items-center justify-center rounded-lg border border-line bg-surface text-ink-2 hover:bg-pane"
            onClick={(event) => {
              event.stopPropagation()
              onStudy()
            }}
          >
            <Play className="size-3.5" />
          </button>
        </>
      )}
    </ListRow>
  )
}
