import type { ProposalRow } from '@keiko/core'
import { Button } from '@keiko/ui-web/components/button'
import { useLongChanges } from '@/components/dialogs/longChange/useLongChanges'
import { reportFailure, useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import type { DeckImpact } from '../types'

/** Create or discard a proposed deck; open it once created. */
export function DeckActions({ proposal, deck }: { proposal: ProposalRow; deck: DeckImpact }) {
  const t = useT()
  const run = useRun()
  const long = useLongChanges()
  const fail = (error: unknown) => reportFailure(t, error)
  const { deckId } = deck
  if (proposal.status === 'applied')
    return deckId ? (
      <Button variant="outline" onClick={() => run('nav.deck.open', { deckId })}>
        {t('ask.deck.open')}
      </Button>
    ) : null
  if (proposal.status !== 'pending') return null
  const accepted = proposal.items.some((item) => item.status === 'accepted')
  return (
    <div className="flex items-center gap-2">
      <Button variant="ghost" onClick={() => run('proposal.discard', { proposalId: proposal.id })}>
        {t('ask.deck.discard')}
      </Button>
      <Button
        disabled={!accepted}
        onClick={() => void long.run('proposal.apply', { proposalId: proposal.id }).catch(fail)}
      >
        {t('ask.deck.create')}
      </Button>
    </div>
  )
}
