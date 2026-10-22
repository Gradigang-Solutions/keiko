import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@keiko/ui-web/components/dialog'
import { useEffect, useRef, useState } from 'react'
import { EmptyNote } from '@/components/feedback/EmptyNote'
import { useUiAction } from '@/lib/device/uiActions'
import { useRunAndClose } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { useQueries } from '@/lib/read/useQueries'
import { CommandLogToggle } from '../CommandLogToggle'
import { PendingSection } from './PendingSection'

/** The pending changes dialog: every proposal not yet applied or discarded. */
export function PendingChanges() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [log, setLog] = useState(false)
  useUiAction('pendingChanges.open', () => setOpen(true))
  const data = usePendingProposals(open)
  // Closes once the last waiting change is dealt with; opened with nothing waiting, it stays.
  const hadChanges = useRef(false)
  useEffect(() => {
    if (!open) hadChanges.current = false
    else if (data && data.length > 0) hadChanges.current = true
    else if (data?.length === 0 && hadChanges.current) setOpen(false)
  }, [open, data])
  const go = useRunAndClose(() => setOpen(false))
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[min(860px,90dvh)] flex-col gap-0 p-0 sm:max-w-reading">
        <div className="flex items-center gap-2.5 border-b border-line-soft py-4 ps-5 pe-12">
          <DialogTitle className="text-lead font-semibold">{t('ask.pending')}</DialogTitle>
          {data && data.length > 0 && (
            <span className="text-ui text-ink-4">{t('ask.proposals', { count: data.length })}</span>
          )}
        </div>
        <DialogDescription className="sr-only">{t('ask.pendingHint')}</DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {data?.length === 0 && <EmptyNote inset>{t('ask.pendingNone')}</EmptyNote>}
          {data?.map(({ proposal, impact, chat }) => (
            <PendingSection
              key={proposal.id}
              proposal={proposal}
              impact={impact}
              chat={chat}
              log={log}
              onBrowse={(query) => go('nav.browse.open', { query })}
              onOpenChat={(chatId) => go('nav.ai.open', { chatId })}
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

/** Each pending proposal with its impact and the title of the chat it came from. */
function usePendingProposals(open: boolean) {
  return useQueries(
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
}
