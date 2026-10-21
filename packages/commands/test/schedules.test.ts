import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import {
  addDays,
  createScheduler,
  effectiveDeckSettings,
  ratings,
  replayReviews,
  schedulerParams,
  sinceCreation,
  studyDay,
  type SchedulerDefaults,
  type SchedulingState,
} from '@keiko/core'
import { createTestApp, createTestServer, type TestApp } from '../src/testing/index.ts'
import { seed, seededApp } from './fixture.ts'
import { DAY, grade, endSession, nextReviewId } from './study.ts'
import { libraryOf } from './sync/suite.ts'

type Step =
  | { kind: 'study'; rating: (typeof ratings)[number]; days: number }
  | { kind: 'retention'; value: number }
  | { kind: 'steps'; steps: string[] }
  | { kind: 'scheduler'; value: 'fsrs' | 'sm2' }
  | { kind: 'undo' }
  | { kind: 'moveCard'; to: 'chemistry' | 'molecular' }
  | { kind: 'moveDeck'; under: 'chemistry' | null }
  | { kind: 'forget' }
  | { kind: 'dueDate'; days: number; interval: number | null }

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
  fc.constantFrom('chemistry', 'molecular').map((to): Step => ({ kind: 'moveCard', to })),
  fc.constantFrom('chemistry', null).map((under): Step => ({ kind: 'moveDeck', under })),
  fc.constant<Step>({ kind: 'forget' }),
  fc
    .tuple(fc.integer({ min: 0, max: 30 }), fc.option(fc.integer({ min: 1, max: 30 })))
    .map(([days, interval]): Step => ({ kind: 'dueDate', days, interval })),
)

/**
 * Every card's schedule worked out independently of the projection: its reviews since it was
 * created, replayed with its deck's current settings.
 */
async function recomputed(app: TestApp): Promise<Record<string, SchedulingState | null>> {
  const values = await app.bus.query('settings.get', { section: 'review' })
  const defaults: SchedulerDefaults = {
    scheduler: values['review.scheduler'] as 'fsrs' | 'sm2',
    desiredRetention: values['review.retention'] as number,
    learningSteps: values['review.learningSteps'] as string[],
    maxInterval: values['review.maxInterval'] as number,
    dayStart: (await app.bus.query('settings.get', { section: 'general' }))[
      'general.dayStart'
    ] as string,
  }
  const decks = new Map((await app.store.all('decks')).map((deck) => [deck.id, deck]))
  const reviews = await app.store.all('reviews')
  const changes = await app.store.all('scheduleChanges')
  const result: Record<string, SchedulingState | null> = {}
  for (const card of await app.store.all('cards')) {
    const params = schedulerParams(
      effectiveDeckSettings(decks, card.deckId, defaults),
      defaults.dayStart,
    )
    const own = reviews.filter((r) => r.cardId === card.id && sinceCreation(card, r))
    const ownChanges = changes.filter((c) => c.cardId === card.id && sinceCreation(card, c))
    result[card.id] = replayReviews(createScheduler(params), own, ownChanges)
  }
  return result
}

async function projected(app: TestApp): Promise<Record<string, SchedulingState | null>> {
  const result: Record<string, SchedulingState | null> = {}
  for (const row of await app.store.all('schedules')) result[row.id] = row.state
  return result
}

