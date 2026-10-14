import type { JsonValue } from '@keiko/core'
import type { Conflict, IncomingSummary, SourceSummary } from '@keiko/data'
import type { MessageKey } from '@keiko/i18n'
import { Badge } from '@keiko/ui-web/components/badge'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { Input } from '@keiko/ui-web/components/input'
import { Progress } from '@keiko/ui-web/components/progress'
import { cn } from 'cn'
import { Check, ChevronDown, Flag, Loader2, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { toast } from '@keiko/ui-web/components/sonner'
import { goToActiveAccount, activateLibraryAccount } from '@/features/account/flow'
import { currentAccount } from '@/lib/auth'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useRead } from '@/lib/read'
import { useSync } from './context'
import { useSyncView } from './controller'
import { entityName, useDeviceNames } from './names'

/** Every sync screen (14), shown as the sync's state calls for it. */
export function SyncScreens() {
  const sync = useSync()
  const view = useSyncView(sync)
  useSyncedToast()
  const close = () => sync.show(null)
  return (
    <>
      <SyncingOverlay open={view.state === 'syncing' && view.phase === 'rebasing'} />
      {view.dialog?.kind === 'changes' && <ChangesDialog onClose={close} />}
      {view.dialog?.kind === 'awaitingReview' && <IncomingDialog onClose={close} />}
      {view.dialog?.kind === 'conflicts' && <ConflictsDialog onClose={close} />}
      {view.dialog?.kind === 'attach' && <AttachDialog count={view.dialog.count} onClose={close} />}
      {view.dialog?.kind === 'anotherAccount' && <AnotherAccountDialog onClose={close} />}
    </>
  )
}

/** Y1: while a rebase blocks editing. Not dismissable. */
function SyncingOverlay({ open }: { open: boolean }) {
  const t = useT()
  const steps: { key: MessageKey; state: 'done' | 'now' }[] = [
    { key: 'syncing.download', state: 'done' },
    { key: 'syncing.apply', state: 'now' },
    { key: 'syncing.reapply', state: 'now' },
  ]
  return (
    <Dialog open={open}>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-sm"
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="flex size-8 items-center justify-center rounded-md bg-brand text-white">
              <RefreshCw className="size-4" />
            </span>
            <DialogTitle>{t('syncing.title')}</DialogTitle>
          </div>
        </DialogHeader>
        <ul className="flex flex-col gap-2 text-[13px]">
          {steps.map((step) => (
            <li key={step.key} className="flex items-center gap-2">
              {step.state === 'done' ? (
                <Check className="size-4 text-green" />
              ) : (
                <Loader2 className="size-4 animate-spin text-ink-4" />
              )}
              {t(step.key)}
            </li>
          ))}
          <li className="flex items-center gap-2 text-ink-4">
            <span className="size-4" />
            {t('syncing.upload')}
          </li>
        </ul>
        <Progress value={50} />
        <DialogDescription>{t('syncing.note')}</DialogDescription>
      </DialogContent>
    </Dialog>
  )
}

/** Y2a: after a sync that brought changes. */
function useSyncedToast() {
  const t = useT()
  const sync = useSync()
  const { bus } = useDevice()
  const { synced } = useSyncView(sync)
  const intl = useIntl()
  const { deviceId: thisDevice } = useDevice()
  useEffect(() => {
    if (!synced) return
    sync.dismissSynced()
    const named = async () => {
      const summary = (await bus.query('sync.incoming.get', {})) as IncomingSummary | null
      // The account's devices, listed now: a signed-in device that just synced.
      const devices = await bus.query('device.list').catch(() => [])
      const name = (deviceId: string) =>
        deviceId === thisDevice
          ? t('changes.thisDevice')
          : (devices.find((d) => d.deviceId === deviceId)?.name ?? t('changes.anotherDevice'))
      const sources = summary
        ? [...new Set(summary.sources.map((s) => name(s.source.deviceId)))]
        : [t('changes.anotherDevice')]
      return intl.formatList(sources, { type: 'conjunction' })
    }
    named()
      .then((sources) => {
        toast.success(t('synced.title'), {
          description: t('synced.summary', {
            incoming: synced.incoming,
            reapplied: synced.reapplied,
            sources,
          }),
          action: {
            label: t('synced.view'),
            onClick: () => void bus.execute('ui.syncSummary.open'),
          },
        })
      })
      .catch(() => {})
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per sync that brought changes
  }, [synced])
}

