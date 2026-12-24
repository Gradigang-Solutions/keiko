import type { ProposalRow } from '@keiko/core'
import { TextLink } from '@/shared/ui/buttons/TextLink'
import { ListRow } from '@/shared/ui/rows/ListRow'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { CommandLog } from '../CommandLog'
import { DeckProposal } from '../deck/DeckProposal'
import { ItemList } from '../items/ItemList'
import { ProposalActions } from '../ProposalActions'
import type { Impact } from '../../../lib/types'
import { useProposalCount } from '../../../hooks/useProposal'

export function PendingSection({
  proposal,
  impact,
  chat,
  log,
  onBrowse,
  onOpenChat,
}: {
  proposal: ProposalRow
  impact: Impact
  /** Null when the chat isn't on this device: deleted here, or made on another one. */
  chat: { title: string | null } | null
  log: boolean
  onBrowse: (query: string) => void
  onOpenChat: (chatId: string) => void
}) {
  const t = useT()
  const format = useFormat()
  const count = useProposalCount()
  const { chatId } = proposal.source
  return (
    <ListRow as="section" className="flex shrink-0 flex-col gap-2.5 px-5 pb-4">
      <div className="sticky top-0 z-10 -mx-5 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line-soft bg-surface px-5 py-3 text-ui text-ink-4">
        {chatId && chat ? (
          <TextLink onClick={() => onOpenChat(chatId)}>
            <span dir="auto">{t('ask.fromChat', { title: chat.title ?? t('ask.aChat') })}</span>
          </TextLink>
        ) : chatId ? (
          <span className="font-medium text-ink-2">{t('ask.fromChatNotHere')}</span>
        ) : (
          <span dir="auto" className="font-medium text-ink-2">
            {proposal.source.client
              ? t('ask.fromClient', { client: proposal.source.client })
              : t(proposal.source.actor === 'mcp' ? 'ask.fromMcp' : 'ask.fromAi')}
          </span>
        )}
        <span>·</span>
        <span>{format.ago(proposal.createdAt, Date.now())}</span>
        <span>·</span>
        <span>{count(proposal, impact)}</span>
        <div className="ms-auto">
          <ProposalActions proposal={proposal} impact={impact} />
        </div>
      </div>
      {log ? (
        <CommandLog proposal={proposal} />
      ) : impact.decks.length > 0 ? (
        <DeckProposal proposal={proposal} impact={impact} onBrowse={onBrowse} />
      ) : (
        <ItemList proposal={proposal} impact={impact} onBrowse={onBrowse} className="gap-2.5" />
      )}
    </ListRow>
  )
}
