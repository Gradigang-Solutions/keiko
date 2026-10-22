import { CONTEXT_CARDS_MAX } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useAiEnabled } from '@/lib/ai/useAiEnabled'
import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import type { BulkBar } from './useBulkBar'

export interface BulkAction {
  key: string
  label: string
  run: () => void
  tone?: string
  /** In the "more" menu rather than on the bar. */
  more?: boolean
  /** Why it can't run now. */
  off?: string
}

/** The bar's actions, the menu's, and Delete, which each bar places at its end. */
export function useBulkActions({ cardIds, suspended, buried, oneType, setOpen }: BulkBar) {
  const t = useT()
  const { bus } = useDevice()
  const run = useRun()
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
      .catch((error: unknown) => reportFailure(t, error))
  }

  const actions: BulkAction[] = [
    { key: 'retag', label: t('browse.retag'), run: () => setOpen('retag') },
    { key: 'move', label: t('browse.move'), run: () => setOpen('move') },
    {
      key: 'suspend',
      label: t(suspended ? 'browse.unsuspend' : 'browse.suspend'),
      run: () => run(suspended ? 'card.unsuspend' : 'card.suspend', { cardIds }),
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
          },
        ]
      : []),
  ]
  return {
    main: actions.filter((action) => !action.more),
    more: actions.filter((action) => action.more),
    deleting: {
      key: 'delete',
      label: t('browse.delete'),
      run: () => setOpen('delete'),
      tone: 'text-red',
    } satisfies BulkAction,
  }
}
