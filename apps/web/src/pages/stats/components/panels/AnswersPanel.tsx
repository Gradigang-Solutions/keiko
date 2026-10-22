import { ratings } from '@keiko/core'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { useLastAnswer } from '@/shared/hooks/read/useLastAnswer'
import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQueryOrNull } from '@/shared/hooks/read/useQuery'
import { EmptyNote } from '@/shared/ui/feedback/EmptyNote'
import { gradeColors } from '@/shared/lib/gradeColors'
import { Meter } from '@/shared/ui/figures/Meter'
import { Panel } from '@/shared/ui/panel/Panel'
import { PanelTitle } from '@/shared/ui/panel/PanelTitle'
import { useStatsFilter } from '@/features/stats'

export function AnswersPanel() {
  const t = useT()
  const format = useFormat()
  const { range, scope } = useStatsFilter()
  const answers = useLastAnswer(
    useQueryOrNull('stats.answers.get', { range, scope }, [useMinute()], true),
  )
  return (
    <Panel as="section" pad="normal">
      <PanelTitle title={t('stats.answers')} detail={t('stats.answersDetail')} />
      {answers && answers.total > 0 ? (
        <div className="flex flex-col gap-3">
          {ratings.map((grade) => (
            <div key={grade} className="flex items-center gap-3 text-ui">
              <span className="w-14 shrink-0 text-ink-2">{t(`review.rating.${grade}`)}</span>
              <Meter
                value={answers[grade]}
                fill={gradeColors[grade].fill}
                height="thick"
                round="full"
                className="flex-1"
              />
              <span className="w-11 text-end font-mono text-meta text-ink-3">
                {format.percent(answers[grade])}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyNote space="roomy">{t('stats.noAnswers')}</EmptyNote>
      )}
    </Panel>
  )
}
