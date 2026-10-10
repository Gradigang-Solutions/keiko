import type { ReviewRating } from '@keiko/core'
import type { TestApp } from '../src/testing/index.ts'

export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR

let reviewCount = 0
/** A fresh UUID v7 per grade, as the review screen makes one each time it shows a card. */
export function nextReviewId(): string {
  return `00000000-0000-7000-8000-${String(++reviewCount).padStart(12, '0')}`
}

/** Reveals the current card of the session in progress and grades it. */
export async function grade(app: TestApp, rating: ReviewRating, durationMs = 8000) {
  const current = await app.bus.query('review.current.get')
  if (!current?.cardId) throw new Error('No card to grade')
  const card = { sessionId: current.sessionId, cardId: current.cardId }
  await app.bus.execute('review.reveal', card)
  return app.bus.execute('review.grade', {
    ...card,
    rating,
    durationMs,
    revealMs: durationMs / 2,
    reviewId: nextReviewId(),
  })
}

/** Ends the session in progress. */
export async function endSession(app: TestApp) {
  const current = await app.bus.query('review.current.get')
  if (current) await app.bus.execute('review.end', { sessionId: current.sessionId })
}

/** Grades with `ratings` in turn, then `rest` until the session is complete. Returns the review count. */
export async function studyAll(
  app: TestApp,
  ratings: ReviewRating[] = [],
  rest: ReviewRating = 'good',
) {
  let reviews = 0
  for (let i = 0; i < 50; i++) {
    const current = await app.bus.query('review.current.get')
    if (!current?.cardId) break
    await grade(app, ratings[i] ?? rest)
    reviews++
  }
  await endSession(app)
  return reviews
}
