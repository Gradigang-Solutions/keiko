import { createUuidV7Ids, type ReviewRating } from '@keiko/core'
import { useEffect, useRef, useState } from 'react'
import { useRun } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { useQuery } from '@/shared/hooks/read/useQuery'
import { useBack } from '@/shared/hooks/screen/useBack'
import { useScreenKeys } from '@/shared/hooks/keys/useScreenKeys'
import { FullScreen } from '@/shared/ui/page/FullScreen'
import { MoreMenu } from '../actions/MoreMenu'
import { AnswerBar } from '../card/AnswerBar'
import { CardPreload } from '../card/CardPreload'
import { ReviewCard } from '../card/ReviewCard'
import { Progress } from './Progress'
import { ReviewPanels } from './ReviewPanels'
import { ReviewUndo, undoScopeOf } from '../../hooks/useReviewStep'
import { SessionBar } from '@/features/review'
import { useReviewPanel } from '@/features/review'
import type { Current } from '../../hooks/useReviewSession'
import { useStudyActions, type Showing } from '../../hooks/useStudyActions'

const reviewIds = createUuidV7Ids()

export function Studying({ current }: { current: Current }) {
  const t = useT()
  const run = useRun()
  const { sessionId, cardId, revealed, done, total } = current
  const undoScope = undoScopeOf(sessionId)
  const showing = `${cardId}:${done}`
  const shown = useShowing(showing)
  const panel = useReviewPanel(cardId)
  const actions = useStudyActions(current, shown, undoScope)
  const openOnAgain = useQuery('settings.get', { section: 'review' })?.[
    'review.openMaterialOnAgain'
  ]
  const grade = (rating: ReviewRating) => {
    if (!revealed) return
    if (rating === 'again' && openOnAgain === true) panel.openMaterialFor(cardId)
    void actions.grade(rating)
  }
  const exit = () => (panel.open ? panel.close() : void actions.end())
  useBack(true, exit)
  useScreenKeys(
    'review',
    {
      // Shown, the answer's key grades Good, as in Anki.
      'review.reveal': () => (revealed ? grade('good') : void actions.reveal()),
      'review.end': exit,
      'ui.review.panel.set': () => panel.toggle('material'),
      ...(panel.ai ? { 'ai.card.explain': () => panel.toggle('explain') } : {}),
      'ui.cardEditor.open': () => run('ui.cardEditor.open', { cardId }),
      'app.undo': actions.undo,
    },
    {
      1: () => grade('again'),
      2: () => grade('hard'),
      3: () => grade('good'),
      4: () => grade('easy'),
      Backspace: actions.undo,
    },
  )

  return (
    <ReviewUndo.Provider value={{ undoScope, undo: actions.undo }}>
      <FullScreen className="relative">
        <SessionBar
          exitLabel={t('review.end')}
          onExit={() => void actions.end()}
          center={<Progress cardId={cardId} done={done} total={total} />}
          preview={current.custom?.reschedule === false}
          panels={{ open: panel.open, ai: panel.ai, onToggle: panel.toggle }}
        >
          <MoreMenu cardId={cardId} ai={panel.ai} />
        </SessionBar>
        {current.upcoming?.map((id) => (
          <CardPreload key={id} cardId={id} />
        ))}
        <ReviewPanels open={panel.open} cardId={panel.cardId} ai={panel.ai} onClose={panel.close} />
        <ReviewCard
          cardId={cardId}
          showing={showing}
          revealed={revealed}
          onReveal={() => void actions.reveal()}
        />
        <AnswerBar
          cardId={cardId}
          sessionId={sessionId}
          revealed={revealed}
          onReveal={() => void actions.reveal()}
          onGrade={grade}
        />
      </FullScreen>
    </ReviewUndo.Provider>
  )
}

/** A review id per showing: a double press grades once. */
function useShowing(showing: string): Showing {
  const [shown, setShown] = useState({ showing, reviewId: reviewIds.next(), at: Date.now() })
  const revealedAt = useRef<number | null>(null)
  if (shown.showing !== showing) setShown({ showing, reviewId: reviewIds.next(), at: Date.now() })
  useEffect(() => {
    revealedAt.current = null
  }, [showing])
  return { reviewId: shown.reviewId, at: shown.at, revealedAt }
}
