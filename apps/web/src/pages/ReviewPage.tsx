import { useParams } from '@tanstack/react-router'
import { FullScreen } from '@/components/page/FullScreen'
import { SessionComplete, Studying, useReviewSession } from '@/features/review'

export function ReviewPage() {
  const { sessionId } = useParams({ strict: false }) as { sessionId: string }
  const session = useReviewSession(sessionId)
  if (session.status === 'loading') return <FullScreen>{null}</FullScreen>
  if (session.status === 'studying') return <Studying current={session.current} />
  return <SessionComplete sessionId={sessionId} open={session.open} nextDueAt={session.nextDueAt} />
}
