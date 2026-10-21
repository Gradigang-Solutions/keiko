import { describe, expect, test } from 'vitest'
import { createTestApp } from '../src/testing/index.ts'
import { seededApp } from './fixture.ts'
import { HOUR, studyAll } from './study.ts'

describe('study days', () => {
  test('a session left open from an earlier study day isn’t in progress: sync runs again', async () => {
    const app = await seededApp()
    const { sessionId } = (await app.bus.execute('review.start', { scope: { kind: 'all' } })) as {
      sessionId: string
    }
    expect(await app.bus.query('review.session.state.get', {})).toMatchObject({
      id: sessionId,
      inProgress: true,
    })
    await expect(app.bus.execute('sync.run')).rejects.toMatchObject({ code: 'unavailable' })

    // The app closed mid-review (10:00 in Paris); the next study day starts at 04:00.
    app.clock.advance(18 * HOUR)

    expect(await app.bus.query('review.session.state.get', {})).toMatchObject({
      id: sessionId,
      endedAt: null,
      inProgress: false,
    })
    await expect(app.bus.execute('sync.run')).resolves.toBeDefined()
  })

  test('today and a card’s due day are study days: at 01:30, the calendar’s today is tomorrow', async () => {
    // Tuesday 6 January, 01:30 in Paris: still Monday's study day (it starts at 04:00).
    const app = createTestApp({ start: Date.UTC(2026, 0, 6, 0, 30) })
    const { deckId } = await app.bus.execute('deck.create', { name: 'Deck', color: 'blue' })
    const { cardIds } = (await app.bus.execute('note.create', {
      deckId,
      noteTypeId: 'basic',
      fields: { Front: 'Q', Back: 'A' },
      tags: [],
    })) as { cardIds: string[] }

    expect(await app.bus.query('review.today.get')).toEqual({
      day: '2026-01-05',
      start: Date.UTC(2026, 0, 5, 3),
      end: Date.UTC(2026, 0, 6, 3),
      weekday: 1,
      weekStart: 1,
      inWeek: 0,
    })
    // Today's study day can be chosen; the 6th is tomorrow's.
    await app.bus.execute('card.dueDate.set', { cardIds, day: '2026-01-05' })
    expect(await app.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({
      dueInDays: 0,
    })
    await app.bus.execute('card.dueDate.set', { cardIds, day: '2026-01-06' })
    expect(await app.bus.query('card.get', { cardId: cardIds[0]! })).toMatchObject({
      due: Date.UTC(2026, 0, 6, 3),
      dueInDays: 1,
    })
  })

  test('day start is a quarter hour: another is refused, and one stored before counts as the quarter before', async () => {
    const app = createTestApp()
    await expect(
      app.bus.execute('settings.general.dayStart.set', { value: '04:10' }),
    ).rejects.toMatchObject({ code: 'invalidParams' })
    await app.bus.execute('settings.general.dayStart.set', { value: '05:45' })
    expect((await app.bus.query('settings.get', {}))['general.dayStart']).toBe('05:45')

    // Written by an older app, which took any time.
    await app.store.merge([
      {
        table: 'settings',
        id: 'general.dayStart',
        hlc: '999999999999999:00000:older',
        row: { id: 'general.dayStart', value: '04:10' },
      },
    ])

    expect((await app.bus.query('settings.get', {}))['general.dayStart']).toBe('04:00')
    expect(await app.bus.query('review.today.get')).toMatchObject({
      start: Date.UTC(2026, 0, 5, 3),
    })
    expect(await app.store.get('settings', 'general.dayStart')).toMatchObject({ value: '04:10' })
  })

  test('a filled history has every study day of the range; recent retention its 31 points', async () => {
    const app = await seededApp()
    await app.bus.execute('review.start', { scope: { kind: 'all' } })
    const reviews = await studyAll(app)

    const days = await app.bus.query('stats.heatmap.get', { range: '1m', filled: true })
    expect(days).toHaveLength(30)
    expect(days[0]).toMatchObject({ date: '2025-12-07', count: 0, durationMs: 0 })
    expect(days.at(-1)).toMatchObject({ date: '2026-01-05', count: reviews })

    const recent = await app.bus.query('stats.retention.recent.get')
    expect(recent.trend).toHaveLength(31)
    expect(recent.trend.at(-1)).toEqual({ day: '2026-01-05', retention: recent.current })
  })
})
