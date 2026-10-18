import { topicName } from '@keiko/core'
import type { TopicFilter, TopicOrder } from '@keiko/commands'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Button } from '@keiko/ui-web/components/button'
import { cn } from 'cn'
import {
  AlignLeft,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronRight,
  FileText,
  Hash,
  Image,
  LayoutGrid,
  Link2,
  List,
  Plus,
  Search,
  Sparkle,
  Table2,
  X,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useLastAnswer, useMinute, useQuery } from '@/lib/read'
import { saveView, useView } from '@/lib/views'
import { useDraftMaterial } from './Material'
import { TopicTree, type TreeNode } from './TopicTree'
import { UnusedTopics } from './UnusedTopics'
import { MasteryBar, TopicDot } from '@/components/Topic'

type TopicRow = NonNullable<ReturnType<typeof useTopicRows>>[number]

/**
 * Every topic (a deck's only, with `deckId`), in the order chosen: the query's order, or its
 * reverse (`descending`).
 */
function useTopicRows(deckId?: string) {
  const sort = useView('topics.sort')
  // The list shown stays until the new order is read: another order is another query, and the
  // page would otherwise go blank meanwhile.
  const rows = useLastAnswer(
    useQuery('topic.list', { sort: sort.by, ...(deckId ? { deckId } : {}) }, [useMinute()]),
  )
  return rows && (sort.descending ? rows.toReversed() : rows)
}

/** Orders the sort menu offers (in the grid, which has no column headers), as `topic.list` gives them. */
const menuOrders: TopicOrder[] = ['mastery', 'name', 'cards', 'due', 'recent', 'studied']

/** `topic.list`'s order puts the largest values first (counts, dates); else smallest first. */
const largestFirst: Record<TopicOrder, boolean> = {
  name: false,
  mastery: false,
  cards: true,
  due: true,
  materials: true,
  recent: true,
  studied: true,
}

/**
 * A column chosen anew sorts this way: names A to Z, the rest largest first (mastery too: best
 * known first). Choosing it again reverses it.
 */
const firstSort = (by: TopicOrder) => ({ by, descending: by === 'mastery' })

/** Whether the values shown go down the list (for the header's arrow and `aria-sort`). */
const valuesDescend = (sort: { by: TopicOrder; descending?: boolean }) =>
  largestFirst[sort.by] !== Boolean(sort.descending)

const shows = (filter: TopicFilter, topic: { materials: number }) =>
  filter === 'all' || (filter === 'with') === topic.materials > 0

/**
 * Topics (03): every tag, with its material and how well it's known, as a grid or a table, the
 * library's tree beside them; on a phone (M04), the recent topics and the tree as drill-down.
 */
export function Topics({ deckId }: { deckId?: string }) {
  const phone = usePhone()
  const topics = useTopicRows(deckId)
  const filter = useView('topics.filter')
  const view = useView('topics.view')
  const sort = useView('topics.sort')
  useUiAction('topics.materialFilter.set', ({ filter: next }) => saveView('topics.filter', next))
  useUiAction('topics.sort.set', ({ by, descending }) =>
    saveView('topics.sort', { by, ...(descending ? { descending } : {}) }),
  )
  useUiAction('topics.view.set', ({ view: next }) =>
    saveView('topics.view', next ?? (view === 'grid' ? 'list' : 'grid')),
  )

  if (!topics) return null
  if (topics.length === 0) return <NoTopics phone={phone} />
  if (phone) return <PhoneTopics topics={topics} filter={filter} />
  const shown = topics.filter((topic) => shows(filter, topic))
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-6 px-7 pt-8 pb-7">
      <Header topics={topics} />
      <UnusedTopics />
      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs topics={topics} filter={filter} />
        {deckId && <DeckChip deckId={deckId} />}
        <div className="ms-auto flex items-center gap-2">
          {view === 'grid' && <SortMenu sort={sort} />}
          <ViewToggle view={view} />
        </div>
      </div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <TopicTree className="w-full lg:sticky lg:top-6 lg:-m-1 lg:max-h-[calc(100dvh-3rem)] lg:w-[268px] lg:shrink-0 lg:overflow-y-auto lg:p-1" />
        <div className="min-w-0 flex-1">
          {view === 'grid' ? <TopicGrid topics={shown} /> : <TopicTable topics={shown} />}
        </div>
      </div>
    </div>
  )
}

