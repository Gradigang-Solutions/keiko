import { addDays } from '@keiko/core'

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

// The wall clock, not time elapsed since midnight: on the days clocks change they differ by an hour.
function wallClock(now: number, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map((part) => [part.type, part.value]),
  )
  return {
    date: `${parts['year']}-${parts['month']}-${parts['day']}`,
    minutes: Number(parts['hour']) * 60 + Number(parts['minute']),
  }
}

/** Each reminder due at `now`, with the local date it's for. */
export function remindersDue(row: ReminderTimes, now: number) {
  const { date, minutes } = wallClock(now, row.time_zone)
  const due: { kind: ReminderKind; on: string }[] = []
  for (const kind of ['daily', 'streak'] as const) {
    const time = row[`${kind}_time`]
    if (!time) continue
    // Yesterday's, for a 23:30 reminder looked at after midnight.
    for (const [on, late] of [
      [date, minutes - minutesOf(time)],
      [addDays(date, -1), minutes + 24 * 60 - minutesOf(time)],
    ] as const) {
      if (late >= 0 && late < LATE_MINUTES && row[`${kind}_sent_on`] !== on) due.push({ kind, on })
    }
  }
  return due
}
