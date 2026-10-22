import { useMemo, useRef, useState } from 'react'
import { useUiAction } from '@/shared/hooks/device/useUiAction'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { saveView } from '@/shared/lib/screen/views'
import { useView } from '@/shared/hooks/screen/useView'
import { ancestorsOf, findInTree, rowsOf } from '../lib/treeNodes'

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
