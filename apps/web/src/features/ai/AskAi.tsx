import { cn } from 'cn'
import { Button } from '@keiko/ui-web/components/button'
import {
  BarChart3,
  ChevronRight,
  FileText,
  Flag,
  Hash,
  Inbox,
  Plus,
  Sparkle,
  Tag,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { PhoneBar } from '@/components/PhoneBar'
import { SidePanel } from '@/components/SidePanel'
import { useUiAction } from '@/lib/actions'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useFormat } from '@/lib/format'
import { useT } from '@/lib/language'
import { usePhone } from '@/lib/phone'
import { useMinute, useQuery, useQueryOrNull, useSettingValue } from '@/lib/read'
import { useScreenKeys } from '@/lib/shortcuts'
import { saveView, useView } from '@/lib/views'
import { ChatList } from './ChatList'
import { Composer } from './Composer'
import { NEW_CHAT_DRAFT, useChatDraft } from './draft'
import { DeckPanel } from './DeckProposal'
import { useLiveAnswer } from './live'
import { usePendingCount } from './PendingChanges'
import { DeckPanelContext } from './ProposalCard'
import { useProposal } from './ProposalReview'
import { Timeline, type StoredMessage } from './Messages'

/** A new chat's id, chosen here: the chat exists once something is added to it. */
const newChatId = () => crypto.randomUUID()

/** How long a conversation stays in the provider's cache after its last request. */
const CACHE_MS = 5 * 60 * 1000
/** From what size a chat whose cache expired is worth a warning. */
const COLD_TOKENS = 30_000

/**
 * What the next message resends when the chat's cache has expired (its last request more than
 * five minutes ago) and it's long: that request's tokens, in and out; else null.
 */
function useColdTokens(messages: readonly StoredMessage[], running: boolean): number | null {
  const minute = useMinute()
  const last = messages.findLast(
    (message) => message.entry.role === 'assistant' && message.entry.usage !== undefined,
  )
  const usage = last?.entry.role === 'assistant' ? last.entry.usage : undefined
  if (!last || !usage || running) return null
  const tokens = usage.input + usage.output
  return tokens >= COLD_TOKENS && minute * 60_000 - last.at > CACHE_MS ? tokens : null
}

/** Keeps a scrolled list at its bottom while it grows, unless the user scrolled up. */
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

function Suggestion({
  icon,
  title,
  body,
  onPick,
}: {
  icon: ReactNode
  title: string
  body: string
  onPick: () => void
}) {
  return (
    <button
      type="button"
      className="flex flex-col gap-1 rounded-xl border border-line bg-surface px-4 py-3.5 text-start hover:border-ink-4/40 [&_svg]:size-4 [&_svg]:text-brand-text"
      onClick={onPick}
    >
      <span className="flex items-center gap-2 text-[14px] font-semibold text-ink-1">
        {icon}
        {title}
      </span>
      <span className="text-[13px] text-ink-3">{body}</span>
    </button>
  )
}

/** An analysis Ask AI's welcome starts in its chat. */
type Analysis =
  | { kind: 'session'; session: { id: string; startedAt: number } }
  | { kind: 'lapses' }
  | { kind: 'tags' }

/**
 * A new chat (E4): what it's for, the latest session to analyse, and four ways to start. Building
 * a deck or a course makes the chat a deck's (`onDeck`), its request in the composer; the session,
 * the cards failed most and the tags start their analysis at once (`onAnalysis`).
 */
