import { describe, expect, test } from 'vitest'
import * as fc from 'fast-check'
import { addDays, nextStudyDayStart, studyDay } from '@keiko/core'
import type { TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, endSession, nextReviewId } from './study.ts'

/** The study day `days` from the app's today. */
const inDays = (app: TestApp, days: number) =>
  addDays(studyDay(app.clock.now(), 'Europe/Paris', '04:00'), days)

const grade = (
  app: TestApp,
  cardId: string,
  rating: 'again' | 'good' | 'easy',
  reschedule?: boolean,
) =>
  app.bus.execute('review.grade', {
    sessionId: nextReviewId(),
    cardId,
    rating,
    durationMs: 1000,
    revealMs: 500,
    reviewId: nextReviewId(),
    ...(reschedule === undefined ? {} : { reschedule }),
  })

/** Undoes the latest step, named as Settings → History does: days later, a plain undo leaves it. */
const undoLatest = async (app: TestApp) => {
  const { undo } = await app.bus.query('app.history.list')
  await app.bus.execute('app.undo', { runId: undo[0]!.runId })
}

describe('schedule changes', () => {
  test('card.forget leaves a card that is already new alone', async () => {
    const app = await seededApp()
    const { krebs, acid } = app.ids.cards
    await grade(app, krebs, 'easy')

    await app.bus.execute('card.forget', { cardIds: [krebs, acid[0]!] })

    // Only the studied card is reset: the new one gets no change to sync or count.
    const changes = await app.store.all('scheduleChanges')
    expect(changes.map((change) => [change.kind, change.cardId])).toEqual([['forget', krebs]])
  })

  test('card.dueDate.set retried after the day start moved, or once the day has passed, is the same change', async () => {
    const app = await seededApp()
    const call = {
      cardIds: [app.ids.cards.krebs],
      day: inDays(app, 3),
      changeId: '01900000-0000-7000-8000-000000000001',
    }
    await app.bus.execute('card.dueDate.set', call)
    await app.bus.execute('settings.general.dayStart.set', { value: '06:00' })

    await app.bus.execute('card.dueDate.set', call)
    expect(app.runs.at(-1)!.tables).toEqual([])

    app.clock.advance(5 * DAY)
    await app.bus.execute('card.dueDate.set', call)
    expect(app.runs.at(-1)!.tables).toEqual([])
  })

  test('card.dueDate.set repeated without a changeId changes nothing', async () => {
    const app = await seededApp()
    const call = { cardIds: [app.ids.cards.krebs], day: inDays(app, 3) }
    await app.bus.execute('card.dueDate.set', call)
    await app.bus.execute('card.dueDate.set', call)
    expect(app.runs.at(-1)!.tables).toEqual([])
    expect(await app.store.all('scheduleChanges')).toHaveLength(1)
  })

  test('card.forget makes a studied card new again, at its place, keeping its reviews in stats', async () => {
    const app = await seededApp()
    const { krebs } = app.ids.cards
    await grade(app, krebs, 'easy')
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({ state: 'review' })

    await app.bus.execute('card.forget', { cardIds: [krebs] })

    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({
      state: 'new',
      due: null,
      reps: 0,
    })
    // Back among the new cards, first, as it was made first (tomorrow: a note studied today is
    // buried with its related cards).
    app.clock.advance(DAY)
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    expect(await app.bus.query('review.current.get')).toMatchObject({ cardId: krebs })
    expect(await app.bus.query('card.history.get', { cardId: krebs })).toHaveLength(1)
    expect(await app.bus.query('stats.summary.get', { range: 'all' })).toMatchObject({ reviews: 1 })

    await app.bus.execute('review.end', {
      sessionId: (await app.bus.query('review.current.get'))!.sessionId,
    })
    await undoLatest(app)
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({ state: 'review' })
  })

  test('card.dueDate.set moves a studied card’s due date, never its memory state', async () => {
    const app = await seededApp()
    const twin = await seededApp()
    const { krebs, cloze } = app.ids.cards
    for (const each of [app, twin]) {
      await grade(each, krebs, 'easy')
      // The date is moved days after the review: the next answer must still count from it.
      each.clock.advance(5 * DAY)
    }
    const before = await app.bus.query('card.get', { cardId: krebs })

    await app.bus.execute('card.dueDate.set', { cardIds: [krebs, cloze[0]!], day: inDays(app, 10) })

    let tenDays = app.clock.now()
    for (let i = 0; i < 10; i++) tenDays = nextStudyDayStart(tenDays, 'Europe/Paris', '04:00')
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({
      due: tenDays,
      interval: before.interval,
      stability: before.stability,
    })
    // A new card becomes a review card, as in Anki, with a memory state for its interval.
    const fresh = await app.bus.query('card.get', { cardId: cloze[0]! })
    expect(fresh).toMatchObject({ state: 'review', due: tenDays, interval: 10 })
    expect(fresh.stability).toBeCloseTo(10)
    await app.bus.execute('card.dueDate.set', {
      cardIds: [krebs],
      day: inDays(app, 10),
      interval: 10,
    })
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({ interval: 10 })

    // The next answer counts the days since the last review, as if the date never moved.
    for (const each of [app, twin]) {
      each.clock.advance(7 * DAY)
      await grade(each, krebs, 'good')
    }
    const after = await app.bus.query('card.get', { cardId: krebs })
    expect(after.stability).toBe((await twin.bus.query('card.get', { cardId: krebs })).stability)

    await undoLatest(app)
    await undoLatest(app)
    await undoLatest(app)
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({
      due: before.due,
      interval: before.interval,
    })
  })

  test('an answer that doesn’t reschedule counts in stats but leaves the schedule alone', async () => {
    const app = await seededApp()
    const { krebs } = app.ids.cards

    await grade(app, krebs, 'easy', false)

    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({
      state: 'new',
      reps: 0,
    })
    expect(await app.bus.query('stats.summary.get', { range: 'all' })).toMatchObject({
      reviews: 1,
      learned: 0,
    })
    expect(await app.bus.query('stats.heatmap.get', { range: 'all' })).toMatchObject([{ count: 1 }])
    expect(await app.bus.query('card.history.get', { cardId: krebs })).toHaveLength(1)
    // It used none of today's limits and buried nothing: the card is still first in the queue.
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const { sessionId } = (await app.bus.query('review.current.get'))!
    expect(await app.bus.query('review.current.get')).toMatchObject({ cardId: krebs })

    // A learning card due now, answered without rescheduling, is done for the session.
    const answer = (sessionId: string, reschedule: boolean) =>
      app.bus.execute('review.grade', {
        sessionId,
        cardId: krebs,
        rating: 'again',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
        reschedule,
      })
    await answer(sessionId, true)
    app.clock.advance(2 * 60_000)
    // A session started now begins with it.
    await endSession(app)
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const next = (await app.bus.query('review.current.get'))!
    expect(next).toMatchObject({ cardId: krebs })
    await answer(next.sessionId, false)
    expect(await app.bus.query('review.current.get')).not.toMatchObject({ cardId: krebs })
  })

  test('a proposal that creates a note and sets its card’s due date keeps the due date when applied', async () => {
    const app = await seededApp()
    const noteId = '0199e000-0000-7000-8000-0000000000aa'
    const created = await app.bus.call('ai', 'note.create', {
      deckId: app.ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'Q', Back: 'A' },
      tags: [],
      noteId,
    })
    if (created.status !== 'proposed') throw new Error('expected a proposal')
    await app.bus.call(
      'ai',
      'card.dueDate.set',
      { cardIds: [`${noteId}.card1`], day: inDays(app, 3) },
      { proposalId: created.proposalId },
    )

    // One run: what it does after creating the card counts for the card.
    await app.bus.execute('proposal.apply', { proposalId: created.proposalId })

    expect(await app.bus.query('card.get', { cardId: `${noteId}.card1` })).toMatchObject({
      state: 'review',
      interval: 3,
    })
  })

  test('the queue, a session and the next-due time agree, and answers that don’t reschedule end a session', async () => {
    type Step =
      | { kind: 'grade'; rating: 'again' | 'hard' | 'good' | 'easy'; reschedule: boolean }
      | { kind: 'forget'; pick: number }
      | { kind: 'bury'; pick: number }
      | { kind: 'dueDate'; pick: number; days: number; interval: number | null }
      | { kind: 'wait'; minutes: number }
    // Bits pick cards; -1 picks them all (no new card left: the next-due time can't fall back on one).
    const someCards = fc.oneof(fc.nat(), fc.constant(-1))
    const step: fc.Arbitrary<Step> = fc.oneof(
      fc.record({
        kind: fc.constant('grade' as const),
        rating: fc.constantFrom('again', 'hard', 'good', 'easy'),
        reschedule: fc.boolean(),
      }),
      fc.record({ kind: fc.constant('forget' as const), pick: someCards }),
      fc.record({ kind: fc.constant('bury' as const), pick: someCards }),
      fc.record({
        kind: fc.constant('dueDate' as const),
        pick: someCards,
        days: fc.integer({ min: 0, max: 3 }),
        interval: fc.option(fc.integer({ min: 1, max: 5 })),
      }),
      fc.record({
        kind: fc.constant('wait' as const),
        minutes: fc.constantFrom(1, 10, 30, 240, 1440),
      }),
    )
    const answer = async (app: TestApp, rating: Step & { kind: 'grade' }) => {
      const current = await app.bus.query('review.current.get')
      if (!current?.cardId) return false
      await app.bus.execute('review.grade', {
        sessionId: current.sessionId,
        cardId: current.cardId,
        rating: rating.rating,
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
        reschedule: rating.reschedule,
      })
      return true
    }

    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 12 }), async (steps) => {
        const app = await seededApp()
        const { krebs, acid, cloze } = app.ids.cards
        const cards = [krebs, ...acid, ...cloze]
        const some = (pick: number) =>
          cards.filter((_, i) => (pick >> i) & 1).concat(cards.at(pick % cards.length)!)
        for (const s of steps) {
          if (s.kind === 'grade') {
            await app.bus.execute('review.start', { scope: { kind: 'all' } })
            await answer(app, s)
            await endSession(app)
          } else if (s.kind === 'forget') {
            await app.bus.execute('card.forget', { cardIds: some(s.pick) })
          } else if (s.kind === 'bury') {
            await app.bus.execute('card.bury', { cardIds: some(s.pick) })
          } else if (s.kind === 'dueDate') {
            await app.bus.execute('card.dueDate.set', {
              cardIds: some(s.pick),
              day: inDays(app, s.days),
              ...(s.interval === null ? {} : { interval: s.interval }),
            })
          } else {
            app.clock.advance(s.minutes * 60_000)
          }

          // A session has a card exactly when today's queue does; when it hasn't, the next-due
          // time says when one comes (every card here can be studied again, none is suspended).
          const today = await app.bus.query('review.queue.get', {})
          const started = await app.bus.execute('review.start', { scope: { kind: 'all' } })
          const empty = 'empty' in started
          const nextDueAt = 'empty' in started ? started.nextDueAt : null
          expect({
            sessionWithoutCards: !empty && today.total === 0,
            cardsWithoutSession: empty ? today.review + today.new : 0,
            emptyWithoutNextDue: empty && nextDueAt === null,
            nextDueNotAhead: nextDueAt !== null && nextDueAt <= app.clock.now(),
          }).toEqual({
            sessionWithoutCards: false,
            cardsWithoutSession: 0,
            emptyWithoutNextDue: false,
            nextDueNotAhead: false,
          })
          await endSession(app)
        }

        // Answering every card shown without rescheduling ends a session: none comes back.
        await app.bus.execute('review.start', { scope: { kind: 'all' } })
        const cram = { kind: 'grade', rating: 'again', reschedule: false } as const
        for (let i = 0; i <= cards.length && (await answer(app, cram)); i++);
        expect((await app.bus.query('review.current.get'))?.cardId ?? null).toBeNull()
      }),
      { numRuns: 100 },
    )
  })
})
