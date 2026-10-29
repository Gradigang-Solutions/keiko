import { addDays, studyDay, studyDayStart } from '@keiko/core'

export type ReminderKind = 'daily' | 'streak'

export interface ReminderTimes {
  time_zone: string
  daily_time: string | null
  streak_time: string | null
  daily_sent_on: string | null
  streak_sent_on: string | null
}

/** A server down at the reminder's time sends it on its way back up, not hours late. */
const LATE_MINUTES = 60

const minutesOf = (time: string) => {
  const [hour, minute] = time.split(':').map(Number)
  return hour! * 60 + minute!
}

/** Each reminder due at `now`, with the local date it's for. */
export function remindersDue(row: ReminderTimes, now: number) {
  const today = studyDay(now, row.time_zone, '00:00')
  const sinceMidnight = Math.floor((now - studyDayStart(today, row.time_zone, '00:00')) / 60_000)
  const due: { kind: ReminderKind; on: string }[] = []
  for (const kind of ['daily', 'streak'] as const) {
    const time = row[`${kind}_time`]
    if (!time) continue
    // Yesterday's, for a 23:30 reminder looked at after midnight.
    for (const [on, late] of [
      [today, sinceMidnight - minutesOf(time)],
      [addDays(today, -1), sinceMidnight + 24 * 60 - minutesOf(time)],
    ] as const) {
      if (late >= 0 && late < LATE_MINUTES && row[`${kind}_sent_on`] !== on) due.push({ kind, on })
    }
  }
  return due
}
