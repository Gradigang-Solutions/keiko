import { cn } from '@keiko/ui-web/lib/utils'
import { ChevronRight, FileText } from 'lucide-react'
import { masteryTone } from '@/shared/lib/masteryTone'
import { useRun } from '@/shared/lib/device/errors'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { PinToggle } from '../menu/PinToggle'
import { TopicContextMenu } from '../menu/TopicContextMenu'
import type { TreeNode } from '../../lib/treeNodes'

export function TopicTreeRow({
  node,
  depth,
  expanded,
  current,
  onToggle,
  onOpen,
}: {
  node: TreeNode
  depth: number
  expanded: boolean
  current: boolean
  onToggle: () => void
  onOpen?: () => void
}) {
  const t = useT()
  const format = useFormat()
  const run = useRun()
  return (
    <li
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={node.children.length > 0 ? expanded : undefined}
      aria-current={current ? 'page' : undefined}
    >
      <TopicContextMenu topic={node}>
        <div
          className={cn(
            'group flex h-[31px] items-center gap-1.5 rounded-md pe-2 text-ui hover:bg-pane',
            current && 'border border-line bg-surface shadow-xs hover:bg-surface',
          )}
          style={{ paddingInlineStart: 4 + depth * 16 }}
        >
          {node.children.length > 0 ? (
            <button
              type="button"
              aria-label={t(expanded ? 'topics.collapse' : 'topics.expand')}
              className="flex size-5 shrink-0 items-center justify-center rounded text-ink-4 hover:text-ink-1"
              onClick={onToggle}
            >
              <ChevronRight
                className={cn(
                  'size-3.5 transition-transform rtl:-scale-x-100',
                  expanded && 'rotate-90 rtl:-rotate-90',
                )}
              />
            </button>
          ) : (
            <span className="size-5 shrink-0" />
          )}
          <button
            type="button"
            dir="auto"
            className={cn(
              'min-w-0 flex-1 truncate text-start font-mono',
              depth === 0 ? 'font-semibold text-ink-1' : 'text-ink-2',
            )}
            onClick={() => {
              run('nav.topic.open', { topicId: node.id })
              onOpen?.()
            }}
          >
            {node.name}
          </button>
          <PinToggle topic={node} reveal />
          {node.hasMaterial && (
            <FileText aria-label={t('topics.hasMaterial')} className="size-3 shrink-0 text-ink-4" />
          )}
          <span
            className={cn(
              'min-w-8 text-end font-mono text-micro',
              node.cards > 0 ? masteryTone(node.mastery).text : 'text-ink-4',
            )}
          >
            {node.cards > 0 ? format.percent(node.mastery / 100) : '–'}
          </span>
        </div>
      </TopicContextMenu>
    </li>
  )
}
