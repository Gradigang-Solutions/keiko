import type { ReviewData } from '../events/review.ts'
import { defineProjection } from './define.ts'
import type { ReviewRow, Row } from './tables.ts'

function reviewRow(
  { reviewId, ...review }: ReviewData,
  cardId: string,
  { hlc, index }: { hlc: string; index: number },
): ReviewRow {
  return { id: reviewId, cardId, hlc, index, ...review }
}

export const reviewsProjection = defineProjection({
  name: 'reviews',
  version: 4,
  tables: ['reviews', 'scheduleChanges', 'interactions'],
  handles: [
    'ReviewRecorded',
    'ReviewUndone',
    'ScheduleChanged',
    'ScheduleChangeUndone',
    'ImportedHistoryRemoved',
    'ReviewInteractionRecorded',
  ],
  async apply(event, tables) {
    switch (event.type) {
      case 'ReviewRecorded':
        return tables.put('reviews', reviewRow(event.data, event.entity.id, event.meta))
      case 'ReviewUndone':
        return tables.delete('reviews', event.data.review.reviewId)
      case 'ScheduleChanged': {
        const { changeId, ...change } = event.data.change
        return tables.put('scheduleChanges', {
          id: changeId,
          cardId: event.entity.id,
          hlc: event.meta.hlc,
          index: event.meta.index,
          ...change,
        })
      }
      case 'ScheduleChangeUndone':
        return tables.delete('scheduleChanges', event.data.change.changeId)
      case 'ImportedHistoryRemoved':
        for (const review of event.data.reviews) await tables.delete('reviews', review.reviewId)
        for (const change of event.data.changes) {
          await tables.delete('scheduleChanges', change.changeId)
        }
        return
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
  // An import's history, written in one go.
  async applyBatch(rows, tables) {
    const reviews: ReviewRow[] = []
    const changes: Row<'scheduleChanges'>[] = []
    for (const row of rows) {
      if (row.type === 'ReviewRecorded') {
        reviews.push(reviewRow(row.data, row.entity.id, row.meta))
      } else if (row.type === 'ScheduleChanged') {
        const { changeId, ...change } = row.data.change
        changes.push({
          id: changeId,
          cardId: row.entity.id,
          hlc: row.meta.hlc,
          index: row.meta.index,
          ...change,
        })
      }
    }
    await tables.putMany('reviews', reviews)
    await tables.putMany('scheduleChanges', changes)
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
