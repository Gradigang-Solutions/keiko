import { CommandError } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useRef, useState } from 'react'
import { useFormat } from '@/shared/hooks/i18n/useFormat'
import { useT } from '@/shared/hooks/i18n/useT'
import { usePhone } from '@/shared/hooks/usePhone'
import { useQueries } from '@/shared/hooks/read/useQueries'
import { useSettingValue } from '@/shared/hooks/read/useSettingValue'
import { CardPaper, CardSides, useCardFaces } from '@/features/cards'
import { FlagMenu } from '../actions/FlagMenu'
import { reviewCardScope } from '../../lib/scope'
import { useAutoplay } from '../../hooks/useAutoplay'

export function ReviewCard({
  cardId,
  showing,
  revealed,
  onReveal,
}: {
  cardId: string
  showing: string
  revealed: boolean
  onReveal: () => void
}) {
  const t = useT()
  const phone = usePhone()
  const faces = useCardFaces(cardId, reviewCardScope)
  const question = useRef<HTMLDivElement>(null)
  const answer = useRef<HTMLDivElement>(null)
  useAutoplay({
    enabled: (useSettingValue('review.autoplayAudio') ?? true) && faces?.autoplay !== false,
    showing,
    revealed,
    question,
    answer,
    html: faces ? `${faces.front}${revealed ? faces.back : ''}` : '',
  })
  return (
    // react-doctor-disable-next-line react-doctor/click-events-have-key-events, react-doctor/no-static-element-interactions -- the reveal button does the same
    <div
      className={cn(
        'flex-1 overflow-y-auto',
        phone ? 'px-3 pt-3 pb-[96px]' : 'px-6 pt-10 pb-[132px]',
      )}
      // A link or control in the card does its own thing.
      onClick={
        phone && !revealed
          ? (event) => {
              const target = event.target as HTMLElement
              if (target.closest('a, button, input, summary, audio, video, label')) return
              onReveal()
            }
          : undefined
      }
    >
      <CardPaper phone={phone}>
        <Meta cardId={cardId} showing={showing} revealed={revealed} />
        {faces === null ? (
          <p className="mt-9 text-lead text-ink-3">{t('review.missing')}</p>
        ) : faces ? (
          <CardSides
            faces={faces}
            revealed={revealed}
            phone={phone}
            scope={reviewCardScope}
            question={question}
            answer={answer}
          />
        ) : null}
        {revealed ? (
          <div className="mt-auto flex gap-2 pt-6">
            <FlagMenu cardId={cardId} />
          </div>
        ) : phone ? (
          <button
            type="button"
            className="mt-auto pt-6 text-center text-ui text-ink-4"
            onClick={onReveal}
          >
            {t('review.tapToReveal')}
          </button>
        ) : (
          <p className="mt-auto pt-6 text-center text-ui text-ink-4">{t('review.hint')}</p>
        )}
      </CardPaper>
    </div>
  )
}

/**
 * As they were when shown: a grade changes them before the next card. Hidden until the answer
 * shows (it would hint at it), its line kept so the card doesn't move.
 */
function Meta({
  cardId,
  showing,
  revealed,
}: {
  cardId: string
  showing: string
  revealed: boolean
}) {
  const t = useT()
  const format = useFormat()
  const live = useQueries(
    async (ask) => {
      // A card deleted elsewhere has no state; other failures are failures.
      const [card, reviews] = await Promise.all([
        ask('card.get', { cardId }).catch((error: unknown) => {
          if (error instanceof CommandError && error.code === 'notFound') return null
          throw error
        }),
        ask('card.history.get', { cardId }),
      ])
      let last: number | null = null
      for (const review of reviews) if (last === null || review.at > last) last = review.at
      return { state: card?.state ?? null, last }
    },
    [cardId, showing],
  )
  const [shown, setShown] = useState<{ showing: string; meta: NonNullable<typeof live> }>()
  if (live && shown?.showing !== showing) setShown({ showing, meta: live })
  const meta = shown?.showing === showing ? shown.meta : undefined
  if (!meta || !revealed) return <div className="h-4" />
  return (
    <div className="font-mono text-caption text-ink-4 uppercase">
      {meta.state && t(`review.state.${meta.state}`)}
      {meta.state && meta.last !== null && ' · '}
      {meta.last !== null && t('review.lastSeen', { ago: format.ago(meta.last, Date.now()) })}
    </div>
  )
}
