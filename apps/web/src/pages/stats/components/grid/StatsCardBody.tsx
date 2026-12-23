import type { StatsCard, StatsCardKind } from '@keiko/commands'
import { memo, type ComponentType } from 'react'
import { AnswersPanel } from '../panels/AnswersPanel'
import { FiguresPanel } from '../panels/FiguresPanel'
import { ForecastPanel } from '../panels/ForecastPanel'
import { HistoryPanel } from '../panels/HistoryPanel'
import { HoursPanel } from '../panels/HoursPanel'
import { IntervalsPanel } from '../panels/IntervalsPanel'
import { RetentionPanel } from '../panels/RetentionPanel'
import { ReviewsPanel } from '../panels/ReviewsPanel'
import { StagesPanel } from '../panels/StagesPanel'
import { TimePanel } from '../panels/TimePanel'
import { DeckBars } from '../tables/DeckBars'
import { DeckStatsTable } from '../tables/DeckStatsTable'
import { HardestCards } from '../tables/HardestCards'
import { TopicBars } from '../tables/TopicBars'
import { TopicStatsTable } from '../tables/TopicStatsTable'
import { WeakestTopics } from '../tables/WeakestTopics'

const bodies: Record<StatsCardKind, ComponentType> = {
  figures: FiguresPanel,
  history: HistoryPanel,
  reviews: ReviewsPanel,
  retention: RetentionPanel,
  time: TimePanel,
  forecast: ForecastPanel,
  answers: AnswersPanel,
  hours: HoursPanel,
  stages: StagesPanel,
  intervals: IntervalsPanel,
  decks: DeckStatsTable,
  topics: TopicStatsTable,
  weakestTopics: WeakestTopics,
  hardestCards: HardestCards,
}

const bars: Partial<Record<StatsCardKind, ComponentType>> = { decks: DeckBars, topics: TopicBars }

export const StatsCardBody = memo(function StatsCardBody({ card }: { card: StatsCard }) {
  const Body = (card.chart === 'bars' && bars[card.kind]) || bodies[card.kind]
  return <Body key={`${card.sort}:${card.descending}`} />
})
