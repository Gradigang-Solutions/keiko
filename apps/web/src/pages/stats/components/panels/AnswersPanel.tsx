import { ratings } from '@keiko/core'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { gradeColors } from '@/features/review'
import { useStatsFilter } from '@/features/stats'
import { Shares } from './Shares'
import { StatsPanel } from './StatsPanel'

export function AnswersPanel() {
  const t = useT()
  const format = useFormat()
  const { range, scope } = useStatsFilter()
  const answers = useLastAnswer(
    useQueryOrNull('stats.answers.get', { range, scope }, [useMinute()], true),
  )
  return (
    <StatsPanel title={t('stats.answers')} detail={t('stats.answersDetail')}>
      {answers && answers.total > 0 ? (
        <Shares
          shares={ratings.map((grade) => ({
            key: grade,
            label: t(`review.rating.${grade}`),
            share: answers[grade],
            value: format.partOfWhole(answers[grade]),
            fill: gradeColors[grade].fill,
            color: gradeColors[grade].value,
          }))}
          total={{ value: answers.total, label: t('stats.total.answers') }}
        />
      ) : (
        <EmptyNote>{t('stats.noAnswers')}</EmptyNote>
      )}
    </StatsPanel>
  )
}
