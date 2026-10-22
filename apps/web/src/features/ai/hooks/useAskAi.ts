import type { StatsRange } from '@keiko/commands'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure, useRun } from '@/shared/hooks/device/useRun'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useAiEnabled } from '@/shared/hooks/useAiEnabled'

// Null while AI is off, so no screen shows a way in.
export function useAskAi() {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const run = useRun()
  const on = useAiEnabled()
  if (!on) return null
  const start = (work: (chatId: string) => Promise<unknown>) => {
    const chatId = crypto.randomUUID()
    void work(chatId).catch((error: unknown) => reportFailure(t, error))
    run('nav.ai.open', { chatId })
  }
  return {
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
    draftMaterial: (topicId: string) =>
      start((chatId) => bus.execute('ai.topic.material.draft', { topicId, chatId })),
    cleanUpTags: () =>
      start((chatId) => bus.execute('ai.tags.cleanup', { chatId, title: t('ask.suggest.tags') })),
  }
}
