import type { ProposalRow } from '@keiko/core'
import { Pill } from '@/components/controls/Pill'
import { useT } from '@/lib/i18n/useT'

/** Not applied, applied, withdrawn or discarded. */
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
