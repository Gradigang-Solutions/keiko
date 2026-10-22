import { CONVERSATION_CACHE_MS } from '@keiko/ai'
import type { StoredMessage } from '@keiko/commands'
import { useEffect } from 'react'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { useRun } from '@/shared/lib/device/errors'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery, useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { useScreenKeys } from '@/shared/hooks/keys/useScreenKeys'
import { saveView } from '@/shared/lib/screen/views'
import { NEW_CHAT_DRAFT, useChatDraft } from '@/features/ai'
import { useLiveAnswer } from '@/features/ai'

export type Analysis =
  | { kind: 'session'; session: { id: string; startedAt: number } }
  | { kind: 'lapses' }
  | { kind: 'tags' }

export function useConversation(chatId: string, isNew: boolean) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const run = useRun()
  const data = useQueryOrNull('ai.chat.get', { chatId })
  const live = useLiveAnswer(chatId)
  const enabled = useSettingValue('ai.enabled')
  const providers = useQuery('ai.provider.list', undefined)
  const [draft, setDraft] = useChatDraft(isNew ? NEW_CHAT_DRAFT : chatId)
  const running = live?.running ?? false
  const messages = data?.messages ?? []
  const started = Boolean(data?.chat.title)
  useEffect(() => {
    if (started) saveView('ai.lastChat', chatId)
  }, [started, chatId])

  const ensureChat = async () => {
    if (!data) await bus.execute('ai.chat.new', { chatId })
  }
  const send = (text: string) => {
    setDraft('')
    if (isNew) run('nav.ai.open', { chatId })
    run('ai.chat.send', { chatId, messageId: crypto.randomUUID(), text })
  }
  const analyze = (analysis: Analysis) => {
    if (isNew) run('nav.ai.open', { chatId })
    if (analysis.kind === 'session') {
      run('ai.session.analyze', {
        chatId,
        sessionId: analysis.session.id,
        label: t('ask.sessionLabel', {
          when: format.date(analysis.session.startedAt, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }),
        }),
      })
    } else if (analysis.kind === 'lapses') {
      run('ai.topic.analyze', { chatId, title: t('ask.suggest.lapses') })
    } else run('ai.tags.cleanup', { chatId, title: t('ask.suggest.tags') })
  }
  const draftDeck = (text: string) => {
    setDraft(text)
    run('ai.deck.draft', { chatId })
  }
  const stop = () => run('ai.chat.stop', { chatId })
  const resume = () => run('ai.chat.continue', { chatId })
  useScreenKeys('askAi', {
    'ai.chat.send': () => draft.trim() && !running && send(draft.trim()),
    'ai.chat.stop': () => running && stop(),
  })

  const usable = enabled === true && (providers?.length ?? 0) > 0
  const known = enabled !== undefined && providers !== undefined
  return {
    chat: data?.chat ?? null,
    messages,
    live,
    running,
    draft,
    setDraft,
    ensureChat,
    send,
    analyze,
    draftDeck,
    stop,
    resume,
    coldTokens: useColdTokens(messages, running),
    unavailable: known && !usable ? { off: enabled !== true } : null,
  }
}

const COLD_TOKENS = 30_000

function useColdTokens(messages: readonly StoredMessage[], running: boolean): number | null {
  const minute = useMinute()
  const last = messages.findLast(
    (message) => message.entry.role === 'assistant' && message.entry.usage !== undefined,
  )
  const usage = last?.entry.role === 'assistant' ? last.entry.usage : undefined
  if (!last || !usage || running) return null
  const tokens = usage.input + usage.output
  return tokens >= COLD_TOKENS && minute * 60_000 - last.at > CONVERSATION_CACHE_MS ? tokens : null
}
