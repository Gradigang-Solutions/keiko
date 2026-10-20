import { TOPIC_SEPARATOR, topicName } from '@keiko/core'
import { renderMarkdown } from '@keiko/markdown'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { Input } from '@keiko/ui-web/components/input'
import { Popover, PopoverContent, PopoverTrigger } from '@keiko/ui-web/components/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@keiko/ui-web/components/tooltip'
import { cn } from 'cn'
import { AlignLeft, ChevronRight, Hash, Info, Pencil, Plus, Sparkle, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useUiAction } from '@/lib/actions'
import { useAskAi } from '@/lib/askAi'
import { useDevice } from '@/lib/deviceContext'
import { MarkdownField } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery, useQueryOrNull } from '@/lib/read'
import { Placeholder } from '@/components/Placeholder'
import { SidePanel } from '@/components/SidePanel'
import { saveView, useView } from '@/lib/views'
import {
  AddLinkForm,
  DocumentCards,
  ImageFigure,
  LinkRows,
  MATERIAL_TYPES,
  type MaterialItem,
  Section,
  useAddMaterial,
  useMaterial,
  useDraftMaterial,
} from './Material'
import { PinToggle, TopicMenu } from './TopicMenu'
import { TopicTree } from './TopicTree'
import { MasteryBar, masteryTone, TopicDot } from '@/components/Topic'
import { DropZone } from '@/components/DropZone'
import { PhoneBar } from '@/components/PhoneBar'
import { questionOf } from '@/lib/cards'
import { useStatus } from '@/components/cardStatus'
import { DeckTile } from '@/components/DeckTile'
import { BarSeries } from '@/components/Series'

type Topic = NonNullable<ReturnType<typeof useTopic>>

function useTopic(topicId: string) {
  return useQueryOrNull('topic.get', { topicId }, [useMinute()])
}

/** The side panel (the tree) beside a topic or its document: shown, hidden or toggled, resized. */
export function useSidePanel(): { open: boolean; width: number } {
  const open = useView('topic.sidePanel')
  const width = useView('topic.sidePanelWidth')
  useUiAction('sidePanel.set', ({ open: wanted }) => saveView('topic.sidePanel', wanted ?? !open))
  useUiAction('sidePanel.resize', ({ width: next }) => saveView('topic.sidePanelWidth', next))
  return { open, width }
}

/** The library's tree beside a topic or its document, with New topic (under the one shown). */
export function TopicTreePanel({
  currentId,
  panel,
  className,
}: {
  currentId: string
  panel: { open: boolean; width: number }
  className?: string
}) {
  const t = useT()
  const { bus } = useDevice()
  return (
    <SidePanel
      open={panel.open}
      width={panel.width}
      title={t('screen.topics')}
      toggleLabel={t('topic.showTree')}
      resizeLabel={t('topic.resizeTree')}
      wideOnly
      {...(className ? { className } : {})}
      actions={
        <button
          type="button"
          aria-label={t('newTopic.title')}
          title={t('newTopic.title')}
          className="flex size-8 items-center justify-center rounded-md text-ink-3 hover:bg-pane hover:text-ink-1"
          onClick={() =>
            void bus.execute('ui.newTopic.open', { parentId: currentId }).catch(console.error)
          }
        >
          <Plus className="size-4" />
        </button>
      }
    >
      <TopicTree currentId={currentId} />
    </SidePanel>
  )
}

/**
 * A topic's page (04): what it gathers (summary, documents, links, images), its cards, and how
 * well it's known, beside the library's tree; on a phone (M05), one column, the tree a sheet.
 */
