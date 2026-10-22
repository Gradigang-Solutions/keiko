import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useCallback } from 'react'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'

interface ProposalMessages {
  working: MessageKey
  proposed: MessageKey
  none: MessageKey
  review?: MessageKey
}

export function useProposalToast() {
  const t = useT()
  const run = useRun()
  return useCallback(
    async (messages: ProposalMessages, work: () => Promise<{ proposalId?: string | null }>) => {
      const note = toast.loading(t(messages.working))
      try {
        const { proposalId } = await work()
        if (!proposalId) toast(t(messages.none), { id: note })
        else
          toast.success(t(messages.proposed), {
            id: note,
            ...(messages.review
              ? {
                  action: {
                    label: t(messages.review),
                    onClick: () => run('ui.pendingChanges.open'),
                  },
                }
              : {}),
          })
      } catch (error) {
        toast.dismiss(note)
        reportFailure(t, error)
      }
    },
    [t, run],
  )
}
