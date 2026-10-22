import type { ProposalRow } from '@keiko/core'
import { X } from 'lucide-react'
import { createContext } from 'react'
import { IconButton } from '@/components/buttons/IconButton'
import { HeaderBar } from '@/components/page/HeaderBar'
import { useT } from '@/lib/i18n/useT'
import { ProposalPill } from '../ProposalPill'
import type { Impact } from '../types'
import { useDeckSummary } from '../useProposal'
import { DeckActions } from './DeckActions'
import { DeckProposal } from './DeckProposal'

/** Opens a proposed deck in the panel; null where there's no panel (phone, Pending changes). */
export const DeckPanelContext = createContext<((proposalId: string) => void) | null>(null)

/** The proposed deck beside the chat, on wide. */
export function DeckPanel({
  proposal,
  impact,
  onBrowse,
  onClose,
}: {
  proposal: ProposalRow
  impact: Impact
  onBrowse: (query: string) => void
  onClose: () => void
}) {
  const t = useT()
  const summary = useDeckSummary()
  if (!impact.deck) return null
  return (
    <aside className="flex w-[500px] shrink-0 flex-col border-s border-line bg-surface">
      <HeaderBar border>
        <h2 className="text-lead font-semibold">{t('ask.deck.title')}</h2>
        <ProposalPill proposal={proposal} />
        <span className="flex-1" />
        <IconButton label={t('ask.deck.close')} onClick={onClose}>
          <X />
        </IconButton>
      </HeaderBar>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        <DeckProposal proposal={proposal} impact={impact} onBrowse={onBrowse} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-line-soft px-5 py-3">
        <span className="flex-1 text-ui text-ink-4">{summary(impact.deck)}</span>
        <DeckActions proposal={proposal} deck={impact.deck} />
      </div>
    </aside>
  )
}
