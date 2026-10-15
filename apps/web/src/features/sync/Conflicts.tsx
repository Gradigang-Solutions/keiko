import type { Conflict } from '@keiko/data'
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
import { cn } from 'cn'
import { ChevronDown, Flag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useIntl } from 'react-intl'
import { toast } from '@keiko/ui-web/components/sonner'
import { useDevice } from '@/lib/deviceContext'
import { useT } from '@/lib/language'
import { useQueries } from '@/lib/read'
import { useSync } from '@/lib/syncContext'
import { entityNames, useDeviceNames } from './names'
import { Value } from './Changes'
import { useDrastic } from './Drastic'

/** One side of a conflict: who, when, and the value it keeps. */
export function Side({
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
export function ConflictsDialog({ onClose }: { onClose: () => void }) {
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
  const titles = useQueries(
    async (ask) => {
      const named = conflicts.filter((conflict) => conflict.entity)
      const names = await entityNames(
        ask,
        named.map((conflict) => conflict.entity!),
        t,
      )
      const titled = new Map<string, string>()
      for (const conflict of conflicts) titled.set(conflict.id, t('conflicts.entity.other'))
      named.forEach((conflict, i) => titled.set(conflict.id, names[i]!))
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
export function ExtraEffects({ effects }: { effects: NonNullable<Conflict['extraEffects']> }) {
  const t = useT()
  const names = useQueries(
    async (ask) =>
      entityNames(
        ask,
        effects.map((effect) => effect.entity),
        t,
      ),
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
