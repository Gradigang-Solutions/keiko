import { useRouter } from '@tanstack/react-router'
import { useDevice } from '@/shared/hooks/device/useDevice'
import { reportFailure } from '@/shared/hooks/device/useRun'
import { useT } from '@/shared/hooks/i18n/useT'
import { reviewUnderway } from '../lib/reviewUnderway'
import { reviewPath, useStartReview } from './useStartReview'

export function useShowReview() {
  const { bus } = useDevice()
  const router = useRouter()
  const startReview = useStartReview()
  const t = useT()
  return async () => {
    try {
      const underway = await reviewUnderway(bus)
      if (underway) await router.navigate({ href: reviewPath(underway) })
      else await startReview({ scope: { kind: 'all' } })
    } catch (error) {
      reportFailure(t, error)
    }
  }
}
