import type { QueryMap } from '@keiko/commands'
import type { JsonValue, ProposalItem, ProposalRow } from '@keiko/core'
import type { MessageKey } from '@keiko/i18n'
import { renderMarkdown } from '@keiko/markdown'
import { Button } from '@keiko/ui-web/components/button'
import { Checkbox } from '@keiko/ui-web/components/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { cn } from 'cn'
import { ArrowUpRight, Check, CornerDownRight, Pencil, Terminal, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { questionOf } from '@/lib/cards'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { DeckActions, DeckProposal, useDeckSummary } from './DeckProposal'

export type Impact = QueryMap['proposal.impact.get']['result']
type ItemImpact = Impact['items'][number]
type CardLine = ItemImpact['cards']['lines'][number]
type Facts = NonNullable<CardLine['now']>

/** What an item's tag says: its kind, a note's new or rewritten. */
const tagOf = (item: ItemImpact): MessageKey => {
  switch (item.kind) {
    case 'note':
      return item.commandId === 'note.create' ? 'ask.kind.new' : 'ask.kind.rewrite'
    case 'material':
      return `ask.kind.material.${item.material?.kind ?? 'note'}` as MessageKey
    case 'rewriteNote':
      return 'ask.kind.rewrite'
    case 'create':
      return item.commandId.startsWith('deck.')
        ? 'ask.kind.deck'
        : item.commandId.startsWith('topic.')
          ? 'ask.kind.topic'
          : 'ask.kind.new'
    default:
      return `ask.kind.${item.kind}` as MessageKey
  }
}

/** A value as the user reads it: a number, a word, a list, On or Off. */
function shown(value: JsonValue | null, t?: (key: MessageKey) => string): string {
  if (value === null) return '—'
  if (typeof value === 'boolean' && t) return t(value ? 'ask.valueOn' : 'ask.valueOff')
  if (Array.isArray(value)) return value.map((v) => shown(v)).join(', ')
  if (typeof value === 'object') return '…'
  return String(value)
}

/** An item's headline, in the user's terms: "Reset 44 cards to New", "Retag 64 notes". */
function useHeadline() {
  const t = useT()
  return (item: ItemImpact, title: string): string => {
    const count = item.cards.total
    switch (item.kind) {
      case 'note':
        return title
      case 'reset':
        return t('ask.impact.reset', { count })
      case 'dueDate':
        return t('ask.impact.dueDate', { count })
      case 'move':
        return t('ask.impact.move', { count, deck: item.cards.lines[0]?.after.deck ?? '' })
      case 'suspend':
        return t('ask.impact.suspend', { count })
      case 'unsuspend':
        return t('ask.impact.unsuspend', { count })
      case 'bury':
        return t('ask.impact.bury', { count })
      case 'flag':
        return t('ask.impact.flag', { count })
      case 'reposition':
        return t('ask.impact.reposition', { count })
      case 'retag':
        return t('ask.impact.retag', { count: item.notes.total })
      case 'rename':
        return t('ask.impact.rename', {
          before: shown(item.value?.before ?? null),
          after: shown(item.value?.after ?? null),
        })
      case 'merge':
        return t('ask.impact.merge', {
          before: shown(item.value?.before ?? null),
          after: shown(item.value?.after ?? null),
        })
      case 'create':
        return shown(item.value?.after ?? null)
      case 'material':
        return item.material?.title ?? ''
      case 'summary':
        return t('ask.impact.summary', { topic: item.text?.topic ?? '' })
      case 'rewriteNote':
        return t('ask.impact.rewriteNote', { title: item.text?.title ?? '' })
      case 'setting':
        return item.value && typeof item.value.after !== 'object'
          ? `${t(`command.${item.commandId}` as MessageKey)}: ${shown(item.value.before, t)} → ${shown(item.value.after, t)}`
          : t(`command.${item.commandId}` as MessageKey)
      case 'change':
        return t(`command.${item.commandId}` as MessageKey)
    }
  }
}

/** What an item keeps or reaches, in a line under its headline. */
function useDetail() {
  const t = useT()
  return (item: ItemImpact): string | null => {
    const parts: string[] = []
    if (item.kind === 'reset') parts.push(t('ask.impact.resetKeeps'))
    if (item.kind === 'material' && item.material?.topic)
      parts.push(t('ask.impact.inTopic', { topic: item.material.topic }))
    if (item.kind === 'move') parts.push(t('ask.impact.moveKeeps'))
    if (item.kind === 'setting' && item.rescheduled !== null)
      parts.push(t('ask.impact.rescheduled', { count: item.rescheduled }))
    if (item.reposition) {
      parts.push(t('ask.impact.repositionMatched', { count: item.reposition.matched }))
      if (item.reposition.skipped > 0)
        parts.push(t('ask.impact.repositionSkipped', { count: item.reposition.skipped }))
    } else if (item.unchanged > 0) parts.push(t('ask.impact.unchanged', { count: item.unchanged }))
    if (item.kind === 'change') {
      const total = Object.values(item.rows).reduce((sum, n) => sum + n, 0)
      if (total > 0) parts.push(t('ask.impact.rows', { count: total }))
    }
    return parts.length > 0 ? parts.join(' ') : null
  }
}

/** A card's facts as a few words: "Review · due in 12 days", "Suspended". */
function useFacts() {
  const t = useT()
  const format = useFormat()
  return (facts: Partial<Facts>, changed: readonly (keyof Facts)[]): string => {
    const words: string[] = []
    for (const key of changed) {
      if (key === 'state' && facts.state) {
        const state = facts.state === 'relearning' ? 'learning' : facts.state
        words.push(t(`browse.status.${state}`))
      }
      // Counted in calendar days, as Browse's Due column has it ("in 12 days", "tomorrow").
      if (key === 'due' && facts.due != null)
        words.push(t('ask.impact.due', { when: format.daysAgo(facts.due, Date.now()) }))
      if (key === 'deck' && facts.deck) words.push(facts.deck)
      if (key === 'suspended' && facts.suspended !== undefined)
        words.push(t(facts.suspended ? 'browse.status.suspended' : 'ask.impact.active'))
      if (key === 'buried' && facts.buried !== undefined)
        words.push(t(facts.buried ? 'browse.status.buried' : 'ask.impact.active'))
      if (key === 'flag' && facts.flag !== undefined)
        words.push(t(facts.flag ? 'browse.status.flagged' : 'ask.impact.noFlag'))
      if (key === 'position' && facts.position != null)
        words.push(t('ask.impact.position', { position: facts.position }))
    }
    return words.join(' · ')
  }
}

/** How many cards a table shows before "Show all". */
const FIRST = 5

/** The cards an item changes: each with its deck and what changes, as it is now → after. */
function CardTable({ item, onBrowse }: { item: ItemImpact; onBrowse: (ids: string[]) => void }) {
  const t = useT()
  const describe = useFacts()
  const [all, setAll] = useState(false)
  const { lines, total } = item.cards
  // What the change touches; a card's due date goes with its state.
  const changed = [...new Set(lines.flatMap((line) => Object.keys(line.after)))] as (keyof Facts)[]
  const before = changed.includes('state')
    ? [...new Set<keyof Facts>([...changed, 'due'])]
    : changed
  const moving = changed.includes('deck')
  return (
    <div className="border-t border-line-soft">
      <table className="w-full text-[12.5px]">
        <thead>
          <tr className="text-start text-[11px] tracking-[0.04em] text-ink-4 uppercase">
            <th className="px-4 py-1.5 text-start font-medium">{t('ask.impact.card')}</th>
            {!moving && (
              <th className="px-4 py-1.5 text-start font-medium max-sm:hidden">
                {t('ask.impact.deck')}
              </th>
            )}
            <th className="px-4 py-1.5 text-start font-medium">{t('ask.impact.nowAfter')}</th>
          </tr>
        </thead>
        <tbody>
          {(all ? lines : lines.slice(0, FIRST)).map((line) => (
            <tr key={line.cardId} className="border-t border-line-soft align-top">
              <td
                dir="auto"
                className="max-w-[300px] px-4 py-2 font-serif text-[14.5px] text-ink-1"
              >
                {questionOf({ id: line.cardId, front: line.front }) || '—'}
              </td>
              {!moving && (
                <td dir="auto" className="px-4 py-2 text-ink-3 max-sm:hidden">
                  {line.now?.deck ?? ''}
                </td>
              )}
              <td className="px-4 py-2 text-ink-3">
                {line.now ? (
                  <>
                    <span>{describe(line.now, before)}</span>
                    <span className="mx-1.5 text-muted rtl:-scale-x-100">→</span>
                    <span className="font-medium text-ink-1">{describe(line.after, changed)}</span>
                  </>
                ) : (
                  <span>{t('ask.impact.gone')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-4 border-t border-line-soft px-4 py-2 text-[13px]">
        {!all && total > FIRST && (
          <button
            type="button"
            className="text-brand-text hover:underline"
            onClick={() => setAll(true)}
          >
            {t('ask.impact.showAll', { count: total })}
          </button>
        )}
        <button
          type="button"
          className="flex items-center gap-1 text-brand-text hover:underline"
          onClick={() => onBrowse(lines.map((line) => line.cardId))}
        >
          {t('ask.impact.browse')}
          <ArrowUpRight className="size-3.5 rtl:-scale-x-100" />
        </button>
        {lines.length < total && (
          <span className="text-ink-4">
            {t('ask.impact.listed', { count: lines.length, total })}
          </span>
        )}
      </div>
    </div>
  )
}

/** The notes an item retags, each with the tags it gains and loses. */
function NoteTags({ item }: { item: ItemImpact }) {
  return (
    <ul className="border-t border-line-soft">
      {item.notes.lines.slice(0, FIRST).map((line) => (
        <li
          key={line.noteId}
          className="flex flex-wrap items-baseline gap-2 border-b border-line-soft px-4 py-2 last:border-b-0"
        >
          <span dir="auto" className="me-2 font-serif text-[14.5px] text-ink-1">
            {questionOf({ id: line.noteId, front: line.front }) || '—'}
          </span>
          {line.added.map((tag) => (
            <span
              key={`+${tag}`}
              dir="auto"
              className="rounded bg-green/12 px-1.5 font-mono text-[12px] text-green"
            >
              + {tag}
            </span>
          ))}
          {line.removed.map((tag) => (
            <span
              key={`-${tag}`}
              dir="auto"
              className="rounded bg-red/10 px-1.5 font-mono text-[12px] text-red line-through"
            >
              {tag}
            </span>
          ))}
        </li>
      ))}
    </ul>
  )
}

/** An item's place in a fix's split: the card rewritten, or one of the cards split off it. */
type SplitRole = 'split' | 'part'

/** A fix's split (`impact.split`): the rewrite first, the cards split off it under it. */
export function splitOf(impact: Impact): {
  role: (itemId: string) => SplitRole | undefined
  order: <T extends { itemId: string }>(items: readonly T[]) => T[]
} {
  const { split } = impact
  const role = (itemId: string): SplitRole | undefined =>
    !split
      ? undefined
      : itemId === split.rewrite
        ? 'split'
        : split.added.includes(itemId)
          ? 'part'
          : undefined
  const rank = (itemId: string) => (role(itemId) === 'split' ? 0 : role(itemId) === 'part' ? 1 : 2)
  return { role, order: (items) => items.toSorted((a, b) => rank(a.itemId) - rank(b.itemId)) }
}

/** The kind tag: NEW, RESET, MOVE… (SPLIT for a fix's card split in several). */
export function KindTag({ item, role }: { item: ItemImpact; role?: SplitRole | undefined }) {
  const t = useT()
  const fresh =
    item.kind === 'create' || item.kind === 'material' || item.commandId === 'note.create'
  return (
    <span
      className={cn(
        'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.04em] uppercase',
        fresh
          ? 'bg-green/12 text-green'
          : item.kind === 'reset'
            ? 'bg-amber/15 text-amber'
            : 'bg-pane text-ink-3',
      )}
    >
      {t(role === 'split' ? 'ask.kind.split' : tagOf(item))}
    </span>
  )
}

type Params = Record<string, unknown>

/** A note row's field values, in their order. */
const fieldValues = (row: unknown) =>
  Object.values((row as { fields?: Record<string, string> } | null)?.fields ?? {})

/** A note's fields as an item has them: the dry run's note before and after, else its params. */
export function noteFields(
  item: ProposalItem,
): { before: string[] | null; after: string[] } | null {
  if (!item.commandId.startsWith('note.')) return null
  const change = item.preview.find((row) => row.table === 'notes')
  if (change?.after)
    return {
      before: change.before ? fieldValues(change.before) : null,
      after: fieldValues(change.after),
    }
  const fields = (item.params as Params)['fields'] as Record<string, string> | undefined
  return fields ? { before: null, after: Object.values(fields) } : null
}

/** An item's one-line headline, for the chat's card. */
export function useItemTitle() {
  const headline = useHeadline()
  return (item: ProposalItem, impact: ItemImpact | undefined): string => {
    const fields = noteFields(item)
    const title = (fields?.after[0] ?? '').replace(/<[^>]*>/g, '')
    return impact ? headline(impact, title) : title
  }
}

export const Markdown = ({ source, className }: { source: string; className?: string }) => {
  const html = useMemo(() => renderMarkdown(source), [source])
  return (
    <div
      dir="auto"
      className={cn('card-face', className)}
      style={{ textAlign: 'start' }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

/** Whether a proposal can still be changed. */
const pendingOf = (proposal: ProposalRow) => proposal.status === 'pending'

/** Includes or excludes an item (its checkbox). */
export function useToggle(proposalId: string) {
  const t = useT()
  const { bus } = useDevice()
  return (item: { itemId: string; status: ProposalItem['status'] }) =>
    void bus
      .execute(item.status === 'accepted' ? 'proposal.item.reject' : 'proposal.item.accept', {
        proposalId,
        itemId: item.itemId,
      })
      .catch((error: unknown) => reportFailure(t, error))
}

/** Edits a proposed note's fields in place (`proposal.item.update`). */
export function NoteEdit({
  proposal,
  item,
  onDone,
}: {
  proposal: ProposalRow
  item: ProposalItem
  onDone: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const initial = ((item.params as Params)['fields'] ?? {}) as Record<string, string>
  const [fields, setFields] = useState(initial)
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      {Object.entries(fields).map(([name, value]) => (
        <label key={name} className="flex flex-col gap-1 text-[12px] text-ink-4">
          <span dir="auto">{name}</span>
          <textarea
            dir="auto"
            value={value}
            rows={2}
            onChange={(event) => setFields({ ...fields, [name]: event.target.value })}
            className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-[14px] text-ink-1"
          />
        </label>
      ))}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t('dialog.cancel')}
        </Button>
        <Button
          size="sm"
          onClick={() =>
            void bus
              .execute('proposal.item.update', {
                proposalId: proposal.id,
                itemId: item.itemId,
                patch: { fields },
              })
              .then(onDone)
              .catch((error: unknown) => reportFailure(t, error))
          }
        >
          {t('editor.save')}
        </Button>
      </div>
    </div>
  )
}

/** A command and its params, as a proposal item runs it: what a change says when nothing else does. */
function CommandCall({ item, titled = true }: { item: ProposalItem; titled?: boolean }) {
  const t = useT()
  const key = `command.${item.commandId}` as MessageKey
  return (
    <div className="flex flex-col gap-1">
      <span className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
        {titled && <span className="text-ink-2">{t(key) === key ? item.commandId : t(key)}</span>}
        <code dir="ltr" className="font-mono text-[12px] text-ink-4">
          {item.commandId}
        </code>
      </span>
      <pre
        dir="ltr"
        className="max-h-48 overflow-auto rounded-md bg-pane px-2.5 py-2 font-mono text-[11.5px] break-words whitespace-pre-wrap text-ink-3"
      >
        {JSON.stringify(item.params, null, 2)}
      </pre>
    </div>
  )
}

/**
 * Every command a proposal runs, in order, with its params: what applying it does, change by
 * change; those left out marked so.
 */
export function CommandLog({ proposal }: { proposal: ProposalRow }) {
  const t = useT()
  return (
    <ol className="flex flex-col gap-2">
      {proposal.items.map((item, i) => (
        <li
          key={item.itemId}
          className={cn(
            'flex gap-3 rounded-lg border border-line bg-surface px-3.5 py-2.5',
            item.status === 'rejected' && 'opacity-50',
          )}
        >
          <span className="pt-px font-mono text-[12px] text-ink-4">{i + 1}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            {item.status === 'rejected' && (
              <span className="text-[11.5px] text-ink-4 uppercase">{t('ask.leftOut')}</span>
            )}
            <CommandCall item={item} />
          </div>
        </li>
      ))}
    </ol>
  )
}

/** The Commands toggle (bottom of a review): the changes as they read, or the commands they run. */
export function CommandLogToggle({
  on,
  onChange,
}: {
  on: boolean
  onChange: (on: boolean) => void
}) {
  const t = useT()
  return (
    <button
      type="button"
      aria-pressed={on}
      title={t('ask.commandLogHint')}
      className={cn(
        'flex items-center gap-1.5 rounded-md px-2 py-1 text-[12.5px]',
        on ? 'bg-ink-1 text-surface' : 'text-ink-3 hover:bg-pane hover:text-ink-1',
      )}
      onClick={() => onChange(!on)}
    >
      <Terminal className="size-3.5" />
      {t('ask.commandLog')}
    </button>
  )
}

/** The Markdown an item writes (a summary, a note), what it replaces struck through above it. */
function TextChange({ text }: { text: NonNullable<ItemImpact['text']> }) {
  return (
    <div className="mt-1 flex max-h-80 flex-col gap-2 overflow-y-auto rounded-md border border-line-soft bg-paper px-3.5 py-2.5">
      {text.before && (
        <Markdown
          source={text.before}
          className="text-[13.5px] text-ink-4 line-through decoration-ink-4/50"
        />
      )}
      <Markdown source={text.after} className="font-serif text-[15px] leading-[1.55] text-ink-1" />
    </div>
  )
}

/** One item: its kind and headline, what it keeps, and the cards or notes it changes. */
export function ItemView({
  proposal,
  item,
  impact,
  index,
  onBrowse,
  role,
}: {
  proposal: ProposalRow
  item: ProposalItem
  impact: ItemImpact
  index: number
  onBrowse: (ids: string[]) => void
  role?: SplitRole | undefined
}) {
  const t = useT()
  const toggle = useToggle(proposal.id)
  const headline = useHeadline()
  const detail = useDetail()
  const [editing, setEditing] = useState(false)
  const pending = pendingOf(proposal)
  const fields = noteFields(item)
  const rejected = item.status === 'rejected'
  const editable = pending && (item.commandId === 'note.create' || item.commandId === 'note.update')
  const note = detail(impact)
  return (
    <li
      className={cn(
        'shrink-0 overflow-hidden rounded-lg border border-line bg-surface',
        role === 'part' && 'ms-6',
      )}
    >
      <div className="flex items-center gap-2.5 border-b border-line-soft px-3.5 py-2 text-[12.5px]">
        {role === 'part' ? (
          <CornerDownRight className="size-3.5 text-ink-4 rtl:-scale-x-100" />
        ) : (
          <span className="font-mono text-ink-4">{index + 1}</span>
        )}
        <KindTag item={impact} role={role} />
        <span className="flex-1" />
        {editable && !editing && (
          <Button variant="outline" size="xs" onClick={() => setEditing(true)}>
            <Pencil />
            {t('ask.edit')}
          </Button>
        )}
        {pending && (
          <Button variant="outline" size="xs" onClick={() => toggle(item)}>
            {rejected ? <Check /> : <X />}
            {t(rejected ? 'ask.include' : 'ask.reject')}
          </Button>
        )}
      </div>
      {editing ? (
        <NoteEdit proposal={proposal} item={item} onDone={() => setEditing(false)} />
      ) : (
        <div className={cn(rejected && 'opacity-50')}>
          {fields?.before && (
            <div className="border-b border-line-soft px-4 py-2.5 text-ink-4 line-through">
              <Markdown source={fields.before[0] ?? ''} className="font-serif text-[15px]" />
            </div>
          )}
          <div className="flex gap-3 px-4 py-2.5">
            <Checkbox
              checked={!rejected}
              disabled={!pending}
              aria-label={t(rejected ? 'ask.include' : 'ask.reject')}
              onCheckedChange={() => toggle(item)}
              className="mt-1"
            />
            <div className={cn('flex min-w-0 flex-1 flex-col gap-1', rejected && 'line-through')}>
              {fields ? (
                <>
                  <Markdown
                    source={fields.after[0] ?? ''}
                    className="font-serif text-[15px] text-ink-1"
                  />
                  {fields.after
                    .slice(1)
                    .map((value, i) =>
                      value ? (
                        <Markdown key={i} source={value} className="text-[13px] text-ink-3" />
                      ) : null,
                    )}
                </>
              ) : (
                <>
                  <span dir="auto" className="font-serif text-[16px] text-ink-1">
                    {headline(impact, '')}
                  </span>
                  {note && <span className="text-[12.5px] text-ink-3">{note}</span>}
                  {impact.text && <TextChange text={impact.text} />}
                  {impact.kind === 'change' && <CommandCall item={item} titled={false} />}
                </>
              )}
            </div>
          </div>
          {!fields && impact.cards.total > 0 && <CardTable item={impact} onBrowse={onBrowse} />}
          {impact.kind === 'retag' && impact.notes.lines.length > 0 && <NoteTags item={impact} />}
        </div>
      )}
    </li>
  )
}

/** A proposal's items as the review shows them: a fix's split as the card and its parts. */
export function Items({
  proposal,
  impact,
  onBrowse,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (ids: string[]) => void
}) {
  const split = splitOf(impact)
  return split.order(proposal.items).map((item, i) => {
    const effect = impact.items.find((entry) => entry.itemId === item.itemId)
    return effect ? (
      <ItemView
        key={item.itemId}
        proposal={proposal}
        item={item}
        impact={effect}
        index={i}
        onBrowse={onBrowse}
        role={split.role(item.itemId)}
      />
    ) : null
  })
}

/** The proposal's state: not applied, applied, rejected, or withdrawn by the AI that made it. */
export function ProposalPill({ proposal }: { proposal: ProposalRow }) {
  const t = useT()
  return (
    <span
      className={cn(
        'rounded px-1.5 py-0.5 text-[10.5px] font-semibold tracking-[0.04em] uppercase',
        proposal.status === 'pending' && 'bg-amber/15 text-amber',
        proposal.status === 'applied' && 'bg-green/12 text-green',
        proposal.status === 'discarded' && 'bg-pane text-ink-4',
      )}
    >
      {t(
        proposal.status === 'pending'
          ? 'ask.notApplied'
          : proposal.status === 'applied'
            ? 'ask.applied'
            : proposal.withdrawn
              ? 'ask.withdrawn'
              : 'ask.discarded',
      )}
    </span>
  )
}

/**
 * What a proposal touches, counted: a deck's cards, topics and documents; its cards when it
 * changes cards; else its changes.
 */
export function useProposalCount() {
  const t = useT()
  const deck = useDeckSummary()
  return (proposal: ProposalRow, impact: Impact | null | undefined): string =>
    impact?.deck
      ? deck(proposal, impact.deck)
      : impact && impact.cards > 0
        ? t('ask.contextCards', { count: impact.cards })
        : t('ask.changes', { count: proposal.items.length })
}

/** Reject all and Apply (`proposal.discard`, `proposal.apply`: one undo step). */
export function ProposalActions({ proposal, wide }: { proposal: ProposalRow; wide?: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const accepted = proposal.items.filter((item) => item.status === 'accepted').length
  if (!pendingOf(proposal)) return null
  const fail = (error: unknown) => reportFailure(t, error)
  return (
    <div className={cn('flex items-center gap-2', wide && 'w-full [&>button]:flex-1')}>
      <Button
        variant={wide ? 'outline' : 'ghost'}
        onClick={() =>
          void bus.execute('proposal.discard', { proposalId: proposal.id }).catch(fail)
        }
      >
        {t('ask.rejectAll')}
      </Button>
      <Button
        disabled={accepted === 0}
        onClick={() => void bus.execute('proposal.apply', { proposalId: proposal.id }).catch(fail)}
      >
        <Check />
        {t('ask.applyNow')}
      </Button>
    </div>
  )
}

/** A proposal and what it changes; null while it hasn't reached this device. */
export function useProposal(
  proposalId: string | null,
): { proposal: ProposalRow; impact: Impact } | null | undefined {
  return useQueries(
    async (ask) => {
      if (proposalId === null) return null
      const proposal = await ask('proposal.get', { proposalId }).catch(() => null)
      if (!proposal) return null
      return { proposal, impact: await ask('proposal.impact.get', { proposalId }) }
    },
    [proposalId],
  )
}

/**
 * The review of a proposal (16 §3): each item worded by what it does, the cards and notes it
 * touches as they are now and as they'd be (09d), Include or Reject and Edit; Reject all and
 * Apply at the foot.
 */
export function ProposalReview({
  proposalId,
  chatTitle,
  open,
  onOpenChange,
}: {
  proposalId: string
  chatTitle?: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const count = useProposalCount()
  const data = useProposal(open ? proposalId : null)
  const [log, setLog] = useState(false)
  const browse = (ids: string[]) => {
    onOpenChange(false)
    void bus.execute('nav.browse.open', { query: `cid:${ids.join(',')}` }).catch(console.error)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(860px,90dvh)] flex-col gap-0 p-0 sm:max-w-[760px]">
        <div className="flex items-center gap-2.5 border-b border-line-soft py-4 ps-5 pe-12">
          <DialogTitle className="shrink-0 text-[15px] font-semibold">
            {t(data?.impact.deck ? 'ask.deck.title' : 'ask.proposed')}
          </DialogTitle>
          {data && (
            <span className="min-w-0 truncate text-[13px] text-ink-4">
              {count(data.proposal, data.impact)}
            </span>
          )}
          <span className="flex-1" />
          {data && <ProposalPill proposal={data.proposal} />}
        </div>
        <DialogDescription
          className={cn('px-5 pt-3 text-[12.5px] text-ink-4', !chatTitle && 'sr-only')}
        >
          {chatTitle ? t('ask.fromChat', { title: chatTitle }) : t('ask.proposed')}
        </DialogDescription>
        {data && log ? (
          <div className="flex-1 overflow-y-auto px-5 py-3">
            <CommandLog proposal={data.proposal} />
          </div>
        ) : data?.impact.deck ? (
          <div className="flex-1 overflow-y-auto px-5 py-3">
            <DeckProposal proposal={data.proposal} impact={data.impact} onBrowse={browse} />
          </div>
        ) : (
          <ol className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-3">
            {data && <Items proposal={data.proposal} impact={data.impact} onBrowse={browse} />}
          </ol>
        )}
        {data && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
            <CommandLogToggle on={log} onChange={setLog} />
            <span className="flex-1" />
            {data.impact.deck ? (
              <DeckActions proposal={data.proposal} />
            ) : (
              <ProposalActions proposal={data.proposal} />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
