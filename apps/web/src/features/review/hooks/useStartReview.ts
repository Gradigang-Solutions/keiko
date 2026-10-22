import type { CommandMap } from '@keiko/commands'
import { toast } from '@keiko/ui-web/components/sonner'
import { useRouter } from '@tanstack/react-router'
import { useDevice } from '@/shared/lib/device/DeviceContext'
import { reportFailure } from '@/shared/lib/device/errors'
import { useT } from '@/shared/hooks/i18n/useT'

export const reviewPath = (sessionId: string) => `/review/${encodeURIComponent(sessionId)}`
const caughtUpPath = (nextDueAt: number | null) =>
  nextDueAt === null ? '/review/caught-up' : `/review/caught-up?next=${nextDueAt}`

/** A session left open ends first: starting one never ends another by itself. */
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