export function TopicPage({ topicId }: { topicId: string }) {
  const phone = usePhone()
  const topic = useTopic(topicId)
  const panel = useSidePanel()
  if (topic === undefined) return null
  if (topic === null) return <Placeholder title="screen.notFound" />
  if (phone) return <PhoneTopic topic={topic} />
  return (
    <div className="flex min-h-full shrink-0">
      <TopicTreePanel
        currentId={topic.id}
        panel={panel}
        className="sticky top-0 h-dvh self-start"
      />
      <div
        className={cn(
          'mx-auto flex w-full max-w-content min-w-0 flex-col gap-6 px-7 pt-7 pb-7',
          // Room under the tree's toggle, floating at the top-start corner.
          !panel.open && 'lg:pt-16',
        )}
      >
        <TopicHeader topic={topic} />
        <StatsStrip topic={topic} />
        <div className="flex flex-wrap items-start gap-6">
          <div className="flex min-w-0 flex-[2_1_560px] flex-col gap-8">
            <Summary topic={topic} />
            <MaterialSections topicId={topic.id} />
            <TopicCards topic={topic} />
          </div>
          <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
            <WeakSpots topic={topic} />
            <InDecks topic={topic} />
            <ReviewBars topicId={topic.id} />
          </div>
        </div>
      </div>
    </div>
  )
}

function TopicHeader({
  topic,
  phone = false,
  actions,
}: {
  topic: Topic
  phone?: boolean
  /** At the end of its first row (a phone's tree and menu). */
  actions?: ReactNode
}) {
  const t = useT()
  const format = useFormat()
  const [editing, setEditing] = useState(false)
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-md border border-line bg-surface px-2 py-0.5">
          <TopicDot path={topic.path} />
          <span dir="auto" className="font-mono text-[12px]">
            {topic.path}
          </span>
        </span>
        <PinToggle topic={topic} className="size-7 [&_svg]:size-3.5" />
        {!phone && <TopicMenu topic={topic} />}
        <span className="text-[12.5px] text-ink-4">
          {[
            ...(topic.subtopics.length > 0
              ? [t('topic.subtopicCount', { count: topic.subtopics.length })]
              : []),
            t('topic.updated', { when: format.daysAgo(topic.updatedAt, Date.now()) }),
          ].join(' · ')}
        </span>
        {actions && <div className="ms-auto flex items-center">{actions}</div>}
      </div>
      <div className="group flex items-start gap-2">
        <h1
          dir="auto"
          className={cn(
            'font-serif leading-[1.1] tracking-[-0.01em]',
            phone ? 'text-[32px]' : 'text-[42px]',
          )}
        >
          {topic.title ?? topicName(topic.path)}
        </h1>
        <button
          type="button"
          aria-label={t('topic.editDetails')}
          className="mt-2 flex size-7 shrink-0 items-center justify-center rounded-md text-ink-4 opacity-0 group-hover:opacity-100 hover:bg-pane focus-visible:opacity-100 max-sm:opacity-100"
          onClick={() => setEditing(true)}
        >
          <Pencil className="size-3.5" />
        </button>
      </div>
      {topic.description && (
        <p
          dir="auto"
          className={cn(
            'max-w-[720px] font-serif text-ink-2',
            phone ? 'text-[16.5px] leading-[1.55]' : 'text-[18px] leading-[1.55]',
          )}
        >
          {topic.description}
        </p>
      )}
      <DetailsDialog topic={topic} open={editing} onClose={() => setEditing(false)} />
    </header>
  )
}