/** A setting's or field's value, as the summary and conflicts show it. */
function Value({ value }: { value: JsonValue | undefined }) {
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
function SourceChanges({ source }: { source: SourceSummary }) {
  const t = useT()
  const intl = useIntl()
  const name = useDeviceNames()
  const names = useRead(
    async ({ synced }) => {
      const decks = new Map<string, string>()
      const ids = [
        ...source.reviews.flatMap((r) => (r.deckId ? [r.deckId] : [])),
        ...source.decks.changed.map((d) => d.deckId),
      ]
      for (const id of new Set(ids)) decks.set(id, (await synced.get('decks', id))?.name ?? '…')
      const notes = new Map<string, string>()
      for (const { noteId } of source.notes.edited) {
        notes.set(noteId, await entityName(synced, { kind: 'note', id: noteId }, t))
      }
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
function useIncoming(): IncomingSummary | null | undefined {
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
function ChangesDialog({ onClose }: { onClose: () => void }) {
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

/** Asks for a typed word before dropping or replacing history (sync.md §8). */
function TypedConfirm({
  word,
  title,
  body,
  onConfirm,
  onCancel,
}: {
  word: 'discard' | 'overwrite'
  title: MessageKey
  body: MessageKey
  onConfirm: () => Promise<void>
  onCancel: () => void
}) {
  const t = useT()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t(title)}</DialogTitle>
          <DialogDescription>{t(body, { word })}</DialogDescription>
        </DialogHeader>
        <Input dir="ltr" value={typed} onChange={(event) => setTyped(event.target.value)} />
        <DialogFooter>
          <Button variant="ghost" onClick={onCancel}>
            {t('confirm.cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={typed.trim() !== word || busy}
            onClick={() => {
              setBusy(true)
              void onConfirm().finally(() => setBusy(false))
            }}
          >
            {t(title)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The two ways out of a sync that can't go on: drop this device's changes, or the server's. */
export function useDrastic(onDone: () => void) {
  const { bus } = useDevice()
  const sync = useSync()
  const [asking, setAsking] = useState<null | 'discard' | 'overwrite'>(null)
  const run = async (word: 'discard' | 'overwrite') => {
    try {
      if (word === 'discard') {
        await bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })
      } else {
        await bus.execute(
          'sync.remote.overwrite',
          { confirmation: 'overwrite' },
          { confirmed: true },
        )
      }
      setAsking(null)
      onDone()
      await sync.refresh()
      void sync.syncNow()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }
  const dialog = asking && (
    <TypedConfirm
      word={asking}
      title={asking === 'discard' ? 'confirm.discardTitle' : 'confirm.overwriteTitle'}
      body={asking === 'discard' ? 'confirm.discardBody' : 'confirm.overwriteBody'}
      onConfirm={() => run(asking)}
      onCancel={() => setAsking(null)}
    />
  )
  return { ask: setAsking, dialog }
}

/** "Rebase automatically" off: the incoming changes, before they're applied. */
function IncomingDialog({ onClose }: { onClose: () => void }) {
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

/** One side of a conflict: who, when, and the value it keeps. */
function Side({
  label,
  who,
  at,
  selected,
  onSelect,
  children,
}: {
  label: string
  who: string
  at: number | null
  selected: boolean
  onSelect: () => void
  children: React.ReactNode
}) {
  const intl = useIntl()
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        'flex min-w-0 flex-1 flex-col gap-1.5 rounded-md border border-line bg-surface p-3 text-start transition-colors hover:bg-pane',
        selected && 'border-brand bg-brand-soft hover:bg-brand-soft',
      )}
    >
      <span className="flex flex-wrap items-baseline gap-x-2 text-[12px] text-ink-4">
        <span className="font-semibold text-ink-2">{label}</span>
        {who}
        {at !== null && (
          <span>{intl.formatDate(at, { dateStyle: 'medium', timeStyle: 'short' })}</span>
        )}
      </span>
      <span className="flex flex-col gap-1">{children}</span>
    </button>
  )
}

/** Y3: the changes that conflict, each decided Theirs or Mine (or dropped), then applied. */
function ConflictsDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const name = useDeviceNames()
  const drastic = useDrastic(onClose)
  const [conflicts, setConflicts] = useState<Conflict[]>([])
  const [decisions, setDecisions] = useState<ReadonlyMap<string, 'mine' | 'theirs'>>(new Map())
  const [busy, setBusy] = useState(false)
  const load = () =>
    bus
      .query('sync.conflict.list')
      .then((found) => setConflicts(found as Conflict[]))
      .catch(() => {})
  useEffect(() => {
    void load()
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- read when the dialog opens
  }, [])
  const titles = useRead(
    async ({ synced }) => {
      const titled = new Map<string, string>()
      for (const conflict of conflicts) {
        titled.set(
          conflict.id,
          conflict.entity
            ? await entityName(synced, conflict.entity, t)
            : t('conflicts.entity.other'),
        )
      }
      return titled
    },
    [conflicts],
  )
  const decide = (id: string, keep: 'mine' | 'theirs') =>
    setDecisions((current) => new Map(current).set(id, keep))
  // "Theirs" drops what no longer applies too; "Mine" leaves it to drop one by one (it can't
  // succeed).
  const all = (keep: 'mine' | 'theirs') =>
    setDecisions(
      new Map(
        conflicts.flatMap((c) =>
          keep === 'mine' && (c.kind === 'invalid' || c.kind === 'epoch')
            ? []
            : [[c.id, keep] as const],
        ),
      ),
    )
  const apply = async () => {
    setBusy(true)
    try {
      for (const conflict of conflicts) {
        const keep = decisions.get(conflict.id)
        if (keep) await bus.execute('sync.conflict.resolve', { conflictId: conflict.id, keep })
      }
      await sync.refresh()
      if (sync.get().phase === 'conflicts') {
        // A change that failed again after "Mine" comes back with its reason.
        setDecisions(new Map())
        await load()
      } else onClose()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const decided = conflicts.every((c) => decisions.has(c.id))

  return (
    <>
      <Dialog open>
        <DialogContent
          showCloseButton={false}
          onEscapeKeyDown={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
          className="max-h-[85vh] overflow-y-auto sm:max-w-[720px]"
        >
          <DialogHeader>
            <div className="flex items-center gap-2">
              <Flag className="size-4 text-amber" />
              <DialogTitle>{t('conflicts.title', { count: conflicts.length })}</DialogTitle>
            </div>
            <DialogDescription>{t('conflicts.body')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-wrap items-center gap-2 border-b border-line-soft pb-3">
            <span className="text-[13px] text-ink-4">{t('conflicts.forAll')}</span>
            <Button variant="outline" size="sm" onClick={() => all('theirs')}>
              {t('conflicts.allTheirs')}
            </Button>
            <Button variant="outline" size="sm" onClick={() => all('mine')}>
              {t('conflicts.allMine')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="ms-auto">
                  {t('conflicts.more')}
                  <ChevronDown />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => drastic.ask('discard')}>
                  {t('confirm.discardTitle')}
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onSelect={() => drastic.ask('overwrite')}>
                  {t('confirm.overwriteTitle')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <ul className="flex flex-col gap-5">
            {conflicts.map((conflict) => {
              const decision = decisions.get(conflict.id) ?? null
              const theirsWho = conflict.theirs ? name(conflict.theirs.deviceId) : ''
              const onlyDrop = conflict.kind === 'invalid' || conflict.kind === 'epoch'
              return (
                <li key={conflict.id} className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span dir="auto" className="font-serif text-[16px]">
                      {titles?.get(conflict.id) ?? '…'}
                    </span>
                    {conflict.fields.map((field) => (
                      <Badge key={field.field} variant="secondary" className="font-mono">
                        {field.field}
                      </Badge>
                    ))}
                    {conflict.kind === 'remoteDeleted' && (
                      <Badge variant="destructive">
                        {t('conflicts.deletedOn', { device: theirsWho })}
                      </Badge>
                    )}
                    {conflict.kind === 'localDeleted' && (
                      <Badge variant="destructive">{t('conflicts.deletedHere')}</Badge>
                    )}
                  </div>
                  {onlyDrop ? (
                    <div className="flex flex-wrap items-center gap-3 rounded-md bg-warn-tint p-3 text-[13px]">
                      <span className="flex-1">
                        {conflict.kind === 'epoch'
                          ? t('conflicts.epoch')
                          : t('conflicts.noLonger', { reason: conflict.reason ?? '' })}
                      </span>
                      <Button
                        size="sm"
                        variant={decision ? 'default' : 'outline'}
                        onClick={() => decide(conflict.id, 'theirs')}
                      >
                        {t('conflicts.drop')}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Side
                        label={t('conflicts.theirs')}
                        who={theirsWho}
                        at={conflict.theirs?.at ?? null}
                        selected={decision === 'theirs'}
                        onSelect={() => decide(conflict.id, 'theirs')}
                      >
                        {conflict.kind === 'remoteDeleted' ? (
                          <span className="text-ink-4 italic">{t('conflicts.deletedValue')}</span>
                        ) : (
                          conflict.fields.map((field) => (
                            <Value key={field.field} value={field.theirs} />
                          ))
                        )}
                      </Side>
                      <Side
                        label={t('conflicts.mine')}
                        who={t('changes.thisDevice')}
                        at={conflict.mine.at}
                        selected={decision === 'mine'}
                        onSelect={() => decide(conflict.id, 'mine')}
                      >
                        {conflict.kind === 'localDeleted' ? (
                          <span className="text-ink-4 italic">{t('conflicts.deletedValue')}</span>
                        ) : (
                          conflict.fields.map((field) => (
                            <Value key={field.field} value={field.mine} />
                          ))
                        )}
                      </Side>
                    </div>
                  )}
                  {conflict.extraEffects && conflict.extraEffects.length > 0 && (
                    <ExtraEffects effects={conflict.extraEffects} />
                  )}
                  {conflict.alsoDrops.length > 0 && (
                    <p className="rounded-md bg-warn-tint px-3 py-2 text-[12px] text-ink-2">
                      {t('conflicts.alsoDrops', { count: conflict.alsoDrops.length })}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>

          <DialogFooter className="items-center sm:justify-between">
            <p className="text-[12px] text-ink-4">{t('conflicts.footer')}</p>
            <Button
              disabled={!decided || busy || conflicts.length === 0}
              onClick={() => void apply()}
            >
              {t('conflicts.apply')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {drastic.dialog}
    </>
  )
}

/** What a change would now also do ("Does more now"). */
function ExtraEffects({ effects }: { effects: NonNullable<Conflict['extraEffects']> }) {
  const t = useT()
  const names = useRead(
    async ({ synced }) =>
      Promise.all(effects.map((effect) => entityName(synced, effect.entity, t))),
    [effects],
  )
  return (
    <div className="rounded-md bg-warn-tint px-3 py-2 text-[12px] text-ink-2">
      <p>{t('conflicts.doesMore')}</p>
      <ul className="list-disc ps-5">
        {effects.map((effect, i) => (
          <li key={i}>
            {effect.effect === 'deleted'
              ? t('conflicts.alsoDeletes', { entity: names?.[i] ?? '…' })
              : t('conflicts.alsoUntags', { entity: names?.[i] ?? '…', tag: effect.tag ?? '' })}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A library made without an account meets an account that has one (server.md §3.4). */
function AttachDialog({ count, onClose }: { count: number; onClose: () => void }) {
  const t = useT()
  const { bus } = useDevice()
  const sync = useSync()
  const [busy, setBusy] = useState(false)
  const choose = async (merge: boolean) => {
    setBusy(true)
    try {
      if (!merge) {
        await bus.execute('sync.local.discard', { confirmation: 'discard' }, { confirmed: true })
      }
      onClose()
      void sync.syncNow({ merge })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const option = (merge: boolean, title: MessageKey, hint: MessageKey) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => void choose(merge)}
      className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4 text-start transition-colors hover:bg-pane"
    >
      <span className="text-[14px] font-semibold">{t(title)}</span>
      <span className="text-[13px] text-ink-3">{t(hint)}</span>
    </button>
  )
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t('attach.title')}</DialogTitle>
          <DialogDescription>{t('attach.body', { count })}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {option(true, 'attach.merge', 'attach.mergeHint')}
          {option(false, 'attach.useAccount', 'attach.useAccountHint')}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The browser's active account isn't this library's (the server refused a sync: server.md
 * §3.4), say after switching libraries offline. Nothing syncs until the user picks: this
 * library's account, or the active account's library.
 */
function AnotherAccountDialog({ onClose }: { onClose: () => void }) {
  const t = useT()
  const device = useDevice()
  const sync = useSync()
  const account = useRead(({ local }) => local.get('account', 'device'), [])
  const [active, setActive] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    currentAccount()
      .then((current) => setActive(current?.name ?? null))
      .catch(() => {})
  }, [])
  const library = account?.name || device.library.profile?.name || t('shell.device')
  const choose = async (stay: boolean) => {
    setBusy(true)
    try {
      if (!stay) return await goToActiveAccount(device)
      const synced = await activateLibraryAccount(device)
      onClose()
      if (synced) void sync.syncNow()
      else await sync.accountChanged()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const option = (stay: boolean, title: string, hint: string) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => void choose(stay)}
      className="flex flex-col gap-1 rounded-md border border-line bg-surface p-4 text-start transition-colors hover:bg-pane"
    >
      <span dir="auto" className="text-[14px] font-semibold">
        {title}
      </span>
      <span className="text-[13px] text-ink-3">{hint}</span>
    </button>
  )
  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={(event) => event.preventDefault()}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle>{t('anotherAccount.title')}</DialogTitle>
          <DialogDescription>
            {t('anotherAccount.body', { library, active: active ?? '…' })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          {option(
            true,
            t('anotherAccount.stay', { library }),
            t('anotherAccount.stayHint', { library }),
          )}
          {active !== null &&
            option(false, t('anotherAccount.leave', { active }), t('anotherAccount.leaveHint'))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
