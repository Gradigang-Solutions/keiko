import { cn } from '@keiko/ui-web/lib/utils'
import type { RefObject } from 'react'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { CardFace } from '@/components/cards/face/CardFace'
import type { CardFaces } from '@/components/cards/face/renderFaces'
import { LabeledDivider } from '@/components/page/LabeledDivider'

/** The scope of the review card's styles, shared with the cards rendered ahead. */
export const reviewCardScope = 'review-card'

/** The question, then once shown the divider and the answer (a whole back replaces the question). */
export function CardSides({
  faces,
  revealed,
  question,
  answer,
}: {
  faces: CardFaces
  revealed: boolean
  question: RefObject<HTMLDivElement | null>
  answer: RefObject<HTMLDivElement | null>
}) {
  const t = useT()
  const phone = usePhone()
  const alone = !revealed || faces.whole
  return (
    <>
      <div ref={question} className={cn(alone && 'flex flex-1 flex-col')}>
        <CardFace
          html={faces.whole && revealed ? faces.back : faces.front}
          scope={reviewCardScope}
          css={faces.css}
          fill={alone}
          className={cn(
            'card-text leading-[1.28] font-normal tracking-[-0.012em] text-ink-1',
            phone ? 'mt-6 [--card-size:25px]' : 'mt-9 [--card-size:30px]',
            alone && (phone ? 'mb-6' : 'mb-9'),
          )}
        />
      </div>
      {!alone && (
        <>
          <LabeledDivider className="mt-7 mb-5.5">{t('review.answer')}</LabeledDivider>
          <div ref={answer} className="flex flex-1 flex-col">
            <CardFace
              html={faces.back}
              scope={reviewCardScope}
              css={faces.css}
              fill
              className="card-text leading-normal text-ink-1 [--card-size:20px]"
            />
          </div>
        </>
      )}
    </>
  )
}
