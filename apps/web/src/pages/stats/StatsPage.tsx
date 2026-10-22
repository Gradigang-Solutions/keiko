import { Page } from '@/shared/ui/page/Page'
import { PanelGrid } from '@/shared/ui/panel/PanelGrid'
import { AnswersPanel } from './components/panels/AnswersPanel'
import { DeckStatsTable } from './components/tables/DeckStatsTable'
import { ForecastPanel } from './components/ForecastPanel'
import { HistoryPanel } from './components/panels/HistoryPanel'
import { RetentionPanel } from './components/panels/RetentionPanel'
import { StatsFilterProvider } from './components/filter/StatsFilterProvider'
import { StatsHeader } from './components/filter/StatsHeader'
import { StatsKpis } from './components/panels/StatsKpis'
import { TimePanel } from './components/panels/TimePanel'
import { TopicStatsTable } from './components/tables/TopicStatsTable'
import { WeakestTopics } from './components/tables/WeakestTopics'
import { usePhone } from '@/shared/hooks/usePhone'

export function StatsPage() {
  const phone = usePhone()
  return (
    <StatsFilterProvider>
      <Page layout={phone ? 'phone' : 'wide'} gap="tight" top="bar">
        <StatsHeader />
        <StatsKpis />
        <HistoryPanel />
        {phone ? (
          <>
            <ForecastPanel days={14} />
            <WeakestTopics />
          </>
        ) : (
          <>
            <PanelGrid cols={2} at="lg">
              <RetentionPanel />
              <ForecastPanel days={30} />
              <TimePanel />
              <AnswersPanel />
            </PanelGrid>
            <DeckStatsTable />
            <TopicStatsTable />
          </>
        )}
      </Page>
    </StatsFilterProvider>
  )
}
