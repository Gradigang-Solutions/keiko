import { Page } from '@/components/page/Page'
import { PanelColumn } from '@/components/panel/PanelColumn'
import { PanelGrid } from '@/components/panel/PanelGrid'
import { PanelRow } from '@/components/panel/PanelRow'
import { PhoneTodayDecks, TodayDeckTable } from '@/features/decks'
import { ResumeImport } from '@/features/importExport'
import { HowItWorks, StartWayGrid, StartWayList, useLibraryEmpty } from '@/features/onboarding'
import { DueToday, Greeting, ResumeSession, StartReviewShortcut } from '@/features/review'
import { RecentRetention, Streak } from '@/features/stats'
import { RecentTopicCards, RecentTopics } from '@/features/topics'
import { usePhone } from '@/lib/screen/usePhone'

export function HomePage() {
  const phone = usePhone()
  const empty = useLibraryEmpty()
  if (empty === undefined) return null
  return (
    <Page top="bar">
      <StartReviewShortcut />
      <Greeting />
      <ResumeSession />
      <ResumeImport />
      {empty ? (
        <>
          {phone ? <StartWayList /> : <StartWayGrid />}
          <HowItWorks />
        </>
      ) : phone ? (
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
    </Page>
  )
}
