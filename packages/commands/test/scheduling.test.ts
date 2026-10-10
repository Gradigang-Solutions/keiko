import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { formatHlc, ratings, type KeikoEvent, type ReviewRating } from '@keiko/core'
import { createTestApp } from '../src/testing/index.ts'
import { DAY } from './study.ts'

interface Review {
  rating: ReviewRating
  at: number
  device: string
}

function reviewEvent(cardId: string, review: Review, i: number): KeikoEvent {
  return {
    id: `remote-${i}`,
    seq: null,
    epoch: 'epoch-test',
    type: 'ReviewRecorded',
    version: 1,
    entity: { kind: 'card', id: cardId },
    data: {
      reviewId: `review-${i}`,
      sessionId: `session-${review.device}`,
      rating: review.rating,
      at: review.at,
      durationMs: 5000,
      revealMs: 2000,
      position: i + 1,
      panelsOpened: [],
      previousState: 'new',
    },
    meta: {
      commandId: 'review.grade',
      commandRunId: `run-${i}`,
      actor: 'user',
      deviceId: review.device,
      hlc: formatHlc({ ms: review.at, counter: 0, node: review.device }),
    },
  }
}

/** Reviews from two devices, at increasing times from minutes to weeks apart. */
const reviewHistory = fc
  .array(
    fc.record({
      rating: fc.constantFrom(...ratings),
      gap: fc.integer({ min: 60_000, max: 30 * DAY }),
      device: fc.constantFrom('laptop', 'phone'),
    }),
    { minLength: 1, maxLength: 8 },
  )
  .map((steps): Review[] => {
    let at = Date.UTC(2026, 0, 5, 9)
    return steps.map(({ rating, gap, device }) => ({ rating, device, at: (at += gap) }))
  })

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
        async (scheduler, [inOrder, shuffled]) => {
          const scheduleAfter = async (arrival: Review[]) => {
            const app = createTestApp({ start: inOrder.at(-1)!.at })
            await app.bus.execute('settings.review.scheduler.set', { value: scheduler })
            const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
            const [cardId] = (
              await app.bus.execute('card.create', {
                deckId,
                type: 'basic',
                front: 'Q',
                back: 'A',
                tags: [],
              })
            ).cardIds
            await app.store.transaction(async (tx) => {
              for (const review of arrival) {
                await tx.append(reviewEvent(cardId!, review, inOrder.indexOf(review)))
              }
            })
            return app.bus.query('card.get', { cardId: cardId! })
          }
          expect(await scheduleAfter(shuffled)).toEqual(await scheduleAfter(inOrder))
        },
      ),
      { numRuns: 100 },
    )
  })
})
