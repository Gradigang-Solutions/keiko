import type { Bus } from '@keiko/commands'

export async function reviewUnderway(bus: Bus): Promise<string | null> {
  const session = await bus.query('review.session.state.get', {})
  const current = await bus.query('review.current.get')
  if (!session?.inProgress || current?.sessionId !== session.id) return null
  return current.cardId || current.nextDueAt !== undefined ? session.id : null
}