function Header({ topics }: { topics: readonly TopicRow[] }) {
  const t = useT()
  const format = useFormat()
  const withMaterial = topics.filter((topic) => topic.materials > 0).length
  return (
    <div className="flex flex-wrap items-end gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h1 className="font-serif text-[34px] leading-tight tracking-[-0.01em]">
          {t('screen.topics')}
        </h1>
        <p className="text-[14px] text-ink-3">{t('topics.subtitle')}</p>
      </div>
      <div className="flex gap-6">
        {[
          [topics.length, t('topics.topicsLabel', { count: topics.length })],
          [withMaterial, t('topics.countWithMaterial')],
        ].map(([value, label]) => (
          <div key={String(label)} className="flex flex-col items-end">
            <span className="text-[22px] font-semibold">{format.number(value as number)}</span>
            <span className="text-[12px] text-ink-4">{label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function FilterTabs({ topics, filter }: { topics: readonly TopicRow[]; filter: TopicFilter }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const count = (f: TopicFilter) => topics.filter((topic) => shows(f, topic)).length
  const labels: Record<TopicFilter, string> = {
    all: t('topics.all'),
    with: t('topics.withMaterial'),
    without: t('topics.noMaterial'),
  }
  return (
    <div role="tablist" className="flex rounded-lg bg-pane p-0.5 max-sm:w-full">
      {(['all', 'with', 'without'] as const).map((f) => (
        <button
          key={f}
          type="button"
          role="tab"
          aria-selected={filter === f}
          className={cn(
            'flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] text-ink-3 max-sm:flex-1',
            filter === f && 'bg-surface font-medium text-ink-1 shadow-xs',
          )}
          onClick={() =>
            void bus.execute('ui.topics.materialFilter.set', { filter: f }).catch(console.error)
          }
        >
          {labels[f]}
          <span className="font-mono text-[11px] text-ink-4 max-sm:hidden">
            {format.number(count(f))}
          </span>
        </button>
      ))}
    </div>
  )
}

/** The deck the list is limited to (its "All" topics); × shows every topic again. */
function DeckChip({ deckId }: { deckId: string }) {
  const t = useT()
  const { bus } = useDevice()
  const deck = useQuery('deck.get', { deckId })
  if (!deck) return null
  return (
    <span className="flex items-center gap-1.5 rounded-full border border-line bg-surface ps-3 pe-1.5 py-1 text-[12.5px]">
      {t('topics.inDeck', { deck: deck.name })}
      <button
        type="button"
        aria-label={t('topics.allDecks')}
        className="rounded-full p-0.5 text-ink-4 hover:bg-pane hover:text-ink-1"
        onClick={() => void bus.execute('nav.topics.open').catch(console.error)}
      >
        <X className="size-3.5" />
      </button>
    </span>
  )
}

function SortMenu({ sort }: { sort: { by: TopicOrder; descending?: boolean } }) {
  const t = useT()
  const { bus } = useDevice()
  return (
    <Select
      value={sort.by}
      onValueChange={(by) =>
        void bus.execute('ui.topics.sort.set', firstSort(by as TopicOrder)).catch(console.error)
      }
    >
      <SelectTrigger size="sm" className="gap-1.5" aria-label={t('topics.sortLabel')}>
        <span className="text-ink-4">{t('topics.sortLabel')}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {(menuOrders.includes(sort.by) ? menuOrders : [...menuOrders, sort.by]).map((by) => (
          <SelectItem key={by} value={by}>
            {t(`topics.sort.${by}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ViewToggle({ view }: { view: 'grid' | 'list' }) {
  const t = useT()
  const { bus } = useDevice()
  return (
    <div className="flex rounded-lg bg-pane p-0.5">
      {(
        [
          ['grid', LayoutGrid, t('topics.grid')],
          ['list', List, t('topics.list')],
        ] as const
      ).map(([value, Icon, label]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={view === value}
          className={cn(
            'flex size-7 items-center justify-center rounded-md text-ink-4',
            view === value && 'bg-surface text-ink-1 shadow-xs',
          )}
          onClick={() =>
            void bus.execute('ui.topics.view.set', { view: value }).catch(console.error)
          }
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  )
}

/** A summary's first line, as text (its Markdown marks left out). */
const plainLine = (markdown: string) =>
  (markdown.split('\n').find((line) => line.trim()) ?? '')
    .replace(/[#>*_`$~]|\[(.*?)\]\(.*?\)/g, (match, label?: string) => label ?? '')
    .trim()

/** The material of a topic by kind, with icons ("1 PDF · 2 notes"). */
export function MaterialCounts({
  kinds,
  className,
}: {
  kinds: { document: number; note: number; link: number; image: number }
  className?: string
}) {
  const t = useT()
  const parts: [number, ReactNode, string][] = [
    [
      kinds.document,
      <FileText key="d" className="size-3" />,
      t('topics.documents', { count: kinds.document }),
    ],
    [
      kinds.note,
      <AlignLeft key="n" className="size-3" />,
      t('topics.notes', { count: kinds.note }),
    ],
    [kinds.link, <Link2 key="l" className="size-3" />, t('topics.links', { count: kinds.link })],
    [kinds.image, <Image key="i" className="size-3" />, t('topics.images', { count: kinds.image })],
  ]
  return (
    <span
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-3',
        className,
      )}
    >
      {parts
        .filter(([count]) => count > 0)
        .map(([, icon, label]) => (
          <span key={label} className="flex items-center gap-1.5">
            {icon}
            {label}
          </span>
        ))}
    </span>
  )
}

/** "38 cards · 2 decks · 9 due" */
function useMeta() {
  const t = useT()
  return (topic: { cards: number; decks: number; due: number }) =>
    [
      t('home.cards', { count: topic.cards }),
      t('topics.decks', { count: topic.decks }),
      topic.due > 0 ? t('topics.due', { count: topic.due }) : t('topics.nothingDue'),
    ].join(' · ')
}

function TopicGrid({ topics }: { topics: readonly TopicRow[] }) {
  const t = useT()
  const { bus } = useDevice()
  const meta = useMeta()
  const draft = useDraftMaterial()
  if (topics.length === 0) {
    return <p className="py-10 text-center text-[13.5px] text-ink-4">{t('topics.noMatch')}</p>
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
      {topics.map((topic) => (
        <div
          key={topic.id}
          className="relative flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 text-start hover:border-ink-4/40"
        >
          <button
            type="button"
            aria-label={topic.title ?? topicName(topic.path)}
            className="absolute inset-0 rounded-xl"
            onClick={() =>
              void bus.execute('nav.topic.open', { topicId: topic.id }).catch(console.error)
            }
          />
          <span className="flex min-w-0 items-center gap-2">
            <TopicDot path={topic.path} />
            <span dir="auto" className="truncate font-mono text-[12px] text-ink-3">
              {topic.path}
            </span>
          </span>
          <span dir="auto" className="font-serif text-[20px] leading-tight text-ink-1">
            {topic.title ?? topicName(topic.path)}
          </span>
          {topic.materials > 0 ? (
            <>
              {topic.summary && (
                <span dir="auto" className="line-clamp-2 text-[13px] text-ink-2">
                  {plainLine(topic.summary)}
                </span>
              )}
              <MaterialCounts kinds={topic.kinds} />
            </>
          ) : (
            <span className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2.5 text-[12.5px] text-ink-3">
              <FileText className="size-3.5" />
              <span className="flex-1">{t('topics.noMaterialYet')}</span>
              {draft && (
                <button
                  type="button"
                  className="relative z-10 flex items-center gap-1 font-medium text-brand-text hover:underline"
                  onClick={() => draft(topic.id)}
                >
                  <Sparkle className="size-3" />
                  {t('topic.draftWithAi')}
                </button>
              )}
            </span>
          )}
          <MasteryBar mastery={topic.mastery} className="mt-auto pt-1" />
          <span className="text-[12px] text-ink-4">{meta(topic)}</span>
        </div>
      ))}
    </div>
  )
}

/** Topics as a table (list view), sorted by a column's header. */
function TopicTable({ topics }: { topics: readonly TopicRow[] }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const sort = useView('topics.sort')
  const descend = valuesDescend(sort)
  const header = (label: string, by: TopicOrder | null, end = false) => (
    <th
      scope="col"
      aria-sort={by && sort.by === by ? (descend ? 'descending' : 'ascending') : undefined}
      className={cn('px-3 py-2.5 font-medium', end ? 'text-end' : 'text-start')}
    >
      {by ? (
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1 hover:text-ink-1',
            sort.by === by && 'text-ink-1',
          )}
          onClick={() =>
            void bus
              .execute(
                'ui.topics.sort.set',
                sort.by === by ? { by, descending: !sort.descending } : firstSort(by),
              )
              .catch(console.error)
          }
        >
          {label}
          {sort.by === by &&
            (descend ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
        </button>
      ) : (
        label
      )}
    </th>
  )
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead className="border-b border-line-soft text-[11.5px] tracking-[0.02em] text-ink-4">
          <tr>
            {header(t('topics.col.path'), 'name')}
            {header(t('topics.col.title'), null)}
            {header(t('topics.col.cards'), 'cards', true)}
            {header(t('topic.dueToday'), 'due', true)}
            {header(t('topics.col.material'), 'materials', true)}
            {header(t('topics.col.mastery'), 'mastery')}
          </tr>
        </thead>
        <tbody>
          {topics.map((topic) => (
            <tr
              key={topic.id}
              className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-pane"
              onClick={() =>
                void bus.execute('nav.topic.open', { topicId: topic.id }).catch(console.error)
              }
            >
              <td className="px-3 py-2.5">
                <span className="flex items-center gap-2">
                  <TopicDot path={topic.path} />
                  <button
                    type="button"
                    dir="auto"
                    className="truncate font-mono text-[12.5px]"
                    onClick={(event) => {
                      event.stopPropagation()
                      void bus.execute('nav.topic.open', { topicId: topic.id }).catch(console.error)
                    }}
                  >
                    {topic.path}
                  </button>
                </span>
              </td>
              <td dir="auto" className="px-3 py-2.5 font-serif text-[15px]">
                {topic.title ?? ''}
              </td>
              <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                {format.number(topic.cards)}
              </td>
              <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                {topic.due > 0 ? format.number(topic.due) : '–'}
              </td>
              <td className="px-3 py-2.5 text-end font-mono text-[12px]">
                {topic.materials > 0 ? format.number(topic.materials) : '–'}
              </td>
              <td className="w-[160px] px-3 py-2.5">
                <MasteryBar mastery={topic.mastery} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {topics.length === 0 && (
        <p className="py-10 text-center text-[13.5px] text-ink-4">{t('topics.noMatch')}</p>
      )}
    </div>
  )
}

/** E2: no topics yet, how they come about, and the two ways to make one. */
function NoTopics({ phone }: { phone: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const chain = ['biology', 'biology::krebs-cycle', 'biology::krebs-cycle::yield']
  return (
    <div className="mx-auto flex w-full max-w-content flex-col gap-6 px-4 pt-5 pb-4 sm:px-7 sm:pt-8 sm:pb-7">
      <h1 className="font-serif text-[32px] leading-tight sm:text-[34px]">{t('screen.topics')}</h1>
      <div className="flex flex-col items-center gap-4 rounded-xl border border-line bg-surface px-6 py-14 text-center">
        <span className="flex size-16 items-center justify-center rounded-xl border border-line bg-surface text-brand-text shadow-sm">
          <Hash className="size-7" />
        </span>
        <h2 className="font-serif text-[26px]">{t('topics.emptyTitle')}</h2>
        <p className="max-w-[520px] text-[14px] text-ink-3">{t('topics.emptyBody')}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {chain.map((path, i) => (
            <span key={path} className="flex items-center gap-2">
              {i > 0 && <ArrowRight className="size-3.5 text-ink-4 rtl:-scale-x-100" />}
              <span className="flex items-center gap-1.5 rounded-md border border-line px-2 py-0.5 font-mono text-[12px]">
                <TopicDot path={path} />
                {path}
              </span>
            </span>
          ))}
        </div>
        <div className={cn('flex gap-2', phone && 'flex-col self-stretch')}>
          <Button onClick={() => void bus.execute('ui.newTopic.open').catch(console.error)}>
            <Plus />
            {t('newTopic.title')}
          </Button>
          <Button
            variant="outline"
            onClick={() => void bus.execute('nav.browse.open').catch(console.error)}
          >
            <Table2 />
            {t('topics.tagInBrowse')}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** M04: the recent topics, then the library's roots, each opening onto its subtopics. */
function PhoneTopics({ topics, filter }: { topics: readonly TopicRow[]; filter: TopicFilter }) {
  const t = useT()
  const { bus } = useDevice()
  const tree = useQuery('topic.tree.get', {}) as TreeNode[] | undefined
  const [text, setText] = useState('')
  const [trail, setTrail] = useState<TreeNode[]>([])
  const needle = text.trim().toLowerCase()
  const open = (topicId: string) =>
    void bus.execute('nav.topic.open', { topicId }).catch(console.error)
  const recent = topics
    .filter((topic) => topic.lastStudied !== null)
    .toSorted((a, b) => b.lastStudied! - a.lastStudied!)
    .slice(0, 2)
  // The level shown: the roots, or the children of the topic drilled into (fresh from the tree).
  const parent = trail.length > 0 && tree ? findInTree(tree, trail.at(-1)!.id) : undefined
  const level = parent ? parent.children : (tree ?? [])
  const levelShown = level.filter(
    (node) => filter === 'all' || (filter === 'with') === withMaterial(node),
  )
  const matches = needle
    ? topics.filter(
        (topic) =>
          shows(filter, topic) &&
          `${topic.path} ${topic.title ?? ''}`.toLowerCase().includes(needle),
      )
    : []

  return (
    <div className="flex flex-col gap-4 px-4 pt-3 pb-4">
      <div className="flex items-center justify-between">
        <h1 className="font-serif text-[32px] leading-tight">{t('screen.topics')}</h1>
        <button
          type="button"
          aria-label={t('newTopic.title')}
          className="flex size-9 items-center justify-center rounded-full text-ink-1 hover:bg-pane"
          onClick={() => void bus.execute('ui.newTopic.open').catch(console.error)}
        >
          <Plus className="size-5" />
        </button>
      </div>
      <label className="flex h-10 items-center gap-2 rounded-lg bg-pane px-3">
        <Search className="size-4 text-ink-4" />
        <input
          dir="auto"
          value={text}
          placeholder={t('topics.filter')}
          className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-ink-4"
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <FilterTabs topics={topics} filter={filter} />
      <UnusedTopics />
      {needle ? (
        <PhoneList
          rows={matches.map((topic) => ({
            id: topic.id,
            name: topic.path,
            detail: t('home.cards', { count: topic.cards }),
            mastery: topic.mastery,
            onOpen: () => open(topic.id),
          }))}
          empty={t('topics.noMatch')}
        />
      ) : (
        <>
          {recent.length > 0 && trail.length === 0 && (
            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                {t('topics.continue')}
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                {recent.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 text-start"
                    onClick={() => open(topic.id)}
                  >
                    <span dir="auto" className="truncate font-mono text-[11px] text-ink-3">
                      {topic.path}
                    </span>
                    <span dir="auto" className="font-serif text-[17px] leading-tight">
                      {topic.title ?? topicName(topic.path)}
                    </span>
                    <MasteryBar mastery={topic.mastery} className="mt-auto" />
                  </button>
                ))}
              </div>
            </section>
          )}
          <section className="flex flex-col gap-2">
            {parent ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="flex items-center gap-1 text-[14px] text-brand-text"
                  onClick={() => setTrail((current) => current.slice(0, -1))}
                >
                  <ArrowLeft className="size-4 rtl:-scale-x-100" />
                  {trail.length > 1 ? topicName(trail.at(-2)!.path) : t('topics.library')}
                </button>
                <button
                  type="button"
                  dir="auto"
                  className="ms-auto font-mono text-[12.5px] text-brand-text"
                  onClick={() => open(parent.id)}
                >
                  {t('topics.openTopic', { topic: parent.name })}
                </button>
              </div>
            ) : (
              <h2 className="px-1 text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
                {t('topics.library')}
              </h2>
            )}
            <PhoneList
              rows={levelShown.map((node) => {
                const under = countAll(node)
                const material = countMaterial(node)
                return {
                  id: node.id,
                  name: node.name,
                  dot: node.path,
                  detail:
                    node.children.length > 0
                      ? [
                          t('topics.countTopics', { count: under }),
                          material > 0
                            ? t('topics.withMaterialCount', { count: material })
                            : t('topics.noneWithMaterial'),
                        ].join(' · ')
                      : [
                          t('home.cards', { count: node.cards }),
                          ...(node.hasMaterial ? [t('topics.hasMaterial')] : []),
                        ].join(' · '),
                  mastery: node.mastery,
                  onOpen: () =>
                    node.children.length > 0
                      ? setTrail((current) => [...current, node])
                      : open(node.id),
                }
              })}
              empty={t('topics.noMatch')}
            />
          </section>
        </>
      )}
    </div>
  )
}

/** A node of the tree by id. */
function findInTree(nodes: readonly TreeNode[], id: string): TreeNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = findInTree(node.children, id)
    if (found) return found
  }
  return undefined
}
const withMaterial = (node: TreeNode): boolean =>
  node.hasMaterial || node.children.some(withMaterial)

const countAll = (node: TreeNode): number =>
  node.children.reduce((sum, child) => sum + 1 + countAll(child), 0)
const countMaterial = (node: TreeNode): number =>
  node.children.reduce((sum, child) => sum + (child.hasMaterial ? 1 : 0) + countMaterial(child), 0)

/** Rows of the phone's lists: a name, a line under it, mastery, a chevron. */
function PhoneList({
  rows,
  empty,
}: {
  rows: {
    id: string
    name: string
    dot?: string
    detail: string
    mastery: number
    onOpen: () => void
  }[]
  empty: string
}) {
  if (rows.length === 0) return <p className="py-6 text-center text-[14px] text-ink-4">{empty}</p>
  return (
    <ul className="overflow-hidden rounded-xl border border-line bg-surface">
      {rows.map((row) => (
        <li key={row.id} className="border-b border-line-soft last:border-0">
          <button
            type="button"
            className="flex w-full items-center gap-3 px-4 py-3 text-start"
            onClick={row.onOpen}
          >
            {row.dot && <TopicDot path={row.dot} />}
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span dir="auto" className="truncate font-mono text-[14px]">
                {row.name}
              </span>
              <span className="text-[12.5px] text-ink-4">{row.detail}</span>
            </span>
            <MasteryBar mastery={row.mastery} className="w-[96px]" />
            <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />
          </button>
        </li>
      ))}
    </ul>
  )
}
