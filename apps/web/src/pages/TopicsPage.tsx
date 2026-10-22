import { useSearch } from '@tanstack/react-router'
import { Page } from '@/components/page/Page'
import { PageHeader } from '@/components/page/PageHeader'
import {
  NoTopics,
  PhoneTopicBrowser,
  PhoneTopicsHeader,
  TopicResults,
  TopicsHeader,
  TopicsToolbar,
  TopicTree,
  useTopicCounts,
} from '@/features/topics'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'

export function TopicsPage() {
  const { deck: deckId }: { deck?: string } = useSearch({ strict: false })
  const t = useT()
  const phone = usePhone()
  const counts = useTopicCounts(deckId)
  if (!counts) return null
  if (counts.all === 0) {
    return (
      <Page>
        <PageHeader title={t('screen.topics')} />
        <NoTopics />
      </Page>
    )
  }
  if (phone) {
    return (
      <Page layout="phone" gap="tight" top="tight">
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
