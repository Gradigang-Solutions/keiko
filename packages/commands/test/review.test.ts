import { describe, expect, test } from 'vitest'
import { studyDay, studyDayStart } from '@keiko/core'
import { seededApp } from './fixture.ts'
import { createTestApp } from '../src/testing/index.ts'
import { HOUR, endSession, grade, nextReviewId } from './study.ts'

/** Burying related cards, the default. */
const queueOf = async (notes: { type: 'basic' | 'basicReverse' | 'cloze'; front: string }[]) => {
  const app = createTestApp()
  const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
  for (const { type, front } of notes) {
    const fields = type === 'cloze' ? { Text: front } : { Front: front, Back: 'A' }
    await app.bus.execute('note.create', { deckId, noteTypeId: type, fields, tags: [] })
  }
  return app.bus.execute('review.start', { scope: { kind: 'all' } })
}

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

  test('burying related cards still fills the new-card limit from the next notes', async () => {
    const reverse = Array.from({ length: 30 }, (_, i) => ({
      type: 'basicReverse' as const,
      front: `Q${i}`,
    }))
    const cloze = {
      type: 'cloze' as const,
      front: Array.from({ length: 30 }, (_, i) => `{{c${i + 1}::part ${i}}}`).join(' '),
    }
    const basic = Array.from({ length: 25 }, (_, i) => ({ type: 'basic' as const, front: `B${i}` }))

    expect(await queueOf(reverse)).toMatchObject({ total: 20 })
    expect(await queueOf([cloze, ...basic])).toMatchObject({ total: 20 })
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

  test('a deck’s limits hold it and its subdecks together, new cards in deck list order', async () => {
    const app = createTestApp()
    const deck = async (name: string, newPerDay: number, parentId?: string) => {
      const { deckId } = await app.bus.execute('deck.create', {
        name,
        ...(parentId ? { parentId } : {}),
      })
      await app.bus.execute('deck.settings.update', { deckId, newPerDay })
      return deckId
    }
    const main = await deck('Main', 4)
    const second = await deck('2 Second', 30, main)
    const first = await deck('1 First', 3, main)
    const cards = new Map<string, string>()
    for (const deckId of [second, first]) {
      for (let i = 0; i < 6; i++) {
        const { cardIds } = await app.bus.execute('note.create', {
          deckId,
          noteTypeId: 'basic',
          fields: { Front: `${deckId} ${i}`, Back: 'A' },
          tags: [],
        })
        cards.set(cardIds[0]!, deckId)
      }
    }
    const fresh = async (deckId?: string) =>
      (await app.bus.query('review.queue.get', { scope: { deckId } })).new

    expect([await fresh(), await fresh(main), await fresh(first), await fresh(second)]).toEqual([
      4, 4, 3, 4,
    ])
    expect(await app.bus.query('deck.get', { deckId: second })).toMatchObject({
      parentLimits: { newPerDay: { deckId: main, limit: 4 } },
    })

    await app.bus.execute('review.start', { scope: { kind: 'deck', deckId: main } })
    const studied: (string | undefined)[] = []
    for (let i = 0; i < 4; i++) {
      studied.push(cards.get((await app.bus.query('review.current.get'))!.cardId!))
      await grade(app, 'easy')
    }
    await endSession(app)

    expect(studied).toEqual([first, first, first, second])
    expect(await fresh(second)).toBe(0)
  })

  test('a learning step ending on a later study day is due, and shown, from that day’s start', async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
    await app.bus.execute('deck.settings.update', {
      deckId,
      scheduler: 'sm2',
      learningSteps: ['10m', '1d'],
    })
    const { cardIds } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: 'Q', Back: 'A' },
      tags: [],
    })
    const scope = { kind: 'deck', deckId } as const
    await app.bus.execute('review.start', { scope })
    await grade(app, 'good')
    await endSession(app)

    // The day-long step ends tomorrow at 10:00 in Paris; at 05:00 it's queued, as Anki's interday learning.
    app.clock.advance(19 * HOUR)
    expect(await app.bus.query('review.queue.get', { scope: { deckId } })).toMatchObject({
      learning: 1,
    })
    expect(await app.bus.execute('review.start', { scope })).toMatchObject({ total: 1 })
    expect(await app.bus.query('review.current.get')).toMatchObject({ cardId: cardIds[0] })
  })

  test('nothing left today, the next card comes when it enters the queue: its due day’s start', async () => {
    const app = await seededApp()
    const scope = { kind: 'deck', deckId: app.ids.decks.molecular } as const
    await app.bus.execute('card.suspend', { cardIds: app.ids.cards.cloze })
    await app.bus.execute('review.start', { scope })
    await grade(app, 'easy')
    await endSession(app)
    const { due } = await app.bus.query('card.get', { cardId: app.ids.cards.krebs })

    // Due at 10:00 in Paris, as it was answered; in the queue from 04:00 that day.
    expect(await app.bus.execute('review.start', { scope })).toEqual({
      empty: true,
      nextDueAt: studyDayStart(studyDay(due!, 'Europe/Paris', '04:00'), 'Europe/Paris', '04:00'),
    })
    expect(due).toBeGreaterThan(studyDayStart('2026-01-06', 'Europe/Paris', '04:00'))
  })

  test('a card studied today and deleted since still counts against the daily limit', async () => {
    const app = createTestApp()
    const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
    await app.bus.execute('deck.settings.update', { deckId, newPerDay: 2 })
    for (const front of ['Q1', 'Q2', 'Q3', 'Q4']) {
      await app.bus.execute('note.create', {
        deckId,
        noteTypeId: 'basic',
        fields: { Front: front, Back: 'A' },
        tags: [],
      })
    }
    await app.bus.execute('review.start', { scope: { kind: 'deck', deckId } })
    const studied = (await app.bus.query('review.current.get'))!.cardId!
    await grade(app, 'easy')
    await endSession(app)

    await app.bus.execute('card.delete', { cardIds: [studied] }, { confirmed: true })

    // As Anki's counters: one of the two new cards is used, deleted or not.
    expect(await app.bus.query('review.queue.get', { scope: { deckId } })).toMatchObject({
      new: 1,
    })
    expect(
      await app.bus.execute('review.start', { scope: { kind: 'deck', deckId } }),
    ).toMatchObject({ total: 1 })
  })

  test('a day start that falls in a daylight-saving gap begins the day when the gap ends', async () => {
    // Santiago skips 00:00–01:00 on 6 September; New York skips 02:00–03:00 on 8 March. Each
    // new study day begins at the first instant after the gap.
    const cases = [
      { timeZone: 'America/Santiago', dayStart: '00:00', at: Date.UTC(2026, 8, 6, 3, 30) },
      { timeZone: 'America/New_York', dayStart: '02:30', at: Date.UTC(2026, 2, 8, 6, 45) },
    ]
    const gapEnds = [Date.UTC(2026, 8, 6, 4), Date.UTC(2026, 2, 8, 7)]
    for (const [i, { timeZone, dayStart, at }] of cases.entries()) {
      const app = createTestApp({ timeZone, start: at })
      await app.bus.execute('settings.general.dayStart.set', { value: dayStart })
      const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
      await app.bus.execute('deck.settings.update', { deckId, newPerDay: 1 })
      for (const front of ['one', 'two']) {
        await app.bus.execute('note.create', {
          deckId,
          noteTypeId: 'basic',
          fields: { Front: front, Back: 'A' },
          tags: [],
        })
      }
      await app.bus.execute('review.start', { scope: { kind: 'all' } })
      await grade(app, 'easy')
      await endSession(app)

      expect(await app.bus.execute('review.start', { scope: { kind: 'all' } })).toEqual({
        empty: true,
        nextDueAt: gapEnds[i],
      })
    }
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
    expect(app.runs.at(-1)!.tables).toEqual([])
  })

  test('a revealed card stays the current one until it’s graded, though another came due', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'again')
    const shown = await app.bus.query('review.current.get')
    expect(shown).toMatchObject({ cardId: app.ids.cards.acid[0] })

    app.clock.advance(2 * 60_000)
    await app.bus.execute('review.reveal', { sessionId: shown!.sessionId, cardId: shown!.cardId! })

    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.acid[0],
      revealed: true,
    })
    await grade(app, 'good')
    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.krebs,
    })
  })

  test('the card shown stays the current one before it’s revealed, though another came due', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    await grade(app, 'again')
    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.acid[0],
    })

    app.clock.advance(2 * 60_000)

    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.acid[0],
      revealed: false,
    })
    await app.bus.execute('review.reveal', {
      sessionId: (await app.bus.query('review.current.get'))!.sessionId,
      cardId: app.ids.cards.acid[0]!,
    })
    await grade(app, 'good')
    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.krebs,
    })
  })

  test('review.grade records the review, schedules the card and moves on', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })

    const result = await grade(app, 'easy')

    expect(result.intervalDays).toBeGreaterThan(1)
    expect(await app.bus.query('card.get', { cardId: app.ids.cards.krebs })).toMatchObject({
      state: 'review',
      reps: 1,
    })
    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.acid[0],
      done: 1,
      revealed: false,
    })
  })

  test('a card graded Again comes back in the same session', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', {
      scope: { kind: 'deck', deckId: app.ids.decks.chemistry },
    })

    await grade(app, 'again')

    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.acid[0],
      done: 1,
      total: 2,
    })

    // Back at once: its 1-minute step is within the learn-ahead limit; without one, as in Anki, it waits.
    const strict = await seededApp()
    await strict.bus.execute('settings.review.learnAhead.set', { value: 0 })
    await strict.bus.execute('review.start', {
      scope: { kind: 'deck', deckId: strict.ids.decks.chemistry },
    })
    await grade(strict, 'again')
    expect(await strict.bus.query('review.current.get')).toMatchObject({
      cardId: null,
      nextDueAt: strict.clock.now() + 60_000,
    })
    strict.clock.advance(60_000)
    expect(await strict.bus.query('review.current.get')).toMatchObject({
      cardId: strict.ids.cards.acid[0],
    })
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

  test('Review’s undo takes back the session’s steps only, then hides the answer', async () => {
    const app = await seededApp()
    await app.bus.execute('topic.create', { path: 'physics', title: 'Physics' })
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    const card = { sessionId, cardId: app.ids.cards.krebs }
    const scope = `review:${sessionId}`
    await app.bus.execute('review.reveal', card)
    await app.bus.execute(
      'review.grade',
      { ...card, rating: 'good', durationMs: 4000, revealMs: 2000, reviewId: nextReviewId() },
      { undoScope: scope },
    )

    await app.bus.execute('app.undo', { scope })
    expect(await app.bus.query('review.current.get')).toMatchObject({ done: 0, revealed: true })
    await app.bus.execute('review.answer.hide', card)
    expect(await app.bus.query('review.current.get')).toMatchObject({
      cardId: app.ids.cards.krebs,
      revealed: false,
    })

    await expect(app.bus.execute('app.undo', { scope })).rejects.toMatchObject({
      code: 'unavailable',
    })
    expect((await app.bus.query('topic.list', {})).map((t) => t.path)).toContain('physics')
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
    expect(app.runs.at(-1)!.tables).toEqual([])
  })

  test('a grade records what the learner opened during the card', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }

    await app.bus.execute('review.event.record', {
      sessionId,
      cardId: app.ids.cards.krebs,
      type: 'materialOpened',
    })
    await app.bus.execute('review.grade', {
      sessionId,
      cardId: app.ids.cards.krebs,
      rating: 'good',
      durationMs: 5000,
      revealMs: 2000,
      reviewId: nextReviewId(),
      panelsOpened: ['materialOpened'],
    })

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

  test('a card made again starts new, while undoing its deletion brings its history back', async () => {
    const app = await seededApp()
    const noteId = '00000000-0000-7000-8000-00000000abcd'
    const { deckId } = await app.bus.execute('deck.create', { name: 'Physics', color: 'blue' })
    const { cardIds } = await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basicReverse',
      fields: { Front: 'Speed of light', Back: 'c' },
      tags: [],
      noteId: noteId,
    })
    await app.bus.execute('settings.review.buryRelated.set', { value: false })
    await app.bus.execute('review.start', { scope: { kind: 'deck', deckId } })
    await grade(app, 'easy')
    await grade(app, 'easy')
    await endSession(app)

    await app.bus.execute('card.delete', { cardIds: [cardIds[0]!] }, { confirmed: true })
    await app.bus.execute('app.undo')
    expect(await app.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({ reps: 1 })

    // A new reverse card, starting new; the old one keeps its reviews (an undo would bring it back).
    await app.bus.execute('note.type.set', { noteIds: [noteId], noteTypeId: 'basic' })
    await app.bus.execute('note.type.set', { noteIds: [noteId], noteTypeId: 'basicReverse' })
    const remade = (await app.store.where('cards', 'noteId', noteId)).find(
      (card) => !card.deleted && card.slot === 'card2',
    )!
    expect(remade.id).not.toBe(`${noteId}.card2`)
    expect(await app.bus.query('card.get', { cardId: remade.id })).toMatchObject({
      state: 'new',
      reps: 0,
    })
    await app.bus.execute('app.undo')
    await app.bus.execute('app.undo')
    expect(await app.bus.query('card.get', { cardId: `${noteId}.card2` })).toMatchObject({
      reps: 1,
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
    await bus.execute('review.grade', {
      sessionId: current.sessionId,
      cardId: current.cardId!,
      rating: 'good',
      durationMs: 1000,
      revealMs: 500,
      reviewId: nextReviewId(),
    })
    expect(await bus.query('review.current.get')).toMatchObject({ cardId: null })
    expect(await app.store.all('reviews')).toHaveLength(1)
  })
})
