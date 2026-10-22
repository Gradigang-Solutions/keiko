import { Plus } from 'lucide-react'
import { IconButton } from '@/shared/ui/buttons/IconButton'
import { SidePanel } from '@/shared/ui/sidePanel/SidePanel'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { saveView } from '@/shared/lib/screen/views'
import { TopicTree } from './TopicTree'
import type { TreePanel } from '../../hooks/useTopicTreePanel'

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
