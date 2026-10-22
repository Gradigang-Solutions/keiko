import {
  DEFAULT_DECK_COLOR,
  type DeckColor,
  type ProposalItem,
  type ProposalRow,
} from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Input } from '@keiko/ui-web/components/input'
import { cn } from '@keiko/ui-web/lib/utils'
import { Pencil, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { MarkdownView } from '@/components/cards/MarkdownView'
import { Pill } from '@/components/controls/Pill'
import { DeckSelect } from '@/components/DeckSelect'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { FormField } from '@/components/forms/FormField'
import { useLongChanges } from '@/components/LongChange'
import { HeaderBar } from '@/components/page/HeaderBar'
import { Panel } from '@/components/panel/Panel'
import { Section } from '@/components/panel/Section'
import { ListRow } from '@/components/rows/ListRow'
import { reportFailure, useRun } from '@/lib/errors'
import { useT } from '@/lib/language'
import { ItemView, NoteEdit, ProposalPill, useToggle, type Impact } from './ProposalReview'

type DeckImpact = NonNullable<Impact['deck']>
type ItemImpact = Impact['items'][number]

export function useDeckSummary() {
  const t = useT()
  return (deck: DeckImpact): string =>
    t('ask.deck.summary', {
      cards: deck.cards,
      topics: deck.topics.filter((topic) => topic.new).length,
      documents: deck.documents,
    })
}

const isCard = (item: ItemImpact) => item.kind === 'note' && item.creates === 'notes'

function DeckFields({ proposal, deck }: { proposal: ProposalRow; deck: DeckImpact }) {
  const t = useT()
  const run = useRun()
  const item = proposal.items.find((i) => i.itemId === deck.itemId)
  const params = (item?.params ?? {}) as { parentId?: string | null; color?: DeckColor }
  const [name, setName] = useState(deck.name)
  useEffect(() => setName(deck.name), [deck.name])
  const pending = proposal.status === 'pending'
  const patch = (change: Record<string, string | null>) =>
    run('proposal.item.update', { proposalId: proposal.id, itemId: deck.itemId, patch: change })
  const rename = () => {
    if (name.trim() && name.trim() !== deck.name) patch({ name: name.trim() })
    else setName(deck.name)
  }
  return (
    <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
      <FormField label={t('ask.deck.name')} htmlFor="deck-proposal-name">
        <Input
          id="deck-proposal-name"
          dir="auto"
          value={name}
          maxLength={100}
          disabled={!pending}
          onChange={(event) => setName(event.target.value)}
          onBlur={rename}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
          }}
        />
      </FormField>
      <FormField label={t('ask.deck.inside')} htmlFor="deck-proposal-parent">
        {pending ? (
          <DeckSelect
            id="deck-proposal-parent"
            value={params.parentId ?? null}
            none={t('newDeck.topLevel')}
            onChange={(parentId) =>
              patch(
                parentId
                  ? { parentId }
                  : { parentId: null, color: params.color ?? DEFAULT_DECK_COLOR },
              )
            }
          />
        ) : (
          <span dir="auto" className="py-1.5 text-body text-ink-2">
            {deck.parent ?? t('newDeck.topLevel')}
          </span>
        )}
      </FormField>
    </div>
  )
}

function useTopicLine() {
  const t = useT()
  return (topic: DeckImpact['topics'][number]): string => {
    const gets = [
      ...topic.material.map((material) =>
        material.kind === 'note'
          ? t('ask.deck.getsNote', { title: material.title })
          : t('ask.deck.getsFile', { title: material.title }),
      ),
      ...(topic.summary ? [t('ask.deck.getsSummary')] : []),
    ]
    const cards = t('ask.deck.topicCards', { count: topic.cards })
    return gets.length > 0 ? `${t('ask.deck.gets', { what: gets.join(', ') })} · ${cards}` : cards
  }
}

