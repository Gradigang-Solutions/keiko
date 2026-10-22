import { STRUGGLING_LAPSES } from '@keiko/core'
import { CommandKeys } from '@/components/CommandKeys'
import { searchFilters, type QueryMap, type SearchFilter } from '@keiko/commands'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { Shortcut } from '@keiko/ui-web/components/shortcut'
import { cn } from '@keiko/ui-web/lib/utils'
import { CornerDownLeft, Hash, Plus, Search as SearchIcon, Sparkle, SquarePlay } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery } from '@/lib/read'
import type { DeckNode } from '@/lib/decks'
import { masteryTone } from '@/components/Topic'
import { questionOf } from '@/lib/cards'
import { DeckTile } from '@/components/DeckTile'
import { useRun } from '@/lib/errors'
import { PhoneTextButton } from '@/components/buttons/PhoneTextButton'
import { IconTile } from '@/components/controls/IconTile'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { KeyHint } from '@/components/launcher/KeyHint'
import { KeyHints } from '@/components/launcher/KeyHints'
import { LauncherBar } from '@/components/launcher/LauncherBar'
import { LauncherDialog } from '@/components/launcher/LauncherDialog'
import { LauncherHeading } from '@/components/launcher/LauncherHeading'
import { LauncherInput } from '@/components/launcher/LauncherInput'
import { LauncherOption } from '@/components/launcher/LauncherOption'
import { MaterialIcon } from '@/components/topics/MaterialIcon'

type Results = QueryMap['search.results.get']['result']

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

function Highlight({ text, needle }: { text: string; needle: string }) {
  if (!needle) return <>{text}</>
  const parts: ReactNode[] = []
  const lower = text.toLowerCase()
  let from = 0
  for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) {
    if (at > from) parts.push(text.slice(from, at))
    parts.push(
      <mark key={at} className="rounded-swatch bg-brand-soft-2 px-px text-inherit">
        {text.slice(at, at + needle.length)}
      </mark>,
    )
    from = at + needle.length
  }
  parts.push(text.slice(from))
  return <>{parts}</>
}

/** Searching scans every card, so not on each key. */
function useSettled(value: string, ms = 150): [settled: string, now: () => void] {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return [settled, () => setSettled(value)]
}

