import type { MessageKey } from '@keiko/i18n'
import { toast } from '@keiko/ui-web/components/sonner'
import { useCallback } from 'react'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

interface ProposalMessages {
  working: MessageKey
  proposed: MessageKey
  none: MessageKey
  /** The proposed toast's button to Pending changes. */
  review?: MessageKey
}

/** A toast while the AI works, which turns into "proposed" or "nothing to change". */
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
