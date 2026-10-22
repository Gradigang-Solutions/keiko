import type { ProposalRow } from '@keiko/core'
import { TextLink } from '@/components/buttons/TextLink'
import { ListRow } from '@/components/rows/ListRow'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { CommandLog } from '../CommandLog'
import { DeckProposal } from '../deck/DeckProposal'
import { ItemList } from '../items/ItemList'
import { ProposalActions } from '../ProposalActions'
import type { Impact } from '../types'
import { useProposalCount } from '../useProposal'

/** One pending proposal: where it came from and when, its changes, apply and discard. */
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
    <ListRow as="section" className="flex shrink-0 flex-col gap-2.5 px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ui text-ink-4">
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
      </div>
      {log ? (
        <CommandLog proposal={proposal} />
      ) : impact.deck ? (
        <DeckProposal proposal={proposal} impact={impact} onBrowse={onBrowse} />
      ) : (
        <ItemList proposal={proposal} impact={impact} onBrowse={onBrowse} className="gap-2.5" />
      )}
      <div className="flex justify-end">
        <ProposalActions proposal={proposal} impact={impact} />
      </div>
    </ListRow>
  )
}