function Welcome({
  onDeck,
  onAnalysis,
}: {
  onDeck: (text: string) => void
  onAnalysis: (analysis: Analysis) => void
}) {
  const t = useT()
  const format = useFormat()
  const latest = useQuery('review.session.list', { limit: 1 })?.[0]
  return (
    <div className="flex flex-col items-center gap-6 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
        <Sparkle className="size-4" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="font-serif text-[32px] leading-tight font-medium tracking-[-0.01em] max-sm:text-[26px]">
          {t('ask.welcomeTitle')}
        </h1>
        <p className="text-[14.5px] text-ink-3">{t('ask.welcomeBody')}</p>
      </div>
      <div className="grid w-full gap-2.5 text-start sm:grid-cols-2">
        {latest && (
          <button
            type="button"
            className="flex items-center gap-3.5 rounded-xl border border-brand/30 bg-brand-soft px-4 py-3.5 text-start sm:col-span-2"
            onClick={() => onAnalysis({ kind: 'session', session: latest })}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand text-on-brand">
              <BarChart3 className="size-4" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[14.5px] font-semibold text-ink-1">
                {t('ask.suggest.session')}
              </span>
              <span className="text-[13px] text-ink-3">
                {t('ask.sessionSummary', {
                  when: format.date(latest.startedAt, { dateStyle: 'medium', timeStyle: 'short' }),
                  cards: latest.answers,
                  minutes: Math.max(1, Math.round(latest.durationMs / 60_000)),
                  lapses: latest.lapses,
                })}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-brand-text rtl:-scale-x-100" />
          </button>
        )}
        <Suggestion
          icon={<FileText />}
          title={t('ask.suggest.deck')}
          body={t('ask.suggest.deckBody')}
          onPick={() => onDeck(t('ask.prompt.deck'))}
        />
        <Suggestion
          icon={<Hash />}
          title={t('ask.suggest.course')}
          body={t('ask.suggest.courseBody')}
          onPick={() => onDeck(t('ask.prompt.course'))}
        />
        <Suggestion
          icon={<Flag />}
          title={t('ask.suggest.lapses')}
          body={t('ask.suggest.lapsesBody')}
          onPick={() => onAnalysis({ kind: 'lapses' })}
        />
        <Suggestion
          icon={<Tag />}
          title={t('ask.suggest.tags')}
          body={t('ask.suggest.tagsBody')}
          onPick={() => onAnalysis({ kind: 'tags' })}
        />
      </div>
    </div>
  )
}

/** A chat started for one job before its first message: building a deck, editing cards. */
function TaskWelcome({ task }: { task: 'deck' | 'edit' }) {
  const t = useT()
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center">
      <span className="flex size-10 items-center justify-center rounded-xl bg-brand-soft text-brand-text">
        <Sparkle className="size-4" />
      </span>
      <h1 className="font-serif text-[28px] leading-tight font-medium max-sm:text-[24px]">
        {t(task === 'deck' ? 'ask.deckWelcome' : 'ask.editWelcome')}
      </h1>
      <p className="max-w-[460px] text-[14.5px] text-ink-3">
        {t(task === 'deck' ? 'ask.deckWelcomeBody' : 'ask.editWelcomeBody')}
      </p>
    </div>
  )
}

/** Why chats can't be written to here: AI off, or no provider connected (Settings 08b). */
function Unavailable({ off }: { off: boolean }) {
  const t = useT()
  const { bus } = useDevice()
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-line bg-surface px-5 py-4 text-center">
      <p className="text-[14px] font-semibold text-ink-1">
        {t(off ? 'ask.off' : 'ask.noProvider')}
      </p>
      <p className="text-[13px] text-ink-3">{t(off ? 'ask.offBody' : 'ask.noProviderBody')}</p>
      <Button
        size="sm"
        onClick={() =>
          void bus.execute('nav.settings.open', { section: 'ai' }).catch(console.error)
        }
      >
        {t('ask.openSettings')}
      </Button>
    </div>
  )
}

