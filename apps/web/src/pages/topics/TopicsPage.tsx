import { useSearch } from '@tanstack/react-router'
import { Page } from '@/shared/ui/page/Page'
import { PageHeader } from '@/shared/ui/page/PageHeader'
import { NoTopics } from './components/list/NoTopics'
import { PhoneTopicBrowser } from './components/phone/PhoneTopicBrowser'
import { PhoneTopicsHeader } from './components/phone/PhoneTopicsHeader'
import { TopicResults } from './components/results/TopicResults'
import { TopicsHeader } from './components/list/TopicsHeader'
import { TopicsToolbar } from './components/list/TopicsToolbar'
import { TopicTree } from '@/features/topics'
import { useTopicCounts } from './hooks/useTopicList'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'

export function TopicsPage() {
  const { deck: deckId }: { deck?: string } = useSearch({ strict: false })
  const t = useT()
  const phone = usePhone()
  const counts = useTopicCounts(deckId)
  if (!counts) return null
  if (counts.all === 0) {
    return (
      <Page top="bar">
        {phone ? <PhoneTopicsHeader /> : <PageHeader title={t('screen.topics')} />}
        <NoTopics />
      </Page>
    )
  }
  if (phone) {
    return (
      <Page layout="phone" gap="tight" top="bar">
        <PhoneTopicsHeader />
        <PhoneTopicBrowser deckId={deckId} />
      </Page>
    )
  }
  return (
    <Page layout="wide">
      <TopicsHeader deckId={deckId} />
      <TopicsToolbar deckId={deckId} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <TopicTree className="w-full lg:sticky lg:top-6 lg:-m-1 lg:max-h-[calc(100dvh-3rem)] lg:w-[268px] lg:shrink-0 lg:overflow-y-auto lg:p-1" />
        <TopicResults deckId={deckId} />
      </div>
    </Page>
  )
}
