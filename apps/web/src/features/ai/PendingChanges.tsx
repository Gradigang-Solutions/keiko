import type { QueryMap } from '@keiko/commands'
import type { ProposalRow } from '@keiko/core'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useEffect, useRef, useState } from 'react'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { useQueries, useQuery } from '@/lib/read'
import { DeckActions, DeckProposal } from './DeckProposal'
import {
  CommandLog,
  CommandLogToggle,
  Items,
  ProposalActions,
  useProposalCount,
} from './ProposalReview'

type Impact = QueryMap['proposal.impact.get']['result']

export function usePendingCount(): number {
  const pending = useQuery('proposal.list', {})
  return pending?.reduce((sum, proposal) => sum + proposal.items, 0) ?? 0
}

function Section({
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
    <section className="flex shrink-0 flex-col gap-2.5 border-b border-line-soft px-5 py-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-4">
        {chatId && chat ? (
          <button
            type="button"
            dir="auto"
            className="font-medium text-brand-text hover:underline"
            onClick={() => onOpenChat(chatId)}
          >
            {t('ask.fromChat', { title: chat.title ?? t('ask.aChat') })}
          </button>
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
        <ol className="flex flex-col gap-2.5">
          <Items proposal={proposal} impact={impact} onBrowse={onBrowse} />
        </ol>
      )}
      <div className="flex justify-end">
        {impact.deck ? (
          <DeckActions proposal={proposal} deck={impact.deck} />
        ) : (
          <ProposalActions proposal={proposal} />
        )}
      </div>
    </section>
  )
}

export function PendingChanges() {
  const t = useT()
  const { bus } = useDevice()
  const [open, setOpen] = useState(false)
  const [log, setLog] = useState(false)
  useUiAction('pendingChanges.open', () => setOpen(true))
  const data = useQueries(
    async (ask) => {
      if (!open) return null
      const pending = await ask('proposal.list', {})
      const chats = await ask('ai.chat.list').catch(() => [])
      const titles = new Map(chats.map((chat) => [chat.id, chat.title]))
      return Promise.all(
        pending.map(async ({ id }) => {
          const impact = await ask('proposal.impact.get', { proposalId: id })
          const { proposal } = impact
          const chatId = proposal.source.chatId
          // An explanation's or a fix's chat isn't in Ask AI's list: read on its own.
          const unlisted = async (chat: string) => {
            const found = (await ask('ai.chat.get', { chatId: chat }).catch(() => null))?.chat
            return found ? { title: found.title || null } : null
          }
          const listed = chatId ? titles.get(chatId) : undefined
          return {
            proposal,
            impact,
            chat: listed ? { title: listed } : chatId ? await unlisted(chatId) : null,
          }
        }),
      )
    },
    [open],
  )
  // Closes once the last waiting change is dealt with; opened with nothing waiting, it stays.
  const hadChanges = useRef(false)
  useEffect(() => {
    if (!open) hadChanges.current = false
    else if (data && data.length > 0) hadChanges.current = true
    else if (data?.length === 0 && hadChanges.current) setOpen(false)
  }, [open, data])
  const go = (run: () => Promise<unknown>) => {
    setOpen(false)
    void run().catch(console.error)
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[min(860px,90dvh)] flex-col gap-0 p-0 sm:max-w-[760px]">
        <div className="flex items-center gap-2.5 border-b border-line-soft py-4 ps-5 pe-12">
          <DialogTitle className="text-[15px] font-semibold">{t('ask.pending')}</DialogTitle>
          {data && data.length > 0 && (
            <span className="text-[13px] text-ink-4">
              {t('ask.proposals', { count: data.length })}
            </span>
          )}
        </div>
        <DialogDescription className="sr-only">{t('ask.pendingHint')}</DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {data?.length === 0 && (
            <p className="px-5 py-8 text-center text-[13.5px] text-ink-4">{t('ask.pendingNone')}</p>
          )}
          {data?.map(({ proposal, impact, chat }) => (
            <Section
              key={proposal.id}
              proposal={proposal}
              impact={impact}
              chat={chat}
              log={log}
              onBrowse={(query) => go(() => bus.execute('nav.browse.open', { query }))}
              onOpenChat={(chatId) => go(() => bus.execute('nav.ai.open', { chatId }))}
            />
          ))}
        </div>
        <div className="flex items-center border-t border-line-soft px-5 py-3">
          <CommandLogToggle on={log} onChange={setLog} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
