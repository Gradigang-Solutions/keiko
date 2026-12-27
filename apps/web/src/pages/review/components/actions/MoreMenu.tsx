import { fixReasons } from '@keiko/commands'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@keiko/ui-web/components/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@keiko/ui-web/components/dropdown-menu'
import { MoreHorizontal, Sparkle } from 'lucide-react'
import { useContext, useState } from 'react'
import { useProposalToast } from '@/features/ai'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { CommandKeys } from '@/shared/ui/controls/CommandKeys'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { CardInfo, DueDateDialog } from '@/features/cards'
import { ReviewUndo, useReviewStep } from '../../hooks/useReviewStep'
import { keepKeysOnCard } from '../../lib/keepKeysOnCard'
import { FlagItems } from './FlagItems'

const item = (label: string, onSelect: () => void) => (
  <DropdownMenuItem onSelect={onSelect}>{label}</DropdownMenuItem>
)

export function MoreMenu({ cardId, ai }: { cardId: string; ai: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
  const [dueDate, setDueDate] = useState(false)
  const [info, setInfo] = useState(false)
  const step = useReviewStep()
  const undo = useContext(ReviewUndo)?.undo
  const card = useQuery('card.list', { cardIds: [cardId] })?.[0] ?? null
  const proposalToast = useProposalToast()
  const fix = (reason: (typeof fixReasons)[number]) =>
    void proposalToast(
      { working: 'review.fixing', proposed: 'review.fixProposed', none: 'review.fixNone' },
      () => bus.execute('ai.card.fix', { cardId, reason }),
    )
  const forNote = async (id: 'card.bury' | 'card.suspend') => {
    if (!card) return
    const cards = await bus.query('card.list', { noteIds: [card.noteId] })
    const cardIds = cards.flatMap((c) => (c ? [c.id] : []))
    await bus.execute(id, { cardIds }, step).catch((error: unknown) => reportFailure(t, error))
  }
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t('review.more')}>
            <MoreHorizontal />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48" onCloseAutoFocus={keepKeysOnCard}>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>{t('review.flagCard')}</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <FlagItems
                current={card?.flag ?? null}
                onSet={(flag) => run('card.flag', { cardIds: [cardId], flag }, step)}
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuSeparator />
          {item(t('review.buryCard'), () => run('card.bury', { cardIds: [cardId] }, step))}
          {item(t('review.buryNote'), () => void forNote('card.bury'))}
          {item(t('review.suspendCard'), () => run('card.suspend', { cardIds: [cardId] }, step))}
          {item(t('review.suspendNote'), () => void forNote('card.suspend'))}
          <DropdownMenuSeparator />
          {item(t('review.forget'), () => run('card.forget', { cardIds: [cardId] }, step))}
          {item(t('review.dueDate'), () => setDueDate(true))}
          <DropdownMenuSeparator />
          {ai && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Sparkle className="text-brand-text" />
                {t('review.fixWithAi')}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {fixReasons.map((reason) => (
                  <DropdownMenuItem key={reason} onSelect={() => fix(reason)}>
                    {t(`ask.fixReason.${reason}`)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {item(t('editor.info'), () => setInfo(true))}
          <DropdownMenuItem onSelect={() => run('ui.cardEditor.open', { cardId })}>
            {t('review.edit')}
            <CommandKeys id="ui.cardEditor.open" className="ms-auto" />
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {item(t('review.undo'), () => undo?.())}
        </DropdownMenuContent>
      </DropdownMenu>
      <DueDateDialog
        cardIds={[cardId]}
        open={dueDate}
        onOpenChange={setDueDate}
        {...(step.undoScope ? { undoScope: step.undoScope } : {})}
      />
      <Dialog open={info} onOpenChange={setInfo}>
        <DialogContent data-holds="nothing" className="sm:max-w-prompt">
          <DialogHeader>
            <DialogTitle>{t('editor.info')}</DialogTitle>
          </DialogHeader>
          <CardInfo cardId={cardId} />
        </DialogContent>
      </Dialog>
    </>
  )
}
