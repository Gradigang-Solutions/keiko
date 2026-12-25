import type { ProposalRow } from '@keiko/core'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { metaLine } from '@/shared/lib/metaLine'
import type { DeckImpact, DeckSection, Impact, ItemImpact } from '../lib/types'

const notesOf = (deck: DeckSection) => [...deck.added, ...deck.corrected]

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

export function useProposalCount() {
  const t = useT()
  const deck = useDeckSummary()
  return (proposal: ProposalRow, impact: Impact | null | undefined): string =>
    impact?.deck && impact.decks.length === 1
      ? deck(impact.deck)
      : impact && impact.decks.length > 1
        ? metaLine([
            t('topics.decks', { count: impact.decks.length }),
            t('topics.notes', { count: impact.decks.flatMap(notesOf).length }),
            t('ask.contextCards', {
              count: impact.decks.reduce((sum, { cards }) => sum + cards, 0),
            }),
          ])
        : impact && impact.cards > 0
          ? t('ask.contextCards', { count: impact.cards })
          : t('ask.changes', { count: impact?.items.length ?? proposal.items.length })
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

export function useToggle(proposalId: string) {
  const run = useRun()
  return (item: Pick<ItemImpact, 'itemId' | 'status' | 'merged'>) =>
    run(item.status === 'accepted' ? 'proposal.item.reject' : 'proposal.item.accept', {
      proposalId,
      itemIds: [item.itemId, ...item.merged],
    })
}
