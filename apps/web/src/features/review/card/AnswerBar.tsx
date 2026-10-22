import type { ReviewRating } from '@keiko/core'
import { Kbd } from '@keiko/ui-web/components/kbd'
import { cn } from '@keiko/ui-web/lib/utils'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useQuery } from '@/lib/read/useQuery'
import { useSettingValue } from '@/lib/read/useSettingValue'
import { CommandKeys } from '@/components/controls/CommandKeys'
import { gradeColors } from '@/components/figures/gradeColors'

const ratings: ReviewRating[] = ['again', 'hard', 'good', 'easy']

/** Show answer (on wide; a phone taps the card), then the four grades with their intervals. */
export function AnswerBar({
  cardId,
  sessionId,
  revealed,
  onReveal,
  onGrade,
}: {
  cardId: string
  sessionId: string
  revealed: boolean
  onReveal: () => void
  onGrade: (rating: ReviewRating) => void
}) {
  const t = useT()
  const phone = usePhone()
  return (
    <div
      className={
        phone
          ? 'absolute inset-x-0 bottom-0 bg-paper/95 px-2 pt-2 pb-safe-bar'
          : 'absolute inset-x-6 bottom-8'
      }
    >
      <div className="mx-auto max-w-review">
        {revealed ? (
          <Grades cardId={cardId} sessionId={sessionId} onGrade={onGrade} phone={phone} />
        ) : phone ? null : (
          <button
            type="button"
            onClick={onReveal}
            className="flex h-[60px] w-full items-center justify-center gap-2.5 rounded-lg bg-brand text-lead font-medium text-on-brand shadow-[inset_0_1px_0_rgba(255,255,255,0.15),0_2px_6px_rgba(20,30,60,0.18)] hover:brightness-105"
          >
            {t('review.showAnswer')}
            <CommandKeys id="review.reveal" tone="onBrand" />
          </button>
        )}
      </div>
    </div>
  )
}

function Grades({
  cardId,
  sessionId,
  onGrade,
  phone,
}: {
  cardId: string
  sessionId: string
  onGrade: (rating: ReviewRating) => void
  phone: boolean
}) {
  const t = useT()
  const format = useFormat()
  const show = useSettingValue('review.showIntervals')
  const intervals = useQuery('review.intervals.get', { cardId, sessionId })
  const next = (rating: ReviewRating) =>
    !intervals
      ? null
      : intervals.ends?.includes(rating)
        ? t('review.ends')
        : format.interval(intervals[rating])
  return (
    <div className={cn('grid grid-cols-4', phone ? 'gap-1.5' : 'gap-2')}>
      {ratings.map((rating, i) => (
        <button
          key={rating}
          type="button"
          onClick={() => onGrade(rating)}
          className={cn(
            'flex flex-col items-center justify-center gap-1 rounded-lg border border-line bg-surface shadow-raised hover:bg-pane',
            phone ? 'h-[62px]' : 'h-[60px]',
          )}
        >
          <span
            className={cn('flex items-center gap-2 text-sm font-medium', gradeColors[rating].text)}
          >
            {t(`review.rating.${rating}`)}
            {!phone && <Kbd>{i + 1}</Kbd>}
          </span>
          {show !== false && (
            <span className="font-mono text-caption text-ink-4">{next(rating) ?? ' '}</span>
          )}
        </button>
      ))}
    </div>
  )
}
