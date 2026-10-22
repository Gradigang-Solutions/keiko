import { usePeek, type Peek } from '@/shared/hooks/usePeek'
import { useUiAction } from '@/shared/lib/device/uiActions'
import { saveView, useView } from '@/shared/lib/screen/views'

export interface TreePanel {
  open: boolean
  width: number
  peek: Peek
}

export function useTopicTreePanel(): TreePanel {
  const open = useView('topic.sidePanel')
  const width = useView('topic.sidePanelWidth')
  const peek = usePeek()
  useUiAction('sidePanel.set', ({ open: wanted }) => {
    const next = wanted ?? !open
    if (next) peek.hide()
    else peek.rest()
    saveView('topic.sidePanel', next)
  })
  return { open, width, peek }
}
