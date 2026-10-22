import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { createContext, useContext, useState } from 'react'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { DeckActions } from './DeckProposal'
import {
  KindTag,
  splitOf,
  Markdown,
  ProposalActions,
  ProposalPill,
  ProposalReview,
  useItemTitle,
  useProposal,
  useProposalCount,
  useToggle,
} from './ProposalReview'

const SHOWN = 3

export const DeckPanelContext = createContext<((proposalId: string) => void) | null>(null)

export function ProposalCard({ proposalId }: { proposalId: string }) {
  const t = useT()
  const phone = usePhone()
  const data = useProposal(proposalId)
  const count = useProposalCount()
  const title = useItemTitle()
  const toggle = useToggle(proposalId)
  const [reviewing, setReviewing] = useState(false)
  const openPanel = useContext(DeckPanelContext)
  if (!data) return null
  const { proposal, impact } = data
  const split = splitOf(impact)
  const pending = proposal.status === 'pending'
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2.5 border-b border-line-soft px-4 py-3">
        <span className="shrink-0 text-body font-semibold text-ink-1">
          {t(impact.deck ? 'ask.deck.title' : 'ask.proposed')}
        </span>
        <span className="min-w-0 truncate text-ui text-ink-4">{count(proposal, impact)}</span>
        <span className="flex-1" />
        <ProposalPill proposal={proposal} />
      </div>
      <ul className="flex flex-col">
        {split
          .order(proposal.items)
          .slice(0, SHOWN)
          .map((item) => {
            const effect = impact.items.find((entry) => entry.itemId === item.itemId)
            return (
              <li
                key={item.itemId}
                className={cn(
                  'flex items-center gap-2.5 border-b border-line-soft px-4 py-2.5',
                  item.status === 'rejected' && 'opacity-50',
                )}
              >
                <Checkbox
                  checked={item.status === 'accepted'}
                  disabled={!pending}
                  aria-label={t(item.status === 'accepted' ? 'ask.reject' : 'ask.include')}
                  onCheckedChange={() => toggle(item)}
                />
                {effect && <KindTag item={effect} role={split.role(item.itemId)} />}
                <Markdown
                  source={title(effect)}
                  className="line-clamp-1 min-w-0 font-serif text-lead text-ink-1"
                />
              </li>
            )
          })}
        {proposal.items.length > SHOWN && (
          <li className="border-b border-line-soft px-4 py-2 text-ui text-ink-4">
            {t('ask.moreChanges', { count: proposal.items.length - SHOWN })}
          </li>
        )}
      </ul>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <button
          type="button"
          className="text-ui text-brand-text hover:underline"
          onClick={() => (impact.deck && openPanel ? openPanel(proposalId) : setReviewing(true))}
        >
          {t(impact.deck ? 'ask.deck.review' : 'ask.reviewAll')}
        </button>
        <span className="flex-1" />
        {impact.deck ? (
          <DeckActions proposal={proposal} deck={impact.deck} />
        ) : (
          <ProposalActions proposal={proposal} wide={phone} />
        )}
      </div>
      <ProposalReview proposalId={proposalId} open={reviewing} onOpenChange={setReviewing} />
    </div>
  )
}