describe('schedules', () => {
  test('the schedules projection always equals replaying each card’s reviews with today’s settings', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 10 }), async (steps) => {
        const app = await seededApp()
        // Undo steps undo the test's own changes, never the seeding (the decks must stay).
        app.bus.clearHistory()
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
          } else if (s.kind === 'moveCard') {
            const { krebs, acid, cloze } = app.ids.cards
            await app.bus.execute('card.move', {
              cardIds: [krebs, ...acid, ...cloze],
              deckId: app.ids.decks[s.to],
            })
          } else if (s.kind === 'moveDeck') {
            await app.bus.execute('deck.move', {
              deckId: app.ids.decks.molecular,
              parentId: s.under ? app.ids.decks[s.under] : null,
            })
          } else if (s.kind === 'forget' || s.kind === 'dueDate') {
            const { krebs, acid, cloze } = app.ids.cards
            const cardIds = [krebs, ...acid, ...cloze]
            if (s.kind === 'forget') await app.bus.execute('card.forget', { cardIds })
            else
              await app.bus.execute('card.dueDate.set', {
                cardIds,
                day: addDays(studyDay(app.clock.now(), 'Europe/Paris', '04:00'), s.days),
                ...(s.interval === null ? {} : { interval: s.interval }),
              })
          } else {
            await app.bus.execute('app.undo').catch(() => undefined)
          }
          expect(await projected(app)).toEqual(await recomputed(app))
        }
      }),
      { numRuns: 200 },
    )
  })
})

describe('review kinds', () => {
  test('one card graded offline on several devices counts the same in any arrival order: one first review', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc
          .array(fc.array(fc.constantFrom(...ratings), { minLength: 1, maxLength: 3 }), {
            minLength: 2,
            maxLength: 3,
          })
          .chain((grades) =>
            fc.record({
              grades: fc.constant(grades),
              minutes: fc.array(fc.integer({ min: 0, max: 30 }), {
                minLength: grades.length,
                maxLength: grades.length,
              }),
              order: fc.shuffledSubarray(
                grades.map((_, i) => i),
                { minLength: grades.length },
              ),
              // Learning steps changed on one device afterwards: the same grades count anew.
              steps: fc.option(
                fc.record({
                  device: fc.integer({ min: 0, max: grades.length - 1 }),
                  steps: fc.constantFrom(['1m'], ['5m', '1h'], ['10m', '1d']),
                }),
                { nil: undefined },
              ),
            }),
          ),
        async ({ grades, minutes, order, steps }) => {
          const server = createTestServer()
          const devices = grades.map((_, i) => createTestApp({ server, deviceId: `device${i}` }))
          const ids = await seed(devices[0]!)
          // Two new cards a day in Molecular (Krebs and the cloze note's two).
          await devices[0]!.bus.execute('deck.settings.update', {
            deckId: ids.decks.molecular,
            newPerDay: 2,
          })
          for (const app of devices) await app.bus.execute('sync.run')
          for (const [i, app] of devices.entries()) {
            app.clock.advance(minutes[i]! * 60_000)
            for (const rating of grades[i]!) {
              await app.bus.execute('review.grade', {
                sessionId: nextReviewId(),
                cardId: ids.cards.krebs,
                rating,
                durationMs: 1000,
                revealMs: 500,
                reviewId: nextReviewId(),
              })
              app.clock.advance(60_000)
            }
          }
          if (steps) {
            await devices[steps.device]!.bus.execute('deck.settings.update', {
              deckId: ids.decks.molecular,
              learningSteps: [...steps.steps],
            })
          }
          for (const i of [...order, ...order]) await devices[i]!.bus.execute('sync.run')

          const [first, ...others] = devices
          for (const app of others) {
            expect(await libraryOf(app.store)).toEqual(await libraryOf(first!.store))
          }
          for (const app of devices) {
            const learned = async (scope?: { deckId?: string; topicId?: string }) =>
              (
                await app.bus.query('stats.summary.get', {
                  range: 'all',
                  ...(scope ? { scope } : {}),
                })
              ).learned
            expect(await learned()).toBe(1)
            expect(await learned({ deckId: ids.decks.molecular })).toBe(1)
            expect(await learned({ topicId: ids.topics.krebs })).toBe(1)
            // Krebs used one of the day's two new cards: one cloze card is left.
            const queue = await app.bus.query('review.queue.get', {
              scope: { deckId: ids.decks.molecular },
            })
            expect(queue.new).toBe(1)
          }
          // What each device worked out as rows came is what they compute from scratch.
          const counted = await libraryOf(first!.store)
          await first!.store.rebuildDerived()
          expect(await libraryOf(first!.store)).toEqual(counted)
        },
      ),
      { numRuns: 25 },
    )
  })
})
