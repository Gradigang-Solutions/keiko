import { cn } from '@keiko/ui-web/lib/utils'
import { HeaderBar } from '@/shared/ui/page/HeaderBar'
import { SidePanelToggle } from '@/shared/ui/sidePanel/SidePanelToggle'
import { useT } from '@/shared/hooks/i18n/useT'
import type { TreePanel } from '@/features/topics'
import type { Topic } from '../../hooks/useTopic'
import { TopicMeta } from './TopicMeta'

export function TopicBar({ topic, panel }: { topic: Topic; panel: TreePanel }) {
  const t = useT()
  return (
    <HeaderBar edge="top" border sticky className={cn(!panel.open && 'ps-2')}>
      {!panel.open && <SidePanelToggle label={t('topic.showTree')} peek={panel.peek} />}
      <TopicMeta topic={topic} />
    </HeaderBar>
  )
}
