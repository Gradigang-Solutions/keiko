import { topicName } from '@keiko/core'
import type { QueryMap, TopicFilter, TopicOrder } from '@keiko/commands'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@keiko/ui-web/components/select'
import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowRight, FileText, Hash, LayoutGrid, List, Plus, Table2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, usePages, useQuery } from '@/lib/read'
import { saveView, useView } from '@/lib/views'
import { TopicTree, type TreeNode } from './TopicTree'
import { ShowMore } from '@/components/ShowMore'
import { MasteryBar, TopicDot } from '@/components/Topic'
import { IconButton } from '@/components/buttons/IconButton'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { EmptyState } from '@/components/feedback/EmptyState'
import { Metric } from '@/components/figures/Metric'
import { FilterField } from '@/components/forms/FilterField'
import { BackLink } from '@/components/page/BackLink'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import { Panel } from '@/components/panel/Panel'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { Section } from '@/components/panel/Section'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { SortHeader } from '@/components/table/SortHeader'
import { TableHead } from '@/components/table/TableHead'
import { MaterialIcon } from '@/components/topics/MaterialIcon'
import { TopicChip } from '@/components/topics/TopicChip'
import { TopicRow } from '@/components/topics/TopicRow'
import { useRun } from '@/lib/errors'

type ListedTopic = QueryMap['topic.list']['page']['topics'][number]

/** `usePages` keeps the list until the new order is read, so it doesn't go blank. */
function useTopicRows(deckId?: string) {
  const sort = useView('topics.sort')
  const filter = useView('topics.filter')
  return usePages(
    'topic.list',
    {
      sort: sort.by,
      descending: Boolean(sort.descending),
      filter,
      ...(deckId ? { deckId } : {}),
    },
    (page) => page.topics,
    { refresh: [useMinute()] },
  )
}

type TopicCounts = NonNullable<ReturnType<typeof useQuery<'topic.count'>>>

const menuOrders: TopicOrder[] = ['mastery', 'name', 'cards', 'due', 'recent', 'studied']

/** Whether `topic.list` gives this order largest first. */
const largestFirst: Record<TopicOrder, boolean> = {
  name: false,
  mastery: false,
  cards: true,
  due: true,
  materials: true,
  recent: true,
  studied: true,
}

const firstSort = (by: TopicOrder) => ({ by, descending: by === 'mastery' })
const sortTopics = ({ by, descending }: { by: TopicOrder; descending: boolean }) =>
  saveView('topics.sort', { by, ...(descending ? { descending } : {}) })

const valuesDescend = (sort: { by: TopicOrder; descending?: boolean }) =>
  largestFirst[sort.by] !== Boolean(sort.descending)

export function Topics({ deckId }: { deckId?: string }) {
  const phone = usePhone()
  const topics = useTopicRows(deckId)
  const counts = useQuery('topic.count', deckId ? { deckId } : {})
  const filter = useView('topics.filter')
  const view = useView('topics.view')
  const sort = useView('topics.sort')

  if (!topics || !counts) return null
  if (counts.all === 0) return <NoTopics phone={phone} />
  if (phone) return <PhoneTopics counts={counts} filter={filter} />
  return (
    <Page layout="wide">
      <Header counts={counts} />
      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs counts={counts} filter={filter} />
        {deckId && <DeckChip deckId={deckId} />}
        <div className="ms-auto flex items-center gap-2">
          {view === 'grid' && <SortMenu sort={sort} />}
          <ViewToggle view={view} />
        </div>
      </div>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <TopicTree className="w-full lg:sticky lg:top-6 lg:-m-1 lg:max-h-[calc(100dvh-3rem)] lg:w-[268px] lg:shrink-0 lg:overflow-y-auto lg:p-1" />
        <div className="min-w-0 flex-1">
          {view === 'grid' ? (
            <TopicGrid topics={topics.rows} />
          ) : (
            <TopicTable topics={topics.rows} />
          )}
          <ShowMore pages={topics} />
        </div>
      </div>
    </Page>
  )
}

