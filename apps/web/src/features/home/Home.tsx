import { useMinute, useQuery } from '@/lib/read'
import { DueToday, Greeting, ResumeSession, StartReviewShortcut } from '@/features/review'
import { useView } from '@/lib/views'
import { usePhone } from '@/lib/phone'
import { EmptyHome } from './EmptyHome'
import { ResumeImport } from '@/features/importExport'
import { PhoneTodayDecks, TodayDeckTable } from '@/features/decks'
import { RecentRetention, Streak } from '@/features/stats'
import { RecentTopicCards, RecentTopics } from '@/features/topics'
import { Page } from '@/components/page/Page'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { PanelRow } from '@/components/panel/PanelRow'

export function Home() {
  const minute = useMinute()
  const phone = usePhone()
  const sort = useView('home.deckSort')
  const decks = useQuery('deck.list', { today: true, sort: phone ? 'due' : sort }, [minute], true)

  if (decks === undefined) return null
  const empty = decks.every((deck) => deck.total === 0)
  return (
    <Page top="bar">
      <StartReviewShortcut />
      <Greeting />
      <ResumeSession />
      <ResumeImport />
      {empty ? (
        <EmptyHome />
      ) : (
        <>
          {phone ? (
            <>
              <DueToday />
              <PanelGrid cols={2} gap={3}>
                <Streak />
                <RecentRetention />
              </PanelGrid>
              <PhoneTodayDecks />
              <RecentTopicCards />
            </>
          ) : (
            <>
              <PanelRow>
                <DueToday />
                <PanelColumn basis={260} min gap={4}>
                  <Streak />
                  <RecentRetention />
                </PanelColumn>
              </PanelRow>
              <PanelRow align="start">
                <TodayDeckTable />
                <RecentTopics />
              </PanelRow>
            </>
          )}
        </>
      )}
    </Page>
  )
}