/** Title and description (`topic.update`). */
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
  return (
    <Dialog
      open={open}
      onOpenChange={(on) => {
        if (!on) onClose()
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        onOpenAutoFocus={() => {
          setTitle(topic.title ?? '')
          setDescription(topic.description ?? '')
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('topic.editDetails')}</DialogTitle>
          <DialogDescription className="sr-only">{t('topic.editDetails')}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            bus
              .execute('topic.update', {
                topicId: topic.id,
                // Empty clears it.
                title,
                description,
              })
              .then(onClose)
              .catch((error: unknown) => reportFailure(t, error))
          }}
        >
          <label className="flex flex-col gap-1.5 text-[12px] text-ink-4">
            {t('newTopic.displayTitle')}
            <Input
              dir="auto"
              className="font-serif text-[16px] text-ink-1"
              value={title}
              placeholder={topicName(topic.path)}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] text-ink-4">
            {t('topic.description')}
            <textarea
              dir="auto"
              rows={3}
              className="rounded-md border border-line bg-surface px-3 py-2 text-[14px] text-ink-1 outline-none focus:border-brand/60"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {t('dialog.cancel')}
            </Button>
            <Button type="submit">{t('editor.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Mastery, retention, cards, due today, time studied (05 §5); on a phone, chips in a row. */
function StatsStrip({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const format = useFormat()
  const scope = { topicId: topic.id }
  // Or null: the topic just went (merged, deleted) and the page is leaving.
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
              <span className="text-[12.5px] font-normal text-ink-4">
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
            <span className="text-[12px] text-ink-3">{cell.label}</span>
            <span className="text-[22px] font-semibold">{cell.value}</span>
            <span className="truncate text-[11.5px] text-ink-4">{cell.detail}</span>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap rounded-xl border border-line bg-surface">
      {cells.map((cell) => (
        <div
          key={cell.label}
          className={cn(
            'flex min-w-[150px] flex-[1_1_150px] flex-col gap-1 border-e border-line-soft px-4 py-4 last:border-e-0',
            cell.wide && 'min-w-[260px] flex-[2_1_260px]',
          )}
        >
          <span className="text-[12.5px] text-ink-3">{cell.label}</span>
          <span className="text-[24px] font-semibold tracking-[-0.01em]">{cell.value}</span>
          <span className="text-[12px] text-ink-4">{cell.detail}</span>
        </div>
      ))}
    </div>
  )
}

/** The stacked bar under mastery: mature, young, learning, new. */
function MasteryStates({ states }: { states: Topic['states'] }) {
  const t = useT()
  const format = useFormat()
  const total = states.mature + states.young + states.learning + states.new
  const parts = [
    ['mature', states.mature, 'bg-green'],
    ['young', states.young, 'bg-green/45'],
    ['learning', states.learning, 'bg-amber'],
    ['new', states.new, 'bg-brand'],
  ] as const
  return (
    <span className="flex flex-col gap-1.5 pt-1">
      <span className="flex h-1.5 gap-0.5 overflow-hidden rounded-sm bg-line-soft">
        {total > 0 &&
          parts.map(([key, count, color]) =>
            count > 0 ? (
              <span key={key} className={color} style={{ flexGrow: count, flexBasis: 0 }} />
            ) : null,
          )}
      </span>
      <span className="flex flex-wrap gap-x-3 text-[11.5px] text-ink-3">
        {parts.map(([key, count]) => (
          <span key={key}>
            {t(`topic.state.${key}`)} {format.number(count)}
          </span>
        ))}
      </span>
    </span>
  )
}

/** The summary note: rendered, edited in place with the Markdown field. */
function Summary({ topic, phone = false }: { topic: Topic; phone?: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const [draft, setDraft] = useState<string | null>(null)
  const [full, setFull] = useState(false)
  const drafting = useDraftMaterial()
  const html = useMemo(() => (topic.summary ? renderMarkdown(topic.summary) : ''), [topic.summary])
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
          <span className="flex items-center gap-1.5 text-[12px] text-ink-4">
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
      action={
        draft === null && (
          <div className="flex gap-2">
            {!topic.summary && drafting && (
              <Button
                variant="secondary"
                size="sm"
                className="gap-1.5 bg-brand-soft text-brand-text hover:bg-brand-soft/80"
                onClick={() => drafting(topic.id)}
              >
                <Sparkle />
                {t('topic.draftWithAi')}
              </Button>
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
        <div className="rounded-xl border border-line bg-surface px-6 py-5">
          <div className="mx-auto max-w-[640px]">
            <div
              dir="auto"
              className={cn(
                'card-face font-serif text-[17px] leading-[1.6]',
                phone && !full && 'line-clamp-5',
              )}
              // Card faces are centred (card.css, outside Tailwind's layers): a summary reads from
              // the start.
              style={{ textAlign: 'start' }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
            {phone && !full && (
              <button
                type="button"
                className="mt-2 text-[14px] text-brand-text"
                onClick={() => setFull(true)}
              >
                {t('topic.readFull')}
              </button>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[13.5px] text-ink-4">{t('topic.noSummary')}</p>
      )}
    </Section>
  )
}

/** Documents (and notes), links and images, each with its way to add more. */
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
        action={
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
            className="min-w-[240px] flex-[1_1_240px] sm:max-w-[320px]"
            title={t('topic.dropFiles')}
            detail={t('topic.dropDetail')}
            onFiles={addFiles}
          />
        </div>
      </Section>
      <Section
        title={t('topic.links')}
        count={links.length}
        action={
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

/** How many of a topic's cards the page lists, the soonest due first; Browse has them all. */
const LISTED = 5

/**
 * The topic's first cards (its subtopics' included), then a last row to all of them in Browse
 * ("33 more in Browse").
 */
function TopicCards({ topic }: { topic: Topic }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const status = useStatus()
  const minute = useMinute()
  const query = `tag:${topic.path}`
  const found = useQuery('card.search', { query, limit: LISTED, sort: { by: 'due' } }, [minute])
  const openBrowse = () => void bus.execute('nav.browse.open', { query }).catch(console.error)
  if (!found) return null
  const more = found.total - found.cards.length
  return (
    <Section title={t('topic.cards')} count={found.total}>
      {found.cards.length === 0 ? (
        <p className="text-[13.5px] text-ink-4">{t('topic.noCards')}</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-surface">
          <table className="w-full text-[13px]">
            <thead className="border-b border-line-soft text-[11.5px] text-ink-4">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{t('browse.column.front')}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t('browse.column.status')}</th>
                <th className="px-3 py-2.5 text-start font-medium">{t('browse.column.due')}</th>
                <th className="px-4 py-2.5 text-end font-medium">{t('browse.column.lapses')}</th>
              </tr>
            </thead>
            <tbody>
              {found.cards.map((card) => {
                const shown = status(card)
                return (
                  <tr
                    key={card.id}
                    className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-pane"
                    onClick={() =>
                      void bus
                        .execute('ui.cardEditor.open', { cardId: card.id })
                        .catch(console.error)
                    }
                  >
                    <td dir="auto" className="max-w-0 truncate px-4 py-3 font-serif text-[15px]">
                      {questionOf(card)}
                    </td>
                    <td className={cn('px-3 py-3', shown.tone)}>{shown.text}</td>
                    <td className="px-3 py-3 text-ink-3">
                      {card.due === null || card.state === 'new'
                        ? '–'
                        : format.daysAgo(card.due, minute * 60_000)}
                    </td>
                    <td
                      className={cn(
                        'px-4 py-3 text-end font-mono',
                        card.lapses >= 3 ? 'text-amber' : 'text-ink-3',
                      )}
                    >
                      {format.number(card.lapses)}
                    </td>
                  </tr>
                )
              })}
              <tr className="cursor-pointer text-brand-text hover:bg-pane" onClick={openBrowse}>
                <td colSpan={4} className="px-4 py-2.5 text-[12.5px]">
                  <button type="button" className="hover:underline">
                    {more > 0 ? t('topic.moreInBrowse', { count: more }) : t('topic.openInBrowse')}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

/**
 * The cards most often forgotten in the last 30 days (05 §7), and Ask AI why while AI is on: an
 * Ask AI chat on why they fail (`ai.topic.analyze`).
 */
function WeakSpots({ topic }: { topic: Topic }) {
  const t = useT()
  const { bus } = useDevice()
  const askAi = useAskAi()
  const weak = useQueryOrNull('topic.weakSpots.get', { topicId: topic.id }, [useMinute()])
  if (!weak) return null
  return (
    <RailCard title={t('topic.weakSpots')} hint={t('topic.weakSpotsHint')}>
      {weak.length === 0 ? (
        <p className="text-[13px] text-ink-4">{t('topic.noWeakSpots')}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {weak.slice(0, 3).map((spot) => (
            <li key={spot.cardId}>
              <button
                type="button"
                className="flex w-full items-baseline gap-2 text-start text-[13px] hover:underline"
                onClick={() =>
                  void bus
                    .execute('ui.cardEditor.open', { cardId: spot.cardId })
                    .catch(console.error)
                }
              >
                <span className="shrink-0 font-mono text-[12px] text-amber">
                  {t('topic.lapses', { count: spot.lapses })} {t('review.rating.again')}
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
        <button
          type="button"
          className="flex items-center gap-1.5 self-start text-[13px] font-medium text-brand-text hover:underline [&_svg]:size-3.5"
          onClick={() => askAi.analyzeWeakSpots(topic)}
        >
          <Sparkle />
          {t('topic.askWhy')}
        </button>
      )}
    </RailCard>
  )
}

function InDecks({ topic }: { topic: Topic }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  return (
    <RailCard title={t('topic.inDecksTitle')} count={topic.decks.length}>
      {topic.decks.length === 0 ? (
        <p className="text-[13px] text-ink-4">{t('topic.noDecks')}</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {topic.decks.map((deck) => (
            <li key={deck.id}>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 rounded-md py-1 text-start text-[13px] hover:bg-pane"
                onClick={() =>
                  void bus.execute('nav.deck.open', { deckId: deck.id }).catch(console.error)
                }
              >
                <DeckTile deck={deck} size={24} />
                <span dir="auto" className="min-w-0 flex-1 truncate">
                  {deck.name}
                </span>
                <span className="font-mono text-[12px] text-ink-4">
                  {format.number(deck.cards)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </RailCard>
  )
}

/** Reviews of the topic's cards per day over the last 30, the last week in the accent. */
function ReviewBars({ topicId }: { topicId: string }) {
  const t = useT()
  const format = useFormat()
  const minute = useMinute()
  const heat = useQueryOrNull('stats.heatmap.get', { range: '1m', scope: { topicId } }, [minute])
  if (!heat) return null
  const counts = new Map(heat.map((day) => [day.date, day.count]))
  // The last 30 days, by the local calendar (the query's days are study days, near enough).
  const days = Array.from({ length: 30 }, (_, i) => {
    const date = new Date(minute * 60_000)
    date.setDate(date.getDate() - (29 - i))
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return { key, count: counts.get(key) ?? 0 }
  })
  return (
    <RailCard title={t('topic.reviews')} count={t('topic.last30')}>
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
    </RailCard>
  )
}

function RailCard({
  title,
  count,
  hint,
  children,
}: {
  title: string
  count?: number | string
  /** What it's based on, behind an info mark beside the title. */
  hint?: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2">
        <h2 className="text-[14px] font-semibold">{title}</h2>
        {count !== undefined && <span className="text-[12px] text-ink-4">{count}</span>}
        {hint && <InfoHint label={title} text={hint} />}
      </div>
      {children}
    </section>
  )
}

/** M05: back to the parent topic, the tree as a sheet, then one column. */
function PhoneTopic({ topic }: { topic: Topic }) {
  const t = useT()
  const { bus } = useDevice()
  const items = useMaterial(topic.id)
  const topics = useQuery('topic.list', { sort: 'name' })
  const [tree, setTree] = useState(false)
  const parentPath = topic.path.includes(TOPIC_SEPARATOR)
    ? topic.path.slice(0, topic.path.lastIndexOf(TOPIC_SEPARATOR))
    : null
  const parent = parentPath ? topics?.find((other) => other.path === parentPath) : undefined
  const add = useAddMaterial()
  const browse = useRef<HTMLInputElement>(null)
  return (
    <div className="flex flex-col gap-5 px-4 pt-1 pb-4">
      <PhoneBar
        back={{
          label: parent ? topicName(parent.path) : t('screen.topics'),
          onBack: () =>
            void (
              parent
                ? bus.execute('nav.topic.open', { topicId: parent.id })
                : bus.execute('nav.topics.open')
            ).catch(console.error),
        }}
      />
      <TopicHeader
        topic={topic}
        phone
        actions={
          <>
            <button
              type="button"
              aria-label={t('topic.showTree')}
              className="flex size-8 items-center justify-center rounded-full text-ink-2 hover:bg-pane"
              onClick={() => setTree(true)}
            >
              <Hash className="size-4.5" />
            </button>
            <TopicMenu topic={topic} />
          </>
        }
      />
      <StatsStrip topic={topic} phone />
      {topic.subtopics.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 text-[12px] font-medium tracking-[0.04em] text-ink-4 uppercase">
            {t('topic.subtopics')}
          </h2>
          <ul className="overflow-hidden rounded-xl border border-line bg-surface">
            {topic.subtopics.map((sub) => (
              <li key={sub.id} className="border-b border-line-soft last:border-0">
                <button
                  type="button"
                  className="flex w-full items-center gap-3 px-4 py-3 text-start"
                  onClick={() =>
                    void bus.execute('nav.topic.open', { topicId: sub.id }).catch(console.error)
                  }
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span dir="auto" className="truncate font-mono text-[14px]">
                      {topicName(sub.path)}
                    </span>
                    <span className="text-[12.5px] text-ink-4">
                      {[
                        t('home.cards', { count: sub.cards }),
                        ...(sub.hasMaterial ? [t('topics.hasMaterial')] : []),
                      ].join(' · ')}
                    </span>
                  </span>
                  <MasteryBar mastery={sub.mastery} className="w-[96px]" />
                  <ChevronRight className="size-4 shrink-0 text-ink-4 rtl:-scale-x-100" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Summary topic={topic} phone />
      <Section
        title={t('topic.material')}
        action={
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
                void add.addFiles(topic.id, [...(event.target.files ?? [])])
                event.target.value = ''
              }}
            />
          </Button>
        }
      >
        {items && items.filter((m) => m.kind !== 'link').length > 0 && (
          <div className="flex flex-col gap-2">
            <DocumentCards
              items={items.filter((m) => m.kind === 'document' || m.kind === 'note')}
            />
            <div className="flex flex-wrap gap-2">
              {items
                .filter((m) => m.kind === 'image')
                .map((item) => (
                  <ImageFigure key={item.id} item={item} />
                ))}
            </div>
          </div>
        )}
        {items && items.some((m) => m.kind === 'link') && (
          <LinkRows items={items.filter((m) => m.kind === 'link')} />
        )}
        <AddLinkForm onAdd={(url) => add.addLink(topic.id, url)} />
      </Section>
      <button
        type="button"
        className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3.5 text-[14px]"
        onClick={() =>
          void bus.execute('nav.browse.open', { query: `tag:${topic.path}` }).catch(console.error)
        }
      >
        {t('home.cards', { count: topic.cards })}
        <span className="flex items-center gap-1 text-brand-text">
          {t('topic.openInBrowse')}
          <ChevronRight className="size-4 rtl:-scale-x-100" />
        </span>
      </button>
      <Dialog open={tree} onOpenChange={setTree}>
        <DialogContent className="top-auto bottom-0 max-h-[80dvh] translate-y-0 overflow-y-auto rounded-b-none">
          <DialogHeader>
            <DialogTitle>{t('screen.topics')}</DialogTitle>
            <DialogDescription className="sr-only">{t('topic.showTree')}</DialogDescription>
          </DialogHeader>
          <TopicTree currentId={topic.id} onOpen={() => setTree(false)} />
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * An info mark explaining what something is based on: a tooltip under a pointer, a popover a tap
 * opens on a phone (a tooltip never opens on touch).
 */
function InfoHint({ label, text }: { label: string; text: string }) {
  const phone = usePhone()
  const mark = (
    <button
      type="button"
      aria-label={label}
      className="rounded-full text-ink-4 hover:text-ink-2 focus-visible:text-ink-2"
    >
      <Info className="size-3.5" />
    </button>
  )
  if (phone) {
    return (
      <Popover>
        <PopoverTrigger asChild>{mark}</PopoverTrigger>
        <PopoverContent className="w-72 text-[12.5px] leading-relaxed text-ink-2">
          {text}
        </PopoverContent>
      </Popover>
    )
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{mark}</TooltipTrigger>
      <TooltipContent className="max-w-72 text-[12.5px] leading-relaxed">{text}</TooltipContent>
    </Tooltip>
  )
}
