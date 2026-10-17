import { UnusedNotice } from '@/components/UnusedNotice'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'
import { useQuery } from '@/lib/read'

/**
 * The topics nothing holds any more (03 §3), left by a deck deleted before its topics went with it
 * or made and never filled, to remove.
 */
export function UnusedTopics() {
  const t = useT()
  const { bus } = useDevice()
  const unused = useQuery('topic.unused.list', undefined)
  return (
    <UnusedNotice
      items={(unused ?? []).map((topic) => ({ id: topic.id, label: topic.path }))}
      mono
      text={(count) => t('topics.unused', { count })}
      title={t('topics.unusedTitle')}
      body={t('topics.unusedBody')}
      removeLabel={(count) => t('topics.unusedRemove', { count })}
      onRemove={(topicIds) =>
        void bus
          .execute('topic.unused.delete', { topicIds }, { confirmed: true })
          .catch((error: unknown) => reportFailure(t, error))
      }
    />
  )
}
