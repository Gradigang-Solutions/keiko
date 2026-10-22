import { useScreenKeys } from '@/shared/hooks/keys/useScreenKeys'
import { useStartReview } from '@/features/review'

export function StartReviewShortcut() {
  const startReview = useStartReview()
  useScreenKeys('home', { 'review.start': () => void startReview({ scope: { kind: 'all' } }) })
  return null
}
