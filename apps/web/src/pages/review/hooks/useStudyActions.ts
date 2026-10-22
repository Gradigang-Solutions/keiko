import type { ReviewRating } from '@keiko/core'
import { CommandError } from '@keiko/commands'
import { useRef, type RefObject } from 'react'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import type { Current } from './useReviewSession'

export interface Showing {
  reviewId: string
  at: number
  revealedAt: RefObject<number | null>
}

/** One action at a time: a double press grades once. */
export function useStudyActions(current: Current, shown: Showing, undoScope: string) {
  const t = useT()
  const { bus } = useDevice()
  const busy = useRef(false)
  const { sessionId, cardId, revealed } = current
  const reschedule = current.custom?.reschedule ?? true

  const exclusive = async (work: () => Promise<unknown>) => {
    if (busy.current) return
    busy.current = true
    try {
      await work()
    } catch (error) {
      reportFailure(t, error)
    } finally {
      busy.current = false
    }
  }
  const reveal = () =>
    exclusive(async () => {
      shown.revealedAt.current ??= Date.now()
      await bus.execute('review.reveal', { sessionId, cardId })
    })
  const grade = (rating: ReviewRating) =>
    exclusive(() => {
      const now = Date.now()
      return bus.execute(
        'review.grade',
        {
          sessionId,
          cardId,
          rating,
          reviewId: shown.reviewId,
          durationMs: Math.max(0, now - shown.at),
          revealMs: Math.max(0, (shown.revealedAt.current ?? now) - shown.at),
          ...(reschedule ? {} : { reschedule: false }),
        },
        { undoScope },
      )
    })
  const end = () =>
    exclusive(async () => {
      await bus.execute('review.end', { sessionId })
      await bus.execute('nav.home.open')
    })
  const undo = () => {
    if (revealed) {
      void exclusive(() => bus.execute('review.answer.hide', { sessionId, cardId }))
      return
    }
    void bus.execute('app.undo', { scope: undoScope }).catch((error: unknown) => {
      if (error instanceof CommandError && error.code === 'unavailable') return
      reportFailure(t, error)
    })
  }
  return { reveal, grade, end, undo }
}
