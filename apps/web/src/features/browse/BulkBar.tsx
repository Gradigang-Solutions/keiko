import { CONTEXT_CARDS_MAX } from '@keiko/commands'
import { Confirm } from '@/components/Confirm'
import { Button } from '@keiko/ui-web/components/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { RadioGroup } from '@keiko/ui-web/components/radio-group'
import { toast } from '@keiko/ui-web/components/sonner'
import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronDown, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useDevice } from '@/lib/deviceContext'
import { DueDateDialog, NoteTypeDialog, TopicsInput } from '@/features/editor'
import { reportFailure, useRun } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useQueries, useQuery } from '@/lib/read'
import { useView } from '@/lib/views'
import { DeckSelect } from '@/components/DeckSelect'
import { IconButton } from '@/components/buttons/IconButton'
import { FormDialog } from '@/components/dialogs/FormDialog'
import { RadioOption } from '@/components/forms/RadioOption'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'

type Open = 'retag' | 'move' | 'dueDate' | 'reposition' | 'noteType' | 'delete' | null

export function BulkBar({
  cardIds: chosen,
  onClear,
  onDone,
}: {
  cardIds: string[]
  onClear: () => void
  onDone: () => void
}) {
  const t = useT()
  const format = useFormat()
  const phone = usePhone()
  const { bus } = useDevice()
  const run = useRun()
  const [open, setOpen] = useState<Open>(null)
  // Read from the store, so a suspend, type change or delete since selecting shows at once.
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
  const ai = useAiEnabled()
  const editWithAi = () => {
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
    more?: boolean
    off?: string
  }[] = [
    { key: 'retag', label: t('browse.retag'), run: () => setOpen('retag'), phone: true },
    { key: 'move', label: t('browse.move'), run: () => setOpen('move'), phone: true },
    {
      key: 'suspend',
      label: t(suspended ? 'browse.unsuspend' : 'browse.suspend'),
      run: () => run(suspended ? 'card.unsuspend' : 'card.suspend', { cardIds }),
      phone: true,
    },
    {
      key: 'bury',
      label: t(buried ? 'browse.unbury' : 'browse.bury'),
      run: () => run(buried ? 'card.unbury' : 'card.bury', { cardIds }),
      more: true,
    },
    {
      key: 'forget',
      label: t('review.forget'),
      run: () => run('card.forget', { cardIds }),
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
              {action.off && <span className="max-w-60 text-meta text-ink-4">{action.off}</span>}
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  return (
    <>
      {phone ? (
        <nav className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-surface px-2 pt-2 pb-safe-sheet">
          {[...main, deleting].map((action) => (
            <button
              key={action.key}
              type="button"
              className={cn('px-2 text-ui font-medium', action.tone ?? 'text-brand-text')}
              onClick={action.run}
            >
              {action.label}
            </button>
          ))}
          {more(
            <button type="button" className="px-2 text-ui font-medium text-brand-text">
              {t('browse.more')}
            </button>,
          )}
        </nav>
      ) : (
        <div className="absolute inset-x-0 bottom-6 z-10 flex justify-center px-4">
          <div className="flex max-w-full items-center gap-1 rounded-xl border border-line bg-surface p-1.5 ps-3 shadow-[0_8px_24px_rgba(20,20,30,0.12)]">
            <span className="me-2 flex shrink-0 items-center gap-1.5 text-ui text-ink-3">
              <span className="rounded-md bg-brand px-1.5 font-mono text-meta text-on-brand">
                {format.number(cardIds.length)}
              </span>
              {t('browse.selectedShort')}
            </span>
            {main.map((action) => (
              <Button
                key={action.key}
                variant="ghost"
                size="sm"
                className={cn('h-8 text-ui', action.tone)}
                onClick={action.run}
              >
                {action.label}
              </Button>
            ))}
            {more(
              <Button variant="ghost" size="sm" className="h-8 text-ui">
                {t('browse.more')}
                <ChevronDown className="size-3.5" />
              </Button>,
            )}
            <Button
              variant="ghost"
              size="sm"
              className={cn('h-8 text-ui', deleting.tone)}
              onClick={deleting.run}
            >
              {deleting.label}
            </Button>
            <IconButton
              label={t('browse.clearSelection')}
              size="sm"
              inkOnHover
              className="ms-1"
              onClick={onClear}
            >
              <X />
            </IconButton>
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
      <Confirm
        open={open === 'delete'}
        onOpenChange={(on) => setOpen(on ? 'delete' : null)}
        title={t('browse.deleteTitle', { count: cardIds.length })}
        body={t('browse.deleteBody')}
        action={t('browse.delete')}
        destructive
        onConfirm={() =>
          void bus.execute('card.delete', { cardIds }, { confirmed: true }).then(onDone).catch(fail)
        }
      />
    </>
  )
}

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
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('browse.retagTitle')}
      description={t('browse.retagBody', { count: noteIds.length })}
      submitLabel={t('browse.retag')}
      submitDisabled={add.length === 0 && remove.length === 0}
      onSubmit={() => void submit()}
      gap="4"
    >
      <TopicsInput label={t('browse.retagAdd')} value={add} onChange={setAdd} />
      <TopicsInput label={t('browse.retagRemove')} value={remove} onChange={setRemove} />
    </FormDialog>
  )
}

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
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('browse.moveTitle', { count: cardIds.length })}
      description={t('browse.moveBody')}
      submitLabel={t('browse.move')}
      submitDisabled={!deckId}
      onSubmit={() =>
        deckId &&
        void bus
          .execute('card.move', { cardIds, deckId })
          .then(onClose)
          .catch((error: unknown) => reportFailure(t, error))
      }
      gap="4"
    >
      <DeckSelect value={deckId} onChange={setDeckId} />
    </FormDialog>
  )
}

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
    <FormDialog
      open={open}
      onClose={onClose}
      title={t('browse.repositionTitle', { count: cardIds.length })}
      description={t('browse.repositionBody')}
      submitLabel={t('browse.reposition')}
      onSubmit={() => void submit()}
      gap="4"
    >
      <RadioGroup value={order} onValueChange={(v) => setOrder(v as 'shown' | 'shuffle')}>
        <RadioOption value="shown">{t('browse.repositionShown')}</RadioOption>
        <RadioOption value="shuffle">{t('browse.repositionShuffle')}</RadioOption>
      </RadioGroup>
    </FormDialog>
  )
}
