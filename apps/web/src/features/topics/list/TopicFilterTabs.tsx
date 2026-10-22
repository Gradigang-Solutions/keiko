import type { TopicFilter } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { saveView, useView } from '@/lib/screen/views'
import { useTopicCounts } from './useTopicList'

/** All, with material, without: the saved filter, each with its count on wide screens. */
export function TopicFilterTabs({ deckId }: { deckId?: string | undefined }) {
  const t = useT()
  const format = useFormat()
  const counts = useTopicCounts(deckId)
  const filter = useView('topics.filter')
  if (!counts) return null
  const labels: Record<TopicFilter, string> = {
    all: t('topics.all'),
    with: t('topics.withMaterial'),
    without: t('topics.noMaterial'),
  }
  return (
    <div role="tablist" className="flex rounded-lg bg-pane p-0.5 max-sm:w-full">
      {(['all', 'with', 'without'] as const).map((f) => (
        <button
          key={f}
          type="button"
          role="tab"
          aria-selected={filter === f}
          className={cn(
            'flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-ui text-ink-3 max-sm:flex-1',
            filter === f && 'bg-surface font-medium text-ink-1 shadow-xs',
          )}
          onClick={() => saveView('topics.filter', f)}
        >
          {labels[f]}
          <span className="font-mono text-micro text-ink-4 max-sm:hidden">
            {format.number(counts[f])}
          </span>
        </button>
      ))}
    </div>
  )
}
