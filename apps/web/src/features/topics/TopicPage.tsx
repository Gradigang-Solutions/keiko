import { queryTerm, STRUGGLING_LAPSES, topicName } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Input } from '@keiko/ui-web/components/input'
import { cn } from '@keiko/ui-web/lib/utils'
import { AlignLeft, Pencil, Plus, Sparkle, Upload } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField } from '@/components/markdownField/MarkdownField'
import { reportFailure, useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery, useQueryOrNull } from '@/lib/read'
import { NotFound } from '@/components/page/NotFound'
import { IconButton } from '@/components/buttons/IconButton'
import { AskAiButton } from '@/components/buttons/AskAiButton'
import { TextLink } from '@/components/buttons/TextLink'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { Metric } from '@/components/figures/Metric'
import { MetricStrip } from '@/components/figures/MetricStrip'
import { StackedMeter } from '@/components/figures/StackedMeter'
import { FormField } from '@/components/forms/FormField'
import { HeaderBar } from '@/components/page/HeaderBar'
import { Page } from '@/components/page/Page'
import { Panel } from '@/components/panel/Panel'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelRow } from '@/components/panel/PanelRow'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { Section } from '@/components/panel/Section'
import { ListRow } from '@/components/rows/ListRow'
import { DataTable } from '@/components/table/DataTable'
import { NumberCell } from '@/components/table/NumberCell'
import { TableHead } from '@/components/table/TableHead'
import { TopicChip } from '@/components/topics/TopicChip'
import { type Peek, SidePanel, SidePanelToggle, usePeek } from '@/components/SidePanel'
import { saveView, useView } from '@/lib/views'
import {
  AddLinkForm,
  DocumentCards,
  ImageFigure,
  LinkRows,
  MATERIAL_TYPES,
  type MaterialItem,
  useAddMaterial,
  useMaterial,
  useDraftMaterial,
} from './Material'
import { PinToggle, TopicMenu } from './TopicMenu'
import { TopicTree } from './TopicTree'
import { masteryTone } from '@/components/Topic'
import { DropZone } from '@/components/DropZone'
import { questionOf } from '@/lib/cards'
import { useStatus } from '@/components/cardStatus'
import { DeckTile } from '@/components/DeckTile'
import { BarSeries } from '@/components/Series'
import { PhoneTopic } from './PhoneTopic'
import { metaLine } from '@/lib/i18n/metaLine'

export type Topic = NonNullable<ReturnType<typeof useTopic>>

function useTopic(topicId: string) {
  return useQueryOrNull('topic.get', { topicId }, [useMinute()])
}

interface TreePanel {
  open: boolean
  width: number
  peek: Peek
}

export function useSidePanel(): TreePanel {
  const open = useView('topic.sidePanel')
  const width = useView('topic.sidePanelWidth')
  const peek = usePeek()
  useUiAction('sidePanel.set', ({ open: wanted }) => {
    const next = wanted ?? !open
    if (next) peek.hide()
    else peek.rest()
    saveView('topic.sidePanel', next)
  })
  return { open, width, peek }
}

export function TopicTreePanel({
  currentId,
  panel,
  className,
}: {
  currentId: string
  panel: TreePanel
  className?: string
}) {
  const t = useT()
  const run = useRun()
  return (
    <SidePanel
      open={panel.open}
      width={panel.width}
      title={t('screen.topics')}
      toggleLabel={t('topic.showTree')}
      resizeLabel={t('topic.resizeTree')}
      onResize={(next) => saveView('topic.sidePanelWidth', next)}
      peek={panel.peek}
      toggleInPage
      {...(className ? { className } : {})}
      actions={
        <IconButton
          label={t('newTopic.title')}
          inkOnHover
          onClick={() => run('ui.newTopic.open', { parentId: currentId })}
        >
          <Plus />
        </IconButton>
      }
    >
      <TopicTree currentId={currentId} onOpen={panel.peek.hide} />
    </SidePanel>
  )
}

