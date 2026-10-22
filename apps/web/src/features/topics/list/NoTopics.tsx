import { Button } from '@keiko/ui-web/components/button'
import { cn } from '@keiko/ui-web/lib/utils'
import { ArrowRight, Hash, Plus, Table2 } from 'lucide-react'
import { EmptyState } from '@/components/feedback/EmptyState'
import { TopicChip } from '@/components/topics/TopicChip'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'

const chain = ['biology', 'biology::krebs-cycle', 'biology::krebs-cycle::yield']

/** The empty Topics screen: how tags make topics, New topic, and tagging in Browse. */
export function NoTopics() {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  return (
    <EmptyState
      look="hero"
      icon={<Hash />}
      title={t('topics.emptyTitle')}
      body={t('topics.emptyBody')}
      actions={
        <div className="flex w-full flex-col items-center gap-4">
          <div className="flex flex-wrap items-center justify-center gap-2">
            {chain.map((path, i) => (
              <span key={path} className="flex items-center gap-2">
                {i > 0 && <ArrowRight className="size-3.5 text-ink-4 rtl:-scale-x-100" />}
                <TopicChip path={path} truncate={false} />
              </span>
            ))}
          </div>
          <div className={cn('flex gap-2', phone && 'flex-col self-stretch')}>
            <Button onClick={() => run('ui.newTopic.open')}>
              <Plus />
              {t('newTopic.title')}
            </Button>
            <Button variant="outline" onClick={() => run('nav.browse.open')}>
              <Table2 />
              {t('topics.tagInBrowse')}
            </Button>
          </div>
        </div>
      }
    />
  )
}