export function SearchDialog() {
  const t = useT()
  const phone = usePhone()
  const format = useFormat()
  const run = useRun()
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
  // The last results stay while another loads, so the list doesn't empty for a moment.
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

  const go: typeof run = (...call) => {
    setOpen(false)
    run(...call)
  }
  const askAboutQuery = () => {
    const text = query.trim()
    if (!askAi || !text) return
    setOpen(false)
    askAi.ask(text)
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
          open: () => go('nav.topic.open', { topicId: topic.id }),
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
          open: () => go('nav.deck.open', { deckId: deck.id }),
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
            <span className={cn('font-mono text-meta', tone.text)}>
              {format.percent(topic.mastery / 100)}
            </span>
          ) : undefined,
        open: () => go('nav.topic.open', { topicId: topic.id }),
      })
    }
    for (const item of r.material) {
      out.push({
        key: `m${item.id}`,
        group: 'material',
        icon: <MaterialIcon kind={item.kind} />,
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
        open: () => go('nav.material.open', { materialId: item.id }),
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
        open: () => go('ui.cardEditor.open', { cardId: card.id }),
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
        open: () => go('nav.browse.open', { query: settled.trim() }),
      })
    }
    for (const deck of r.decks) {
      out.push({
        key: `d${deck.id}`,
        group: 'decks',
        icon: <DeckTile deck={deck} size={22} />,
        title: <Highlight text={deck.path.split('::').join(' · ')} needle={words} />,
        detail: deck.matching ? t('search.deckMatching', { count: deck.matching }) : undefined,
        open: () => go('nav.deck.open', { deckId: deck.id }),
      })
    }
    const first = r.topics[0]
    if (first && found.filter === 'all') {
      out.push({
        key: 'new-card',
        group: 'actions',
        icon: <Plus />,
        title: t('search.newCardTagged', { topic: first.path }),
        end: <CommandKeys id="ui.newCard.open" />,
        open: () => go('ui.newCard.open', { topicIds: [first.id] }),
      })
    }
    if (askAi && found.filter === 'all') {
      out.push({
        key: 'ask-ai',
        group: 'actions',
        icon: <Sparkle />,
        title: t('search.askAi', { query: settled.trim() }),
        end: <Shortcut keys="Mod+Enter" />,
        open: askAboutQuery,
      })
    }
    return out
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- `go` and `t` follow the render
  }, [needle, found, topics, decks, minute, settled, askAi === null])

  useEffect(() => setActive(0), [rows.length, needle, filter])
  useEffect(() => {
    list.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' })
  }, [active])

  // What's shown now, so Enter acts on it.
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
    <LauncherDialog
      open={open}
      onClose={() => setOpen(false)}
      phone={phone}
      title={t('search.title')}
      description={t('shell.searchPlaceholder')}
      width="search"
    >
      <LauncherBar compact={phone}>
        <SearchIcon className="size-5 text-ink-4" />
        <LauncherInput
          value={query}
          placeholder={t('shell.searchPlaceholder')}
          aria-label={t('search.title')}
          onChange={(event) => {
            openWhenCurrent.current = false
            setQuery(event.target.value)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((i) => Math.min(rows.length - 1, i + 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((i) => Math.max(0, i - 1))
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              askAboutQuery()
            } else if (event.key === 'Enter') {
              event.preventDefault()
              openResult()
            } else if (event.key === 'Tab') {
              event.preventDefault()
              setFilter(
                (was) => searchFilters[(searchFilters.indexOf(was) + 1) % searchFilters.length]!,
              )
            }
          }}
        />
        {phone ? (
          <PhoneTextButton onClick={() => setOpen(false)}>{t('dialog.cancel')}</PhoneTextButton>
        ) : (
          <Kbd>Esc</Kbd>
        )}
      </LauncherBar>
      {needle && (
        <div
          className={cn('flex shrink-0 gap-1.5 px-4 py-2.5', !phone && 'border-b border-line-soft')}
        >
          {searchFilters.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              className={cn(
                'flex h-7 items-center gap-1.5 rounded-md px-2.5 text-ui text-ink-3',
                filter === f ? 'bg-pane font-medium text-ink-1' : 'hover:bg-pane/60',
                phone && filter === f && 'bg-brand text-on-brand',
              )}
              onClick={() => setFilter(f)}
            >
              {t(`search.filter.${f}`)}
              {counts[f] !== undefined && (
                <span className="font-mono text-micro opacity-70">{format.number(counts[f])}</span>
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
              {heading && <LauncherHeading>{titles[row.group]}</LauncherHeading>}
              <LauncherOption active={i === active} onHover={() => setActive(i)} onClick={row.open}>
                <IconTile icon={row.icon} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    dir="auto"
                    className={cn(
                      'truncate text-body text-ink-1',
                      row.mono && 'font-mono text-body',
                    )}
                  >
                    {row.title}
                  </span>
                  {row.detail && (
                    <span dir="auto" className="truncate text-ui text-ink-4">
                      {row.detail}
                    </span>
                  )}
                </span>
                {row.end}
                {i === active && !phone && (
                  <span className="flex items-center gap-1.5 text-meta text-ink-3">
                    {t('search.open')}
                    <Kbd>
                      <CornerDownLeft className="size-3" />
                    </Kbd>
                  </span>
                )}
              </LauncherOption>
            </div>
          )
        })}
        {needle && results && rows.length === 0 && (
          <EmptyNote space="roomy" className="px-3">
            {t('search.nothing', { query: settled.trim() })}
          </EmptyNote>
        )}
        {!needle && rows.length === 0 && (
          <EmptyNote space="roomy" className="px-3">
            {t('search.hint')}
          </EmptyNote>
        )}
      </div>
      {!phone && (
        <KeyHints>
          <KeyHint
            keys={
              <>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
              </>
            }
          >
            {t('search.navigate')}
          </KeyHint>
          <KeyHint
            keys={
              <Kbd>
                <CornerDownLeft className="size-3" />
              </Kbd>
            }
          >
            {t('search.open')}
          </KeyHint>
          {askAi && <KeyHint keys={<Shortcut keys="Mod+Enter" />}>{t('search.askAiHint')}</KeyHint>}
          <KeyHint keys={<Kbd>Tab</Kbd>} end>
            {t('search.switchFilter')}
          </KeyHint>
        </KeyHints>
      )}
    </LauncherDialog>
  )
}
