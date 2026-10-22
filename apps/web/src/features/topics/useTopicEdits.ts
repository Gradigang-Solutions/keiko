import { useDevice } from '@/lib/device/DeviceContext'
import { reportFailure } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'

/** A topic's edits; `done` runs once one succeeds, and a failure shows a toast. */
export function useTopicEdits() {
  const t = useT()
  const { bus } = useDevice()
  const attempt = (work: () => Promise<unknown>) => {
    work().catch((error: unknown) => reportFailure(t, error))
  }
  return {
    rename: (topicId: string, path: string, done: () => void) =>
      attempt(async () => {
        await bus.execute('topic.rename', { topicId, path })
        done()
      }),
    merge: (sourceId: string, targetId: string, done: () => void) =>
      attempt(async () => {
        await bus.execute('topic.merge', { sourceId, targetId }, { confirmed: true })
        done()
        await bus.execute('nav.topic.open', { topicId: targetId })
      }),
    remove: (topicId: string) =>
      attempt(async () => {
        await bus.execute('topic.delete', { topicId }, { confirmed: true })
        await bus.execute('nav.topics.open')
      }),
    update: (topicId: string, details: { title: string; description: string }, done: () => void) =>
      attempt(async () => {
        await bus.execute('topic.update', { topicId, ...details })
        done()
      }),
    saveSummary: (topicId: string, markdown: string, done: () => void) =>
      attempt(async () => {
        await bus.execute('topic.summary.update', { topicId, markdown })
        done()
      }),
  }
}
