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

/** How many changes wait for the user, across the pending proposals (the sidebar's badge). */
export function usePendingCount(): number {
  const pending = useQuery('proposal.list', {})
  return pending?.reduce((sum, proposal) => sum + proposal.items, 0) ?? 0
}

/** One proposal waiting: where it came from, its items, Reject all and Apply. */
function Section({
  proposal,
  impact,
  chatTitle,
  log,
  onBrowse,
  onOpenChat,
}: {
  proposal: ProposalRow
  impact: Impact
  chatTitle: string | null
  /** The commands it runs, in place of the changes as they read. */
  log: boolean
  onBrowse: (ids: string[]) => void
  onOpenChat: (chatId: string) => void
}) {
  const t = useT()
  const format = useFormat()
  const count = useProposalCount()
  const { chatId } = proposal.source
  return (
    <section className="flex shrink-0 flex-col gap-2.5 border-b border-line-soft px-5 py-4 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-4">
        {chatId ? (
          <button
            type="button"
            dir="auto"
            className="font-medium text-brand-text hover:underline"
            onClick={() => onOpenChat(chatId)}
          >
            {t('ask.fromChat', { title: chatTitle ?? t('ask.aChat') })}
          </button>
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
          <DeckActions proposal={proposal} />
        ) : (
          <ProposalActions proposal={proposal} />
        )}
      </div>
    </section>
  )
}

/**
 * Pending changes (16): every proposal the AI or MCP made that waits for the user, newest first,
 * each with where it came from, its items as the review shows them, and its own Reject all and
 * Apply (one undo step each). Opened by `ui.pendingChanges.open`.
 */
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
          const proposal = await ask('proposal.get', { proposalId: id })
          const chatId = proposal.source.chatId
          // An explanation's or a fix's chat isn't in Ask AI's list: read on its own.
          const unlisted = async (chat: string) =>
            (await ask('ai.chat.get', { chatId: chat }).catch(() => null))?.chat.title || null
          return {
            proposal,
            impact: await ask('proposal.impact.get', { proposalId: id }),
            chatTitle: chatId ? (titles.get(chatId) ?? (await unlisted(chatId))) : null,
          }
        }),
      )
    },
    [open],
  )
  // Once the last change waiting is applied or rejected, there's nothing left to do here: it
  // closes. Opened with nothing waiting, it stays and says so.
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
          {data?.map(({ proposal, impact, chatTitle }) => (
            <Section
              key={proposal.id}
              proposal={proposal}
              impact={impact}
              chatTitle={chatTitle}
              log={log}
              onBrowse={(ids) =>
                go(() => bus.execute('nav.browse.open', { query: `cid:${ids.join(',')}` }))
              }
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
