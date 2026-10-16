import { flagColors, type CustomPreset, type ReviewRating, type ReviewScope } from '@keiko/core'
import * as fc from 'fast-check'
import { describe, expect, test } from 'vitest'
import { createTestApp, type TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, nextReviewId } from './study.ts'

const MINUTE = 60 * 1000

/** Grades the session's current card as a preview answer (no rescheduling); null when done. */
async function preview(app: TestApp, rating: ReviewRating) {
  const current = await app.bus.query('review.current.get')
  if (!current?.cardId) return null
  const card = { sessionId: current.sessionId, cardId: current.cardId }
  await app.bus.execute('review.reveal', card)
  await app.bus.execute('review.grade', {
    ...card,
    rating,
    durationMs: 4000,
    revealMs: 2000,
    reviewId: nextReviewId(),
    reschedule: false,
  })
  return current.cardId
}

/** Starts a preview session and answers Good to each card in turn: the cards it offered. */
async function cardsOf(app: TestApp, scope: ReviewScope, preset: CustomPreset) {
  const started = await app.bus.execute('review.start', {
    scope,
    custom: { preset, reschedule: false },
  })
  const cards: string[] = []
  if ('empty' in started) return cards
  for (let cardId = await preview(app, 'good'); cardId; cardId = await preview(app, 'good')) {
    cards.push(cardId)
  }
  await app.bus.execute('review.end', { sessionId: started.sessionId })
  return cards
}

const sorted = (ids: readonly string[]) => ids.toSorted()

describe('custom sessions', () => {
  test('a topic scope takes the cards tagged within it; a search scope those the query finds', async () => {
    const app = await seededApp()
    const { cards, topics } = app.ids
    const fresh = { kind: 'previewNew', days: 1 } as const

    expect(sorted(await cardsOf(app, { kind: 'topic', topicId: topics.biology }, fresh))).toEqual(
      sorted([cards.krebs, ...cards.cloze]),
    )
    expect(sorted(await cardsOf(app, { kind: 'search', query: 'deck:Chemistry' }, fresh))).toEqual(
      sorted(cards.acid),
    )
  })

  test('each preset takes exactly the cards its rule picks', async () => {
    const day = fc.record({
      notes: fc.integer({ min: 0, max: 2 }),
      grades: fc.array(
        fc.record({ card: fc.nat(), rating: fc.constantFrom<ReviewRating>('again', 'good') }),
        { maxLength: 4 },
      ),
    })
    await fc.assert(
      fc.asyncProperty(
        fc.array(day, { minLength: 1, maxLength: 5 }),
        fc.array(fc.option(fc.constantFrom(...flagColors)), { maxLength: 8 }),
        fc.integer({ min: 1, max: 3 }),
        async (days, flags, span) => {
          const app = createTestApp()
          const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
          const created: { id: string; day: number }[] = []
          const lapsed = new Map<string, number>()
          for (const [i, { notes, grades }] of days.entries()) {
            if (i > 0) app.clock.advance(DAY)
            for (let n = 0; n < notes; n++) {
              const { cardIds } = await app.bus.execute('note.create', {
                deckId,
                noteTypeId: 'basic',
                fields: { Front: `Q${i}.${n}`, Back: 'A' },
                tags: [],
              })
              created.push({ id: cardIds[0]!, day: i })
            }
            for (const { card, rating } of grades) {
              if (created.length === 0) break
              const { id } = created[card % created.length]!
              await app.bus.execute('review.grade', {
                sessionId: '00000000-0000-7000-8000-00000000beef',
                cardId: id,
                rating,
                durationMs: 1000,
                revealMs: 500,
                reviewId: nextReviewId(),
              })
              if (rating === 'again') lapsed.set(id, i)
              app.clock.advance(MINUTE)
            }
          }
          for (const [i, flag] of flags.entries()) {
            const card = created[i]
            if (card && flag) await app.bus.execute('card.flag', { cardIds: [card.id], flag })
          }
          const today = days.length - 1
          // The test clock runs at 10:00 in Paris, minutes later each grade; days start at 04:00.
          const dayStart = (offset: number) => Date.UTC(2026, 0, 5, 3) + (today + offset) * DAY
          const scope = { kind: 'all' } as const
          const within = (from: number) => (cardDay: number) => cardDay >= today - from + 1
          const cards = await Promise.all(
            created.map(async ({ id, day: cardDay }) => ({
              id,
              cardDay,
              card: await app.bus.query('card.get', { cardId: id }),
            })),
          )

          // Due first: a preview holds a learning card it shows until the next day.
          const expected: [CustomPreset, string[]][] = [
            [
              { kind: 'due' },
              cards
                .filter(
                  ({ card }) => card.state !== 'new' && card.due !== null && card.due < dayStart(1),
                )
                .map(({ id }) => id),
            ],
            [
              { kind: 'forgotten', days: span },
              cards
                .filter(({ id }) => lapsed.has(id) && within(span)(lapsed.get(id)!))
                .map(({ id }) => id),
            ],
            [
              { kind: 'previewNew', days: span },
              cards
                .filter(({ card, cardDay }) => card.state === 'new' && within(span)(cardDay))
                .map(({ id }) => id),
            ],
            [
              { kind: 'ahead', days: span },
              cards
                .filter(
                  ({ card }) =>
                    card.state === 'review' && card.due !== null && card.due < dayStart(span + 1),
                )
                .map(({ id }) => id),
            ],
            ...flagColors.map((flag): [CustomPreset, string[]] => [
              { kind: 'flag', flag },
              cards.filter(({ card }) => card.flag === flag).map(({ id }) => id),
            ]),
          ]
          for (const [preset, ids] of expected) {
            expect({ preset, cards: sorted(await cardsOf(app, scope, preset)) }).toEqual({
              preset,
              cards: sorted(ids),
            })
          }
        },
      ),
      { numRuns: 25 },
    )
  })

  test('a preview brings Again back after a minute and Hard after ten, and leaves the schedule alone', async () => {
    const app = await seededApp()
    const { krebs, cloze } = app.ids.cards
    await app.bus.execute('review.start', {
      scope: { kind: 'topic', topicId: app.ids.topics.biology },
      custom: { preset: { kind: 'previewNew', days: 1 }, reschedule: false },
    })

    expect(await preview(app, 'again')).toBe(krebs)
    // Not due for a minute: the next card first.
    expect(await app.bus.query('review.current.get')).toMatchObject({ cardId: cloze[0] })
    // Due while the next card is shown: it comes once that one is answered.
    app.clock.advance(MINUTE)
    expect(await preview(app, 'good')).toBe(cloze[0])
    expect(await preview(app, 'hard')).toBe(krebs)
    expect(await preview(app, 'good')).toBe(cloze[1])
    // Due in ten minutes, and nothing else is left: it comes early, within the learn-ahead limit.
    expect(await preview(app, 'easy')).toBe(krebs)

    expect(await app.bus.query('review.current.get')).toMatchObject({ cardId: null, done: 5 })
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({
      state: 'new',
      reps: 0,
    })
  })
})