function Header({ counts }: { counts: TopicCounts }) {
  const t = useT()
  const format = useFormat()
  return (
    <PageHeader
      title={t('screen.topics')}
      lead={t('topics.subtitle')}
      aside={(
        [
          [counts.all, t('topics.topicsLabel', { count: counts.all })],
          [counts.with, t('topics.countWithMaterial')],
        ] as const
      ).map(([value, label]) => (
        <Metric key={label} look="cell" size="title" label={label} value={format.number(value)} />
      ))}
    />
  )
}

function FilterTabs({ counts, filter }: { counts: TopicCounts; filter: TopicFilter }) {
  const t = useT()
  const format = useFormat()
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
            'flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-ui text-ink-3 max-sm:flex-1',
            filter === f && 'bg-surface font-medium text-ink-1 shadow-xs',
          )}
          onClick={() => saveView('topics.filter', f)}
        >
          {labels[f]}
          <span className="font-mono text-micro text-ink-4 max-sm:hidden">
            {format.number(counts[f])}
          </span>
        </button>
      ))}
    </div>
  )
}

function DeckChip({ deckId }: { deckId: string }) {
  const t = useT()
  const run = useRun()
  const deck = useQuery('deck.get', { deckId })
  if (!deck) return null
  return (
    <span className="flex items-center gap-1.5 rounded-full border border-line bg-surface ps-3 pe-1.5 py-1 text-ui">
      {t('topics.inDeck', { deck: deck.name })}
      <button
        type="button"
        aria-label={t('topics.allDecks')}
        className="rounded-full p-0.5 text-ink-4 hover:bg-pane hover:text-ink-1"
        onClick={() => run('nav.topics.open')}
      >
        <X className="size-3.5" />
      </button>
    </span>
  )
}

function SortMenu({ sort }: { sort: { by: TopicOrder; descending?: boolean } }) {
  const t = useT()
  return (
    <Select value={sort.by} onValueChange={(by) => sortTopics(firstSort(by as TopicOrder))}>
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
          onClick={() => saveView('topics.view', value)}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  )
}

