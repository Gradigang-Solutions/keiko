import { useLastAnswer } from '@/lib/read/useLastAnswer'
import { useMinute } from '@/lib/read/useMinute'
import { useQueryOrNull } from '@/lib/read/useQuery'
import type { StatsScope } from '../filter/useStatsFilter'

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
