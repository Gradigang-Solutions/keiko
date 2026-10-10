import { describe, expect, test } from 'vitest'
import { seededApp } from './fixture.ts'
import { endSession, grade, nextReviewId } from './study.ts'

describe('review', () => {
  test('review.start builds today’s queue with one card per note when burying related cards', async () => {
    const app = await seededApp()

    const result = await app.bus.execute('review.start', { scope: { kind: 'all' } })

    expect(result).toMatchObject({ total: 3 })
    const current = await app.bus.query('review.current.get')
    expect(current).toMatchObject({
      cardId: app.ids.cards.krebs,
      done: 0,
      total: 3,
      revealed: false,
    })
  })

  test('review.start keeps to the deck’s new-card limit and says when nothing is left', async () => {
    const app = await seededApp()
    const { molecular } = app.ids.decks
    await app.bus.execute('deck.settings.update', { deckId: molecular, newPerDay: 1 })

    expect(
      await app.bus.execute('review.start', { scope: { kind: 'deck', deckId: molecular } }),
    ).toMatchObject({
      total: 1,
    })
    await grade(app, 'easy')
    await endSession(app)

    expect(
      await app.bus.execute('review.start', { scope: { kind: 'deck', deckId: molecular } }),
    ).toEqual({
      empty: true,
      // Tomorrow's study day starts at 04:00 in Paris.
      nextDueAt: Date.UTC(2026, 0, 6, 3),
    })
  })

  test('review.reveal shows the answer of a session’s card, once', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    const card = { sessionId, cardId: app.ids.cards.krebs }

    expect(await app.bus.execute('review.reveal', card)).toEqual({ cardId: app.ids.cards.krebs })
    await app.bus.execute('review.reveal', card)

    expect(await app.bus.query('review.current.get')).toMatchObject({ revealed: true })
    expect(app.runs.at(-1)!.events).toEqual([])
  })

  test('review.grade records the review, schedules the card and moves on', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })

    const result = await grade(app, 'easy')

    expect(result).toMatchObject({ nextCardId: app.ids.cards.acid[0], sessionComplete: false })
    expect(result.intervalDays).toBeGreaterThan(1)
    expect(await app.bus.query('card.get', { cardId: app.ids.cards.krebs })).toMatchObject({
      state: 'review',
      reps: 1,
    })
    expect(await app.bus.query('review.current.get')).toMatchObject({ done: 1, revealed: false })
  })

  test('a card graded Again comes back in the same session', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', {
      scope: { kind: 'deck', deckId: app.ids.decks.chemistry },
    })

    const result = await grade(app, 'again')

    expect(result).toMatchObject({ nextCardId: app.ids.cards.acid[0], sessionComplete: false })
    expect(await app.bus.query('review.current.get')).toMatchObject({ done: 1, total: 2 })
  })

  test('undoing a grade restores the card’s schedule and the session position', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'good')

    await app.bus.execute('app.undo')

    expect(await app.bus.query('card.get', { cardId: app.ids.cards.krebs })).toMatchObject({
      state: 'new',
      reps: 0,
    })
    expect(await app.bus.query('card.history.get', { cardId: app.ids.cards.krebs })).toEqual([])
    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.krebs,
      done: 0,
      revealed: true,
    })
  })

  test('review.end ends the session, and ending it again changes nothing', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    await grade(app, 'good')

    expect(await app.bus.execute('review.end', { sessionId })).toMatchObject({ reviewed: 1 })
    expect(await app.bus.query('review.current.get')).toBeNull()
    expect(await app.bus.execute('review.end', { sessionId })).toMatchObject({ reviewed: 1 })
    expect(app.runs.at(-1)!.events).toEqual([])
  })

  test('review.event.record notes what the learner opened during a card', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }

    await app.bus.execute('review.event.record', {
      sessionId,
      cardId: app.ids.cards.krebs,
      type: 'materialOpened',
    })
    await grade(app, 'good')

    expect(await app.bus.query('review.session.get', { sessionId: 'latest' })).toMatchObject({
      events: [{ cardId: app.ids.cards.krebs, panelsOpened: ['materialOpened'] }],
    })
  })

  test('a grade retried with the same review id counts once', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    const params = {
      sessionId,
      cardId: app.ids.cards.krebs,
      rating: 'good',
      durationMs: 5000,
      revealMs: 2000,
      reviewId: nextReviewId(),
    } as const

    await app.bus.execute('review.grade', params)
    await app.bus.execute('review.grade', params)

    expect(await app.bus.query('card.history.get', { cardId: app.ids.cards.krebs })).toHaveLength(1)
  })

  test('a review id already used for another card is refused', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    const params = {
      sessionId,
      rating: 'good',
      durationMs: 5000,
      revealMs: 2000,
      reviewId: nextReviewId(),
    } as const
    await app.bus.execute('review.grade', { ...params, cardId: app.ids.cards.krebs })

    await expect(
      app.bus.execute('review.grade', { ...params, cardId: app.ids.cards.acid[0]! }),
    ).rejects.toMatchObject({ code: 'failed' })
    expect(await app.bus.query('card.history.get', { cardId: app.ids.cards.acid[0]! })).toEqual([])
  })

  test('review.event.record refuses a card that doesn’t exist', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }

    await expect(
      app.bus.execute('review.event.record', { sessionId, cardId: 'nope', type: 'panelOpened' }),
    ).rejects.toMatchObject({ code: 'notFound' })
  })

  test('a review can’t start while a sync holds the lock', async () => {
    const app = await seededApp()
    app.syncLock.lock()

    await expect(app.bus.execute('review.start', { scope: { kind: 'all' } })).rejects.toMatchObject(
      { code: 'syncLocked' },
    )
  })

  test('a card made again starts new, while undoing its deletion brings its history back', async () => {
    const app = await seededApp()
    const noteId = '00000000-0000-7000-8000-00000000abcd'
    const { deckId } = await app.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
    const { cardIds } = await app.bus.execute('card.create', {
      deckId,
      type: 'basicReverse',
      front: 'Speed of light',
      back: 'c',
      tags: [],
      noteId,
    })
    await app.bus.execute('settings.review.buryRelated.set', { value: false })
    await app.bus.execute('review.start', { scope: { kind: 'deck', deckId } })
    await grade(app, 'easy')
    await grade(app, 'easy')
    await endSession(app)

    await app.bus.execute('card.delete', { cardIds: [cardIds[0]!] }, { confirmed: true })
    await app.bus.execute('app.undo')
    expect(await app.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({ reps: 1 })

    // basicReverse → basic removes the reverse card; back to basicReverse makes it again, with
    // the same `<noteId>.1` id but none of its old reviews.
    await app.bus.execute('card.update', { cardId: cardIds[0]!, type: 'basic' })
    await app.bus.execute('card.update', { cardId: cardIds[0]!, type: 'basicReverse' })
    expect(await app.bus.query('card.get', { cardId: `${noteId}.1` })).toMatchObject({
      state: 'new',
      reps: 0,
    })
  })

  test('switching scheduler recomputes every card from its reviews', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'easy')
    expect(await app.bus.query('card.get', { cardId: app.ids.cards.krebs })).toMatchObject({
      stability: expect.any(Number),
    })

    await app.bus.execute('settings.review.scheduler.set', { value: 'sm2' })

    expect(await app.bus.query('card.get', { cardId: app.ids.cards.krebs })).toMatchObject({
      state: 'review',
      interval: 4,
      stability: null,
    })
  })

  test('grading goes on when the session’s deck is deleted meanwhile', async () => {
    const app = await seededApp()
    const { bus, ids } = app
    await bus.execute('review.start', { scope: { kind: 'deck', deckId: ids.decks.chemistry } })
    const current = (await bus.query('review.current.get'))!
    await bus.execute(
      'deck.delete',
      { deckId: ids.decks.chemistry, cards: 'moveTo', targetDeckId: ids.decks.biology },
      { confirmed: true },
    )

    expect(await bus.query('review.current.get')).toMatchObject({ cardId: null })
    expect(
      await bus.execute('review.grade', {
        sessionId: current.sessionId,
        cardId: current.cardId!,
        rating: 'good',
        durationMs: 1000,
        revealMs: 500,
        reviewId: nextReviewId(),
      }),
    ).toMatchObject({ sessionComplete: true })
    expect(await app.store.all('reviews')).toHaveLength(1)
  })
})
