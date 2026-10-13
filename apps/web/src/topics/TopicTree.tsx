import { isWithinTopic } from '@keiko/core'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from 'cn'
import { ChevronRight, FileText, Pin, Search } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useUiAction } from '../actions'
import { useDevice } from '../deviceContext'
import { useFormat } from '../format'
import { useT } from '../language'
import { useQuery } from '../read'
import { saveView, useView } from '../views'
import { masteryTone } from './shared'
import { TopicContextMenu } from './TopicMenu'

export interface TreeNode {
  id: string
  path: string
  name: string
  title: string | null
  pinned: boolean
  cards: number
  mastery: number
  hasMaterial: boolean
  children: TreeNode[]
}

const countUnder = (node: TreeNode): number =>
  node.children.reduce((sum, child) => sum + 1 + countUnder(child), 0)

/** The rows shown: a node, then its children while it's expanded (all of them while filtering). */
function rowsOf(nodes: readonly TreeNode[], open: ReadonlySet<string>, filter: string) {
  const rows: { node: TreeNode; depth: number }[] = []
  const needle = filter.trim().toLowerCase()
  const matches = (node: TreeNode): boolean =>
    `${node.path} ${node.title ?? ''}`.toLowerCase().includes(needle) || node.children.some(matches)
  const visit = (list: readonly TreeNode[], depth: number) => {
    for (const node of list) {
      if (needle && !matches(node)) continue
      rows.push({ node, depth })
      if (needle || open.has(node.id)) visit(node.children, depth + 1)
    }
  }
  visit(nodes, 0)
  return rows
}

/**
 * The library's tree of topics, with its filter (`/`). On a topic page (04) the topic is
 * highlighted, with its ancestors and itself expanded, and rows show mastery; on Topics (03),
 * card counts. A row opens its topic; a right-click (a long press) opens its menu.
 */
export function TopicTree({
  currentId = null,
  className,
  onOpen,
}: {
  currentId?: string | null
  className?: string
  /** After a row opened its topic (a sheet closes). */
  onOpen?: () => void
}) {
  const t = useT()
  const format = useFormat()
  const { bus } = useDevice()
  const tree = useQuery('topic.tree.get', {}) as TreeNode[] | undefined
  const saved = useView('topicTree.open')
  const [filter, setFilter] = useState('')
  // Ancestors of the topic shown that were collapsed on this visit.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const input = useRef<HTMLInputElement>(null)

  const current = useMemo(() => {
    const find = (nodes: readonly TreeNode[]): TreeNode | undefined => {
      for (const node of nodes) {
        if (node.id === currentId) return node
        const found = find(node.children)
        if (found) return found
      }
      return undefined
    }
    return currentId && tree ? find(tree) : undefined
  }, [tree, currentId])
  const open = useMemo(() => {
    const set = new Set(saved)
    // The topic shown is in view: its ancestors, and itself, expanded.
    if (current) {
      const walk = (nodes: readonly TreeNode[]) => {
        for (const node of nodes) {
          if (isWithinTopic(current.path, node.path)) {
            if (!closed.has(node.id)) set.add(node.id)
            walk(node.children)
          }
        }
      }
      walk(tree ?? [])
    }
    return set
  }, [saved, current, tree, closed])
  const rows = useMemo(() => (tree ? rowsOf(tree, open, filter) : []), [tree, open, filter])

  useUiAction('pageFilter.focus', () => input.current?.focus())
  useUiAction('topics.filter.set', ({ text }) => setFilter(text))
  useUiAction('topicTree.node.set', ({ topicId, open: wanted }) => {
    const next = wanted ?? !open.has(topicId)
    const kept = saved.filter((id) => id !== topicId)
    saveView('topicTree.open', next ? [...kept, topicId] : kept)
    setClosed((before) => {
      const changed = new Set(before)
      if (next) changed.delete(topicId)
      else changed.add(topicId)
      return changed
    })
  })

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <label className="flex h-9 items-center gap-2 rounded-md border border-line bg-surface ps-2.5 pe-2">
        <Search className="size-4 text-ink-4" />
        <input
          ref={input}
          dir="auto"
          value={filter}
          placeholder={t('topics.filter')}
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-4"
          onChange={(event) =>
            void bus
              .execute('ui.topics.filter.set', { text: event.target.value })
              .catch(console.error)
          }
        />
        <Kbd>/</Kbd>
      </label>
      <ul role="tree" aria-label={t('screen.topics')} className="flex flex-col">
        {rows.map(({ node, depth }) => {
          const expanded = filter.trim() !== '' || open.has(node.id)
          const tone = masteryTone(node.mastery)
          return (
            <li
              key={node.id}
              role="treeitem"
              aria-level={depth + 1}
              aria-expanded={node.children.length > 0 ? expanded : undefined}
              aria-current={node.id === currentId ? 'page' : undefined}
            >
              <TopicContextMenu topic={node}>
                <div
                  className={cn(
                    'group flex h-[31px] items-center gap-1.5 rounded-md pe-2 text-[12.5px] hover:bg-pane',
                    node.id === currentId &&
                      'border border-line bg-surface shadow-xs hover:bg-surface',
                  )}
                  style={{ paddingInlineStart: 4 + depth * 16 }}
                >
                  {node.children.length > 0 ? (
                    <button
                      type="button"
                      aria-label={t(expanded ? 'topics.collapse' : 'topics.expand')}
                      className="flex size-5 shrink-0 items-center justify-center rounded text-ink-4 hover:text-ink-1"
                      onClick={() =>
                        void bus
                          .execute('ui.topicTree.node.set', { topicId: node.id })
                          .catch(console.error)
                      }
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
                      void bus.execute('nav.topic.open', { topicId: node.id }).catch(console.error)
                      onOpen?.()
                    }}
                  >
                    {node.name}
                  </button>
                  {node.pinned && (
                    <Pin aria-label={t('topics.pinned')} className="size-3 shrink-0 text-ink-4" />
                  )}
                  {node.hasMaterial && (
                    <FileText
                      aria-label={t('topics.hasMaterial')}
                      className="size-3 shrink-0 text-ink-4"
                    />
                  )}
                  <span
                    className={cn(
                      'min-w-8 text-end font-mono text-[11px]',
                      depth > 0 && currentId !== null && node.cards > 0 ? tone.text : 'text-ink-4',
                    )}
                  >
                    {depth === 0
                      ? format.number(countUnder(node))
                      : currentId === null
                        ? format.number(node.cards)
                        : node.cards > 0
                          ? format.percent(node.mastery / 100)
                          : '–'}
                  </span>
                </div>
              </TopicContextMenu>
            </li>
          )
        })}
      </ul>
      {tree && rows.length === 0 && (
        <p className="px-2 py-3 text-[12.5px] text-ink-4">
          {tree.length === 0 ? t('topics.none') : t('topics.noMatch')}
        </p>
      )}
    </div>
  )
}
