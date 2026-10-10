import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { ratings } from '@keiko/core'
import { restart } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, grade, endSession } from './study.ts'

type Step =
  | { kind: 'study'; rating: (typeof ratings)[number]; days: number }
  | { kind: 'retention'; value: number }
  | { kind: 'steps'; steps: string[] }
  | { kind: 'scheduler'; value: 'fsrs' | 'sm2' }
  | { kind: 'undo' }

const step: fc.Arbitrary<Step> = fc.oneof(
  fc
    .tuple(fc.constantFrom(...ratings), fc.integer({ min: 0, max: 20 }))
    .map(([rating, days]): Step => ({ kind: 'study', rating, days })),
  fc.constantFrom(0.8, 0.9, 0.95).map((value): Step => ({ kind: 'retention', value })),
  fc
    .constantFrom('1m', '5m 1h', '10m 1d')
    .map((steps): Step => ({ kind: 'steps', steps: steps.split(' ') })),
  fc.constantFrom('fsrs', 'sm2').map((value): Step => ({ kind: 'scheduler', value })),
  fc.constant<Step>({ kind: 'undo' }),
)

describe('schedule cache', () => {
  test('cached schedules always equal a fresh computation', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 10 }), async (steps) => {
        const app = await seededApp()
        // Undo steps undo the test's own changes, never the seeding (the decks must stay).
        app.bus.clearHistory()
        // Every live card with its schedule, from this device's cache (an undo may remove some).
        const schedules = async () =>
          (await app.bus.query('card.search', { query: '', limit: 500 })).cards
        for (const s of steps) {
          if (s.kind === 'study') {
            app.clock.advance(s.days * DAY)
            const started = await app.bus.execute('review.start', { scope: { kind: 'all' } })
            if ('sessionId' in started) {
              await grade(app, s.rating)
              await endSession(app)
            }
          } else if (s.kind === 'retention') {
            await app.bus.execute('deck.settings.update', {
              deckId: app.ids.decks.molecular,
              desiredRetention: s.value,
            })
          } else if (s.kind === 'steps') {
            await app.bus.execute('deck.settings.update', {
              deckId: app.ids.decks.chemistry,
              learningSteps: s.steps,
            })
          } else if (s.kind === 'scheduler') {
            await app.bus.execute('settings.review.scheduler.set', { value: s.value })
          } else {
            await app.bus.execute('app.undo').catch(() => undefined)
          }
          // A device started fresh on the same stores has an empty cache: compare with it.
          const fresh = await restart(app)
          const search = await fresh.bus.query('card.search', { query: '', limit: 500 })
          expect(await schedules()).toEqual(search.cards)
        }
      }),
      { numRuns: 60 },
    )
  })
})
