import { cn } from '@keiko/ui-web/lib/utils'
import { HeaderBar } from '@/components/page/HeaderBar'
import { SidePanelToggle } from '@/components/sidePanel/SidePanelToggle'
import { useT } from '@/lib/i18n/useT'
import type { TreePanel } from '../tree/useTopicTreePanel'
import type { Topic } from '../useTopic'
import { TopicMeta } from './TopicMeta'

/** The sticky bar over a topic on wide screens, with the tree's toggle while it's closed. */
export function TopicBar({ topic, panel }: { topic: Topic; panel: TreePanel }) {
  const t = useT()
  return (
    <HeaderBar edge="top" border sticky className={cn(!panel.open && 'ps-2')}>
      {!panel.open && <SidePanelToggle label={t('topic.showTree')} peek={panel.peek} />}
      <TopicMeta topic={topic} />
    </HeaderBar>
  )
}