const plainLine = (markdown: string) =>
  (markdown.split('\n').find((line) => line.trim()) ?? '')
    .replace(/[#>*_`$~]|\[(.*?)\]\(.*?\)/g, (match, label?: string) => label ?? '')
    .trim()

function MaterialCounts({
  kinds,
  className,
}: {
  kinds: { document: number; note: number; link: number; image: number }
  className?: string
}) {
  const t = useT()
  const parts: [number, ReactNode, string][] = (['document', 'note', 'link', 'image'] as const).map(
    (kind) => [
      kinds[kind],
      <MaterialIcon key={kind} kind={kind} className="size-3" />,
      t(`topics.${kind}s`, { count: kinds[kind] }),
    ],
  )
  return (
    <span
      className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-3', className)}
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

function useMeta() {
  const t = useT()
  return (topic: { cards: number; decks: number; due: number }) =>
    [
      t('home.cards', { count: topic.cards }),
      t('topics.decks', { count: topic.decks }),
      topic.due > 0 ? t('topics.due', { count: topic.due }) : t('topics.nothingDue'),
    ].join(' · ')
}

function TopicGrid({ topics }: { topics: readonly ListedTopic[] }) {
  const t = useT()
  const run = useRun()
  const meta = useMeta()
  if (topics.length === 0) {
    return <EmptyNote space="roomy">{t('topics.noMatch')}</EmptyNote>
  }
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
      {topics.map((topic) => (
        <Panel key={topic.id} pad="normal" className="relative hover:border-ink-4/40">
          <button
            type="button"
            aria-label={topic.title ?? topicName(topic.path)}
            className="absolute inset-0 rounded-xl"
            onClick={() => run('nav.topic.open', { topicId: topic.id })}
          />
          <span className="flex min-w-0 items-center gap-2">
            <TopicDot path={topic.path} />
            <span dir="auto" className="truncate font-mono text-meta text-ink-3">
              {topic.path}
            </span>
          </span>
          <span dir="auto" className="font-serif text-title leading-tight text-ink-1">
            {topic.title ?? topicName(topic.path)}
          </span>
          {topic.materials > 0 ? (
            <>
              {topic.summary && (
                <span dir="auto" className="line-clamp-2 text-ui text-ink-2">
                  {plainLine(topic.summary)}
                </span>
              )}
              <MaterialCounts kinds={topic.kinds} />
            </>
          ) : (
            <EmptyNote align="start" dashed icon={<FileText />}>
              {t('topics.noMaterialYet')}
            </EmptyNote>
          )}
          <MasteryBar mastery={topic.mastery} className="mt-auto pt-1" />
          <span className="text-meta text-ink-4">{meta(topic)}</span>
        </Panel>
      ))}
    </div>
  )
}

function TopicTable({ topics }: { topics: readonly ListedTopic[] }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const sort = useView('topics.sort')
  const descend = valuesDescend(sort)
  const shown = { by: sort.by, descending: descend }
  const onSort = (by: TopicOrder) =>
    sortTopics(sort.by === by ? { by, descending: !sort.descending } : firstSort(by))
  const header = (label: string, by: TopicOrder, end = false) => (
    <SortHeader
      label={label}
      by={by}
      sort={shown}
      onSort={onSort}
      className={cn('px-3', end ? 'text-end' : 'text-start')}
    />
  )
  return (
    <DataTable
      minWidth={640}
      footer={topics.length === 0 && <EmptyNote space="roomy">{t('topics.noMatch')}</EmptyNote>}
    >
      <TableHead>
        <tr>
          {header(t('topics.col.path'), 'name')}
          <th scope="col" className="px-3 py-2 text-start font-medium">
            {t('topics.col.title')}
          </th>
          {header(t('topics.col.cards'), 'cards', true)}
          {header(t('topic.dueToday'), 'due', true)}
          {header(t('topics.col.material'), 'materials', true)}
          {header(t('topics.col.mastery'), 'mastery')}
        </tr>
      </TableHead>
      <tbody>
        {topics.map((topic) => (
          <ListRow
            as="tr"
            key={topic.id}
            onClick={() => run('nav.topic.open', { topicId: topic.id })}
          >
            <td className="px-3 py-2.5">
              <span className="flex items-center gap-2">
                <TopicDot path={topic.path} />
                <button
                  type="button"
                  dir="auto"
                  className="truncate font-mono text-ui"
                  onClick={(event) => {
                    event.stopPropagation()
                    run('nav.topic.open', { topicId: topic.id })
                  }}
                >
                  {topic.path}
                </button>
              </span>
            </td>
            <td dir="auto" className="px-3 py-2.5 font-serif text-lead">
              {topic.title ?? ''}
            </td>
            <NumberCell>{format.number(topic.cards)}</NumberCell>
            <NumberCell>{topic.due > 0 ? format.number(topic.due) : '–'}</NumberCell>
            <NumberCell>{topic.materials > 0 ? format.number(topic.materials) : '–'}</NumberCell>
            <td className="w-[160px] px-3 py-2.5">
              <MasteryBar mastery={topic.mastery} />
            </td>
          </ListRow>
        ))}
      </tbody>
    </DataTable>
  )
}

function NoTopics({ phone }: { phone: boolean }) {
  const t = useT()
  const run = useRun()
  const chain = ['biology', 'biology::krebs-cycle', 'biology::krebs-cycle::yield']
  return (
    <Page>
      <PageHeader title={t('screen.topics')} />
      <EmptyState
        look="hero"
        icon={<Hash />}
        title={t('topics.emptyTitle')}
        body={t('topics.emptyBody')}
        actions={
          <div className="flex w-full flex-col items-center gap-4">
            <div className="flex flex-wrap items-center justify-center gap-2">
              {chain.map((path, i) => (
                <span key={path} className="flex items-center gap-2">
                  {i > 0 && <ArrowRight className="size-3.5 text-ink-4 rtl:-scale-x-100" />}
                  <TopicChip path={path} truncate={false} />
                </span>
              ))}
            </div>
            <div className={cn('flex gap-2', phone && 'flex-col self-stretch')}>
              <Button onClick={() => run('ui.newTopic.open')}>
                <Plus />
                {t('newTopic.title')}
              </Button>
              <Button variant="outline" onClick={() => run('nav.browse.open')}>
                <Table2 />
                {t('topics.tagInBrowse')}
              </Button>
            </div>
          </div>
        }
      />
    </Page>
  )
}

function PhoneTopics({ counts, filter }: { counts: TopicCounts; filter: TopicFilter }) {
  const t = useT()
  const run = useRun()
  const tree = useQuery('topic.tree.get', {})
  const [text, setText] = useState('')
  const [trail, setTrail] = useState<TreeNode[]>([])
  const needle = text.trim()
  const open = (topicId: string) => run('nav.topic.open', { topicId })
  const recent = (useQuery('topic.list', { sort: 'studied' }) ?? [])
    .filter((topic) => topic.lastStudied !== null)
    .slice(0, 2)
  // A topic whose subtopics have material stays under "With material": it leads to them.
  const parent = trail.length > 0 && tree ? findInTree(tree, trail.at(-1)!.id) : undefined
  const level = parent ? parent.children : (tree ?? [])
  const levelShown = level.filter(
    (node) => filter === 'all' || (filter === 'with') === withMaterial(node),
  )
  const matches = useQuery('topic.list', needle ? { filter, query: needle } : null) ?? []
  const library = (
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
            node.children.length > 0 ? setTrail((current) => [...current, node]) : open(node.id),
        }
      })}
      empty={t('topics.noMatch')}
    />
  )

  return (
    <Page layout="phone" gap="tight" top="tight">
      <PageHeader
        title={t('screen.topics')}
        aside={
          <IconButton
            label={t('newTopic.title')}
            size="lg"
            shape="round"
            tone="normal"
            onClick={() => run('ui.newTopic.open')}
          >
            <Plus className="size-5" />
          </IconButton>
        }
      />
      <FilterField
        value={text}
        onChange={setText}
        label={t('topics.filter')}
        placeholder={t('topics.filter')}
        frame="soft"
      />
      <FilterTabs counts={counts} filter={filter} />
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
            <Section title={t('topics.continue')} heading="label">
              <PanelGrid cols={2} gap={3}>
                {recent.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 text-start"
                    onClick={() => open(topic.id)}
                  >
                    <span dir="auto" className="truncate font-mono text-micro text-ink-3">
                      {topic.path}
                    </span>
                    <span dir="auto" className="font-serif text-reading leading-tight">
                      {topic.title ?? topicName(topic.path)}
                    </span>
                    <MasteryBar mastery={topic.mastery} className="mt-auto" />
                  </button>
                ))}
              </PanelGrid>
            </Section>
          )}
          {parent ? (
            <section className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <BackLink
                  label={trail.length > 1 ? topicName(trail.at(-2)!.path) : t('topics.library')}
                  onBack={() => setTrail((current) => current.slice(0, -1))}
                />
                <button
                  type="button"
                  dir="auto"
                  className="ms-auto font-mono text-ui text-brand-text"
                  onClick={() => open(parent.id)}
                >
                  {t('topics.openTopic', { topic: parent.name })}
                </button>
              </div>
              {library}
            </section>
          ) : (
            <Section title={t('topics.library')} heading="label">
              {library}
            </Section>
          )}
        </>
      )}
    </Page>
  )
}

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
  if (rows.length === 0) return <EmptyNote>{empty}</EmptyNote>
  return (
    <Panel as="ul" clip="hidden">
      {rows.map((row) => (
        <TopicRow
          key={row.id}
          name={row.name}
          detail={row.detail}
          {...(row.dot ? { dot: row.dot } : {})}
          mastery={row.mastery}
          onOpen={row.onOpen}
        />
      ))}
    </Panel>
  )
}
