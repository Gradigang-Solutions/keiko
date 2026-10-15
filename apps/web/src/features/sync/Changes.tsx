import type { JsonValue } from '@keiko/core'
import type { IncomingSummary, SourceSummary } from '@keiko/data'
import type { MessageKey } from '@keiko/i18n'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { useSync } from '@/lib/syncContext'
import { entityNames, useDeviceNames } from './names'
import { useDrastic } from './Drastic'

/** A setting's or field's value, as the summary and conflicts show it. */
export function Value({ value }: { value: JsonValue | undefined }) {
  const t = useT()
  if (value === null || value === undefined || value === '') {
    return <span className="text-ink-4 italic">{t('conflicts.emptyValue')}</span>
  }
  if (typeof value === 'string') {
    return (
      <span dir="auto" className="font-serif text-[15px]">
        {value}
      </span>
    )
  }
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
    return (
      <span dir="auto" className="font-mono text-[12px]">
        {value.join(' ')}
      </span>
    )
  }
  return (
    <span dir="ltr" className="font-mono text-[12px]">
      {JSON.stringify(value)}
    </span>
  )
}

/** One source's changes, by type (Y2b). */
export function SourceChanges({ source }: { source: SourceSummary }) {
  const t = useT()
  const intl = useIntl()
  const name = useDeviceNames()
  const names = useQueries(
    async (ask) => {
      const deckIds = [
        ...new Set([
          ...source.reviews.flatMap((r) => (r.deckId ? [r.deckId] : [])),
          ...source.decks.changed.map((d) => d.deckId),
        ]),
      ]
      const noteIds = source.notes.edited.map(({ noteId }) => noteId)
      const found = await ask('entity.names.get', {
        entities: deckIds.map((id) => ({ kind: 'deck', id })),
      })
      const decks = new Map(deckIds.map((id, i) => [id, found[i] ?? '…']))
      const noteNames = await entityNames(
        ask,
        noteIds.map((id) => ({ kind: 'note', id })),
        t,
      )
      const notes = new Map(noteIds.map((id, i) => [id, noteNames[i]!]))
      return { decks, notes }
    },
    [source],
  )
  const counted: [MessageKey, number][] = [
    ['changes.notesCreated', source.notes.created],
    ['changes.notesRetagged', source.notes.retagged],
    ['changes.notesDeleted', source.notes.deleted],
    ['changes.cardsCreated', source.cards.created],
    ['changes.cardsMoved', source.cards.moved],
    ['changes.cardsSuspended', source.cards.suspended],
    ['changes.cardsDeleted', source.cards.deleted],
    ['changes.cardsForgotten', source.cards.forgotten],
    ['changes.cardsRescheduled', source.cards.rescheduled],
    ['changes.topicsCreated', source.topics.created],
    ['changes.materialAdded', source.material.added],
    ['changes.materialRemoved', source.material.removed],
    ['changes.decksCreated', source.decks.created],
  ]
  const who = name(source.source.deviceId)
  const range = intl.formatDateTimeRange(source.from, source.to, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (
    <section className="flex flex-col gap-2">
      <header className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-[14px] font-semibold">
          {source.source.kind === 'proposal' ? t('changes.fromProposal', { device: who }) : who}
        </h3>
        <span className="text-[12px] text-ink-4">{range}</span>
      </header>
      <ul className="flex flex-col gap-1 text-[13px] text-ink-2">
        {source.reviews.map((reviews) => (
          <li key={reviews.deckId ?? '-'}>
            {reviews.deckId
              ? t('changes.reviews', {
                  count: reviews.count,
                  deck: names?.decks.get(reviews.deckId) ?? '…',
                })
              : t('changes.reviewsNoDeck', { count: reviews.count })}
          </li>
        ))}
        {source.notes.edited.length > 0 && (
          <li>
            <details>
              <summary className="cursor-pointer">
                {t('changes.notesEdited', { count: source.notes.edited.length })}
              </summary>
              <ul className="mt-1 flex flex-col gap-2 ps-4">
                {source.notes.edited.map((edit) => (
                  <li key={edit.noteId} className="flex flex-col gap-1">
                    <span dir="auto" className="font-medium">
                      {names?.notes.get(edit.noteId) ?? '…'}
                    </span>
                    {edit.fields.map((field) => (
                      <span key={field.field} className="flex flex-wrap items-baseline gap-2">
                        <Value value={field.before} />
                        <span aria-hidden className="text-ink-4 rtl:-scale-x-100">
                          →
                        </span>
                        <Value value={field.after} />
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        )}
        {counted
          .filter(([, count]) => count > 0)
          .map(([key, count]) => (
            <li key={key}>{t(key, { count })}</li>
          ))}
        {source.topics.renamed.map((renamed) => (
          <li key={renamed.topicId}>
            {t('changes.topicRenamed', { before: renamed.before, after: renamed.after })}
          </li>
        ))}
        {source.decks.changed.map((changed) => (
          <li key={changed.deckId}>
            {t('changes.deckChanged', { deck: names?.decks.get(changed.deckId) ?? '…' })}
          </li>
        ))}
        {source.settings.map((setting) => (
          <li key={setting.key} className="flex flex-wrap items-baseline gap-2">
            <span>{t(`setting.${setting.key}` as MessageKey)}:</span>
            <Value value={setting.before} />
            <span aria-hidden className="text-ink-4 rtl:-scale-x-100">
              →
            </span>
            <Value value={setting.after} />
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The incoming changes the engine last summarized (Y2b, and the manual mode's list). */
export function useIncoming(): IncomingSummary | null | undefined {
  const { bus } = useDevice()
  const [summary, setSummary] = useState<IncomingSummary | null>()
  useEffect(() => {
    bus
      .query('sync.incoming.get', {})
      .then((found) => setSummary(found as IncomingSummary | null))
      .catch(() => setSummary(null))
  }, [bus])
  return summary
}

/** Y2b: what the last sync brought, by source. */
export function ChangesDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const intl = useIntl()
  const summary = useIncoming()
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>{t('changes.title')}</DialogTitle>
          {summary && (
            <DialogDescription>
              {t('changes.meta', {
                when: intl.formatDate(summary.at, { dateStyle: 'medium', timeStyle: 'short' }),
                incoming: summary.incoming,
              })}
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="flex flex-col gap-5">
          {summary?.sources.map((source, i) => (
            <SourceChanges key={i} source={source} />
          ))}
        </div>
        <DialogFooter className="items-center sm:justify-between">
          <p className="text-[12px] text-ink-4">{t('changes.footer')}</p>
          <Button onClick={onClose}>{t('changes.done')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** "Rebase automatically" off: the incoming changes, before they're applied. */
export function IncomingDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const summary = useIncoming()
  const drastic = useDrastic(onClose)
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    setBusy(true)
    try {
      await bus.execute('sync.incoming.apply')
      onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
      await sync.refresh()
    }
  }
  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[640px]">
          <DialogHeader>
            <DialogTitle>{t('changes.toApply')}</DialogTitle>
            <DialogDescription>{t('changes.toApplyBody')}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-5">
            {summary?.sources.map((source, i) => (
              <SourceChanges key={i} source={source} />
            ))}
          </div>
          <DialogFooter className="flex-wrap gap-2">
            <Button variant="ghost" onClick={() => drastic.ask('discard')}>
              {t('changes.discardMine')}
            </Button>
            <Button variant="ghost" onClick={() => drastic.ask('overwrite')}>
              {t('changes.overwrite')}
            </Button>
            <Button disabled={busy} onClick={() => void apply()}>
              {t('changes.apply')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {drastic.dialog}
    </>
  )
}