export function TopicPage({ topicId }: { topicId: string }) {
  const phone = usePhone()
  const topic = useTopic(topicId)
  const panel = useSidePanel()
  const t = useT()
  if (topic === undefined) return null
  if (topic === null) return <NotFound title="screen.notFound" />
  if (phone) return <PhoneTopic topic={topic} />
  return (
    <div className="flex min-h-full shrink-0">
      <TopicTreePanel
        currentId={topic.id}
        panel={panel}
        className="sticky top-0 h-dvh self-start"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar edge="top" border sticky className={cn(!panel.open && 'ps-2')}>
          {!panel.open && <SidePanelToggle label={t('topic.showTree')} peek={panel.peek} />}
          <TopicMeta topic={topic} />
        </HeaderBar>
        <Page layout="wide">
          <TopicHeader topic={topic} meta={false} />
          <StatsStrip topic={topic} />
          <PanelRow align="start" gap={6}>
            <PanelColumn grow={2} basis={560} gap={8}>
              <Summary topic={topic} />
              <MaterialSections topicId={topic.id} />
              <TopicCards topic={topic} />
            </PanelColumn>
            <PanelColumn basis={300} gap={4}>
              <WeakSpots topic={topic} />
              <InDecks topic={topic} />
              <ReviewBars topicId={topic.id} />
            </PanelColumn>
          </PanelRow>
        </Page>
      </div>
    </div>
  )
}

