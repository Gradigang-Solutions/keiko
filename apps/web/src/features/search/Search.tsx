import { STRUGGLING_LAPSES } from '@keiko/core'
import { CommandKeys } from '@/components/CommandKeys'
import { searchFilters, type QueryMap, type SearchFilter } from '@keiko/commands'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { cn } from 'cn'
import {
  AlignLeft,
  CornerDownLeft,
  FileText,
  Hash,
  Link2,
  Plus,
  Search as SearchIcon,
  Sparkle,
  SquarePlay,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery } from '@/lib/read'
import type { DeckNode } from '@/lib/decks'
import { masteryTone } from '@/components/Topic'
import { questionOf } from '@/lib/cards'
import { DeckTile } from '@/components/DeckTile'

type Results = QueryMap['search.results.get']['result']

/** A row of the results: what it shows, and what Enter (or a click) does. */
interface Row {
  key: string
  group: 'recent' | 'topics' | 'material' | 'cards' | 'decks' | 'actions'
  icon: ReactNode
  title: ReactNode
  detail?: ReactNode
  end?: ReactNode
  mono?: boolean
  open: () => void
}

/** Wraps each match of `needle` in `text` in a highlight. */
export function Highlight({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>
  const parts: ReactNode[] = []
  const lower = text.toLowerCase()
  let from = 0
  for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) {
    if (at > from) parts.push(text.slice(from, at))
    parts.push(
      <mark key={at} className="rounded-[3px] bg-brand-soft-2 px-px text-inherit">
        {text.slice(at, at + needle.length)}
      </mark>,
    )
    from = at + needle.length
  }
  parts.push(text.slice(from))
  return <>{parts}</>
}

/**
 * The query, after typing pauses: searching scans every card, so not on each key. `now` settles
 * it at once.
 */
function useSettled(value: string, ms = 150): [settled: string, now: () => void] {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return [settled, () => setSettled(value)]
}

/**
 * ⌘K search (11): finds cards, topics (their material too) and decks as you type, with a few
 * actions for the query; before anything is typed, pinned and recently studied topics and decks.
 * A centred modal; on a phone (MS1), full screen with Cancel.
 */
