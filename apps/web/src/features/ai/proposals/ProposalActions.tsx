import type { ProposalRow } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { Check } from 'lucide-react'
import { useLongChanges } from '@/components/dialogs/longChange/useLongChanges'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { DeckActions } from './deck/DeckActions'
import type { Impact } from './types'

/** Apply or discard a pending proposal; a deck's own actions for a proposed deck. */
export function ProposalActions({
  proposal,
  impact,
  wide,
}: {
  proposal: ProposalRow
  impact: Impact
  wide?: boolean
}) {
  const t = useT()
  const run = useRun()
  const long = useLongChanges()
  if (impact.deck) return <DeckActions proposal={proposal} deck={impact.deck} />
  if (proposal.status !== 'pending') return null
  const accepted = proposal.items.filter((item) => item.status === 'accepted').length
  return (
    <div className={cn('flex items-center gap-2', wide && 'w-full [&>button]:flex-1')}>
      <Button
        variant={wide ? 'outline' : 'ghost'}
        onClick={() => run('proposal.discard', { proposalId: proposal.id })}
      >
        {t('ask.rejectAll')}
      </Button>
      <Button
        disabled={accepted === 0}
        onClick={() =>
          void long
            .run('proposal.apply', { proposalId: proposal.id })
            .catch((error: unknown) => reportFailure(t, error))
        }
      >
        <Check />
        {t('ask.applyNow')}
      </Button>
    </div>
  )
}
