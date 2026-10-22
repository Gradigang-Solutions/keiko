import { cn } from '@keiko/ui-web/lib/utils'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { ColorDot } from '@/components/controls/ColorDot'
import { Panel } from '@/components/panel/Panel'
import { PanelTitle } from '@/components/panel/PanelTitle'
import { ChevronForward } from '@/components/rows/ChevronForward'

/** Topics with cards forgotten this session. */
export function SlippedTopics({
  slipped,
}: {
  slipped: { topicId: string; path: string; lapses: number }[]
}) {
  const t = useT()
  const run = useRun()
  const phone = usePhone()
  if (slipped.length === 0) return null
  return (
    <Panel clip="hidden" className="flex min-w-[260px] flex-[1.3] flex-col">
      <div className="shrink-0 px-3.5 pt-3 pb-1.5">
        <PanelTitle size="ui" title={t('review.slipped')} />
      </div>
      <div className={cn(phone && 'max-h-[min(40dvh,184px)] overflow-y-auto')}>
        {slipped.map((topic) => (
          <button
            key={topic.topicId}
            type="button"
            onClick={() => run('nav.topic.open', { topicId: topic.topicId })}
            className="flex w-full items-center gap-2.5 border-line-soft px-3.5 py-2.5 text-start not-first:border-t hover:bg-pane"
          >
            <ColorDot color="var(--ink-4)" size={2} shape="square" />
            <span dir="auto" className="truncate font-mono text-ui">
              {topic.path}
            </span>
            <span className="ms-auto shrink-0 text-ui text-amber">
              {t('review.lapses', { count: topic.lapses })}
            </span>
            <ChevronForward />
          </button>
        ))}
      </div>
    </Panel>
  )
}