function TopicMeta({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const format = useFormat()
  return (
    <>
      <TopicChip path={topic.path} surface />
      <PinToggle topic={topic} className="size-7 [&_svg]:size-3.5" />
      {!phone && <TopicMenu topic={topic} />}
      <span className="min-w-0 truncate text-ui text-ink-4">
        {metaLine([
          ...(topic.subtopics.length > 0
            ? [t('topic.subtopicCount', { count: topic.subtopics.length })]
            : []),
          t('topic.updated', { when: format.daysAgo(topic.updatedAt, Date.now()) }),
        ])}
      </span>
    </>
  )
}

export function TopicHeader({
  topic,
  phone = false,
  meta = true,
  actions,
}: {
  topic: Topic
  phone?: boolean
  meta?: boolean
  actions?: ReactNode
}) {
  const t = useT()
  const [editing, setEditing] = useState(false)
  return (
    <header className="flex flex-col gap-3">
      {meta && (
        <div className="flex flex-wrap items-center gap-2">
          <TopicMeta topic={topic} phone={phone} />
          {actions && <div className="ms-auto flex items-center">{actions}</div>}
        </div>
      )}
      <div className="group flex items-start gap-2">
        <h1 dir="auto" className="font-serif text-display leading-[1.1] tracking-heading">
          {topic.title ?? topicName(topic.path)}
        </h1>
        <IconButton
          label={t('topic.editDetails')}
          size="sm"
          reveal="hover"
          className="mt-2"
          onClick={() => setEditing(true)}
        >
          <Pencil className="size-3.5" />
        </IconButton>
      </div>
      {topic.description && (
        <p
          dir="auto"
          className={cn(
            'max-w-[720px] font-serif text-ink-2',
            phone ? 'text-reading leading-prose' : 'text-reading leading-prose',
          )}
        >
          {topic.description}
        </p>
      )}
      <DetailsDialog topic={topic} open={editing} onClose={() => setEditing(false)} />
    </header>
  )
}

function DetailsDialog({
  topic,
  open,
  onClose,
}: {
  topic: Topic
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const titleId = useId()
  const descriptionId = useId()
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      onOpen={() => {
        setTitle(topic.title ?? '')
        setDescription(topic.description ?? '')
      }}
      title={t('topic.editDetails')}
      submitLabel={t('editor.save')}
      onSubmit={() =>
        void bus
          .execute('topic.update', {
            topicId: topic.id,
            // Empty clears it.
            title,
            description,
          })
          .then(onClose)
          .catch((error: unknown) => reportFailure(t, error))
      }
    >
      <FormField label={t('newTopic.displayTitle')} htmlFor={titleId}>
        <Input
          id={titleId}
          dir="auto"
          className="font-serif text-reading text-ink-1"
          value={title}
          placeholder={topicName(topic.path)}
          onChange={(event) => setTitle(event.target.value)}
        />
      </FormField>
      <FormField label={t('topic.description')} htmlFor={descriptionId}>
        <textarea
          id={descriptionId}
          dir="auto"
          rows={3}
          className="rounded-md border border-line bg-surface px-3 py-2 text-body text-ink-1 outline-none focus:border-brand/60"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </FormField>
    </FormDialog>
  )
}

export function StatsStrip({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const format = useFormat()
  const scope = { topicId: topic.id }
  // Null: the topic just went (merged, deleted) and the page is leaving.
  const month = useQueryOrNull('stats.summary.get', { range: '1m', scope })
  const ever = useQueryOrNull('stats.summary.get', { range: 'all', scope })
  const goal = useQuery('settings.get', { section: 'review' })?.['review.retention']
  const tone = masteryTone(topic.mastery)
  const change = topic.mastery - topic.masteryWeekAgo
  const cells: { label: string; value: ReactNode; detail: ReactNode; wide?: boolean }[] = [
    {
      label: t('topic.mastery'),
      value:
        topic.cards === 0 ? (
          '–'
        ) : (
          <span className="flex items-baseline gap-2">
            <span className={tone.text}>{format.percent(topic.mastery / 100)}</span>
            {change !== 0 && (
              <span className="text-ui font-normal text-ink-4">
                {t('topic.masteryWeek', { change: `${change > 0 ? '+' : '−'}${Math.abs(change)}` })}
              </span>
            )}
          </span>
        ),
      detail: phone ? null : <MasteryStates states={topic.states} />,
      wide: true,
    },
    {
      label: t('topic.retention'),
      value: month?.retention == null ? '–' : format.percent(month.retention),
      detail:
        goal === undefined
          ? null
          : t('topic.retentionGoal', { goal: format.percent(goal as number) }),
    },
    {
      label: t('topic.cards'),
      value: format.number(topic.cards),
      detail: t('topic.inDecks', { count: topic.decks.length }),
    },
    {
      label: t('topic.dueToday'),
      value: format.number(topic.due),
      detail: t('topic.informational'),
    },
    {
      label: t('topic.timeStudied'),
      value: ever ? format.duration(ever.minutes * 60_000) : '–',
      detail: t('topic.allTime'),
    },
  ]
  if (phone) {
    return (
      <div className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1">
        {cells.map((cell) => (
          <div
            key={cell.label}
            className="flex w-[132px] shrink-0 snap-start flex-col gap-1 rounded-xl border border-line bg-surface p-3"
          >
            <span className="text-meta text-ink-3">{cell.label}</span>
            <span className="text-title font-semibold">{cell.value}</span>
            <span className="truncate text-caption text-ink-4">{cell.detail}</span>
          </div>
        ))}
      </div>
    )
  }
  return (
    <MetricStrip>
      {cells.map((cell) => (
        <Metric
          key={cell.label}
          label={cell.label}
          value={cell.value}
          detail={cell.detail}
          className={cn(cell.wide && 'min-w-[260px]! flex-[2_1_260px]!')}
        />
      ))}
    </MetricStrip>
  )
}

function MasteryStates({ states }: { states: Topic['states'] }) {
  const t = useT()
  const format = useFormat()
  const parts = [
    { key: 'mature', value: states.mature, className: 'bg-green' },
    { key: 'young', value: states.young, className: 'bg-green/45' },
    { key: 'learning', value: states.learning, className: 'bg-amber' },
    { key: 'new', value: states.new, className: 'bg-brand' },
  ] as const
  return (
    <span className="flex flex-col gap-1.5 pt-1">
      <StackedMeter segments={parts} />
      <span className="flex flex-wrap gap-x-3 text-caption text-ink-3">
        {parts.map(({ key, value: count }) => (
          <span key={key}>
            {t(`topic.state.${key}`)} {format.number(count)}
          </span>
        ))}
      </span>
    </span>
  )
}

export function Summary({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const [draft, setDraft] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const drafting = useDraftMaterial()
  const save = () => {
    if (draft === null) return
    bus
      .execute('topic.summary.update', { topicId: topic.id, markdown: draft })
      .then(() => setDraft(null))
      .catch((error: unknown) => reportFailure(t, error))
  }
  return (
    <Section
      title={t('topic.summary')}
      note={
        draft === null &&
        topic.summary && (
          <span className="flex items-center gap-1.5 text-meta text-ink-4">
            {topic.summaryDrafted ? (
              <>
                <Sparkle className="size-3 text-brand-text" />
                {t('material.drafted')}
              </>
            ) : (
              <>
                <AlignLeft className="size-3" />
                {t('material.note')}
              </>
            )}
          </span>
        )
      }
      end={
        draft === null && (
          <div className="flex gap-2">
            {!topic.summary && drafting && (
              <AskAiButton onClick={() => drafting(topic.id)}>{t('topic.draftWithAi')}</AskAiButton>
            )}
            <Button variant="outline" size="sm" onClick={() => setDraft(topic.summary ?? '')}>
              <Pencil />
              {topic.summary ? t('topic.edit') : t('topic.writeSummary')}
            </Button>
          </div>
        )
      }
    >
      {draft !== null ? (
        <div className="flex flex-col gap-3">
          <MarkdownField
            label={t('topic.summary')}
            value={draft}
            onChange={setDraft}
            defaultMode={phone ? 'write' : 'split'}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDraft(null)}>
              {t('dialog.cancel')}
            </Button>
            <Button onClick={save}>{t('editor.save')}</Button>
          </div>
        </div>
      ) : topic.summary ? (
        <Panel pad="normal">
          <div className="mx-auto max-w-review">
            <MarkdownView source={topic.summary} clamp={phone && !full} />
            {phone && !full && (
              <TextLink className="mt-2" onClick={() => setFull(true)}>
                {t('topic.readFull')}
              </TextLink>
            )}
          </div>
        </Panel>
      ) : (
        <EmptyNote align="start">{t('topic.noSummary')}</EmptyNote>
      )}
    </Section>
  )
}

function MaterialSections({ topicId }: { topicId: string }) {
  const t = useT()
  const items = useMaterial(topicId)
  const add = useAddMaterial()
  const browse = useRef<HTMLInputElement>(null)
  const [adding, setAdding] = useState(false)
  if (!items) return null
  const of = (...kinds: MaterialItem['kind'][]) => items.filter((m) => kinds.includes(m.kind))
  const documents = of('document', 'note')
  const links = of('link')
  const images = of('image')
  const addFiles = (files: File[]) => void add.addFiles(topicId, files)
  return (
    <>
      <Section
        title={t('topic.documents')}
        count={documents.length}
        end={
          <Button variant="outline" size="sm" onClick={() => browse.current?.click()}>
            <Upload />
            {t('topic.upload')}
            <input
              ref={browse}
              type="file"
              multiple
              accept={MATERIAL_TYPES}
              className="hidden"
              onChange={(event) => {
                addFiles([...(event.target.files ?? [])])
                event.target.value = ''
              }}
            />
          </Button>
        }
      >
        <div className="flex flex-wrap gap-3">
          <DocumentCards items={documents} />
          <DropZone
            accept={MATERIAL_TYPES}
            className="min-w-[240px] flex-[1_1_240px] sm:max-w-xs"
            title={t('topic.dropFiles')}
            detail={t('topic.dropDetail')}
            onFiles={addFiles}
          />
        </div>
      </Section>
      <Section
        title={t('topic.links')}
        count={links.length}
        end={
          !adding &&
          links.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
              {t('material.addLink')}
            </Button>
          )
        }
      >
        {(adding || links.length === 0) && (
          <AddLinkForm onAdd={(url) => add.addLink(topicId, url)} />
        )}
        {links.length > 0 && <LinkRows items={links} />}
      </Section>
      {images.length > 0 && (
        <Section title={t('topic.images')} count={images.length}>
          <div className="flex flex-wrap gap-3">
            {images.map((item) => (
              <ImageFigure key={item.id} item={item} />
            ))}
          </div>
        </Section>
      )}
    </>
  )
}

const LISTED = 5

function TopicCards({ topic }: { topic: Topic }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  const status = useStatus()
  const minute = useMinute()
  const query = queryTerm('tag', topic.path)
  const found = useQuery('card.search', { query, limit: LISTED, sort: { by: 'due' } }, [minute])
  const openBrowse = () => run('nav.browse.open', { query })
  if (!found) return null
  const more = found.total - found.cards.length
  return (
    <Section title={t('topic.cards')} count={found.total}>
      {found.cards.length === 0 ? (
        <EmptyNote align="start">{t('topic.noCards')}</EmptyNote>
      ) : (
        <DataTable>
          <TableHead>
            <tr>
              <th className="px-4 py-2.5 text-start font-medium">{t('browse.column.front')}</th>
              <th className="px-3 py-2.5 text-start font-medium">{t('browse.column.status')}</th>
              <th className="px-3 py-2.5 text-start font-medium">{t('browse.column.due')}</th>
              <th className="px-4 py-2.5 text-end font-medium">{t('browse.column.lapses')}</th>
            </tr>
          </TableHead>
          <tbody>
            {found.cards.map((card) => {
              const shown = status(card)
              return (
                <ListRow
                  as="tr"
                  key={card.id}
                  onClick={() => run('ui.cardEditor.open', { cardId: card.id })}
                >
                  <td dir="auto" className="max-w-0 truncate px-4 py-3 font-serif text-lead">
                    {questionOf(card)}
                  </td>
                  <td className={cn('px-3 py-3', shown.tone)}>{shown.text}</td>
                  <td className="px-3 py-3 text-ink-3">
                    {card.dueInDays === null || card.state === 'new'
                      ? '–'
                      : format.inDays(card.dueInDays)}
                  </td>
                  <NumberCell edge warn={card.lapses >= STRUGGLING_LAPSES} className="text-ink-3">
                    {format.number(card.lapses)}
                  </NumberCell>
                </ListRow>
              )
            })}
            <tr className="cursor-pointer text-brand-text hover:bg-pane" onClick={openBrowse}>
              <td colSpan={4} className="px-4 py-2.5 text-ui">
                <button type="button" className="hover:underline">
                  {more > 0 ? t('topic.moreInBrowse', { count: more }) : t('topic.openInBrowse')}
                </button>
              </td>
            </tr>
          </tbody>
        </DataTable>
      )}
    </Section>
  )
}

function WeakSpots({ topic }: { topic: Topic }) {
  const t = useT()
  const run = useRun()
  const askAi = useAskAi()
  const weak = useQueryOrNull('topic.weakSpots.get', { topicId: topic.id }, [useMinute()])
  if (!weak) return null
  return (
    <Panel as="section" pad="compact">
      <PanelTitle title={t('topic.weakSpots')} hint={t('topic.weakSpotsHint')} size="body" />
      {weak.length === 0 ? (
        <EmptyNote align="start">{t('topic.noWeakSpots')}</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {weak.slice(0, 3).map((spot) => (
            <li key={spot.cardId}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 text-start text-ui hover:underline"
                onClick={() => run('ui.cardEditor.open', { cardId: spot.cardId })}
              >
                <span className="shrink-0 font-mono text-meta text-amber">
                  {t('topic.lapses', { count: spot.again })} {t('review.rating.again')}
                </span>
                <span dir="auto" className="min-w-0 truncate">
                  {questionOf({ id: spot.cardId, front: spot.front })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {askAi && weak.length > 0 && (
        <TextLink className="self-start" onClick={() => askAi.analyzeWeakSpots(topic)}>
          <Sparkle />
          {t('topic.askWhy')}
        </TextLink>
      )}
    </Panel>
  )
}

function InDecks({ topic }: { topic: Topic }) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <Panel as="section" pad="compact">
      <PanelTitle title={t('topic.inDecksTitle')} count={topic.decks.length} size="body" />
      {topic.decks.length === 0 ? (
        <EmptyNote align="start">{t('topic.noDecks')}</EmptyNote>
      ) : (
        <ul className="flex flex-col gap-1">
          {topic.decks.map((deck) => (
            <li key={deck.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 rounded-md py-1 text-start text-ui hover:bg-pane"
                onClick={() => run('nav.deck.open', { deckId: deck.id })}
              >
                <DeckTile deck={deck} size={24} />
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {deck.name}
                </span>
                <span className="font-mono text-meta text-ink-4">{format.number(deck.cards)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function ReviewBars({ topicId }: { topicId: string }) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const heat = useQueryOrNull(
    'stats.heatmap.get',
    { range: '1m', scope: { topicId }, filled: true },
    [minute],
  )
  if (!heat) return null
  const days = heat.map((day) => ({ key: day.date, count: day.count }))
  return (
    <Panel as="section" pad="compact">
      <PanelTitle title={t('topic.reviews')} count={t('topic.last30')} size="body" />
      <BarSeries
        height={64}
        ticks="none"
        minHeight={2}
        color="var(--color-line)"
        colors={days.map((_day, i) => (i >= 23 ? 'var(--color-brand)' : 'var(--color-line)'))}
        points={days.map((day) => {
          const label = format.day(day.key, { day: 'numeric', month: 'short' })
          return {
            label,
            value: day.count,
            tooltip: `${label}: ${t('stats.reviewsCount', { count: day.count })}`,
          }
        })}
      />
    </Panel>
  )
}
