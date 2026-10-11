import { describe, expect, test } from 'vitest'
import { addDays, nextStudyDayStart, studyDay } from '@keiko/core'
import type { TestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { DAY, nextReviewId } from './study.ts'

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

describe('schedule changes', () => {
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
    await app.bus.execute('app.undo')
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
      setInterval: true,
    })
    expect(await app.bus.query('card.get', { cardId: krebs })).toMatchObject({ interval: 10 })

    // The next answer counts the days since the last review, as if the date never moved.
    for (const each of [app, twin]) {
      each.clock.advance(7 * DAY)
      await grade(each, krebs, 'good')
    }
    const after = await app.bus.query('card.get', { cardId: krebs })
    expect(after.stability).toBe((await twin.bus.query('card.get', { cardId: krebs })).stability)

    await app.bus.execute('app.undo')
    await app.bus.execute('app.undo')
    await app.bus.execute('app.undo')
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
    const answer = (reschedule: boolean) =>
      app.bus.execute('review.grade', {
        sessionId,
        cardId: krebs,
        rating: 'again',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
        reschedule,
      })
    await answer(true)
    app.clock.advance(2 * 60_000)
    expect(await app.bus.query('review.current.get')).toMatchObject({ cardId: krebs })
    await answer(false)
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
})
