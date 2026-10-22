import { useScreenKeys } from '@/lib/shortcuts'
import { useStartReview } from '../useStartReview'

/** Space starts a review on Home; draws nothing. */
export function StartReviewShortcut() {
  const startReview = useStartReview()
  useScreenKeys('home', { 'review.start': () => void startReview({ scope: { kind: 'all' } }) })
  return null
}
