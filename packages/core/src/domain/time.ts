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

// Some Android builds report zones the runtime can't resolve (`Etc/Unknown`).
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

const SPAN_MS = 15 * 60 * 1000

interface StudyDays {
  start: { hour: number; minute: number }
  bySpan: Map<number, string>
  starts: Map<string, number>
}
// Offsets by time zone, study days by time zone then day start. A server reads for users in many
// zones, so all of them together keep at most `KEPT` entries, then start again: a device's library
// stays well under.
const spans = new Map<string, Map<number, number | null>>()
const studyDays = new Map<string, Map<string, StudyDays>>()
const KEPT = 300_000
let kept = 0

/** Past `KEPT`, every cache starts again, and this entry isn't kept. */
function remember<K, V>(cache: Map<K, V>, key: K, value: V): V {
  if (kept >= KEPT) {
    spans.clear()
    studyDays.clear()
    kept = 0
  } else {
    kept++
    cache.set(key, value)
  }
  return value
}

// Cached per span: asking the time-zone data costs far more than the arithmetic, and a
// library's reviews ask about the same spans again and again.
function steadyOffset(ms: number, timeZone: string): number | null {
  const known = spans.get(timeZone) ?? remember(spans, timeZone, new Map<number, number | null>())
  const span = Math.floor(ms / SPAN_MS)
  const offset = known.get(span)
  if (offset !== undefined) return offset
  const first = zonedOffset(span * SPAN_MS, timeZone)
  const last = zonedOffset((span + 1) * SPAN_MS - 1000, timeZone)
  return remember(known, span, first === last ? first : null)
}

function localTime(
  ms: number,
  timeZone: string,
  offset = steadyOffset(ms, timeZone),
): LocalTime & { second: number } {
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

function offsetAt(ms: number, timeZone: string): number {
  return steadyOffset(ms, timeZone) ?? zonedOffset(ms, timeZone)
}

const HOUR_MS = 60 * 60 * 1000

// Clocks going back: the first occurrence. Going forward: the end of the gap.
function instantOf(local: LocalTime, timeZone: string): number {
  const wall = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute)
  // Offsets change at most once within a day, by at most a few hours.
  const before = wall - offsetAt(wall - 12 * HOUR_MS, timeZone)
  const after = wall - offsetAt(wall + 12 * HOUR_MS, timeZone)
  const matches = [before, after].filter((ms) => wall - offsetAt(ms, timeZone) === ms)
  if (matches.length > 0) return Math.min(...matches)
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

// Reviews are tallied in 15-minute buckets, so a day starting between two would split one.
export function quarterHourOf(dayStart: string): string {
  if (!/^\d\d:\d\d$/.test(dayStart)) return dayStart
  const { hour, minute } = parseDayStart(dayStart)
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function parseDayStart(dayStart: string): { hour: number; minute: number } {
  const [hour, minute] = dayStart.split(':').map(Number)
  return { hour: hour ?? 0, minute: Math.floor((minute ?? 0) / 15) * 15 }
}

// A study day starts on a quarter hour, and an offset in whole quarter hours keeps it on one in
// UTC: a 15-minute span lies within one study day. Every read asks about each card's due day, the
// same times again and again, so days are cached per span, and their starts per day.
function studyDaysOf(timeZone: string, dayStart: string): StudyDays {
  const byStart =
    studyDays.get(timeZone) ?? remember(studyDays, timeZone, new Map<string, StudyDays>())
  return (
    byStart.get(dayStart) ??
    remember(byStart, dayStart, {
      start: parseDayStart(dayStart),
      bySpan: new Map(),
      starts: new Map(),
    })
  )
}

export function studyDay(ms: number, timeZone: string, dayStart: string): string {
  const { start, bySpan } = studyDaysOf(timeZone, dayStart)
  const span = Math.floor(ms / SPAN_MS)
  const known = bySpan.get(span)
  if (known !== undefined) return known
  const offset = steadyOffset(ms, timeZone)
  const t = localTime(ms, timeZone, offset)
  const beforeStart = t.hour * 60 + t.minute < start.hour * 60 + start.minute
  const date = new Date(Date.UTC(t.year, t.month - 1, t.day - (beforeStart ? 1 : 0)))
  const day = date.toISOString().slice(0, 10)
  // Not across a change of offset, nor on local mean time (offsets in seconds, before 1900s).
  return offset !== null && offset % SPAN_MS === 0 ? remember(bySpan, span, day) : day
}

export function studyDayStart(day: string, timeZone: string, dayStart: string): number {
  const { start, starts } = studyDaysOf(timeZone, dayStart)
  const known = starts.get(day)
  if (known !== undefined) return known
  const [year, month, date] = partsOf(day)
  return remember(starts, day, instantOf({ year, month, day: date, ...start }, timeZone))
}

export function nextStudyDayStart(ms: number, timeZone: string, dayStart: string): number {
  return studyDayStart(addDays(studyDay(ms, timeZone, dayStart), 1), timeZone, dayStart)
}

export function utcOffsetAt(ms: number, timeZone: string): number {
  return Math.round(offsetAt(ms, timeZone) / 60_000)
}

// Lets code that counts days in UTC dates (ts-fsrs) count study days.
export function studyDayShift(utcOffset: number, dayStart: string): number {
  const start = parseDayStart(dayStart)
  return (utcOffset - (start.hour * 60 + start.minute)) * 60 * 1000
}

export function nextStudyDayStartAt(ms: number, utcOffset: number, dayStart: string): number {
  const shift = studyDayShift(utcOffset, dayStart)
  const day = new Date(ms + shift).toISOString().slice(0, 10)
  return utcOfDay(day, 1) - shift
}

export function addDays(day: string, days: number): string {
  return new Date(utcOfDay(day, days)).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((utcOfDay(to) - utcOfDay(from)) / DAY_MS)
}

export function weekday(day: string): number {
  return new Date(utcOfDay(day)).getUTCDay()
}

function partsOf(day: string): [number, number, number] {
  const [year, month, date] = day.split('-').map(Number)
  return [year!, month!, date!]
}

function utcOfDay(day: string, plus = 0): number {
  const [year, month, date] = partsOf(day)
  return Date.UTC(year, month - 1, date + plus)
}
