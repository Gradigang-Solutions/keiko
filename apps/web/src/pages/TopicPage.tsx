import { useParams } from '@tanstack/react-router'
import { NotFound } from '@/components/page/NotFound'
import { Page } from '@/components/page/Page'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelRow } from '@/components/panel/PanelRow'
import { PhoneTopicMaterials, TopicMaterials } from '@/features/material'
import {
  InDecks,
  ReviewBars,
  Subtopics,
  TopicBackBar,
  TopicBar,
  TopicBrowseLink,
  TopicHeader,
  TopicMenu,
  TopicNextCards,
  TopicStats,
  TopicSummary,
  TopicTreeButton,
  TopicTreePanel,
  useTopic,
  useTopicTreePanel,
  WeakSpots,
} from '@/features/topics'
import { usePhone } from '@/lib/screen/usePhone'

export function TopicPage() {
  const { topicId } = useParams({ strict: false }) as { topicId: string }
  const phone = usePhone()
  const topic = useTopic(topicId)
  const panel = useTopicTreePanel()
  if (!topic) return topic === null ? <NotFound title="screen.notFound" /> : null
  if (phone) {
    const actions = (
      <>
        <TopicTreeButton currentId={topic.id} />
        <TopicMenu topic={topic} />
      </>
    )
    return (
      <Page layout="phone" top="bar">
        <TopicBackBar topic={topic} />
        <TopicHeader topic={topic} phone actions={actions} />
        <TopicStats topic={topic} phone />
        <Subtopics topic={topic} />
        <TopicSummary topic={topic} phone />
        <PhoneTopicMaterials topicId={topic.id} />
        <TopicBrowseLink topic={topic} />
      </Page>
    )
  }
  return (
    <div className="flex min-h-full shrink-0">
      <TopicTreePanel
        currentId={topic.id}
        panel={panel}
        className="sticky top-0 h-dvh self-start"
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopicBar topic={topic} panel={panel} />
        <Page layout="wide">
          <TopicHeader topic={topic} meta={false} />
          <TopicStats topic={topic} />
          <PanelRow align="start" gap={6}>
            <PanelColumn grow={2} basis={560} gap={8}>
              <TopicSummary topic={topic} />
              <TopicMaterials topicId={topic.id} />
              <TopicNextCards topic={topic} />
            </PanelColumn>
            <PanelColumn basis={300} gap={4}>
              <WeakSpots topic={topic} />
              <InDecks topic={topic} />
              <ReviewBars topicId={topic.id} />
            </PanelColumn>
          </PanelRow>
        </Page>
      </div>
    </div>
  )
}
