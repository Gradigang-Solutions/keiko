import type { DeckColor, ProposalItem, ProposalRow } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { Input } from '@keiko/ui-web/components/input'
import { cn } from 'cn'
import { Pencil, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { DeckSelect } from '@/components/DeckSelect'
import { FieldLabel } from '@/components/FieldLabel'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import {
  ItemView,
  Markdown,
  NoteEdit,
  ProposalPill,
  noteFields,
  useToggle,
  type Impact,
} from './ProposalReview'

/** The items a deck's proposal shows in its own sections; any other is listed after them. */
const deckItems = new Set([
  'deck.create',
  'topic.create',
  'topic.summary.update',
  'topic.material.add',
  'note.create',
])

type DeckImpact = NonNullable<Impact['deck']>

/** A proposed deck's counts: its included cards, its new topics, its documents. */
export function useDeckSummary() {
  const t = useT()
  return (proposal: ProposalRow, deck: DeckImpact): string => {
    const included = (id: string) =>
      proposal.items.filter((item) => item.commandId === id && item.status === 'accepted')
    return t('ask.deck.summary', {
      cards: included('note.create').length,
      topics: deck.topics.filter((topic) => topic.new).length,
      documents: included('topic.material.add').filter(
        (item) => (item.params as { kind?: string }).kind === 'document',
      ).length,
    })
  }
}

/** The deck's name and where it goes, edited in the proposal (`proposal.item.update`). */
function DeckFields({ proposal, deck }: { proposal: ProposalRow; deck: DeckImpact }) {
  const t = useT()
  const { bus } = useDevice()
  const item = proposal.items.find((i) => i.itemId === deck.itemId)
  const params = (item?.params ?? {}) as { parentId?: string | null; color?: DeckColor }
  const [name, setName] = useState(deck.name)
  useEffect(() => setName(deck.name), [deck.name])
  const pending = proposal.status === 'pending'
  const patch = (change: Record<string, string | null>) =>
    void bus
      .execute('proposal.item.update', {
        proposalId: proposal.id,
        itemId: deck.itemId,
        patch: change,
      })
      .catch((error: unknown) => reportFailure(t, error))
  const rename = () => {
    if (name.trim() && name.trim() !== deck.name) patch({ name: name.trim() })
    else setName(deck.name)
  }
  return (
    <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="deck-proposal-name">{t('ask.deck.name')}</FieldLabel>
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
      </div>
      <div className="flex flex-col gap-1.5">
        <FieldLabel htmlFor="deck-proposal-parent">{t('ask.deck.inside')}</FieldLabel>
        {pending ? (
          <DeckSelect
            id="deck-proposal-parent"
            value={params.parentId ?? null}
            none={t('newDeck.topLevel')}
            onChange={(parentId) =>
              // A top-level deck needs its own colour.
              patch(
                parentId
                  ? { parentId }
                  : { parentId: null, color: params.color ?? ('blue' satisfies DeckColor) },
              )
            }
          />
        ) : (
          <span dir="auto" className="py-1.5 text-[14px] text-ink-2">
            {deck.parent ?? t('newDeck.topLevel')}
          </span>
        )}
      </div>
    </div>
  )
}

/** What a topic gets from the deck: its material, its summary, its cards. */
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
    const cards = t('ask.deck.topicCards', { count: topic.notes })
    return gets.length > 0 ? `${t('ask.deck.gets', { what: gets.join(', ') })} · ${cards}` : cards
  }
}

