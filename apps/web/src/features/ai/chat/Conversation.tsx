import type { StoredMessage } from '@keiko/commands'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { PhoneBar } from '@/components/phoneBar/PhoneBar'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { Composer } from '../composer/Composer'
import { DeckPanel, DeckPanelContext } from '../proposals/deck/DeckPanel'
import { useProposal } from '../proposals/useProposal'
import { Timeline } from '../timeline/Timeline'
import { AiUnavailable } from './AiUnavailable'
import { useConversation } from './useConversation'
import { Welcome } from './Welcome'

/** A chat: its welcome or timeline, the composer, and on wide the proposed deck beside it. */
export function Conversation({ chatId, isNew }: { chatId: string; isNew: boolean }) {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  const chat = useConversation(chatId, isNew)
  const { messages, live, running } = chat
  const { ref, onScroll } = useStickToBottom([messages.length, live])
  const empty = messages.length === 0 && !running
  const panel = useDeckPanel(messages, phone)
  return (
    <DeckPanelContext.Provider value={phone ? null : panel.open}>
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {phone && chat.chat?.title && (
            <PhoneBar back={{ label: t('ask.chats'), onBack: () => run('nav.ai.open') }} />
          )}
          <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto flex min-h-full w-full max-w-reading flex-col justify-end px-5 py-6 max-sm:px-4">
              {empty ? (
                <Welcome task={chat.chat?.task} onAnalysis={chat.analyze} onDeck={chat.draftDeck} />
              ) : (
                <Timeline
                  messages={messages}
                  live={live?.segments ?? []}
                  running={running}
                  lastAt={live?.lastAt ?? 0}
                  onContinue={chat.resume}
                  onReply={chat.send}
                />
              )}
            </div>
          </div>
          <div className="mx-auto w-full max-w-reading px-5 pb-5 max-sm:px-3 max-sm:pb-3">
            {chat.unavailable ? (
              <AiUnavailable off={chat.unavailable.off} />
            ) : (
              <Composer
                chatId={chatId}
                context={chat.chat?.context ?? []}
                search={chat.chat?.search ?? false}
                running={running}
                draft={chat.draft}
                onDraft={chat.setDraft}
                onSend={chat.send}
                onStop={chat.stop}
                ensureChat={chat.ensureChat}
                coldTokens={chat.coldTokens}
              />
            )}
          </div>
        </div>
        {panel.shown?.impact.deck && (
          <DeckPanel
            proposal={panel.shown.proposal}
            impact={panel.shown.impact}
            onBrowse={(query) => run('nav.browse.open', { query })}
            onClose={() => panel.open(null)}
          />
        )}
      </div>
    </DeckPanelContext.Provider>
  )
}

/** On wide, a deck the chat just proposed opens beside it. */
function useDeckPanel(messages: readonly StoredMessage[], phone: boolean) {
  const last = messages.findLast((message) => message.entry.role === 'proposal')?.entry ?? null
  const latest = useProposal(last?.role === 'proposal' ? last.proposalId : null)
  const fresh =
    latest?.impact.deck && latest.proposal.status === 'pending' ? latest.proposal.id : null
  const [panelId, setPanelId] = useState<string | null>(null)
  useEffect(() => {
    if (fresh && !phone) setPanelId(fresh)
  }, [fresh, phone])
  return { shown: useProposal(phone ? null : panelId), open: setPanelId }
}

function useStickToBottom(deps: readonly unknown[]) {
  const ref = useRef<HTMLDivElement>(null)
  const stuck = useRef(true)
  useLayoutEffect(() => {
    const element = ref.current
    if (element && stuck.current) element.scrollTop = element.scrollHeight
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the caller says what makes it grow
  }, deps)
  const onScroll = () => {
    const element = ref.current
    if (element)
      stuck.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40
  }
  return { ref, onScroll }
}
