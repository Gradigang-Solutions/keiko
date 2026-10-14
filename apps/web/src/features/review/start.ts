import type { CommandMap } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useRouter } from '@tanstack/react-router'
import { useDevice } from '@/lib/deviceContext'
import { reportFailure } from '@/lib/errors'
import { useT } from '@/lib/language'

/** Where a session's screen is; the caught-up screen when nothing was due. */
export const reviewPath = (sessionId: string) => `/review/${encodeURIComponent(sessionId)}`
export const caughtUpPath = (nextDueAt: number | null) =>
  nextDueAt === null ? '/review/caught-up' : `/review/caught-up?next=${nextDueAt}`

/**
 * Starts a review and opens it: a session left open ends first (a new one never ends another by
 * itself). With nothing to study, today's queue opens "You're all caught up"; a custom session
 * says no cards match.
 */
export function useStartReview() {
  const { bus } = useDevice()
  const router = useRouter()
  const t = useT()
  return async (params: CommandMap['review.start']['params']) => {
    try {
      const open = await bus.query('review.current.get')
      if (open) await bus.execute('review.end', { sessionId: open.sessionId })
      const started = await bus.execute('review.start', params)
      if (!('empty' in started)) {
        await router.navigate({ href: reviewPath(started.sessionId) })
        return true
      }
      if (params.custom) toast(t('custom.nothing'))
      else await router.navigate({ href: caughtUpPath(started.nextDueAt) })
      return false
    } catch (error) {
      reportFailure(t, error)
      return false
    }
  }
}