export function SearchDialog() {
  const t = useT()
  const phone = usePhone()
  const format = useFormat()
  const { bus } = useDevice()
  const askAi = useAskAi()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<SearchFilter>('all')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const [settled, settleNow] = useSettled(query)
  const needle = settled.trim().toLowerCase()
  const minute = useMinute()
  const fresh = useQuery('search.results.get', open && needle ? { query: settled, filter } : null, [
    minute,
  ])
  // While another filter or query loads, the last results stay (with the filter and words they
  // were found for), so the list doesn't empty for a moment.
  const [kept, setKept] = useState<{ results: Results; filter: SearchFilter; needle: string }>()
  if (fresh && kept?.results !== fresh) setKept({ results: fresh, filter, needle })
  const found = useMemo(
    () => (needle ? (fresh ? { results: fresh, filter, needle } : kept) : undefined),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `filter` and `needle` are the ones `fresh` was asked for
    [fresh, kept, needle],
  )
  const results = found?.results
  const topics = useQuery('topic.list', open && !needle ? { sort: 'studied' } : null)
  const decks = useQuery('deck.list', open && !needle ? undefined : null)

  const run = (execute: () => Promise<unknown>) => {
    setOpen(false)
    void execute().catch(console.error)
  }

  const rows = useMemo<Row[]>(() => {
    if (!needle) {
      const recent: Row[] = []
      const shown = new Set<string>()
      const pinned = (topics ?? []).filter((topic) => topic.pinned)
      const studied = (topics ?? []).filter((topic) => topic.lastStudied !== null).slice(0, 4)
      for (const topic of [...pinned, ...studied]) {
        if (shown.has(topic.id)) continue
        shown.add(topic.id)
        recent.push({
          key: `t${topic.id}`,
          group: 'recent',
          icon: <Hash />,
          title: topic.path,
          mono: true,
          detail: topic.title ?? undefined,
          open: () => run(() => bus.execute('nav.topic.open', { topicId: topic.id })),
        })
      }
      const flat: DeckNode[] = []
      const walk = (nodes: readonly DeckNode[]) => {
        for (const node of nodes) {
          flat.push(node)
          walk(node.children)
        }
      }
      walk(decks ?? [])
      for (const deck of flat
        .filter((d) => d.lastStudied !== null)
        .toSorted((a, b) => b.lastStudied! - a.lastStudied!)
        .slice(0, 3)) {
        recent.push({
          key: `d${deck.id}`,
          group: 'recent',
          icon: <DeckTile deck={deck} size={22} />,
          title: deck.path.split('::').join(' · '),
          open: () => run(() => bus.execute('nav.deck.open', { deckId: deck.id })),
        })
      }
      return recent
    }
    if (!found) return []
    const { results: r, needle: words } = found
    const out: Row[] = []
    for (const topic of r.topics) {
      const tone = masteryTone(topic.mastery)
      out.push({
        key: `t${topic.id}`,
        group: 'topics',
        icon: <Hash />,
        mono: true,
        title: <Highlight text={topic.path} needle={words} />,
        detail: [
          topic.title,
          t('home.cards', { count: topic.cards }),
          topic.documents ? t('search.documents', { count: topic.documents }) : null,
          topic.materialNotes ? t('topics.notes', { count: topic.materialNotes }) : null,
        ]
          .filter(Boolean)
          .join(' · '),
        end:
          topic.cards > 0 ? (
            <span className={cn('font-mono text-[12px]', tone.text)}>
              {format.percent(topic.mastery / 100)}
            </span>
          ) : undefined,
        open: () => run(() => bus.execute('nav.topic.open', { topicId: topic.id })),
      })
    }
    for (const item of r.material) {
      out.push({
        key: `m${item.id}`,
        group: 'material',
        icon:
          item.kind === 'note' ? <AlignLeft /> : item.kind === 'link' ? <Link2 /> : <FileText />,
        title: <Highlight text={item.title} needle={words} />,
        detail: (
          <>
            <span className="font-mono">{item.topicPath}</span>
            {item.excerpt && (
              <>
                {' · '}
                <Highlight text={item.excerpt} needle={words} />
              </>
            )}
          </>
        ),
        open: () => run(() => bus.execute('nav.material.open', { materialId: item.id })),
      })
    }
    for (const card of r.cards) {
      const when =
        card.dueInDays === null
          ? null
          : card.lapses >= STRUGGLING_LAPSES
            ? t('browse.lapses', { count: card.lapses })
            : t('search.due', { when: format.inDays(card.dueInDays) })
      out.push({
        key: `c${card.id}`,
        group: 'cards',
        icon: <SquarePlay />,
        title: <Highlight text={questionOf(card)} needle={words} />,
        detail: (
          <>
            {card.deckName}
            {card.topic && (
              <>
                {' · '}
                <Highlight text={card.topic} needle={words} />
              </>
            )}
            {when && ` · ${when}`}
          </>
        ),
        open: () => run(() => bus.execute('ui.cardEditor.open', { cardId: card.id })),
      })
    }
    if (r.totals.cards > r.cards.length && r.cards.length > 0) {
      out.push({
        key: 'all-cards',
        group: 'cards',
        icon: <span />,
        title: (
          <span className="text-brand-text">{t('search.allCards', { count: r.totals.cards })}</span>
        ),
        open: () => run(() => bus.execute('nav.browse.open', { query: settled.trim() })),
      })
    }
    for (const deck of r.decks) {
      out.push({
        key: `d${deck.id}`,
        group: 'decks',
        icon: <DeckTile deck={deck} size={22} />,
        title: <Highlight text={deck.path.split('::').join(' · ')} needle={words} />,
        detail: deck.matching ? t('search.deckMatching', { count: deck.matching }) : undefined,
        open: () => run(() => bus.execute('nav.deck.open', { deckId: deck.id })),
      })
    }
    // Actions: a card tagged with the first topic found.
    const first = r.topics[0]
    if (first && found.filter === 'all') {
      out.push({
        key: 'new-card',
        group: 'actions',
        icon: <Plus />,
        title: t('search.newCardTagged', { topic: first.path }),
        end: <CommandKeys id="ui.newCard.open" />,
        open: () => run(() => bus.execute('ui.newCard.open', { topicIds: [first.id] })),
      })
    }
    // Ask AI about what's typed (⌘↵), while AI is on.
    if (askAi && found.filter === 'all') {
      out.push({
        key: 'ask-ai',
        group: 'actions',
        icon: <Sparkle />,
        title: t('search.askAi', { query: settled.trim() }),
        end: <Shortcut keys="Mod+Enter" />,
        open: () => void bus.execute('ui.search.askAi').catch(console.error),
      })
    }
    return out
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `run` and `t` follow the render
  }, [needle, found, topics, decks, minute, settled, askAi === null])

  useEffect(() => setActive(0), [rows.length, needle, filter])
  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  // The rows show what's typed and filtered now (not the query as it was before the pause, or
  // another filter's results), so Enter can act on them.
  const current =
    query.trim().toLowerCase() === needle &&
    (needle ? fresh !== undefined : topics !== undefined && decks !== undefined)
  // Enter before they do: the first row, once they're in.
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
  useUiAction('search.close', () => setOpen(false))
  useUiAction('search.query.set', ({ query: next }) => {
    openWhenCurrent.current = false
    setQuery(next)
  })
  useUiAction('search.filter.set', ({ filter: next }) =>
    setFilter(
      (was) => next ?? searchFilters[(searchFilters.indexOf(was) + 1) % searchFilters.length]!,
    ),
  )
  useUiAction('search.result.open', () => {
    if (current) {
      rows[active]?.open()
      return
    }
    openWhenCurrent.current = true
    settleNow()
  })

  useUiAction('search.askAi', () => {
    const text = query.trim()
    if (!askAi || !text) return
    setOpen(false)
    askAi.ask(text)
  })

  const exec = (id: 'ui.search.filter.set' | 'ui.search.result.open' | 'ui.search.askAi') =>
    void bus.execute(id).catch(console.error)
  const totals = results?.totals
  const counts: Record<SearchFilter, number | undefined> = totals
    ? {
        all: totals.cards + totals.topics + totals.decks + totals.material,
        cards: totals.cards,
        topics: totals.topics + totals.material,
        decks: totals.decks,
      }
    : { all: undefined, cards: undefined, topics: undefined, decks: undefined }
  const titles: Record<Row['group'], string> = {
    recent: t('search.recent'),
    topics: t('search.topics'),
    material: t('search.material'),
    cards: t('search.cards'),
    decks: t('search.decks'),
    actions: t('search.actions'),
  }

  return (
    <Dialog open={open} onOpenChange={(on) => !on && setOpen(false)}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          'flex flex-col gap-0 overflow-hidden p-0',
          phone
            ? 'inset-0 h-dvh max-w-none translate-0 rounded-none border-0 pt-[env(safe-area-inset-top)]'
            : 'top-24 max-h-[min(720px,calc(100dvh-8rem))] translate-y-0 sm:max-w-[660px]',
        )}
      >
        <DialogTitle className="sr-only">{t('search.title')}</DialogTitle>
        <DialogDescription className="sr-only">{t('shell.searchPlaceholder')}</DialogDescription>
        <div
          className={cn(
            'flex shrink-0 items-center gap-3 px-5',
            phone ? 'h-14' : 'h-[58px] border-b border-line-soft',
          )}
        >
          <SearchIcon className="size-5 text-ink-4" />
          <input
            autoFocus
            dir="auto"
            value={query}
            placeholder={t('shell.searchPlaceholder')}
            aria-label={t('search.title')}
            className={cn(
              'min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-4',
              phone ? 'text-[16px]' : 'text-[18px]',
            )}
            onChange={(event) =>
              void bus
                .execute('ui.search.query.set', { query: event.target.value })
                .catch(console.error)
            }
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault()
                setActive((i) => Math.min(rows.length - 1, i + 1))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setActive((i) => Math.max(0, i - 1))
              } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                exec('ui.search.askAi')
              } else if (event.key === 'Enter') {
                event.preventDefault()
                exec('ui.search.result.open')
              } else if (event.key === 'Tab') {
                event.preventDefault()
                exec('ui.search.filter.set')
              }
            }}
          />
          {phone ? (
            <button
              type="button"
              className="text-[15px] text-brand-text"
              onClick={() => void bus.execute('ui.search.close').catch(console.error)}
            >
              {t('dialog.cancel')}
            </button>
          ) : (
            <Kbd>Esc</Kbd>
          )}
        </div>
        {needle && (
          <div
            className={cn(
              'flex shrink-0 gap-1.5 px-4 py-2.5',
              !phone && 'border-b border-line-soft',
            )}
          >
            {searchFilters.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[13px] text-ink-3',
                  filter === f ? 'bg-pane font-medium text-ink-1' : 'hover:bg-pane/60',
                  phone && filter === f && 'bg-brand text-on-brand',
                )}
                onClick={() =>
                  void bus.execute('ui.search.filter.set', { filter: f }).catch(console.error)
                }
              >
                {t(`search.filter.${f}`)}
                {counts[f] !== undefined && (
                  <span className="font-mono text-[11px] opacity-70">
                    {format.number(counts[f])}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div
          ref={list}
          role="listbox"
          aria-label={t('search.title')}
          className="min-h-0 flex-1 overflow-y-auto px-2 pb-2"
        >
          {rows.map((row, i) => {
            const heading = i === 0 || rows[i - 1]!.group !== row.group
            return (
              <div key={row.key}>
                {heading && (
                  <div className="px-3 pt-3.5 pb-1.5 text-[11.5px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                    {titles[row.group]}
                  </div>
                )}
                <div
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active ? '' : undefined}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2',
                    i === active && 'bg-brand-soft',
                  )}
                  onMouseMove={() => setActive(i)}
                  onClick={row.open}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-pane text-ink-3 [&_svg]:size-4">
                    {row.icon}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span
                      dir="auto"
                      className={cn(
                        'truncate text-[14px] text-ink-1',
                        row.mono && 'font-mono text-[13.5px]',
                      )}
                    >
                      {row.title}
                    </span>
                    {row.detail && (
                      <span dir="auto" className="truncate text-[12.5px] text-ink-4">
                        {row.detail}
                      </span>
                    )}
                  </span>
                  {row.end}
                  {i === active && !phone && (
                    <span className="flex items-center gap-1.5 text-[12px] text-ink-3">
                      {t('search.open')}
                      <Kbd>
                        <CornerDownLeft className="size-3" />
                      </Kbd>
                    </span>
                  )}
                </div>
              </div>
            )
          })}
          {needle && results && rows.length === 0 && (
            <p className="px-3 py-10 text-center text-[14px] text-ink-4">
              {t('search.nothing', { query: settled.trim() })}
            </p>
          )}
          {!needle && rows.length === 0 && (
            <p className="px-3 py-10 text-center text-[14px] text-ink-4">{t('search.hint')}</p>
          )}
        </div>
        {!phone && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line-soft bg-pane/50 px-4 py-2.5 text-[12px] text-ink-3">
            <span className="flex items-center gap-1.5">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              {t('search.navigate')}
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>
                <CornerDownLeft className="size-3" />
              </Kbd>
              {t('search.open')}
            </span>
            {askAi && (
              <span className="flex items-center gap-1.5">
                <Shortcut keys="Mod+Enter" />
                {t('search.askAiHint')}
              </span>
            )}
            <span className="ms-auto flex items-center gap-1.5">
              <Kbd>Tab</Kbd>
              {t('search.switchFilter')}
            </span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
