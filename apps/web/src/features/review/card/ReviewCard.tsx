import { CommandError } from '@keiko/commands'
import { cn } from '@keiko/ui-web/lib/utils'
import { useRef, useState } from 'react'
import { useFormat } from '@/lib/i18n/useFormat'
import { useT } from '@/lib/i18n/useT'
import { usePhone } from '@/lib/screen/usePhone'
import { useQueries } from '@/lib/read/useQueries'
import { useSettingValue } from '@/lib/read/useSettingValue'
import { useCardFaces } from '@/components/cards/face/useCardFaces'
import { FlagMenu } from '../actions/FlagMenu'
import { CardSides, reviewCardScope } from './CardSides'
import { useAutoplay } from './useAutoplay'

/** The scrolling stage with the card; on a phone a tap on it shows the answer. */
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
      <article
        className={cn(
          'mx-auto flex w-full max-w-review flex-col border border-line bg-review-card shadow-review-card',
          phone
            ? 'min-h-[500px] rounded-3xl px-6 pt-6 pb-6'
            : 'min-h-[560px] rounded-2xl px-10 pt-7 pb-8',
        )}
      >
        <Meta cardId={cardId} showing={showing} revealed={revealed} />
        {faces === null ? (
          <p className="mt-9 text-lead text-ink-3">{t('review.missing')}</p>
        ) : faces ? (
          <CardSides faces={faces} revealed={revealed} question={question} answer={answer} />
        ) : null}
        {revealed ? (
          <div className="mt-auto flex gap-2 pt-6">
            <FlagMenu cardId={cardId} />
          </div>
        ) : (
          <p className="mt-auto pt-6 text-center text-ui text-ink-4">
            {t(phone ? 'review.tapToReveal' : 'review.hint')}
          </p>
        )}
      </article>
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
      const card = await ask('card.get', { cardId }).catch((error: unknown) => {
        if (error instanceof CommandError && error.code === 'notFound') return null
        throw error
      })
      const reviews = await ask('card.history.get', { cardId })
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
