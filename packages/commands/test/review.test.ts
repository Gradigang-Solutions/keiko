import { describe, expect, test } from 'vitest'
import { seededApp } from './fixture.ts'
import { grade } from './study.ts'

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
    await app.bus.execute('review.end')

    expect(
      await app.bus.execute('review.start', { scope: { kind: 'deck', deckId: molecular } }),
    ).toEqual({
      empty: true,
      // Tomorrow's study day starts at 04:00 in Paris.
      nextDueAt: Date.UTC(2026, 0, 6, 3),
    })
  })

  test('review.reveal shows the answer, and grading waits for it', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })

    await expect(
      app.bus.execute('review.grade', { rating: 'good', durationMs: 1000, revealMs: 500 }),
    ).rejects.toMatchObject({ code: 'unavailable' })
    expect(await app.bus.execute('review.reveal')).toEqual({ cardId: app.ids.cards.krebs })
    expect(await app.bus.query('review.current.get')).toMatchObject({ revealed: true })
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

  test('review.end ends the session', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'good')

    expect(await app.bus.execute('review.end')).toMatchObject({ reviewed: 1 })
    expect(await app.bus.query('review.current.get')).toBeNull()
    await expect(app.bus.execute('review.reveal')).rejects.toMatchObject({ code: 'unavailable' })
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

  test('a review can’t start while a sync holds the lock', async () => {
    const app = await seededApp()
    app.syncLock.lock()

    await expect(app.bus.execute('review.start', { scope: { kind: 'all' } })).rejects.toMatchObject(
      { code: 'syncLocked' },
    )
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
})
