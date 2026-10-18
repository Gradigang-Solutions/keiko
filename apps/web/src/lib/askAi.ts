import type { StatsRange } from '@keiko/commands'
import { useDevice } from './deviceContext'
import { reportFailure } from './errors'
import { useFormat } from './format'
import { useT } from './language'
import { useSettingValue } from './read'

/**
 * Starts something in a new Ask AI chat and opens it there: a question (search's and the
 * palette's "Ask AI about …"), or one of the analyses with its digest. Null while AI is off, so
 * no screen shows a way in.
 */
export function useAskAi() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const on = useSettingValue('ai.enabled') === true
  if (!on) return null
  const start = (run: (chatId: string) => Promise<unknown>) => {
    const chatId = crypto.randomUUID()
    void run(chatId).catch((error: unknown) => reportFailure(t, error))
    void bus.execute('nav.ai.open', { chatId }).catch(console.error)
  }
  return {
    /** Sends `text` as a new chat's first message. */
    ask: (text: string) =>
      start((chatId) =>
        bus.execute('ai.chat.send', { chatId, messageId: crypto.randomUUID(), text }),
      ),
    analyzeSession: (session: { id: string; startedAt: number }) => {
      const label = t('ask.sessionLabel', {
        when: format.date(session.startedAt, { dateStyle: 'medium', timeStyle: 'short' }),
      })
      start((chatId) =>
        bus.execute('ai.session.analyze', { chatId, sessionId: session.id, label, title: label }),
      )
    },
    /** A topic's weak spots, or the whole library's (no topic). */
    analyzeWeakSpots: (topic?: { id: string; path: string }) =>
      start((chatId) =>
        bus.execute('ai.topic.analyze', {
          chatId,
          ...(topic ? { topicId: topic.id } : {}),
          title: topic ? t('ask.title.weakSpots', { topic: topic.path }) : t('ask.suggest.lapses'),
        }),
      ),
    explainStats: (range: StatsRange, scope: { deckId?: string; topicId?: string }) =>
      start((chatId) =>
        bus.execute('ai.stats.explain', {
          chatId,
          range,
          scope,
          title: t('ask.title.trend', { range: t(`stats.range.${range}`) }),
        }),
      ),
    cleanUpTags: () =>
      start((chatId) => bus.execute('ai.tags.cleanup', { chatId, title: t('ask.suggest.tags') })),
  }
}
