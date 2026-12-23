import { expect, test } from 'vitest'
import { reminderTimes } from './reminderTimes.ts'

const at = (now: string, asked: { daily?: string; streak?: string; dayStart?: string }) =>
  reminderTimes({
    now: Date.parse(now),
    timeZone: 'Europe/Paris',
    dayStart: asked.dayStart ?? '04:00',
    daily: asked.daily ?? null,
    streak: asked.streak ?? null,
  })

test('reminders cover fourteen study days, without the times already past', () => {
  const times = at('2026-03-20T19:00:00Z', { daily: '09:00', streak: '21:30' })

  expect(times.filter(({ kind }) => kind === 'daily')).toHaveLength(13)
  expect(times.filter(({ kind }) => kind === 'streak')).toHaveLength(14)
  expect(times[0]).toEqual({ kind: 'streak', day: '2026-03-20', at: '2026-03-20T21:30' })
  expect(times.at(-1)).toEqual({ kind: 'streak', day: '2026-04-02', at: '2026-04-02T21:30' })
})

test('a time before the day starts belongs to the study day of the evening before', () => {
  const [late] = at('2026-03-20T19:00:00Z', { daily: '01:00' })
  expect(late).toEqual({ kind: 'daily', day: '2026-03-20', at: '2026-03-21T01:00' })

  const [afterMidnight] = at('2026-03-20T23:30:00Z', { daily: '01:00' })
  expect(afterMidnight).toEqual({ kind: 'daily', day: '2026-03-20', at: '2026-03-21T01:00' })

  const [afterwards] = at('2026-03-21T00:30:00Z', { daily: '01:00' })
  expect(afterwards).toEqual({ kind: 'daily', day: '2026-03-21', at: '2026-03-22T01:00' })
})
