import { useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/lib/device/uiActions'
import { useQuery } from '@/lib/read/useQuery'
import { saveView, useView } from '@/lib/screen/views'
import { ancestorsOf, findInTree, rowsOf } from './treeNodes'

/** The tree's rows: the saved open nodes, plus the current topic's ancestors unless closed here. */
export function useTopicTree(currentId: string | null) {
  const tree = useQuery('topic.tree.get', {})
  const saved = useView('topicTree.open')
  const [filter, setFilter] = useState('')
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const input = useRef<HTMLInputElement>(null)

  const current = useMemo(
    () => (currentId && tree ? findInTree(tree, currentId) : undefined),
    [tree, currentId],
  )
  const open = useMemo(() => {
    const set = new Set(saved)
    if (current) {
      for (const id of ancestorsOf(tree ?? [], current.path)) if (!closed.has(id)) set.add(id)
    }
    return set
  }, [saved, current, tree, closed])
  const rows = useMemo(() => (tree ? rowsOf(tree, open, filter) : []), [tree, open, filter])

  useUiAction('pageFilter.focus', () => input.current?.focus())
  const toggle = (topicId: string) => {
    const next = !open.has(topicId)
    const kept = saved.filter((id) => id !== topicId)
    saveView('topicTree.open', next ? [...kept, topicId] : kept)
    setClosed((before) => {
      const changed = new Set(before)
      if (next) changed.delete(topicId)
      else changed.add(topicId)
      return changed
    })
  }
  return { tree, rows, open, filter, setFilter, input, toggle }
}
