/**
 * Study-day arithmetic. A study day starts at `dayStart` (`HH:MM`, local time) in the user's time
 * zone, so a review at 01:00 still counts for the previous day when the day starts at 04:00.
 * Pure: the time zone is an input (recorded per command run), never read from the device here.
 */

/** A day of 24 hours, in ms (a study day can be shorter or longer, across a clock change). */
export const DAY_MS = 24 * 60 * 60 * 1000

const formatters = new Map<string, Intl.DateTimeFormat>()

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    formatters.set(timeZone, format)
  }
  return format
}

/**
 * `timeZone` if this runtime knows it, else `UTC`. Devices report zones their own runtime may not
 * resolve (`Etc/Unknown` on some Android builds); study-day maths would throw on them.
 */
export function knownTimeZone(timeZone: string): string {
  try {
    formatter(timeZone)
    return timeZone
  } catch {
    return 'UTC'
  }
}

interface LocalTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

/** The wall-clock time at `ms` in `timeZone`, as the runtime's time zone data says. */
function zonedTime(ms: number, timeZone: string): LocalTime & { second: number } {
  const parts: Record<string, number> = {}
  for (const part of formatter(timeZone).formatToParts(ms)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value)
  }
  return {
    year: parts.year!,
    month: parts.month!,
    day: parts.day!,
    hour: parts.hour!,
    minute: parts.minute!,
    second: parts.second!,
  }
}

function zonedOffset(ms: number, timeZone: string): number {
  const t = zonedTime(ms, timeZone)
  const asUtc = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second)
  return asUtc - Math.floor(ms / 1000) * 1000
}

/** Spans an offset is kept for: clocks change at most once in one. */
const SPAN_MS = 15 * 60 * 1000
/** Per time zone, each span's offset, or null where it changes within the span. */
const spans = new Map<string, Map<number, number | null>>()

/**
 * The offset in force over the whole span holding `ms`, or null when the clocks change within it.
 * Asking the time zone data costs far more than the arithmetic around it, and a library's
 * reviews ask about the same spans again and again.
 */
function steadyOffset(ms: number, timeZone: string): number | null {
  let known = spans.get(timeZone)
  if (!known) spans.set(timeZone, (known = new Map()))
  const span = Math.floor(ms / SPAN_MS)
  let offset = known.get(span)
  if (offset === undefined) {
    const first = zonedOffset(span * SPAN_MS, timeZone)
    const last = zonedOffset((span + 1) * SPAN_MS - 1000, timeZone)
    offset = first === last ? first : null
    if (known.size >= 100_000) known.clear()
    known.set(span, offset)
  }
  return offset
}

function localTime(ms: number, timeZone: string): LocalTime & { second: number } {
  const offset = steadyOffset(ms, timeZone)
  if (offset === null) return zonedTime(ms, timeZone)
  const local = new Date(Math.floor(ms / 1000) * 1000 + offset)
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth() + 1,
    day: local.getUTCDate(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
    second: local.getUTCSeconds(),
  }
}

/** Offset of `timeZone` from UTC at instant `ms`, in milliseconds. */
function offsetAt(ms: number, timeZone: string): number {
  return steadyOffset(ms, timeZone) ?? zonedOffset(ms, timeZone)
}

const HOUR_MS = 60 * 60 * 1000

/**
 * The instant a local wall-clock time happens in `timeZone`: the first one when clocks go back and
 * it happens twice, and the end of the gap when clocks go forward and it doesn't happen at all
 * (so the day it starts begins at the first instant after the gap).
 */
function instantOf(local: LocalTime, timeZone: string): number {
  const wall = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute)
  // Offsets change at most once within a day, by at most a few hours.
  const before = wall - offsetAt(wall - 12 * HOUR_MS, timeZone)
  const after = wall - offsetAt(wall + 12 * HOUR_MS, timeZone)
  const matches = [before, after].filter((ms) => wall - offsetAt(ms, timeZone) === ms)
  if (matches.length > 0) return Math.min(...matches)
  // A gap: `after` is before the change and `before` after it. Find the change, to the second.
  let low = Math.min(before, after)
  let high = Math.max(before, after)
  const lowOffset = offsetAt(low, timeZone)
  while (high - low > 1000) {
    const middle = low + Math.floor((high - low) / 2000) * 1000
    if (offsetAt(middle, timeZone) === lowOffset) low = middle
    else high = middle
  }
  return high
}

