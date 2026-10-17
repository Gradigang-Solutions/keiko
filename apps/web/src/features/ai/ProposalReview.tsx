import type { ProposalItem, ProposalRow } from '@keiko/core'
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
import { Check, History, Pencil, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'

/** What kind of change an item is, as its tag says (09 §6). */
type Kind = 'new' | 'rewrite' | 'retag' | 'deck' | 'topic' | 'change'

const kindOf = (item: ProposalItem): Kind => {
  switch (item.commandId) {
    case 'note.create':
      return 'new'
    case 'note.update':
      return 'rewrite'
    case 'note.tags.update':
      return 'retag'
    case 'deck.create':
      return 'deck'
    case 'topic.create':
      return 'topic'
    default:
      return 'change'
  }
}

const kindLabels: Record<Kind, MessageKey> = {
  new: 'ask.kind.new',
  rewrite: 'ask.kind.rewrite',
  retag: 'ask.kind.retag',
  deck: 'ask.kind.deck',
  topic: 'ask.kind.topic',
  change: 'ask.kind.change',
}

type Params = Record<string, unknown>

/** A note row's field values, in their order. */
const fieldValues = (row: unknown) =>
  Object.values((row as { fields?: Record<string, string> } | null)?.fields ?? {})

/** A note's fields as an item has them: the dry run's note before and after, else its params. */
function noteFields(item: ProposalItem): { before: string[] | null; after: string[] } | null {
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

/** An item's one-line description, for changes that aren't notes. */
function useDescribe() {
  const t = useT()
  return (item: ProposalItem): string => {
    const params = item.params as Params
    if (item.commandId === 'deck.create') return String(params['name'] ?? '')
    if (item.commandId === 'topic.create') return String(params['path'] ?? '')
    if (item.commandId === 'note.tags.update') {
      const tags = params['tags']
      return Array.isArray(tags) ? tags.join(', ') : ''
    }
    return t(`command.${item.commandId}` as MessageKey)
  }
}

const Markdown = ({ source, className }: { source: string; className?: string }) => {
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

/** The kind tag: NEW, REWRITE… */
export function KindTag({ item }: { item: ProposalItem }) {
  const t = useT()
  const kind = kindOf(item)
  return (
    <span
      className={cn(
        'shrink-0 rounded px-1.5 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.04em] uppercase',
        kind === 'new' || kind === 'deck' || kind === 'topic'
          ? 'bg-green/12 text-green'
          : 'bg-pane text-ink-3',
      )}
    >
      {t(kindLabels[kind])}
    </span>
  )
}

/** An item's first line: a note's question, or what the change is. */
export function ItemTitle({ item }: { item: ProposalItem }) {
  const describe = useDescribe()
  const fields = noteFields(item)
  const text = fields ? (fields.after[0] ?? '') : describe(item)
  return (
    <span dir="auto" className="min-w-0 truncate font-serif text-[15px] text-ink-1">
      {text.replace(/<[^>]*>/g, '')}
    </span>
  )
}

/** Whether a proposal can still be changed. */
const pendingOf = (proposal: ProposalRow) => proposal.status === 'pending'

/** Includes or excludes an item (its checkbox). */
function useToggle(proposal: ProposalRow) {
  const t = useT()
  const { bus } = useDevice()
  return (item: ProposalItem) =>
    void bus
      .execute(item.status === 'accepted' ? 'proposal.item.reject' : 'proposal.item.accept', {
        proposalId: proposal.id,
        itemId: item.itemId,
      })
      .catch((error: unknown) => reportFailure(t, error))
}

/** Edits a proposed note's fields in place (`proposal.item.update`). */
function NoteEdit({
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

/** One item, as the review lists it: the old version struck through above the new one. */
function ItemView({
  proposal,
  item,
  index,
}: {
  proposal: ProposalRow
  item: ProposalItem
  index: number
}) {
  const t = useT()
  const toggle = useToggle(proposal)
  const describe = useDescribe()
  const [editing, setEditing] = useState(false)
  const pending = pendingOf(proposal)
  const fields = noteFields(item)
  const rejected = item.status === 'rejected'
  const editable = pending && (item.commandId === 'note.create' || item.commandId === 'note.update')
  return (
    <li className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="flex items-center gap-2.5 border-b border-line-soft px-3.5 py-2 text-[12.5px]">
        <span className="font-mono text-ink-4">{index + 1}</span>
        <KindTag item={item} />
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
        <>
          {fields?.before && (
            <div className="border-b border-line-soft px-4 py-2.5 text-ink-4 line-through">
              <Markdown source={fields.before[0] ?? ''} className="font-serif text-[15px]" />
            </div>
          )}
          <div className={cn('flex gap-3 px-4 py-2.5', rejected && 'opacity-50')}>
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
                <span dir="auto" className="text-[14px] text-ink-1">
                  {describe(item)}
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </li>
  )
}

/** The proposal's state: not applied, applied or rejected. */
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
            : 'ask.discarded',
      )}
    </span>
  )
}

/** Reject all and Apply N changes (`proposal.discard`, `proposal.apply`: one undo step). */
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
        {t('ask.apply', { count: accepted })}
      </Button>
    </div>
  )
}

/** A proposal, or null while it hasn't reached this device (made on another, not synced yet). */
export function useProposal(proposalId: string | null): ProposalRow | null | undefined {
  return useQueries(
    async (ask) =>
      proposalId === null ? null : await ask('proposal.get', { proposalId }).catch(() => null),
    [proposalId],
  )
}

/**
 * The review of a proposal (16 §3, from 09's proposal views): each item with its kind, the old
 * version struck through above the new one, Include or Reject and Edit; Reject all and Apply at
 * the foot.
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
  const proposal = useProposal(open ? proposalId : null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(860px,90dvh)] flex-col gap-0 p-0 sm:max-w-[760px]">
        <div className="flex items-center gap-2.5 border-b border-line-soft py-4 ps-5 pe-12">
          <DialogTitle className="text-[15px] font-semibold">{t('ask.proposed')}</DialogTitle>
          {proposal && (
            <span className="text-[13px] text-ink-4">
              {t('ask.changes', { count: proposal.items.length })}
            </span>
          )}
          <span className="flex-1" />
          {proposal && <ProposalPill proposal={proposal} />}
        </div>
        <DialogDescription
          className={cn('px-5 pt-3 text-[12.5px] text-ink-4', !chatTitle && 'sr-only')}
        >
          {chatTitle ? t('ask.fromChat', { title: chatTitle }) : t('ask.proposed')}
        </DialogDescription>
        <ol className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-3">
          {proposal?.items.map((item, i) => (
            <ItemView key={item.itemId} proposal={proposal} item={item} index={i} />
          ))}
        </ol>
        {proposal && (
          <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
            <span className="flex flex-1 items-center gap-1.5 text-[12.5px] text-ink-4">
              <History className="size-3.5" />
              {t('ask.safety')}
            </span>
            <ProposalActions proposal={proposal} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
