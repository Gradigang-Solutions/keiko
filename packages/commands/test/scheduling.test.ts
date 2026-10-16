import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import {
  formatHlc,
  ratings,
  SCHEDULER_DEFAULTS,
  type SyncRow,
  type ReviewRating,
} from '@keiko/core'
import { createTestApp, type TestApp } from '../src/testing/index.ts'
import { DAY, grade } from './study.ts'

interface Review {
  rating: ReviewRating
  at: number
  device: string
  /** Its run's HLC: reviews made in one run (an import) share it. */
  hlc: string
}

/** A review as it comes from another device through sync: a row, with its write's HLC. */
function reviewRow(cardId: string, review: Review, i: number): SyncRow {
  return {
    table: 'reviews',
    id: `review-${i}`,
    hlc: review.hlc,
    row: {
      id: `review-${i}`,
      cardId,
      hlc: review.hlc,
      // Reviews that share an HLC share a run: their positions in it.
      index: i,
      sessionId: `session-${review.device}`,
      rating: review.rating,
      at: review.at,
      durationMs: 5000,
      revealMs: 2000,
      position: i + 1,
      panelsOpened: [],
      previousState: 'new',
      utcOffset: 60,
      scheduled: true,
    },
  }
}

/**
 * Reviews from two devices, at increasing times from minutes to weeks apart; some recorded in
 * the same run as the one before (an import), sharing its HLC.
 */
const reviewHistory = fc
  .array(
    fc.record({
      rating: fc.constantFrom(...ratings),
      gap: fc.integer({ min: 60_000, max: 30 * DAY }),
      device: fc.constantFrom('laptop', 'phone'),
      sameRun: fc.boolean(),
    }),
    { minLength: 1, maxLength: 20 },
  )
  .map((steps): Review[] => {
    let at = Date.UTC(2026, 0, 5, 9)
    let hlc = ''
    return steps.map(({ rating, gap, device, sameRun }, i) => {
      at += gap
      if (i === 0 || !sameRun) hlc = formatHlc({ ms: at, counter: 0, node: device })
      return { rating, device, at, hlc }
    })
  })

const card = ({ app, cardId }: { app: TestApp; cardId: string }) =>
  app.bus.query('card.get', { cardId })

/** A day longer, up to the maximum interval. */
const longer = (days: number) => Math.min(days + 1, SCHEDULER_DEFAULTS.maxInterval)

/** The interval after a new card's second Good, ten minutes after the first at `first`. */
const secondStep = async (first: number) => {
  const app = createTestApp({ start: first })
  const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
  await app.bus.execute('note.create', {
    deckId,
    noteTypeId: 'basic',
    fields: { Front: 'Q', Back: 'A' },
    tags: [],
  })
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  await grade(app, 'good')
  app.clock.advance(10 * 60 * 1000)
  const result = await grade(app, 'good')
  return result.intervalDays
}

describe('scheduling', () => {
  test('a card’s schedule depends on its reviews, never on the order they arrive in', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom('fsrs', 'sm2'),
        reviewHistory.chain((history) =>
          fc.tuple(
            fc.constant(history),
            fc.shuffledSubarray(history, { minLength: history.length }),
          ),
        ),
        // Anki's SM-2 settings, anywhere in their ranges (FSRS ignores them).
        fc.record({
          startingEase: fc.double({ min: 1.3, max: 5, noNaN: true }),
          easyBonus: fc.double({ min: 1, max: 5, noNaN: true }),
          hardMultiplier: fc.double({ min: 0.5, max: 3, noNaN: true }),
          intervalModifier: fc.double({ min: 0.1, max: 5, noNaN: true }),
          lapseMultiplier: fc.double({ min: 0, max: 1, noNaN: true }),
          minimumLapseInterval: fc.integer({ min: 1, max: 365 }),
          graduatingInterval: fc.integer({ min: 1, max: 365 }),
          easyInterval: fc.integer({ min: 1, max: 365 }),
        }),
        async (scheduler, [inOrder, shuffled], sm2) => {
          const scheduleAfter = async (arrival: Review[]) => {
            // The card exists before its first review (later reviews only count for a card
            // made earlier); the queries run after the last one.
            const app = createTestApp({ start: inOrder[0]!.at - 60_000 })
            await app.bus.execute('settings.review.scheduler.set', { value: scheduler })
            const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
            const { presetId } = await app.bus.execute('preset.create', { name: 'P', ...sm2 })
            await app.bus.execute('deck.preset.set', { deckId, presetId })
            const [cardId] = (
              await app.bus.execute('note.create', {
                deckId,
                noteTypeId: 'basic',
                fields: { Front: 'Q', Back: 'A' },
                tags: [],
              })
            ).cardIds
            // Each review comes in a sync of its own, in the arrival order.
            for (const review of arrival) {
              await app.store.merge([reviewRow(cardId!, review, inOrder.indexOf(review))])
            }
            app.clock.advance(inOrder.at(-1)!.at - app.clock.now())
            return { app, cardId: cardId! }
          }
          const inOrderApp = await scheduleAfter(inOrder)
          const summary = await card(inOrderApp)
          expect(await card(await scheduleAfter(shuffled))).toEqual(summary)

          // Each better grade on a review card waits at least a day longer, up to the maximum:
          // Anki's rule for a review on its due day (one before it is early, as Anki's own).
          if (summary.state !== 'review') return
          inOrderApp.app.clock.advance(Math.max(0, (summary.due ?? 0) - inOrderApp.app.clock.now()))
          const intervals = await inOrderApp.app.bus.query('review.intervals.get', {
            cardId: inOrderApp.cardId,
          })
          expect(intervals.good).toBeGreaterThanOrEqual(longer(intervals.hard))
          expect(intervals.easy).toBeGreaterThanOrEqual(longer(intervals.good))
        },
      ),
      { numRuns: 100 },
    )
  })

  test('learning steps in one study day count as the same day, even across midnight UTC', async () => {
    // Paris, day start 04:00: 23:55 and 00:05 UTC are 00:55 and 01:05 there, the same study
    // day as 22:00 and 22:10 UTC.

    expect(await secondStep(Date.UTC(2026, 0, 5, 23, 55))).toBe(
      await secondStep(Date.UTC(2026, 0, 5, 22, 0)),
    )
  })

  test('SM-2 schedules a review before its due day from the days that passed, as Anki does', async () => {
    const app = createTestApp({ start: Date.UTC(2026, 0, 5, 12, 0) })
    await app.bus.execute('settings.review.scheduler.set', { value: 'sm2' })
    const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
    const [cardId] = (
      await app.bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: 'Q', Back: 'A' },
        tags: [],
      })
    ).cardIds
    let reviews = 0
    const answer = (rating: 'good') =>
      app.bus.execute('review.grade', {
        sessionId: '00000000-0000-7000-8000-000000000001',
        cardId: cardId!,
        rating,
        durationMs: 5000,
        revealMs: 2000,
        reviewId: `00000000-0000-7000-8000-${String(++reviews).padStart(12, '0')}`,
      })
    // Through the steps to a day, then on time to 3 days (ease 2.5).
    await answer('good')
    app.clock.advance(10 * 60 * 1000)
    await answer('good')
    app.clock.advance(DAY)
    await answer('good')
    expect(await app.bus.query('card.get', { cardId: cardId! })).toMatchObject({ interval: 3 })

    // A day later, two early: the larger of a day times the ease and the interval it had, where
    // on time it would have been 3 × 2.5.
    app.clock.advance(DAY)
    await answer('good')

    expect(await app.bus.query('card.get', { cardId: cardId! })).toMatchObject({ interval: 3 })
  })
})
