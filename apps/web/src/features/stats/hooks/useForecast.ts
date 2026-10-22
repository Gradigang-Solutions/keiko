import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import type { StatsScope } from './useStatsFilter'

/** Today's due count apart from the days ahead, so today's backlog doesn't set the scale. */
export function useForecast(scope: StatsScope, days: number) {
  const forecast = useLastAnswer(
    useQueryOrNull(
      'review.forecast.get',
      { days: days + 1, ...(scope.deckId || scope.topicId ? { scope } : {}) },
      [useMinute()],
      true,
    ),
  )
  return forecast
    ? { today: forecast.days[0]!.count, ahead: forecast.days.slice(1), totals: forecast.ahead }
    : forecast
}