/**
 * A day start on a quarter hour, as every study day starts: the quarter hour at or before
 * `dayStart` (`04:10` → `04:00`). Reviews are tallied in 15-minute buckets, so a day that starts
 * between two would split one; a value set before day starts were quarter hours counts this way.
 */
export function quarterHourOf(dayStart: string): string {
  if (!/^\d\d:\d\d$/.test(dayStart)) return dayStart
  const { hour, minute } = parseDayStart(dayStart)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function parseDayStart(dayStart: string): { hour: number; minute: number } {
  const [hour, minute] = dayStart.split(':').map(Number)
  return { hour: hour ?? 0, minute: Math.floor((minute ?? 0) / 15) * 15 }
}

/** `YYYY-MM-DD` of the study day containing `ms`. */
export function studyDay(ms: number, timeZone: string, dayStart: string): string {
  const start = parseDayStart(dayStart)
  const t = localTime(ms, timeZone)
  const beforeStart = t.hour * 60 + t.minute < start.hour * 60 + start.minute
  const date = new Date(Date.UTC(t.year, t.month - 1, t.day - (beforeStart ? 1 : 0)))
  return date.toISOString().slice(0, 10)
}

/** The instant the study day `day` (`YYYY-MM-DD`) begins. */
export function studyDayStart(day: string, timeZone: string, dayStart: string): number {
  const [year, month, date] = partsOf(day)
  return instantOf({ year, month, day: date, ...parseDayStart(dayStart) }, timeZone)
}

/** The instant the study day after the one containing `ms` begins. */
export function nextStudyDayStart(ms: number, timeZone: string, dayStart: string): number {
  return studyDayStart(addDays(studyDay(ms, timeZone, dayStart), 1), timeZone, dayStart)
}

/** The offset of `timeZone` from UTC at instant `ms`, in whole minutes (Paris in winter: 60). */
export function utcOffsetAt(ms: number, timeZone: string): number {
  return Math.round(offsetAt(ms, timeZone) / 60_000)
}

/**
 * What to add to an instant `utcOffset` minutes ahead of UTC so that its UTC date is its study
 * day: the offset, less the day start. Lets code that counts days in UTC dates (ts-fsrs) count
 * study days.
 */
export function studyDayShift(utcOffset: number, dayStart: string): number {
  const start = parseDayStart(dayStart)
  return (utcOffset - (start.hour * 60 + start.minute)) * 60 * 1000
}

/**
 * The instant the study day after the one containing `ms` begins, for a device `utcOffset` minutes
 * ahead of UTC: from a review's own offset, with no time-zone data.
 */
export function nextStudyDayStartAt(ms: number, utcOffset: number, dayStart: string): number {
  const shift = studyDayShift(utcOffset, dayStart)
  const day = new Date(ms + shift).toISOString().slice(0, 10)
  return utcOfDay(day, 1) - shift
}

/** `YYYY-MM-DD` plus `days` (may be negative). */
export function addDays(day: string, days: number): string {
  return new Date(utcOfDay(day, days)).toISOString().slice(0, 10)
}

/** Days from `from` to `to` (`YYYY-MM-DD`): 1 from a day to the next. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcOfDay(to) - utcOfDay(from)) / DAY_MS)
}

/** 0 = Sunday … 6 = Saturday, for a `YYYY-MM-DD` day. */
export function weekday(day: string): number {
  return new Date(utcOfDay(day)).getUTCDay()
}

/** Year, month (1–12) and day of a `YYYY-MM-DD` day. */
function partsOf(day: string): [number, number, number] {
  const [year, month, date] = day.split('-').map(Number)
  return [year!, month!, date!]
}

/** Midnight UTC of a `YYYY-MM-DD` day, `plus` days later: day arithmetic on UTC dates. */
function utcOfDay(day: string, plus = 0): number {
  const [year, month, date] = partsOf(day)
  return Date.UTC(year, month - 1, date + plus)
}