/** One chat: its messages and the answer being written, the composer at the foot. */
function Conversation({ chatId, isNew }: { chatId: string; isNew: boolean }) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const phone = usePhone()
  const listOpen = useView('ai.chatList')
  const data = useQueryOrNull('ai.chat.get', { chatId })
  const live = useLiveAnswer(chatId)
  const enabled = useSettingValue('ai.enabled')
  const providers = useQuery('ai.provider.list', undefined)
  const [draft, setDraft] = useChatDraft(isNew ? NEW_CHAT_DRAFT : chatId)
  const running = live?.running ?? false
  const messages = data?.messages ?? []
  const fail = (error: unknown) => reportFailure(t, error)
  const { ref, onScroll } = useStickToBottom([messages.length, live])
  // A chat with something in it is the one Ask AI opens next time.
  const started = Boolean(data?.chat.title)
  useEffect(() => {
    if (started) saveView('ai.lastChat', chatId)
  }, [started, chatId])

  const ensureChat = async () => {
    if (!data) await bus.execute('ai.chat.new', { chatId })
  }
  const send = (text: string) => {
    setDraft('')
    // A new chat's address becomes its own once it has a message.
    if (isNew) void bus.execute('nav.ai.open', { chatId }).catch(console.error)
    void bus.execute('ai.chat.send', { chatId, messageId: crypto.randomUUID(), text }).catch(fail)
  }
  /** Starts an analysis in this chat (it keeps the chips added to it), titled in the user's words. */
  const analyze = (analysis: Analysis) => {
    if (isNew) void bus.execute('nav.ai.open', { chatId }).catch(console.error)
    const run =
      analysis.kind === 'session'
        ? bus.execute('ai.session.analyze', {
            chatId,
            sessionId: analysis.session.id,
            label: t('ask.sessionLabel', {
              when: format.date(analysis.session.startedAt, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            }),
          })
        : analysis.kind === 'lapses'
          ? bus.execute('ai.topic.analyze', { chatId, title: t('ask.suggest.lapses') })
          : bus.execute('ai.tags.cleanup', { chatId, title: t('ask.suggest.tags') })
    void run.catch(fail)
  }
  const stop = () => void bus.execute('ai.chat.stop', { chatId }).catch(fail)
  const resume = () => void bus.execute('ai.chat.continue', { chatId }).catch(fail)
  useScreenKeys('askAi', {
    'ai.chat.send': () => draft.trim() && !running && send(draft.trim()),
    'ai.chat.stop': () => running && stop(),
  })

  const coldTokens = useColdTokens(messages, running)
  const usable = enabled === true && (providers?.length ?? 0) > 0
  const known = enabled !== undefined && providers !== undefined
  const empty = messages.length === 0 && !running
  const task = data?.chat.task
  // A deck's proposal opens in the panel beside the chat as it comes (09b), where there's room.
  const lastProposal =
    messages.findLast((message) => message.entry.role === 'proposal')?.entry ?? null
  const latest = useProposal(lastProposal?.role === 'proposal' ? lastProposal.proposalId : null)
  const freshDeck =
    latest?.impact.deck && latest.proposal.status === 'pending' ? latest.proposal.id : null
  const [panelId, setPanelId] = useState<string | null>(null)
  useEffect(() => {
    if (freshDeck && !phone) setPanelId(freshDeck)
  }, [freshDeck, phone])
  const panel = useProposal(phone ? null : panelId)
  const browse = (ids: string[]) =>
    void bus.execute('nav.browse.open', { query: `cid:${ids.join(',')}` }).catch(console.error)
  return (
    <DeckPanelContext.Provider value={phone ? null : setPanelId}>
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {phone && data?.chat.title && (
            <PhoneBar
              back={{ label: t('ask.chats'), onBack: () => void bus.execute('nav.ai.open') }}
            />
          )}
          <div ref={ref} onScroll={onScroll} className="min-h-0 flex-1 overflow-y-auto">
            <div
              className={cn(
                'mx-auto flex min-h-full w-full max-w-[760px] flex-col justify-end px-5 py-6 max-sm:px-4',
                // Room under the chat list's toggle, floating at the top-start corner.
                !phone && !listOpen && 'pt-16',
              )}
            >
              {empty && (task === 'deck' || task === 'edit') ? (
                <TaskWelcome task={task} />
              ) : empty ? (
                <Welcome
                  onAnalysis={analyze}
                  onDeck={(text) => {
                    setDraft(text)
                    void bus.execute('ai.deck.draft', { chatId }).catch(fail)
                  }}
                />
              ) : (
                <Timeline
                  messages={messages}
                  live={live?.segments ?? []}
                  running={running}
                  lastAt={live?.lastAt ?? 0}
                  onContinue={resume}
                  onReply={send}
                />
              )}
            </div>
          </div>
          <div className="mx-auto w-full max-w-[760px] px-5 pb-5 max-sm:px-3 max-sm:pb-3">
            {known && !usable ? (
              <Unavailable off={enabled !== true} />
            ) : (
              <Composer
                chatId={chatId}
                context={data?.chat.context ?? []}
                search={data?.chat.search ?? false}
                running={running}
                draft={draft}
                onDraft={setDraft}
                onSend={send}
                onStop={stop}
                ensureChat={ensureChat}
                coldTokens={coldTokens}
              />
            )}
          </div>
        </div>
        {panel?.impact.deck && (
          <DeckPanel
            proposal={panel.proposal}
            impact={panel.impact}
            onBrowse={browse}
            onClose={() => setPanelId(null)}
          />
        )}
      </div>
    </DeckPanelContext.Provider>
  )
}

