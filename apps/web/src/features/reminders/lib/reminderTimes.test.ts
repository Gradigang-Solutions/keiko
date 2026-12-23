import { expect, test } from 'vitest'
import { comingDaysOf, reminderTimes, type ReminderTime } from './reminderTimes.ts'

const at = (
  now: string,
  asked: { daily?: string; streak?: string; dayStart?: string; sent?: ReminderTime[] },
) =>
  reminderTimes({
    now: Date.parse(now),
    timeZone: 'Europe/Paris',
    dayStart: asked.dayStart ?? '04:00',
    daily: asked.daily ?? null,
    streak: asked.streak ?? null,
    sent: asked.sent ?? [],
  })

test('reminders cover fourteen study days, without the times already past', () => {
  const times = at('2026-03-20T19:00:00Z', { daily: '09:00', streak: '21:30' })

  expect(times.filter(({ kind }) => kind === 'daily')).toHaveLength(13)
  expect(times.filter(({ kind }) => kind === 'streak')).toHaveLength(14)
  expect(times[0]).toEqual({ kind: 'streak', day: '2026-03-20', at: '2026-03-20T21:30' })
  expect(times.at(-1)).toEqual({ kind: 'streak', day: '2026-04-02', at: '2026-04-02T21:30' })
})

test('a time just past stays only when the phone was given it', () => {
  const due: ReminderTime = { kind: 'daily', day: '2026-03-20', at: '2026-03-20T09:00' }

  expect(at('2026-03-20T08:20:00Z', { daily: '09:00' })).not.toContainEqual(due)
  expect(at('2026-03-20T08:20:00Z', { daily: '09:00', sent: [due] })[0]).toEqual(due)
})

test('a time before the day starts belongs to the study day of the evening before', () => {
  const [late] = at('2026-03-20T19:00:00Z', { daily: '01:00' })
  expect(late).toEqual({ kind: 'daily', day: '2026-03-20', at: '2026-03-21T01:00' })

  const [afterMidnight] = at('2026-03-20T23:30:00Z', { daily: '01:00' })
  expect(afterMidnight).toEqual({ kind: 'daily', day: '2026-03-20', at: '2026-03-21T01:00' })

  const [afterwards] = at('2026-03-21T00:30:00Z', { daily: '01:00' })
  expect(afterwards).toEqual({ kind: 'daily', day: '2026-03-21', at: '2026-03-22T01:00' })
})

test('a review leaves the coming study days, not today’s reminder after midnight', () => {
  const reminders = at('2026-03-20T19:00:00Z', { daily: '01:00', streak: '21:30' }).map((time) => ({
    ...time,
    title: 'Title',
    body: 'Body',
  }))
  const left = comingDaysOf({ reminders, until: 0, timeZone: 'Europe/Paris' }, '2026-03-20')

  expect(left.reminders).toEqual(reminders.filter(({ day }) => day !== '2026-03-20'))
  expect(left.reminders.map((reminder) => reminder.at)).not.toContain('2026-03-21T01:00')
})