/** The topics the deck fills: new ones first, each with what it gets. */
function DeckTopics({ deck }: { deck: DeckImpact }) {
  const t = useT()
  const line = useTopicLine()
  if (deck.topics.length === 0) return null
  return (
    <section className="flex flex-col gap-2">
      <h3 className="flex items-baseline gap-2 text-[13px] font-semibold text-ink-1">
        {t('ask.deck.topics')}
        <span className="text-[12px] font-normal text-ink-4">{t('ask.deck.topicsHint')}</span>
      </h3>
      <ul className="overflow-hidden rounded-lg border border-line">
        {deck.topics.map((topic) => (
          <li
            key={topic.path}
            className="flex flex-col gap-0.5 border-b border-line-soft px-3.5 py-2.5 last:border-b-0"
          >
            <span className="flex items-center gap-2">
              <span dir="ltr" className="min-w-0 truncate font-mono text-[12.5px] text-ink-1">
                {topic.path}
              </span>
              <span
                className={cn(
                  'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.04em] uppercase',
                  topic.new ? 'bg-green/12 text-green' : 'bg-pane text-ink-4',
                )}
              >
                {t(topic.new ? 'ask.deck.newTopic' : 'ask.deck.existing')}
              </span>
            </span>
            <span dir="auto" className="text-[12.5px] text-ink-3">
              {line(topic)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One proposed card: its checkbox, its fields, its topics, Edit. */
function CardRow({ proposal, item }: { proposal: ProposalRow; item: ProposalItem }) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const [editing, setEditing] = useState(false)
  const pending = proposal.status === 'pending'
  const rejected = item.status === 'rejected'
  const fields = noteFields(item)?.after ?? []
  const tags = ((item.params as { tags?: unknown }).tags ?? []) as string[]
  if (editing)
    return (
      <li className="border-b border-line-soft last:border-b-0">
        <NoteEdit proposal={proposal} item={item} onDone={() => setEditing(false)} />
      </li>
    )
  return (
    <li className="flex gap-3 border-b border-line-soft px-3.5 py-2.5 last:border-b-0">
      <Checkbox
        checked={!rejected}
        disabled={!pending}
        aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
        onCheckedChange={() => toggle(item)}
        className="mt-1"
      />
      <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'opacity-50')}>
        <Markdown source={fields[0] ?? ''} className="font-serif text-[15px] text-ink-1" />
        {fields
          .slice(1)
          .map((value, i) =>
            value ? <Markdown key={i} source={value} className="text-[13px] text-ink-3" /> : null,
          )}
        {tags.length > 0 && (
          <span dir="ltr" className="self-start font-mono text-[11.5px] text-ink-4">
            {tags.join(' ')}
          </span>
        )}
      </div>
      {pending && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={t('ask.edit')}
          onClick={() => setEditing(true)}
        >
          <Pencil />
        </Button>
      )}
    </li>
  )
}

/** The proposed cards, all of them or only those left out. */
function DeckCards({ proposal }: { proposal: ProposalRow }) {
  const t = useT()
  const [only, setOnly] = useState<'all' | 'unchecked'>('all')
  const cards = proposal.items.filter((item) => item.commandId === 'note.create')
  const unchecked = cards.filter((item) => item.status === 'rejected')
  const shown = only === 'all' ? cards : unchecked
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[13px] font-semibold text-ink-1">{t('ask.deck.cards')}</h3>
        {(['all', 'unchecked'] as const).map((filter) => (
          <button
            key={filter}
            type="button"
            className={cn(
              'rounded-full px-2.5 py-0.5 text-[12px]',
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
      {shown.length === 0 ? (
        <p className="px-1 py-2 text-[13px] text-ink-4">{t('ask.deck.noCards')}</p>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-line">
          {shown.map((item) => (
            <CardRow key={item.itemId} proposal={proposal} item={item} />
          ))}
        </ul>
      )}
    </section>
  )
}

/**
 * A proposal that makes a deck (09b): its name and parent, the topics it fills and what they
 * get, its cards to include or leave out, and any other change after them.
 */
export function DeckProposal({
  proposal,
  impact,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (ids: string[]) => void
}) {
  const t = useT()
  const deck = impact.deck
  if (!deck) return null
  const others = proposal.items.filter((item) => !deckItems.has(item.commandId))
  return (
    <div className="flex flex-col gap-5">
      <DeckFields proposal={proposal} deck={deck} />
      <DeckTopics deck={deck} />
      <DeckCards proposal={proposal} />
      {others.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-[13px] font-semibold text-ink-1">{t('ask.deck.otherChanges')}</h3>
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
        </section>
      )}
    </div>
  )
}

/** Discard and Create deck (`proposal.discard`, `proposal.apply`), or Open deck once made. */
export function DeckActions({ proposal }: { proposal: ProposalRow }) {
  const t = useT()
  const { bus } = useDevice()
  const fail = (error: unknown) => reportFailure(t, error)
  const deckId = (
    proposal.items.find((item) => item.commandId === 'deck.create')?.params as {
      deckId?: string
    }
  )?.deckId
  if (proposal.status === 'applied')
    return deckId ? (
      <Button
        variant="outline"
        onClick={() => void bus.execute('nav.deck.open', { deckId }).catch(fail)}
      >
        {t('ask.deck.open')}
      </Button>
    ) : null
  if (proposal.status !== 'pending') return null
  const accepted = proposal.items.some((item) => item.status === 'accepted')
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="ghost"
        onClick={() =>
          void bus.execute('proposal.discard', { proposalId: proposal.id }).catch(fail)
        }
      >
        {t('ask.deck.discard')}
      </Button>
      <Button
        disabled={!accepted}
        onClick={() => void bus.execute('proposal.apply', { proposalId: proposal.id }).catch(fail)}
      >
        {t('ask.deck.create')}
      </Button>
    </div>
  )
}

/**
 * The deck proposal panel beside a chat (09b, 500 px): the deck as proposed, NOT SAVED until
 * Create deck, which applies it.
 */
export function DeckPanel({
  proposal,
  impact,
  onBrowse,
  onClose,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (ids: string[]) => void
  onClose: () => void
}) {
  const t = useT()
  const summary = useDeckSummary()
  if (!impact.deck) return null
  return (
    <aside className="flex w-[500px] shrink-0 flex-col border-s border-line bg-surface">
      <div className="flex items-center gap-2.5 border-b border-line-soft px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">{t('ask.deck.title')}</h2>
        <ProposalPill proposal={proposal} />
        <span className="flex-1" />
        <Button variant="ghost" size="icon-sm" aria-label={t('ask.deck.close')} onClick={onClose}>
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <DeckProposal proposal={proposal} impact={impact} onBrowse={onBrowse} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
        <span className="flex-1 text-[12.5px] text-ink-4">{summary(proposal, impact.deck)}</span>
        <DeckActions proposal={proposal} />
      </div>
    </aside>
  )
}