function DeckTopics({
  proposal,
  impact,
  deck,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  deck: DeckImpact
  onBrowse: (query: string) => void
}) {
  const t = useT()
  const line = useTopicLine()
  if (deck.topics.length === 0) return null
  return (
    <Section
      title={t('ask.deck.topics')}
      heading="small"
      note={<span className="text-meta text-ink-4">{t('ask.deck.topicsHint')}</span>}
    >
      <Panel as="ul" clip="hidden" size="sm">
        {deck.topics.map((topic) => (
          <ListRow as="li" key={topic.path} className="flex flex-col gap-0.5 px-3.5 py-2.5">
            <span className="flex items-center gap-2">
              <span dir="ltr" className="min-w-0 truncate font-mono text-ui text-ink-1">
                {topic.path}
              </span>
              <Pill mono caps tone={topic.new ? 'ok' : 'neutral'}>
                {t(topic.new ? 'ask.deck.newTopic' : 'ask.deck.existing')}
              </Pill>
            </span>
            <span dir="auto" className="text-ui text-ink-3">
              {line(topic)}
            </span>
            <TopicItems
              proposal={proposal}
              items={impact.items.filter((item) => topicOf(deck, item) === topic.path)}
              onBrowse={onBrowse}
            />
          </ListRow>
        ))}
      </Panel>
    </Section>
  )
}

const topicOf = (deck: DeckImpact, item: ItemImpact): string | null =>
  item.itemId === deck.itemId || isCard(item) || !item.topic ? null : item.topic

function TopicItems({
  proposal,
  items,
  onBrowse,
}: {
  proposal: ProposalRow
  items: readonly ItemImpact[]
  onBrowse: (query: string) => void
}) {
  if (items.length === 0) return null
  return (
    <ol className="mt-2 flex flex-col gap-2">
      {items.map((effect, i) => {
        const item = proposal.items.find((entry) => entry.itemId === effect.itemId)
        return item ? (
          <ItemView
            key={item.itemId}
            proposal={proposal}
            item={item}
            impact={effect}
            index={i}
            onBrowse={onBrowse}
          />
        ) : null
      })}
    </ol>
  )
}

function CardRow({
  proposal,
  item,
  impact,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: Impact['items'][number] | undefined
}) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const [editing, setEditing] = useState(false)
  const pending = proposal.status === 'pending'
  const rejected = item.status === 'rejected'
  const fields = impact?.note?.after ?? []
  const tags = ((item.params as { tags?: unknown }).tags ?? []) as string[]
  if (editing)
    return (
      <ListRow as="li">
        <NoteEdit proposal={proposal} item={item} onDone={() => setEditing(false)} />
      </ListRow>
    )
  return (
    <ListRow as="li" className="flex gap-3 px-3.5 py-2.5">
      <Checkbox
        checked={!rejected}
        disabled={!pending}
        aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
        onCheckedChange={() => toggle(item)}
        className="mt-1"
      />
      <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'opacity-50')}>
        <MarkdownView source={fields[0] ?? ''} size="lead" tone="strong" />
        {fields
          .slice(1)
          .map((value, i) =>
            value ? <MarkdownView key={i} source={value} size="ui" tone="muted" /> : null,
          )}
        {tags.length > 0 && (
          <span dir="ltr" className="self-start font-mono text-caption text-ink-4">
            {tags.join(' ')}
          </span>
        )}
      </div>
      {pending && (
        <IconButton size="sm" label={t('ask.edit')} onClick={() => setEditing(true)}>
          <Pencil />
        </IconButton>
      )}
    </ListRow>
  )
}

