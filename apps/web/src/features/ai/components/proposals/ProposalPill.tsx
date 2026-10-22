import type { ProposalRow } from '@keiko/core'
import { Pill } from '@/shared/ui/controls/Pill'
import { useT } from '@/shared/hooks/i18n/useT'

export function ProposalPill({ proposal }: { proposal: ProposalRow }) {
  const t = useT()
  return (
    <Pill
      caps
      tone={
        proposal.status === 'pending' ? 'warn' : proposal.status === 'applied' ? 'ok' : 'neutral'
      }
    >
      {t(
        proposal.status === 'pending'
          ? 'ask.notApplied'
          : proposal.status === 'applied'
            ? 'ask.applied'
            : proposal.withdrawn
              ? 'ask.withdrawn'
              : 'ask.discarded',
      )}
    </Pill>
  )
}
