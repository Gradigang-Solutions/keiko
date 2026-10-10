import type { ReviewRating } from '@keiko/core'
import type { TestApp } from '../src/testing/index.ts'

export const HOUR = 60 * 60 * 1000
export const DAY = 24 * HOUR

/** Reveals the current card and grades it. */
export async function grade(app: TestApp, rating: ReviewRating, durationMs = 8000) {
  await app.bus.execute('review.reveal')
  return app.bus.execute('review.grade', { rating, durationMs, revealMs: durationMs / 2 })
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
  await app.bus.execute('review.end')
  return reviews
}