function DeckCards({ proposal, impact }: { proposal: ProposalRow; impact: Impact }) {
  const t = useT()
  const [only, setOnly] = useState<'all' | 'unchecked'>('all')
  const notes = new Set(impact.items.filter(isCard).map((item) => item.itemId))
  const cards = proposal.items.filter((item) => notes.has(item.itemId))
  const unchecked = cards.filter((item) => item.status === 'rejected')
  const shown = only === 'all' ? cards : unchecked
  return (
    <Section
      title={t('ask.deck.cards')}
      heading="small"
      end={
        <div className="flex items-center gap-2">
          {(['all', 'unchecked'] as const).map((filter) => (
            <button
              key={filter}
              type="button"
              className={cn(
                'rounded-full px-2.5 py-0.5 text-meta',
                only === filter ? 'bg-ink-1 text-surface' : 'text-ink-3 hover:bg-pane',
              )}
              onClick={() => setOnly(filter)}
            >
              {t(filter === 'all' ? 'ask.deck.all' : 'ask.deck.unchecked', {
                count: filter === 'all' ? cards.length : unchecked.length,
              })}
            </button>
          ))}
        </div>
      }
    >
      {shown.length === 0 ? (
        <EmptyNote align="start">{t('ask.deck.noCards')}</EmptyNote>
      ) : (
        <Panel as="ul" clip="hidden" size="sm">
          {shown.map((item) => (
            <CardRow
              key={item.itemId}
              proposal={proposal}
              item={item}
              impact={impact.items.find((entry) => entry.itemId === item.itemId)}
            />
          ))}
        </Panel>
      )}
    </Section>
  )
}

export function DeckProposal({
  proposal,
  impact,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (query: string) => void
}) {
  const t = useT()
  const deck = impact.deck
  if (!deck) return null
  const topics = new Set(deck.topics.map((topic) => topic.path))
  const others = proposal.items.filter((item) => {
    const effect = impact.items.find((entry) => entry.itemId === item.itemId)
    if (!effect) return true
    const topic = topicOf(deck, effect)
    return item.itemId !== deck.itemId && !isCard(effect) && !(topic && topics.has(topic))
  })
  return (
    <div className="flex flex-col gap-5">
      <DeckFields proposal={proposal} deck={deck} />
      <DeckTopics proposal={proposal} impact={impact} deck={deck} onBrowse={onBrowse} />
      <DeckCards proposal={proposal} impact={impact} />
      {others.length > 0 && (
        <Section title={t('ask.deck.otherChanges')} heading="small">
          <ol className="flex flex-col gap-2.5">
            {others.map((item, i) => {
              const effect = impact.items.find((entry) => entry.itemId === item.itemId)
              return effect ? (
                <ItemView
                  key={item.itemId}
                  proposal={proposal}
                  item={item}
                  impact={effect}
                  index={i}
                  onBrowse={onBrowse}
                />
              ) : null
            })}
          </ol>
        </Section>
      )}
    </div>
  )
}

export function DeckActions({ proposal, deck }: { proposal: ProposalRow; deck: DeckImpact }) {
  const t = useT()
  const run = useRun()
  const long = useLongChanges()
  const fail = (error: unknown) => reportFailure(t, error)
  const { deckId } = deck
  if (proposal.status === 'applied')
    return deckId ? (
      <Button variant="outline" onClick={() => run('nav.deck.open', { deckId })}>
        {t('ask.deck.open')}
      </Button>
    ) : null
  if (proposal.status !== 'pending') return null
  const accepted = proposal.items.some((item) => item.status === 'accepted')
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" onClick={() => run('proposal.discard', { proposalId: proposal.id })}>
        {t('ask.deck.discard')}
      </Button>
      <Button
        disabled={!accepted}
        onClick={() => void long.run('proposal.apply', { proposalId: proposal.id }).catch(fail)}
      >
        {t('ask.deck.create')}
      </Button>
    </div>
  )
}

export function DeckPanel({
  proposal,
  impact,
  onBrowse,
  onClose,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (query: string) => void
  onClose: () => void
}) {
  const t = useT()
  const summary = useDeckSummary()
  if (!impact.deck) return null
  return (
    <aside className="flex w-[500px] shrink-0 flex-col border-s border-line bg-surface">
      <HeaderBar border>
        <h2 className="text-lead font-semibold">{t('ask.deck.title')}</h2>
        <ProposalPill proposal={proposal} />
        <span className="flex-1" />
        <IconButton label={t('ask.deck.close')} onClick={onClose}>
          <X />
        </IconButton>
      </HeaderBar>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <DeckProposal proposal={proposal} impact={impact} onBrowse={onBrowse} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
        <span className="flex-1 text-ui text-ink-4">{summary(impact.deck)}</span>
        <DeckActions proposal={proposal} deck={impact.deck} />
      </div>
    </aside>
  )
}
