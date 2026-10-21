import { useIntl } from 'react-intl'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** The local midnight starting the day `ms` falls in. */
function midnight(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/**
 * Durations and dates as the interface shows them, in its language: `10m`, `6d`, `2.5mo` for
 * intervals; "Today", "Yesterday", "4 days ago" for when something last happened.
 */
export function useFormat() {
  const intl = useIntl()
  const unit = (value: number, name: string, digits = 0) =>
    intl.formatNumber(value, {
      style: 'unit',
      unit: name,
      unitDisplay: 'narrow',
      maximumFractionDigits: digits,
    })

  return {
    /** A size in bytes, in the largest unit under it: "640 kB", "1.2 GB" (powers of 1,000). */
    bytes(bytes: number): string {
      const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte', 'terabyte'] as const
      let i = 0
      while (bytes >= 1000 ** (i + 1) && i < units.length - 1) i++
      return unit(bytes / 1000 ** i, units[i]!, i >= 3 ? 1 : 0)
    },
    /** An interval in days, short: minutes under an hour, hours under a day, then days, months, years. */
    interval(days: number): string {
      const minutes = days * 24 * 60
      if (minutes < 60) return unit(Math.max(1, Math.round(minutes)), 'minute')
      if (days < 1) return unit(Math.round(minutes / 60), 'hour')
      if (days < 30) return unit(Math.round(days), 'day')
      if (days < 365) return unit(days / 30, 'month', 1)
      return unit(days / 365, 'year', 1)
    },
    /** A wait in milliseconds: "12 min", "3 h 20 min", "8 days". */
    wait(ms: number): string {
      // A day or more: in days ("8 days"), hours and minutes would be noise.
      if (ms >= DAY)
        return intl.formatNumber(Math.round(ms / DAY), {
          style: 'unit',
          unit: 'day',
          unitDisplay: 'long',
        })
      const minutes = Math.max(1, Math.ceil(ms / MINUTE))
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      const parts = [
        ...(hours > 0 ? [intl.formatNumber(hours, { style: 'unit', unit: 'hour' })] : []),
        ...(rest > 0 || hours === 0
          ? [intl.formatNumber(rest, { style: 'unit', unit: 'minute' })]
          : []),
      ]
      return intl.formatList(parts, { type: 'unit', style: 'narrow' })
    },
    /** Time spent, in hours and minutes whatever its length: "2 h 10 min", "45 min". */
    duration(ms: number): string {
      const minutes = Math.round(ms / MINUTE)
      const hours = Math.floor(minutes / 60)
      const rest = minutes % 60
      const parts = [
        ...(hours > 0 ? [intl.formatNumber(hours, { style: 'unit', unit: 'hour' })] : []),
        ...(rest > 0 || hours === 0
          ? [intl.formatNumber(rest, { style: 'unit', unit: 'minute' })]
          : []),
      ]
      return intl.formatList(parts, { type: 'unit', style: 'narrow' })
    },
    /**
     * A count of study days from today, as a query gives it (a card's `dueInDays`): "today",
     * "tomorrow", "in 12 days", "3 days ago".
     */
    inDays(days: number): string {
      return intl.formatRelativeTime(days, 'day', { numeric: 'auto' })
    },
    /** When something last happened, by calendar day: "today", "yesterday", "4 days ago". */
    daysAgo(at: number, now: number): string {
      const days = Math.round((midnight(now) - midnight(at)) / DAY)
      return intl.formatRelativeTime(-days, 'day', { numeric: 'auto' })
    },
    /**
     * How long since something happened, in words ("now", "3 minutes ago", "il y a 441 jours"):
     * the narrow style reads as a sign in some languages ("-441 j").
     */
    ago(at: number, now: number): string {
      const minutes = Math.max(0, Math.round((now - at) / MINUTE))
      if (minutes === 0) return intl.formatRelativeTime(0, 'second', { numeric: 'auto' })
      if (minutes < 60) return intl.formatRelativeTime(-minutes, 'minute')
      if (minutes < 24 * 60) return intl.formatRelativeTime(-Math.round(minutes / 60), 'hour')
      return intl.formatRelativeTime(-Math.round(minutes / (24 * 60)), 'day')
    },
    percent(share: number, digits = 0): string {
      return intl.formatNumber(share, {
        style: 'percent',
        maximumFractionDigits: digits,
        minimumFractionDigits: digits,
      })
    },
    number(value: number): string {
      return intl.formatNumber(value)
    },
    /** An amount in US dollars: in cents from a dollar, to a hundredth of a cent below it. */
    usd(value: number): string {
      return intl.formatNumber(value, {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: value < 1 ? 4 : 2,
      })
    },
    /** A large count in a few characters: "48K", "1.2M". */
    compact(value: number): string {
      return intl.formatNumber(value, { notation: 'compact', maximumFractionDigits: 1 })
    },
    /** A moment's local date (or date and time) in the given style. */
    date(ms: number, options: Intl.DateTimeFormatOptions): string {
      return intl.formatDate(ms, options)
    },
    /** A day (`YYYY-MM-DD`) in the given style. */
    day(day: string, options: Intl.DateTimeFormatOptions): string {
      const [y, m, d] = day.split('-').map(Number)
      return intl.formatDate(new Date(y!, m! - 1, d!), options)
    },
  }
}
