import { addDays, quarterHourOf, studyDay, utcOffsetAt } from '@keiko/core'
import type { ReminderPlan } from '@/shared/lib/native/reminders'
import type { PhoneReminder } from '@/shared/lib/native/shell'

const REMINDED_DAYS = 14

export interface ReminderTime {
  kind: PhoneReminder['kind']
  day: string
  at: string
}

const wallClock = (now: number, timeZone: string) =>
  new Date(now + utcOffsetAt(now, timeZone) * 60_000).toISOString().slice(0, 16)

export function reminderTimes(asked: {
  now: number
  timeZone: string
  dayStart: string
  daily: string | null
  streak: string | null
  sent: readonly Pick<ReminderTime, 'kind' | 'at'>[]
}): ReminderTime[] {
  const { now, timeZone, daily, streak, sent } = asked
  const dayStart = quarterHourOf(asked.dayStart)
  const today = studyDay(now, timeZone, dayStart)
  const clock = wallClock(now, timeZone)
  return Array.from({ length: REMINDED_DAYS }, (_, i) => addDays(today, i)).flatMap((day) =>
    (
      [
        ['daily', daily],
        ['streak', streak],
      ] as const
    ).flatMap(([kind, time]) => {
      if (time === null) return []
      const at = `${time < dayStart ? addDays(day, 1) : day}T${time}`
      const known = sent.some((reminder) => reminder.kind === kind && reminder.at === at)
      return at > clock || known ? [{ kind, day, at }] : []
    }),
  )
}

export const comingDaysOf = (plan: ReminderPlan, today: string): ReminderPlan => ({
  ...plan,
  reminders: plan.reminders.filter(({ day }) => day > today),
})
