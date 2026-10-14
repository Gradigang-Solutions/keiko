import type { DeckColor } from '@keiko/core'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from 'cn'
import { ChevronDown, ChevronRight, Play, Search, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery } from '@/lib/read'
import { useStartReview } from '@/features/review/start'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { DeckDetail } from './DeckDetail'

export interface DeckNode {
  id: string
  name: string
  color: DeckColor
  path: string
  total: number
  new: number
  learning: number
  due: number
  maturity: number
  topics: number
  lastStudied: number | null
  children: DeckNode[]
}

/** A deck's initials for its tile: the first letters of its first two words, or its first two. */
export function initials(name: string): string {
  const words = name.split(/[\s·:/_-]+/u).filter(Boolean)
  const letters = words.length > 1 ? words.map((w) => [...w][0]!) : [...(words[0] ?? '')]
  // One character for scripts with no case, where one already says a lot (漢, 한).
  if (letters[0] && !/\p{Lu}|\p{Ll}/u.test(letters[0])) return letters[0]
  return letters
    .slice(0, 2)
    .join('')
    .replace(/^(.)(.)/u, (_, a: string, b: string) => a.toUpperCase() + b.toLowerCase())
}

export function DeckTile({
  deck,
  size = 30,
}: {
  deck: { name: string; color: DeckColor }
  size?: number
}) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.4),
        background: `var(--deck-${deck.color}-tint)`,
        color: `var(--deck-${deck.color}-ink)`,
      }}
    >
      {initials(deck.name)}
    </span>
  )
}

/** The decks as a list, parents before subdecks, with their depth; collapsed ones hide theirs. */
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

/** The deck to show when none is named: the last one shown, else the last studied, else most due. */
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

/**
 * Decks (05): the decks with today's counts, and the one selected in a permanent panel beside
 * them; on a phone, the list (M06), and a deck on its own screen (M07).
 */
export function Decks({ deckId }: { deckId: string | null }) {
  const t = useT()
  const phone = usePhone()
  const { bus } = useDevice()
  const minute = useMinute()
  const decks = useQuery('deck.list', undefined, [minute]) as DeckNode[] | undefined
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
  useUiAction('decks.filter.set', ({ text }) => setFilter(text))
  const open = (id: string) =>
    void bus.execute('nav.deck.open', { deckId: id }).catch(console.error)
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
  // A phone shows one deck on its own screen, or the list.
  if (phone && deckId) return <DeckDetail deckId={deckId} phone />
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-5 px-4 pt-5 pb-24 sm:px-7 sm:pt-8">
      {phone && <h1 className="font-serif text-[32px] leading-tight">{t('screen.decks')}</h1>}
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[2_1_560px] overflow-hidden rounded-xl border border-line bg-surface max-sm:flex-[1_1_100%]">
          <label className="flex h-11 items-center gap-2 border-b border-line-soft px-4">
            <Search className="size-4 text-ink-4" />
            <input
              ref={input}
              dir="auto"
              value={filter}
              placeholder={t('decks.filter')}
              className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-4"
              onChange={(event) =>
                void bus
                  .execute('ui.decks.filter.set', { text: event.target.value })
                  .catch(console.error)
              }
            />
            {!phone && <Kbd>/</Kbd>}
            <span className="h-5 border-s border-line-soft" />
            <button
              type="button"
              className="flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-ink-3 hover:bg-pane hover:text-ink-1"
              onClick={(event) => {
                event.preventDefault()
                void bus.execute('ui.import.open').catch(console.error)
              }}
            >
              <Upload className="size-3.5" />
              {phone ? t('decks.importShort') : t('decks.import')}
            </button>
          </label>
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
            <p className="px-4 py-6 text-center text-[13.5px] text-ink-4">
              {decks.length === 0 ? t('decks.none') : t('decks.noMatch')}
            </p>
          )}
        </div>
        {!phone && (
          <div className="min-w-[340px] flex-[1_1_340px]">
            {selected ? (
              <DeckDetail deckId={selected} phone={false} />
            ) : (
              <div className="rounded-xl border border-dashed border-line px-5 py-8 text-center text-[13.5px] text-ink-4">
                {t('decks.none')}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const COLUMNS = 'grid-cols-[minmax(0,1fr)_52px_52px_52px_110px_40px]'
const PHONE_COLUMNS = 'grid-cols-[minmax(0,1fr)_36px_36px_36px_16px]'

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
        <div
          className={cn(
            'grid items-center gap-3 border-b border-line-soft px-4 py-2 text-[11.5px] font-medium tracking-[0.02em] text-ink-4',
            phone ? PHONE_COLUMNS : COLUMNS,
          )}
        >
          <div>{t('home.column.name')}</div>
          <div className="text-end">{t('home.column.new')}</div>
          <div className="text-end">{t(phone ? 'decks.lrn' : 'home.column.learn')}</div>
          <div className="text-end">{t('home.column.due')}</div>
          {!phone && <div>{t('home.column.maturity')}</div>}
          <div />
        </div>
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
    <div className={cn('text-end font-mono text-[13px]', value ? tone : 'text-ink-4/60')}>
      {value === undefined ? '' : format.number(value)}
    </div>
  )
  return (
    <div
      role="button"
      tabIndex={-1}
      aria-current={selected || undefined}
      className={cn(
        'grid h-[58px] cursor-pointer items-center gap-3 border-b border-line-soft px-4 last:border-b-0',
        phone ? PHONE_COLUMNS : COLUMNS,
        selected
          ? 'bg-brand-soft/60 shadow-[inset_2px_0_0_var(--accent)] rtl:shadow-[inset_-2px_0_0_var(--accent)]'
          : 'hover:bg-pane',
      )}
      onClick={onOpen}
    >
      <div className="flex min-w-0 items-center gap-2" style={{ paddingInlineStart: depth * 28 }}>
        {deck.children.length > 0 ? (
          <button
            type="button"
            aria-label={t(collapsed ? 'decks.expand' : 'decks.collapse')}
            aria-expanded={!collapsed}
            className="-ms-1 rounded-sm p-0.5 text-ink-4 hover:text-ink-1"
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
          </button>
        ) : (
          depth > 0 && <span className="w-3.5" />
        )}
        <DeckTile deck={deck} size={depth > 0 ? 24 : 30} />
        <span className="flex min-w-0 flex-col leading-[1.3]">
          <span dir="auto" className="truncate font-medium">
            {deck.name}
          </span>
          <span className="truncate text-[12px] text-ink-4">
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
        <ChevronRight className="size-4 text-ink-4 rtl:-scale-x-100" />
      ) : (
        <>
          <div className="flex items-center gap-2">
            <div className="h-1 flex-1 overflow-hidden rounded-sm bg-line-soft">
              <div className="h-full rounded-sm bg-green" style={{ width: `${deck.maturity}%` }} />
            </div>
            <span className="w-8 text-end font-mono text-[11.5px] text-ink-3">
              {format.percent(deck.maturity / 100)}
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
    </div>
  )
}