/**
 * Ask AI (09): the chats beside the chat open, or a new one. On a phone, the list of chats (M12a)
 * is its own screen, each chat another.
 */
export function AskAi({ chatId }: { chatId?: string }) {
  const t = useT()
  const { bus } = useDevice()
  const phone = usePhone()
  const listOpen = useView('ai.chatList')
  const pendingChanges = usePendingCount()
  useUiAction('sidePanel.set', ({ open }) => saveView('ai.chatList', open ?? !listOpen))
  const listWidth = useView('ai.chatListWidth')
  useUiAction('sidePanel.resize', ({ width }) => saveView('ai.chatListWidth', width))
  // A new chat each time the page opens without one.
  const [draftId, setDraftId] = useState(newChatId)
  useEffect(() => {
    if (!chatId) setDraftId(newChatId())
  }, [chatId])
  // Chats changed on other devices, when the page opens (architecture/ai.md §7).
  useEffect(() => {
    void bus.execute('ai.chat.sync').catch(console.error)
  }, [bus])
  const current = chatId ?? draftId
  // Opened without a chat (the sidebar, ⌘J): the last one shown here, if it's still there.
  const lastChat = useView('ai.lastChat')
  // A new chat's message left unsent: that's where the user left off.
  // Seen as Ask AI opens (on a chat or none), not as it's typed: emptying the message mustn't
  // switch to the last chat, unmounting the composer.
  const newDraft = Boolean(useView('ai.drafts')[NEW_CHAT_DRAFT])
  const [opened, setOpened] = useState({ chatId, newDraft })
  if (opened.chatId !== chatId) setOpened({ chatId, newDraft })
  const reopen = !chatId && !phone && lastChat !== null && !opened.newDraft
  const chats = useQuery('ai.chat.list', reopen ? undefined : null)
  const navigate = useNavigate()
  const reopening = reopen && chats?.some((chat) => chat.id === lastChat) === true
  useEffect(() => {
    if (reopening && lastChat)
      void navigate({ to: '/ai/$chatId', params: { chatId: lastChat }, replace: true })
  }, [reopening, lastChat, navigate])
  // With AI off, nothing of it shows: reached by its address, the page says so.
  const enabled = useSettingValue('ai.enabled')
  // Nothing drawn while it looks for the last chat, so a new one doesn't flash first.
  if (enabled !== false && reopen && (chats === undefined || reopening)) return null
  if (enabled === false)
    return (
      <div className="mx-auto flex w-full max-w-[520px] flex-1 items-center px-5">
        <Unavailable off />
      </div>
    )

  if (phone && !chatId) {
    return (
      <div className="flex flex-col gap-4 px-4 pb-6">
        <div className="flex items-center justify-between">
          <h1 className="font-serif text-[28px] font-medium">{t('screen.ai')}</h1>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void bus.execute('nav.ai.open', { chatId: draftId }).catch(console.error)
            }
          >
            <Plus />
            {t('ask.newChat')}
          </Button>
        </div>
        {pendingChanges > 0 && (
          <button
            type="button"
            className="flex items-center gap-2.5 rounded-xl border border-brand/30 bg-brand-soft px-4 py-3 text-start text-[14.5px] text-ink-1"
            onClick={() => void bus.execute('ui.pendingChanges.open').catch(console.error)}
          >
            <Inbox className="size-4 text-brand-text" />
            <span className="flex-1">{t('ask.pendingCount', { count: pendingChanges })}</span>
            <ChevronRight className="size-4 text-brand-text rtl:-scale-x-100" />
          </button>
        )}
        <ChatList currentId={null} />
      </div>
    )
  }
  return (
    <div className="flex min-h-0 flex-1">
      {!phone && (
        <SidePanel
          open={listOpen}
          width={listWidth}
          title={t('screen.ai')}
          toggleLabel={t('ask.showChats')}
          resizeLabel={t('ask.resizeChats')}
        >
          <ChatList currentId={chatId ?? null} />
        </SidePanel>
      )}
      <Conversation key={current} chatId={current} isNew={!chatId} />
    </div>
  )
}
