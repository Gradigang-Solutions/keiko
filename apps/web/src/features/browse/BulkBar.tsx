import { CONTEXT_CARDS_MAX } from '@keiko/commands'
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { RadioGroup, RadioGroupItem } from '@keiko/ui-web/components/radio-group'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from 'cn'
import { ChevronDown, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { DueDateDialog, NoteTypeDialog, TopicsInput } from '@/features/editor'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQueries, useQuery, useSettingValue } from '@/lib/read'
import { useView } from '@/lib/views'
import { DeckSelect } from '@/components/DeckSelect'

type Open = 'retag' | 'move' | 'dueDate' | 'reposition' | 'noteType' | 'delete' | null

/**
 * What can be done to the selected cards (06 §5): retag their notes, move them, suspend or
 * unsuspend, edit them with AI (while it's on), delete; under More, bury or unbury, reset to new,
 * set a due date, study them next, change their notes' type (all of one type). Floating at the bottom of the table; on a
 * phone, the bar across the bottom (M08).
 */
export function BulkBar({
  cardIds: chosen,
  onClear,
  onDone,
}: {
  /** The selected cards' ids. */
  cardIds: string[]
  onClear: () => void
  /** After a change that removes the cards from view (delete). */
  onDone: () => void
}) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const { bus } = useDevice()
  const [open, setOpen] = useState<Open>(null)
  // The selected cards as stored now, not as they were when selected: a suspend, a note type
  // change or a delete since shows at once.
  const cards =
    useQueries(
      async (ask) =>
        (await ask('card.list', { cardIds: chosen })).flatMap((card) =>
          card && !card.deleted ? [card] : [],
        ),
      [chosen.join(' ')],
    ) ?? []
  const cardIds = cards.map((card) => card.id)
  const noteIds = [...new Set(cards.map((card) => card.noteId))]
  const suspended = cards.length > 0 && cards.every((card) => card.suspended)
  const buried = cards.length > 0 && cards.every((card) => card.buried)
  const fail = (error: unknown) => reportFailure(t, error)
  const ai = useSettingValue('ai.enabled') === true
  // Edit with AI (06): an Ask AI chat about these cards, which says what to change.
  const editWithAi = () => {
    // The most a chat's context points at.
    if (cardIds.length > CONTEXT_CARDS_MAX) {
      toast(t('browse.editWithAiLimit', { count: CONTEXT_CARDS_MAX }))
      return
    }
    const chatId = crypto.randomUUID()
    void bus
      .execute('ai.card.edit', { chatId, cardIds })
      .then(() => bus.execute('nav.ai.open', { chatId }))
      .catch(fail)
  }
  // Their notes' type, when they share one: the change maps its fields and cards.
  const typeIds = [...new Set(cards.flatMap((card) => (card.noteTypeId ? [card.noteTypeId] : [])))]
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
    /** In the More menu: the bar keeps the actions used most. */
    more?: boolean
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
      key: 'bury',
      label: t(buried ? 'browse.unbury' : 'browse.bury'),
      run: () => void bus.execute(buried ? 'card.unbury' : 'card.bury', { cardIds }).catch(fail),
      more: true,
    },
    {
      key: 'forget',
      label: t('review.forget'),
      run: () => void bus.execute('card.forget', { cardIds }).catch(fail),
      more: true,
    },
    { key: 'dueDate', label: t('review.dueDate'), run: () => setOpen('dueDate'), more: true },
    {
      key: 'reposition',
      label: t('browse.reposition'),
      run: () => setOpen('reposition'),
      more: true,
    },
    {
      key: 'noteType',
      label: t('browse.noteType'),
      run: () => setOpen('noteType'),
      more: true,
      ...(oneType ? {} : { off: t('browse.noteTypeMixed') }),
    },
    ...(ai
      ? [
          {
            key: 'ai',
            label: t('browse.editWithAi'),
            run: editWithAi,
            tone: 'bg-brand-soft text-brand-text',
            phone: true,
          },
        ]
      : []),
    {
      key: 'delete',
      label: t('browse.delete'),
      run: () => setOpen('delete'),
      tone: 'text-red',
      phone: true,
    },
  ]

  const main = actions.filter((action) => !action.more && action.key !== 'delete')
  const deleting = actions.find((action) => action.key === 'delete')!
  const more = (trigger: ReactNode) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align="center" side="top" className="min-w-52">
        {actions
          .filter((action) => action.more)
          .map((action) => (
            <DropdownMenuItem
              key={action.key}
              disabled={action.off !== undefined}
              className="flex-col items-start gap-0.5"
              onSelect={action.run}
            >
              {action.label}
              {action.off && <span className="max-w-60 text-[12px] text-ink-4">{action.off}</span>}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <>
      {phone ? (
        <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-surface px-2 pt-2 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
          {[...main, deleting].map((action) => (
            <button
              key={action.key}
              type="button"
              className={cn('px-2 text-[13px] font-medium', action.tone ?? 'text-brand-text')}
              onClick={action.run}
            >
              {action.label}
            </button>
          ))}
          {more(
            <button type="button" className="px-2 text-[13px] font-medium text-brand-text">
              {t('browse.more')}
            </button>,
          )}
        </nav>
      ) : (
        <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center px-4">
          <div className="flex max-w-full items-center gap-1 rounded-xl border border-line bg-surface p-1.5 ps-3 shadow-[0_8px_24px_rgba(20,20,30,0.12)]">
            <span className="me-2 flex shrink-0 items-center gap-1.5 text-[13px] text-ink-3">
              <span className="rounded-md bg-brand px-1.5 font-mono text-[12px] text-on-brand">
                {format.number(cardIds.length)}
              </span>
              {t('browse.selectedShort')}
            </span>
            {main.map((action) => (
              <Button
                key={action.key}
                variant="ghost"
                size="sm"
                className={cn('h-8 text-[13px]', action.tone)}
                onClick={action.run}
              >
                {action.label}
              </Button>
            ))}
            {more(
              <Button variant="ghost" size="sm" className="h-8 text-[13px]">
                {t('browse.more')}
                <ChevronDown className="size-3.5" />
              </Button>,
            )}
            <Button
              variant="ghost"
              size="sm"
              className={cn('h-8 text-[13px]', deleting.tone)}
              onClick={deleting.run}
            >
              {deleting.label}
            </Button>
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
      <RepositionDialog
        cardIds={cardIds}
        open={open === 'reposition'}
        onClose={() => setOpen(null)}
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
              className="bg-red text-on-red hover:bg-red/90"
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

/**
 * Study next: the selected new cards to the front of the new-card queue, in the order Browse shows
 * them (its sort, then their place in the queue) or shuffled (`card.reposition`).
 */
function RepositionDialog({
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
  const shown = useView('browse.sort')
  const [order, setOrder] = useState<'shown' | 'shuffle'>('shown')
  const submit = () =>
    bus
      .execute('card.reposition', {
        cardIds,
        sort: order === 'shuffle' ? [{ by: 'random' }] : [shown],
      })
      .then(onClose)
      .catch((error: unknown) => reportFailure(t, error))
  return (
    <Dialog open={open} onOpenChange={(on) => !on && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('browse.repositionTitle', { count: cardIds.length })}</DialogTitle>
          <DialogDescription>{t('browse.repositionBody')}</DialogDescription>
        </DialogHeader>
        <RadioGroup value={order} onValueChange={(v) => setOrder(v as 'shown' | 'shuffle')}>
          <label className="flex items-center gap-2.5 text-[13.5px]">
            <RadioGroupItem value="shown" />
            {t('browse.repositionShown')}
          </label>
          <label className="flex items-center gap-2.5 text-[13.5px]">
            <RadioGroupItem value="shuffle" />
            {t('browse.repositionShuffle')}
          </label>
        </RadioGroup>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {t('dialog.cancel')}
          </Button>
          <Button onClick={() => void submit()}>{t('browse.reposition')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
