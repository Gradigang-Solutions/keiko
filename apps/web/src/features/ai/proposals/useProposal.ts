import type { ProposalItem, ProposalRow } from '@keiko/core'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQueries } from '@/lib/read/useQueries'
import type { DeckImpact, Impact } from './types'

/** A proposal with what it would change; null when it's gone. */
export function useProposal(
  proposalId: string | null,
): { proposal: ProposalRow; impact: Impact } | null | undefined {
  return useQueries(
    async (ask) => {
      if (proposalId === null) return null
      const impact = await ask('proposal.impact.get', { proposalId }).catch(() => null)
      return impact ? { proposal: impact.proposal, impact } : null
    },
    [proposalId],
  )
}

/** How much a proposal changes: a deck's summary, its cards, or its changes. */
export function useProposalCount() {
  const t = useT()
  const deck = useDeckSummary()
  return (proposal: ProposalRow, impact: Impact | null | undefined): string =>
    impact?.deck
      ? deck(impact.deck)
      : impact && impact.cards > 0
        ? t('ask.contextCards', { count: impact.cards })
        : t('ask.changes', { count: proposal.items.length })
}

export function useDeckSummary() {
  const t = useT()
  return (deck: DeckImpact): string =>
    t('ask.deck.summary', {
      cards: deck.cards,
      topics: deck.topics.filter((topic) => topic.new).length,
      documents: deck.documents,
    })
}

/** Keeps a change in the proposal, or leaves it out. */
export function useToggle(proposalId: string) {
  const run = useRun()
  return (item: { itemId: string; status: ProposalItem['status'] }) =>
    run(item.status === 'accepted' ? 'proposal.item.reject' : 'proposal.item.accept', {
      proposalId,
      itemId: item.itemId,
    })
}
