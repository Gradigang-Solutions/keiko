import { Checkbox } from '@keiko/ui-web/components/checkbox'
import { cn } from '@keiko/ui-web/lib/utils'
import { useContext, useState } from 'react'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelHeader } from '@/shared/ui/panel/PanelHeader'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { DeckPanelContext } from './deck/DeckPanel'
import { KindTag } from './items/KindTag'
import { NoteField } from './items/NoteField'
import { ProposalActions } from './ProposalActions'
import { ProposalPill } from './ProposalPill'
import { ProposalReview } from './ProposalReview'
import { splitOf } from '../../lib/split'
import { useItemTitle } from '../../hooks/useDescribe'
import { useProposal, useProposalCount, useToggle } from '../../hooks/useProposal'

const SHOWN = 3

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
    <Panel clip="hidden">
      <PanelHeader
        title={t(impact.deck ? 'ask.deck.title' : 'ask.proposed')}
        count={count(proposal, impact)}
      >
        <ProposalPill proposal={proposal} />
      </PanelHeader>
      <ul className="flex flex-col border-b border-line-soft">
        {split
          .order(proposal.items)
          .slice(0, SHOWN)
          .map((item) => {
            const effect = impact.items.find((entry) => entry.itemId === item.itemId)
            return (
              <ListRow
                as="li"
                key={item.itemId}
                className={cn(
                  'flex items-center gap-2.5 px-4 py-2.5',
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
                <NoteField
                  files={effect?.note?.files}
                  source={title(effect)}
                  size="lead"
                  tone="strong"
                  className="line-clamp-1 min-w-0 [&_img]:max-h-8"
                />
              </ListRow>
            )
          })}
        {proposal.items.length > SHOWN && (
          <ListRow as="li" className="px-4 py-2 text-ui text-ink-4">
            {t('ask.moreChanges', { count: proposal.items.length - SHOWN })}
          </ListRow>
        )}
      </ul>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <TextLink
          onClick={() => (impact.deck && openPanel ? openPanel(proposalId) : setReviewing(true))}
        >
          {t(impact.deck ? 'ask.deck.review' : 'ask.reviewAll')}
        </TextLink>
        <span className="flex-1" />
        <ProposalActions proposal={proposal} impact={impact} wide={phone} />
      </div>
      <ProposalReview proposalId={proposalId} open={reviewing} onOpenChange={setReviewing} />
    </Panel>
  )
}
