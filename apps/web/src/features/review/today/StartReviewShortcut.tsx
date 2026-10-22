import { useScreenKeys } from '@/lib/keys/useScreenKeys'
import { useStartReview } from '../useStartReview'

export function StartReviewShortcut() {
  const startReview = useStartReview()
  useScreenKeys('home', { 'review.start': () => void startReview({ scope: { kind: 'all' } }) })
  return null
}
