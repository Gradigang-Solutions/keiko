import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@keiko/ui-web/components/alert-dialog'
import { Button } from '@keiko/ui-web/components/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { cn } from 'cn'
import { X } from 'lucide-react'
import { useState } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { DueDateDialog, NoteTypeDialog, TopicsInput } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQueries, useQuery } from '@/lib/read'
import { DeckSelect } from '@/components/DeckSelect'
import type { CardSummary } from '@/lib/cards'

type Open = 'retag' | 'move' | 'dueDate' | 'noteType' | 'delete' | null

/**
 * What can be done to the selected cards (06 §5): retag their notes, move them, suspend or
 * unsuspend, reset to new, set a due date, change their notes' type (all of one type), delete. Floating at the bottom of the table; on a
 * phone, the bar across the bottom (M08).
 */
export function BulkBar({
  selected,
  onClear,
  onDone,
}: {
  selected: ReadonlyMap<string, CardSummary>
  onClear: () => void
  /** After a change that removes the cards from view (delete). */
  onDone: () => void
}) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const { bus } = useDevice()
  const [open, setOpen] = useState<Open>(null)
  const cards = [...selected.values()]
  const cardIds = cards.map((card) => card.id)
  const noteIds = [...new Set(cards.map((card) => card.noteId))]
  // From the store, not the copies taken at selection: they'd keep the label from before a suspend.
  const suspended =
    useQueries(
      async (ask) =>
        cardIds.length > 0 &&
        (await ask('card.list', { cardIds })).every((card) => card?.suspended === true),
      [cardIds.join(' ')],
    ) ?? false
  const fail = (error: unknown) => reportFailure(t, error)
  // Their notes' type, when they share one: the change maps its fields and cards.
  const typeIds = [...new Set(cards.map((card) => card.noteTypeId))]
  const oneType = typeIds.length === 1 ? typeIds[0]! : null
  const noteType = useQuery(
    'noteType.get',
    open === 'noteType' && oneType ? { noteTypeId: oneType } : null,
  )

  const actions: {
    key: string
    label: string
    run: () => void
    tone?: string
    phone?: boolean
    /** Why it's off, when it is. */
    off?: string
  }[] = [
    { key: 'retag', label: t('browse.retag'), run: () => setOpen('retag'), phone: true },
    { key: 'move', label: t('browse.move'), run: () => setOpen('move'), phone: true },
    {
      key: 'suspend',
      label: t(suspended ? 'browse.unsuspend' : 'browse.suspend'),
      run: () =>
        void bus.execute(suspended ? 'card.unsuspend' : 'card.suspend', { cardIds }).catch(fail),
      phone: true,
    },
    {
      key: 'forget',
      label: t('review.forget'),
      run: () => void bus.execute('card.forget', { cardIds }).catch(fail),
    },
    { key: 'dueDate', label: t('review.dueDate'), run: () => setOpen('dueDate') },
    {
      key: 'noteType',
      label: t('browse.noteType'),
      run: () => setOpen('noteType'),
      ...(oneType ? {} : { off: t('browse.noteTypeMixed') }),
    },
    {
      key: 'delete',
      label: t('browse.delete'),
      run: () => setOpen('delete'),
      tone: 'text-red',
      phone: true,
    },
  ]

  return (
    <>
      {phone ? (
        <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-surface px-2 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
          {actions
            .filter((action) => action.phone)
            .map((action) => (
              <button
                key={action.key}
                type="button"
                className={cn('px-2 text-[13px] font-medium', action.tone ?? 'text-brand-text')}
                onClick={action.run}
              >
                {action.label}
              </button>
            ))}
        </nav>
      ) : (
        <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center">
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1.5 ps-3 shadow-[0_8px_24px_rgba(20,20,30,0.12)]">
            <span className="me-2 flex items-center gap-1.5 text-[13px] text-ink-3">
              <span className="rounded-md bg-brand px-1.5 font-mono text-[12px] text-white">
                {format.number(selected.size)}
              </span>
              {t('browse.selectedShort')}
            </span>
            {actions.map((action) => (
              <Button
                key={action.key}
                variant="ghost"
                size="sm"
                className={cn('h-8 text-[13px]', action.tone)}
                disabled={action.off !== undefined}
                title={action.off}
                onClick={action.run}
              >
                {action.label}
              </Button>
            ))}
            <button
              type="button"
              aria-label={t('browse.clearSelection')}
              className="ms-1 rounded-md p-1.5 text-ink-4 hover:bg-pane hover:text-ink-1"
              onClick={onClear}
            >
              <X className="size-4" />
            </button>
          </div>
        </div>
      )}
      <RetagDialog noteIds={noteIds} open={open === 'retag'} onClose={() => setOpen(null)} />
      <MoveDialog cardIds={cardIds} open={open === 'move'} onClose={() => setOpen(null)} />
      {open === 'noteType' && noteType && (
        <NoteTypeDialog noteIds={noteIds} from={noteType} onClose={() => setOpen(null)} />
      )}
      <DueDateDialog
        cardIds={cardIds}
        open={open === 'dueDate'}
        onOpenChange={(on) => setOpen(on ? 'dueDate' : null)}
      />
      <AlertDialog open={open === 'delete'} onOpenChange={(on) => setOpen(on ? 'delete' : null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('browse.deleteTitle', { count: cardIds.length })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('browse.deleteBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red text-white hover:bg-red/90"
              onClick={() =>
                void bus
                  .execute('card.delete', { cardIds }, { confirmed: true })
                  .then(onDone)
                  .catch(fail)
              }
            >
              {t('browse.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** Retag: topics to add to the selected cards' notes, and topics to take off. */
function RetagDialog({
  noteIds,
  open,
  onClose,
}: {
  noteIds: string[]
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [add, setAdd] = useState<string[]>([])
  const [remove, setRemove] = useState<string[]>([])
  const submit = () =>
    bus
      .execute('note.tags.update', { noteIds, add, remove })
      .then(() => {
        setAdd([])
        setRemove([])
        onClose()
      })
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('browse.retagTitle')}</DialogTitle>
          <DialogDescription>{t('browse.retagBody', { count: noteIds.length })}</DialogDescription>
        </DialogHeader>
        <TopicsInput label={t('browse.retagAdd')} value={add} onChange={setAdd} />
        <TopicsInput label={t('browse.retagRemove')} value={remove} onChange={setRemove} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button disabled={add.length === 0 && remove.length === 0} onClick={() => void submit()}>
            {t('browse.retag')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Move: the deck the selected cards go to. */
function MoveDialog({
  cardIds,
  open,
  onClose,
}: {
  cardIds: string[]
  open: boolean
  onClose: () => void
}) {
  const t = useT()
  const { bus } = useDevice()
  const [deckId, setDeckId] = useState<string | null>(null)
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('browse.moveTitle', { count: cardIds.length })}</DialogTitle>
          <DialogDescription>{t('browse.moveBody')}</DialogDescription>
        </DialogHeader>
        <DeckSelect value={deckId} onChange={setDeckId} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button
            disabled={!deckId}
            onClick={() =>
              deckId &&
              void bus
                .execute('card.move', { cardIds, deckId })
                .then(onClose)
                .catch((error: unknown) => reportFailure(t, error))
            }
          >
            {t('browse.move')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
