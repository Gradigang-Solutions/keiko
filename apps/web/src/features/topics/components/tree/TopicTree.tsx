import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from '@keiko/ui-web/lib/utils'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { FilterField } from '@/shared/ui/forms/FilterField'
import { useT } from '@/shared/hooks/i18n/useT'
import { TopicTreeRow } from './TopicTreeRow'
import { useTopicTree } from '../../hooks/useTopicTree'

export function TopicTree({
  currentId = null,
  className,
  onOpen,
}: {
  currentId?: string | null
  className?: string
  onOpen?: () => void
}) {
  const t = useT()
  const { tree, rows, open, filter, setFilter, input, toggle } = useTopicTree(currentId)
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <FilterField
        value={filter}
        onChange={setFilter}
        label={t('topics.filter')}
        placeholder={t('topics.filter')}
        inputRef={input}
        end={<Kbd>/</Kbd>}
      />
      <ul role="tree" aria-label={t('screen.topics')} className="flex flex-col">
        {rows.map(({ node, depth }) => (
          <TopicTreeRow
            key={node.id}
            node={node}
            depth={depth}
            expanded={filter.trim() !== '' || open.has(node.id)}
            current={node.id === currentId}
            onToggle={() => toggle(node.id)}
            {...(onOpen ? { onOpen } : {})}
          />
        ))}
      </ul>
      {tree && rows.length === 0 && (
        <EmptyNote align="start">
          {tree.length === 0 ? t('topics.none') : t('topics.noMatch')}
        </EmptyNote>
      )}
    </div>
  )
}
