import { Page } from '@/components/page/Page'
import { PanelGrid } from '@/components/panel/PanelGrid'
import {
  AnswersPanel,
  DeckStatsTable,
  ForecastPanel,
  HistoryPanel,
  RetentionPanel,
  StatsFilterProvider,
  StatsHeader,
  StatsKpis,
  TimePanel,
  TopicStatsTable,
  WeakestTopics,
} from '@/features/stats'
import { usePhone } from '@/lib/screen/usePhone'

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
