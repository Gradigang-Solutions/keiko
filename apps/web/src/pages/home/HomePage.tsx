import { Page } from '@/shared/ui/page/Page'
import { PanelColumn } from '@/shared/ui/panel/PanelColumn'
import { PanelGrid } from '@/shared/ui/panel/PanelGrid'
import { PanelRow } from '@/shared/ui/panel/PanelRow'
import { PhoneTodayDecks } from './components/decks/PhoneTodayDecks'
import { TodayDeckTable } from './components/decks/TodayDeckTable'
import { ResumeImport } from './components/ResumeImport'
import { HowItWorks } from './components/onboarding/HowItWorks'
import { StartWayGrid } from './components/onboarding/StartWayGrid'
import { StartWayList } from './components/onboarding/StartWayList'
import { useLibraryEmpty } from './hooks/useLibraryEmpty'
import { DueToday } from './components/review/DueToday'
import { Greeting } from './components/review/Greeting'
import { ResumeSession } from './components/review/ResumeSession'
import { StartReviewShortcut } from './components/review/StartReviewShortcut'
import { RecentRetention } from './components/stats/RecentRetention'
import { Streak } from './components/stats/Streak'
import { HomeBar } from './components/HomeBar'
import { RecentTopicCards } from './components/RecentTopicCards'
import { RecentTopics } from './components/RecentTopics'
import { usePhone } from '@/shared/hooks/usePhone'

export function HomePage() {
  const phone = usePhone()
  const empty = useLibraryEmpty()
  if (empty === undefined) return null
  return (
    <Page top="bar">
      {phone && <HomeBar />}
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
