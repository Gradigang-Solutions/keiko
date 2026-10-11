import type { ReviewData } from '../events/review.ts'
import { defineProjection } from './define.ts'
import type { ReviewRow } from './tables.ts'

function reviewRow({ reviewId, ...review }: ReviewData, cardId: string, hlc: string): ReviewRow {
  return { id: reviewId, cardId, hlc, ...review }
}

export const reviewsProjection = defineProjection({
  name: 'reviews',
  version: 2,
  tables: ['reviews', 'interactions'],
  handles: ['ReviewRecorded', 'ReviewUndone', 'ReviewInteractionRecorded'],
  async apply(event, tables) {
    switch (event.type) {
      case 'ReviewRecorded':
        return tables.put('reviews', reviewRow(event.data, event.entity.id, event.meta.hlc))
      case 'ReviewUndone':
        return tables.delete('reviews', event.data.review.reviewId)
      case 'ReviewInteractionRecorded': {
        const { interactionId, ...interaction } = event.data
        return tables.put('interactions', {
          id: interactionId,
          cardId: event.entity.id,
          ...interaction,
        })
      }
    }
  },
})

export const sessionsProjection = defineProjection({
  name: 'sessions',
  version: 1,
  tables: ['sessions'],
  handles: ['SessionStarted', 'SessionRevealed', 'SessionEnded'],
  async apply(event, tables) {
    const id = event.entity.id
    if (event.type === 'SessionStarted') {
      return tables.put('sessions', { id, ...event.data, endedAt: null, revealed: null })
    }
    const session = await tables.get('sessions', id)
    if (!session) return
    if (event.type === 'SessionRevealed')
      return tables.put('sessions', { ...session, revealed: event.data })
    return tables.put('sessions', { ...session, endedAt: event.data.at })
  },
})
