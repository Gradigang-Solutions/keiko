import { useMinute } from '@/shared/hooks/read/useMinute'
import { useQuery } from '@/shared/hooks/read/useQuery'

export interface Current {
  sessionId: string
  cardId: string
  revealed: boolean
  done: number
  total: number
  custom?: { reschedule: boolean } | undefined
  upcoming?: string[] | undefined
}

export type ReviewSession =
  | { status: 'loading' }
  | { status: 'studying'; current: Current }
  | { status: 'complete'; open: boolean; nextDueAt: number | null }

export function useReviewSession(sessionId: string): ReviewSession {
  // A learning card comes back when its step is due.
  const minute = useMinute()
  const current = useQuery('review.current.get', undefined, [minute])
  if (current === undefined) return { status: 'loading' }
  if (current?.sessionId === sessionId && current.cardId) {
    return { status: 'studying', current: { ...current, cardId: current.cardId } }
  }
  const open = current?.sessionId === sessionId
  return { status: 'complete', open, nextDueAt: open ? (current.nextDueAt ?? null) : null }
}
