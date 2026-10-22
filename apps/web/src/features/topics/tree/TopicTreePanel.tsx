import { Plus } from 'lucide-react'
import { IconButton } from '@/components/buttons/IconButton'
import { SidePanel } from '@/components/sidePanel/SidePanel'
import { useRun } from '@/lib/device/errors'
import { useT } from '@/lib/i18n/useT'
import { saveView } from '@/lib/screen/views'
import { TopicTree } from './TopicTree'
import type { TreePanel } from './useTopicTreePanel'

export function TopicTreePanel({
  currentId,
  panel,
  className,
}: {
  currentId: string
  panel: TreePanel
  className?: string
}) {
  const t = useT()
  const run = useRun()
  return (
    <SidePanel
      open={panel.open}
      width={panel.width}
      title={t('screen.topics')}
      toggleLabel={t('topic.showTree')}
      resizeLabel={t('topic.resizeTree')}
      onResize={(next) => saveView('topic.sidePanelWidth', next)}
      peek={panel.peek}
      toggleInPage
      {...(className ? { className } : {})}
      actions={
        <IconButton
          label={t('newTopic.title')}
          inkOnHover
          onClick={() => run('ui.newTopic.open', { parentId: currentId })}
        >
          <Plus />
        </IconButton>
      }
    >
      <TopicTree currentId={currentId} onOpen={panel.peek.hide} />
    </SidePanel>
  )
}
