import { cn } from '@keiko/ui-web/lib/utils'
import type { RefObject } from 'react'
import { useT } from '@/shared/hooks/i18n/useT'
import { LabeledDivider } from '@/shared/ui/page/LabeledDivider'
import { devicePlatform, type Platform } from '../lib/face/platform'
import type { CardFaces } from '../lib/face/renderFaces'
import { CardFace } from './CardFace'

export function CardSides({
  faces,
  revealed,
  phone,
  scope,
  platform = devicePlatform,
  question,
  answer,
}: {
  faces: CardFaces
  revealed: boolean
  phone: boolean
  scope: string
  platform?: Platform
  question?: RefObject<HTMLDivElement | null>
  answer?: RefObject<HTMLDivElement | null>
}) {
  const t = useT()
  const alone = !revealed || faces.whole
  return (
    <>
      <div ref={question} className={cn(alone && 'flex flex-1 flex-col')}>
        <CardFace
          html={faces.whole && revealed ? faces.back : faces.front}
          scope={scope}
          css={faces.css}
          platform={platform}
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
              scope={scope}
              css={faces.css}
              platform={platform}
              fill
              className="card-text leading-normal text-ink-1 [--card-size:20px]"
            />
          </div>
        </>
      )}
    </>
  )
}
