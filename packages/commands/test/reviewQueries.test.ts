import { describe, expect, test } from 'vitest'
import { studyDay } from '@keiko/core'
import { mcpTools } from '../src/index.ts'
import { createTestApp } from '../src/testing/index.ts'
import { seed, seededApp } from './fixture.ts'
import { DAY, endSession, grade as answer, nextReviewId, studyAll } from './study.ts'

/** Day 1 (Mon 5 Jan): Krebs card Easy, first acid card Again, the rest Good. Day 2: everything Good. */
async function twoDays() {
  const app = await seededApp()
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  const day1 = await studyAll(app, ['easy', 'again'])
  app.clock.advance(DAY)
  await app.bus.execute('review.start', { scope: { kind: 'all' } })
  const day2 = await studyAll(app)
  return { ...app, day1, day2 }
}

describe('review and stats queries', () => {
  test('review.queue.get counts what a session would hold today', async () => {
    const { bus } = await seededApp()

    expect(await bus.query('review.queue.get', {})).toEqual({
      review: 0,
      learning: 0,
      new: 3,
      total: 3,
      estimatedMinutes: 1,
    })
  })

  test('a coming day’s queue is the one that day will show', async () => {
    const app = await seededApp()
    const { bus, clock, ids } = app
    const cardIds = [ids.cards.krebs, ...ids.cards.acid]
    for (let i = 0; i < 6; i++) {
      const created = await bus.execute('note.create', {
        deckId: ids.decks.chemistry,
        noteTypeId: 'basic',
        fields: { Front: `Question ${i}`, Back: `Answer ${i}` },
        tags: [],
      })
      cardIds.push(...created.cardIds)
    }
    const days = ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08']
    for (const [i, cardId] of cardIds.entries()) {
      await bus.execute('card.dueDate.set', { cardIds: [cardId], day: days[i % 3]! })
    }
    await bus.execute('card.bury', { cardIds: [cardIds[0]!] })
    await bus.execute('deck.settings.update', {
      deckId: ids.decks.chemistry,
      maxReviewsPerDay: 5,
      newPerDay: 1,
    })
    await bus.execute('review.grade', {
      sessionId: nextReviewId(),
      cardId: cardIds.at(-3)!,
      rating: 'again',
      durationMs: 1000,
      revealMs: 500,
      reviewId: nextReviewId(),
    })

    const total = async (day?: string) =>
      (await bus.query('review.queue.get', day ? { day } : {})).total
    const ahead: number[] = []
    for (const day of days) ahead.push(await total(day))
    const shown: number[] = []
    for (const [i] of days.entries()) {
      if (i > 0) clock.advance(DAY)
      shown.push(await total())
    }

    expect(ahead).toEqual(shown)
    expect(new Set(shown).size).toBeGreaterThan(2)
    await expect(total(days[2])).rejects.toMatchObject({ code: 'invalidParams' })
  })

  test('review.forecast.get spreads every scheduled card over the coming days', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const reviewed = await studyAll(app, ['easy'])

    const { days: forecast } = await app.bus.query('review.forecast.get', { days: 60 })

    expect(forecast[0]).toMatchObject({ date: '2026-01-05' })
    expect(forecast.reduce((sum, day) => sum + day.count, 0)).toBe(3)
    expect(reviewed).toBeGreaterThanOrEqual(3)

    const acids = (await app.bus.query('topic.list', {})).find(
      (t) => t.path === 'chemistry::acids',
    )!
    const { days: scoped } = await app.bus.query('review.forecast.get', {
      days: 60,
      scope: { topicId: acids.id },
    })
    expect(scoped.reduce((sum, day) => sum + day.count, 0)).toBe(
      await app.bus.query('card.count', { query: 'tag:chemistry::acids -is:new' }),
    )
  })

  test('the forecast and Browse count a crammed learning card when its hold ends', async () => {
    const app = await seededApp()
    const cardId = app.ids.cards.krebs
    const grade = (rating: 'again' | 'good', reschedule: boolean) =>
      app.bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId,
        rating,
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
        ...(reschedule ? {} : { reschedule: false }),
      })
    await grade('again', true)
    app.clock.advance(5 * 60_000)
    // Crammed once its step was due: held until the next study day.
    await grade('good', false)

    const { days: forecast } = await app.bus.query('review.forecast.get', { days: 2 })
    expect(forecast.map((day) => day.count)).toEqual([0, 1])
    const card = await app.bus.query('card.get', { cardId })
    expect(card.due).toBeGreaterThan(app.clock.now())
  })

  test('search, the queue and the forecast agree on what’s due: suspended and buried cards aren’t', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    const count = (query: string) => bus.query('card.count', { query })
    await bus.execute('card.dueDate.set', {
      cardIds: [ids.cards.krebs, ...ids.cards.acid],
      day: '2026-01-05',
    })
    await bus.execute('card.suspend', { cardIds: [ids.cards.krebs] })
    await bus.execute('card.bury', { cardIds: [ids.cards.acid[0]!] })

    expect(await count('is:due')).toBe(1)
    expect(await count('prop:due<=0')).toBe(1)
    expect(await count('prop:due=1')).toBe(0)
    expect(await bus.query('review.queue.get', {})).toMatchObject({ review: 1 })
    // The buried card counts on the day its burial ends; the suspended one never.
    const { days: forecast, ahead } = await bus.query('review.forecast.get', { days: 3 })
    expect(forecast.map((day) => day.count)).toEqual([1, 1, 0])
    expect(ahead).toEqual({ total: 1, perDay: 1 })
  })

  test('what slipped in a session counts lapses of review cards only', async () => {
    const app = await seededApp()
    const { krebs, acid } = app.ids.cards
    const grade = (sessionId: string, cardId: string, rating: 'again' | 'easy') =>
      app.bus.execute('review.grade', {
        sessionId,
        cardId,
        rating,
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })
    const session = nextReviewId()
    await grade(session, krebs, 'again')
    app.clock.advance(5 * 60_000)
    await grade(session, krebs, 'again')
    await grade(nextReviewId(), acid[0]!, 'easy')
    app.clock.advance(30 * DAY)
    await grade(session, acid[0]!, 'again')

    const { slipped } = await app.bus.query('review.session.get', { sessionId: session })
    expect(slipped.map((topic) => [topic.path, topic.lapses])).toEqual([['chemistry::acids', 1]])
  })

  test('review.intervals.get gives the next interval for each grade, under either scheduler', async () => {
    const { bus, ids } = await seededApp()
    const minute = 1 / 1440

    const fsrs = await bus.query('review.intervals.get', { cardId: ids.cards.krebs })
    expect(fsrs.again).toBeCloseTo(minute)
    expect(fsrs.again < fsrs.hard && fsrs.hard < fsrs.good && fsrs.good < fsrs.easy).toBe(true)

    await bus.execute('settings.review.scheduler.set', { value: 'sm2' })
    const sm2 = await bus.query('review.intervals.get', { cardId: ids.cards.krebs })
    expect(sm2.again).toBeCloseTo(minute)
    expect(sm2.good).toBeCloseTo(10 * minute)
    expect(sm2.easy).toBe(4)
  })

  test('review.session.get summarizes a session and its grades', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const reviewed = await studyAll(app, ['easy', 'again'])

    const session = await app.bus.query('review.session.get', { sessionId: 'latest' })

    expect(session).toMatchObject({
      answers: reviewed,
      // Each card once: a learning card answered again counts as one.
      cards: new Set(session.events.map((event) => event.cardId)).size,
      date: '2026-01-05',
      durationMs: reviewed * 8000,
    })
    // It began as its first card was shown: that card's time before its first answer.
    const [first] = session.events
    const [answered] = await app.bus.query('card.history.get', { cardId: first!.cardId })
    expect(session.startedAt).toBe(answered!.at - first!.durationMs)
    expect(session.grades).toMatchObject({ easy: 1, again: 1, good: reviewed - 2 })
    expect(session.events.map((event) => event.position)).toEqual(
      Array.from({ length: reviewed }, (_, i) => i + 1),
    )
  })

  test('a session counts learned and graded answers as Stats does', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    // Every card new: the one answered Again first is learned too.
    await studyAll(app, ['easy', 'again'])
    const first = await app.bus.query('review.session.get', { sessionId: 'latest' })
    const before = await app.bus.query('stats.summary.get', { range: 'all' })
    expect(first.learned).toBeGreaterThan(0)
    expect(first.learned).toBe(before.learned)

    app.clock.advance(DAY)
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await studyAll(app, ['again'])
    const second = await app.bus.query('review.session.get', { sessionId: 'latest' })
    const after = await app.bus.query('stats.summary.get', { range: 'all' })
    expect(second.graded).toBeGreaterThan(0)
    expect(second.graded).toBe(after.graded - before.graded)
    expect(second.lapses).toBeGreaterThan(0)
    expect(second.retention).toBe(1 - second.lapses / second.graded)
  })

  test('the AI reads a session’s figures before its cards, so a long one keeps them', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await studyAll(app, ['easy', 'again'])

    const { content } = await mcpTools().run(app.bus, 'review_session_get', {
      sessionId: 'latest',
    })
    const session = JSON.parse(content) as Record<string, unknown>

    // A long tool result is cut at its end: the card list, the longest part, is last.
    const keys = Object.keys(session)
    expect(keys.at(-1)).toBe('byCard')
    expect(keys.indexOf('grades')).toBeLessThan(keys.indexOf('byCard'))
    expect(session['cards']).toBe(3)
  })

  test('the AI reads a long session’s cards a page at a time', async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Long', color: 'blue' })
    await app.bus.execute('deck.settings.update', { deckId, newPerDay: 60 })
    for (let i = 1; i <= 55; i++) {
      await app.bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: `Question ${i}`, Back: `Answer ${i}` },
        tags: [],
      })
    }
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    while ((await app.bus.query('review.current.get'))?.cardId) await answer(app, 'easy')
    await endSession(app)

    const page = async (cursor?: string) =>
      JSON.parse(
        (
          await mcpTools().run(app.bus, 'review_session_get', {
            sessionId: 'latest',
            ...(cursor ? { cursor } : {}),
          })
        ).content,
      ) as { byCard: unknown[]; moreCards?: number; nextCursor?: string }

    const first = await page()
    expect([first.byCard.length, first.moreCards, first.nextCursor]).toEqual([50, 5, '50'])
    const second = await page(first.nextCursor)
    expect([second.byCard.length, second.nextCursor]).toEqual([5, undefined])
  })

  test('review.session.list lists sessions, newest first', async () => {
    const { bus } = await twoDays()

    expect((await bus.query('review.session.list', {})).map((s) => s.date)).toEqual([
      '2026-01-06',
      '2026-01-05',
    ])
  })

  test('review.streak.get counts consecutive study days', async () => {
    const { bus } = await twoDays()

    expect(await bus.query('review.streak.get')).toEqual({
      current: 2,
      best: 2,
      week: [true, true, false, false, false, false, false],
    })
  })

  test('card.history.get lists a card’s reviews in order', async () => {
    const { bus, ids } = await twoDays()

    const history = await bus.query('card.history.get', { cardId: ids.cards.acid[0]! })

    expect(history[0]).toMatchObject({ rating: 'again', previousState: 'new' })
    expect(history.slice(1).every((review) => review.rating === 'good')).toBe(true)
  })

  test('stats.summary.get adds up reviews, time, learning and streak', async () => {
    const { bus, day1, day2 } = await twoDays()
    const stillNew = await bus.query('card.count', { query: 'is:new' })

    expect(await bus.query('stats.summary.get', { range: '1m' })).toMatchObject({
      reviews: day1 + day2,
      minutes: Math.round(((day1 + day2) * 8) / 60),
      minutesPerDay: Math.round(((day1 + day2) * 8) / 60 / 2),
      learned: 5 - stillNew,
      streak: 2,
      previousReviews: 0,
    })
  })

  test('stats.heatmap.get counts reviews and their time per study day', async () => {
    const { bus, day1, day2 } = await twoDays()

    expect(await bus.query('stats.heatmap.get', { range: '1m' })).toEqual([
      { date: '2026-01-05', count: day1, durationMs: day1 * 8000 },
      { date: '2026-01-06', count: day2, durationMs: day2 * 8000 },
    ])
  })

  test('the year to date starts on 1 January', async () => {
    const { bus, clock, day1, day2 } = await twoDays()
    clock.advance(361 * DAY) // Saturday 2 January 2027

    expect(await bus.query('stats.summary.get', { range: 'ytd' })).toMatchObject({ reviews: 0 })
    expect(await bus.query('stats.summary.get', { range: '1y' })).toMatchObject({
      reviews: day1 + day2,
    })
  })

  test('stats.retention.get tracks recall of mature cards per week', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await studyAll(app)
    app.clock.advance(40 * DAY)
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await studyAll(app, ['again'])

    const trend = await app.bus.query('stats.retention.get', { range: '3m', bucket: 'week' })

    expect(trend.map((week) => week.start)).toEqual(['2026-01-05', '2026-02-09'])
    expect(trend[0]!.retention).toBeNull()
    expect(trend[1]!.retention).toBeGreaterThan(0)
    expect(trend[1]!.retention).toBeLessThan(1)
  })

  test('stats.answers.get gives the share of each grade', async () => {
    const { bus, day1, day2 } = await twoDays()

    const answers = await bus.query('stats.answers.get', { range: 'all' })

    expect(answers.total).toBe(day1 + day2)
    expect(answers.again + answers.hard + answers.good + answers.easy).toBeCloseTo(1)
    expect(answers.again).toBeCloseTo(1 / (day1 + day2))
  })

  test('stats.time.get gives minutes studied for each recent day', async () => {
    const { bus, day1, day2 } = await twoDays()

    const time = await bus.query('stats.time.get', { days: 3 })
    expect(time.days).toEqual([
      { date: '2026-01-04', minutes: 0 },
      { date: '2026-01-05', minutes: Math.round((day1 * 8) / 60) },
      { date: '2026-01-06', minutes: Math.round((day2 * 8) / 60) },
    ])
    // The day before the first study doesn't count.
    expect(time.averageMinutes).toBe(
      Math.round((Math.round((day1 * 8) / 60) + Math.round((day2 * 8) / 60)) / 2),
    )
  })

  test('stats.byDeck.get reports each deck’s cards, its subdecks’ included', async () => {
    const { bus, ids } = await twoDays()

    const rows = await bus.query('stats.byDeck.get', { range: '1m' })

    expect(rows.map((row) => [row.path, row.cards])).toEqual([
      ['Biology', 3],
      ['Biology::Molecular', 3],
      ['Chemistry', 2],
    ])
    expect(rows[1]!.reviews).toBeGreaterThan(0)
    expect(rows[1]!.minutes).toBe(Math.round((rows[1]!.reviews * 8) / 60))
    expect(rows[1]!.matureShare).toBe(0)
    expect(rows[1]!.graded).toBeLessThanOrEqual(rows[1]!.reviews)
    expect(rows[1]!.retention === null).toBe(rows[1]!.graded === 0)

    await bus.execute('card.delete', { cardIds: ids.cards.acid }, { confirmed: true })
    const after = await bus.query('stats.byDeck.get', { range: '1m' })
    expect(after[2]).toMatchObject({ cards: 0, reviews: rows[2]!.reviews })
  })

  test('stats.byTopic.get ranks topics from weakest to strongest', async () => {
    const { bus, ids } = await twoDays()

    const rows = await bus.query('stats.byTopic.get', { range: '1m', sort: 'weakest' })

    const mastery = rows.map((row) => row.mastery)
    expect(mastery).toEqual(mastery.toSorted((a, b) => a - b))
    expect(mastery.every((m) => m > 0 && m <= 100)).toBe(true)
    expect(rows.reduce((sum, row) => sum + row.again, 0)).toBeGreaterThan(0)

    const acids = rows.find((row) => row.path === 'chemistry::acids')!
    // Its only card goes: its title keeps the topic.
    await bus.execute('topic.update', { topicId: ids.topics.acids, title: 'Acids' })
    await bus.execute('card.delete', { cardIds: ids.cards.acid }, { confirmed: true })
    const after = await bus.query('stats.byTopic.get', { range: '1m', sort: 'name' })
    expect(after.find((row) => row.path === 'chemistry::acids')).toMatchObject({
      cards: 0,
      reviews: acids.reviews,
    })
  })

  test('a topic’s stats count each card once, and follow an undo, a retag and a deletion', async () => {
    const { bus, ids } = await seededApp()
    const reviews = async (topicId: string) =>
      (await bus.query('stats.summary.get', { range: 'all', scope: { topicId } })).reviews
    const { noteId, cardIds } = await bus.execute('note.create', {
      deckId: ids.decks.chemistry,
      noteTypeId: 'basic',
      fields: { Front: 'pH of water', Back: '7' },
      tags: ['chemistry::acids', 'chemistry::bases'],
    })
    const { chemistry, acids, biology } = ids.topics
    const before = {
      chemistry: await reviews(chemistry),
      acids: await reviews(acids),
      biology: await reviews(biology),
    }
    for (const rating of ['good', 'again'] as const) {
      await bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId: cardIds[0]!,
        rating,
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })
    }
    // Two of its tags lead to chemistry: counted there once.
    expect(await reviews(chemistry)).toBe(before.chemistry + 2)
    expect(await reviews(acids)).toBe(before.acids + 2)

    await bus.execute('app.undo')
    expect(await reviews(chemistry)).toBe(before.chemistry + 1)

    await bus.execute('note.tags.update', {
      noteIds: [noteId],
      remove: ['chemistry::acids', 'chemistry::bases'],
      add: ['biology'],
    })
    expect(await reviews(chemistry)).toBe(before.chemistry)
    expect(await reviews(biology)).toBe(before.biology + 1)

    await bus.execute('note.delete', { noteIds: [noteId] }, { confirmed: true })
    expect(await reviews(biology)).toBe(before.biology + 1)
    const heatmap = await bus.query('stats.heatmap.get', {
      range: 'all',
      scope: { topicId: biology },
    })
    expect(heatmap.reduce((sum, day) => sum + day.count, 0)).toBe(before.biology + 1)
  })

  test('topic.weakSpots.get lists the cards a topic keeps forgetting', async () => {
    const { bus, ids } = await twoDays()

    expect(await bus.query('topic.weakSpots.get', { topicId: ids.topics.acids })).toMatchObject([
      { cardId: ids.cards.acid[0], again: 1 },
    ])
  })

  test('card.search and deck.list know each card’s scheduling state', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await studyAll(app)

    expect(await app.bus.query('card.count', { query: 'is:new' })).toBe(2)
    expect(await app.bus.query('card.count', { query: 'is:review' })).toBe(3)
    expect(await app.bus.query('card.count', { query: 'is:due' })).toBe(0)
    expect(await app.bus.query('deck.list')).toMatchObject([
      { name: 'Biology', total: 3, new: 1, due: 0, lastStudied: expect.any(Number) },
      { name: 'Chemistry', total: 2, new: 1, learning: 0 },
    ])
  })

  test('review.current.get shows the session in progress', async () => {
    const app = await seededApp()
    expect(await app.bus.query('review.current.get')).toBeNull()

    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }

    expect(await app.bus.query('review.current.get')).toEqual({
      sessionId,
      scope: { kind: 'all' },
      cardId: app.ids.cards.krebs,
      revealed: false,
      done: 0,
      total: 3,
      upcoming: [app.ids.cards.acid[0], app.ids.cards.cloze[0]],
    })
  })

  test('stats roll 15-minute buckets up into study days, in a 45-minute time zone too', async () => {
    // Nepal is UTC+5:45: its 04:00 day start is 22:15 UTC.
    const timeZone = 'Asia/Kathmandu'
    const app = createTestApp({ timeZone, start: Date.UTC(2026, 0, 5, 22, 0) })
    const { cards } = await seed(app)
    for (const minutes of [0, 10, 20, 40, 24 * 60]) {
      app.clock.advance(minutes === 0 ? 0 : 10 * 60 * 1000)
      if (minutes === 24 * 60) app.clock.advance(DAY)
      await app.bus.execute('review.grade', {
        sessionId: nextReviewId(),
        cardId: cards.krebs,
        rating: 'good',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      })
    }

    const byDay = new Map<string, number>()
    for (const review of await app.store.all('reviews')) {
      const day = studyDay(review.at, timeZone, '04:00')
      byDay.set(day, (byDay.get(day) ?? 0) + 1)
    }
    const expected = [...byDay]
      .map(([date, count]) => ({ date, count, durationMs: count * 1000 }))
      .toSorted((a, b) => (a.date < b.date ? -1 : 1))
    expect(expected.length).toBeGreaterThan(1)
    expect(await app.bus.query('stats.heatmap.get', { range: 'all' })).toEqual(expected)
    expect(await app.bus.query('review.streak.get')).toMatchObject({ current: expected.length })
  })
})
